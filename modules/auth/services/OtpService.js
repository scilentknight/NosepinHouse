import crypto from "crypto";
import AppError from "@/core/errors/AppError";
import { config } from "@/lib/config/env";

/**
 * Issues and verifies one-time passcodes.
 *  - Codes come from crypto.randomInt (CSPRNG), never Math.random.
 *  - Only an HMAC-SHA256 of (purpose, email, code) keyed with NEXTAUTH_SECRET is stored.
 *  - Issuing a new code invalidates every older unused code for the same email + purpose.
 *  - A code is single-use, expires after EMAIL_OTP_TTL seconds, and is burned after
 *    EMAIL_OTP_MAX_ATTEMPTS wrong guesses.
 */
export default class OtpService {
  constructor(db, otpConfig = config.otp, secret = process.env.NEXTAUTH_SECRET) {
    this.db = db;
    this.config = otpConfig;
    this.secret = secret || "development-only-secret";
  }

  generateCode() {
    const max = 10 ** this.config.length;
    return String(crypto.randomInt(0, max)).padStart(this.config.length, "0");
  }

  hash(email, purpose, code) {
    return crypto.createHmac("sha256", this.secret).update(`${purpose}:${email}:${code}`).digest("hex");
  }

  /** Seconds until a new code may be sent (0 when allowed). */
  async cooldownRemaining(email, purpose) {
    const latest = await this.db.otpToken.findFirst({
      where: { email, purpose },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    if (!latest) return 0;
    const readyAt = latest.createdAt.getTime() + this.config.resendCooldownSeconds * 1000;
    return Math.max(0, Math.ceil((readyAt - Date.now()) / 1000));
  }

  /**
   * Creates a fresh code and invalidates older ones.
   * @returns {Promise<{ code: string, expiresAt: Date }>}
   */
  async issue({ email, purpose, userId = null, enforceCooldown = true }) {
    if (enforceCooldown) {
      const wait = await this.cooldownRemaining(email, purpose);
      if (wait > 0) {
        const error = new AppError(`Please wait ${wait} seconds before requesting a new code.`, 429);
        error.retryAfterSeconds = wait;
        throw error;
      }
    }
    const code = this.generateCode();
    const expiresAt = new Date(Date.now() + this.config.ttlSeconds * 1000);
    await this.db.$transaction([
      this.db.otpToken.updateMany({
        where: { email, purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
      this.db.otpToken.create({
        data: { email, purpose, userId, codeHash: this.hash(email, purpose, code), expiresAt },
      }),
    ]);
    return { code, expiresAt };
  }

  /** Verifies and consumes a code. Throws AppError(400) with a specific reason on failure. */
  async verify({ email, purpose, code }) {
    const token = await this.db.otpToken.findFirst({
      where: { email, purpose, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (!token) {
      throw new AppError("No active verification code. Please request a new code.", 400);
    }
    if (token.expiresAt.getTime() < Date.now()) {
      await this.db.otpToken.update({ where: { id: token.id }, data: { consumedAt: new Date() } });
      throw new AppError("This code has expired. Please request a new code.", 400);
    }
    if (token.attempts >= this.config.maxAttempts) {
      await this.db.otpToken.update({ where: { id: token.id }, data: { consumedAt: new Date() } });
      throw new AppError("Too many incorrect attempts. Please request a new code.", 429);
    }

    const expected = Buffer.from(token.codeHash, "hex");
    const actual = Buffer.from(this.hash(email, purpose, String(code)), "hex");
    const matches = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

    if (!matches) {
      const attempts = token.attempts + 1;
      await this.db.otpToken.update({
        where: { id: token.id },
        data: { attempts, ...(attempts >= this.config.maxAttempts ? { consumedAt: new Date() } : {}) },
      });
      const left = this.config.maxAttempts - attempts;
      throw new AppError(
        left > 0
          ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`
          : "Too many incorrect attempts. Please request a new code.",
        400,
      );
    }

    // Conditional update guards against two concurrent requests consuming the same code.
    const { count } = await this.db.otpToken.updateMany({
      where: { id: token.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (count === 0) throw new AppError("This code has already been used. Please request a new code.", 400);
    return token;
  }

  async purgeExpired(olderThanHours = 24) {
    const cutoff = new Date(Date.now() - olderThanHours * 3600 * 1000);
    const { count } = await this.db.otpToken.deleteMany({ where: { expiresAt: { lt: cutoff } } });
    return count;
  }
}
