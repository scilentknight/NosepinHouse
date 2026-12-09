import { prisma } from "@/lib/prisma";
import AppError from "@/core/errors/AppError";

/**
 * Fixed-window rate limiter backed by MySQL (RateLimitBucket), so limits hold across server
 * instances and restarts. The increment is a single atomic INSERT … ON DUPLICATE KEY UPDATE,
 * which also resets the counter when the window has elapsed.
 */
export class RateLimiter {
  constructor(db = prisma) {
    this.db = db;
  }

  /**
   * @param {string} key   e.g. "otp-resend:ram@example.com"
   * @param {{ limit: number, windowSeconds: number }} policy
   * @returns {Promise<{ allowed: boolean, remaining: number, retryAfterSeconds: number }>}
   */
  async consume(key, { limit, windowSeconds }) {
    const now = new Date();
    const windowStartCutoff = new Date(now.getTime() - windowSeconds * 1000);
    const expiresAt = new Date(now.getTime() + windowSeconds * 1000);
    const safeKey = String(key).slice(0, 191);

    await this.db.$executeRaw`
      INSERT INTO RateLimitBucket (\`key\`, count, windowStart, expiresAt)
      VALUES (${safeKey}, 1, ${now}, ${expiresAt})
      ON DUPLICATE KEY UPDATE
        count = IF(windowStart < ${windowStartCutoff}, 1, count + 1),
        expiresAt = IF(windowStart < ${windowStartCutoff}, ${expiresAt}, expiresAt),
        windowStart = IF(windowStart < ${windowStartCutoff}, ${now}, windowStart)`;

    const bucket = await this.db.rateLimitBucket.findUnique({ where: { key: safeKey } });
    const count = bucket?.count ?? 1;
    const retryAfterSeconds = bucket
      ? Math.max(1, Math.ceil((bucket.windowStart.getTime() + windowSeconds * 1000 - now.getTime()) / 1000))
      : windowSeconds;
    return { allowed: count <= limit, remaining: Math.max(0, limit - count), retryAfterSeconds };
  }

  /** consume() that throws a 429 AppError when the limit is exceeded. */
  async enforce(key, policy, message = "Too many attempts. Please try again later.") {
    const result = await this.consume(key, policy);
    if (!result.allowed) {
      const error = new AppError(`${message} Try again in ${formatWait(result.retryAfterSeconds)}.`, 429);
      error.retryAfterSeconds = result.retryAfterSeconds;
      throw error;
    }
    return result;
  }

  async reset(key) {
    await this.db.rateLimitBucket.deleteMany({ where: { key: String(key).slice(0, 191) } });
  }

  async purgeExpired() {
    const { count } = await this.db.rateLimitBucket.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return count;
  }
}

function formatWait(seconds) {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/** Named policies so limits are tuned in one place. */
export const RATE_LIMITS = {
  login: { limit: 10, windowSeconds: 15 * 60 },
  register: { limit: 5, windowSeconds: 60 * 60 },
  otpVerify: { limit: 10, windowSeconds: 15 * 60 },
  otpResend: { limit: 5, windowSeconds: 60 * 60 },
  forgotPassword: { limit: 5, windowSeconds: 60 * 60 },
  contact: { limit: 5, windowSeconds: 60 * 60 },
};

/** Best-effort client IP from proxy headers (used only as part of rate-limit keys). */
export function clientIp(requestOrHeaders) {
  const headers = requestOrHeaders?.headers ?? requestOrHeaders;
  const get = (name) => (typeof headers?.get === "function" ? headers.get(name) : headers?.[name]);
  const forwarded = get("x-forwarded-for");
  if (forwarded) return String(forwarded).split(",")[0].trim();
  return get("x-real-ip") || "unknown";
}

export const rateLimiter = new RateLimiter();
export default rateLimiter;
