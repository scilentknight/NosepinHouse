/**
 * Central, server-only configuration. Every tunable (OTP timings, SMTP, recommender weights,
 * job intervals) is read from the environment here, so no secret or magic number is scattered
 * through the codebase. Call assertEnv() at startup (instrumentation.js) to fail fast.
 */

function int(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

function float(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function bool(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(raw).toLowerCase());
}

export const isProduction = process.env.NODE_ENV === "production";

export const config = {
  appUrl: (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, ""),

  store: {
    // Store's local UTC offset; dashboard days and periods follow this calendar (Nepal = +05:45).
    utcOffset: /^[+-]\d{2}:\d{2}$/.test(process.env.STORE_UTC_OFFSET ?? "") ? process.env.STORE_UTC_OFFSET : "+05:45",
  },

  otp: {
    ttlSeconds: int("EMAIL_OTP_TTL", 300),
    resendCooldownSeconds: int("EMAIL_OTP_RESEND_COOLDOWN", 30),
    length: int("EMAIL_OTP_LENGTH", 6),
    maxAttempts: int("EMAIL_OTP_MAX_ATTEMPTS", 5),
    requireEmailVerification: bool("REQUIRE_EMAIL_VERIFICATION", true),
    resetSessionSeconds: int("PASSWORD_RESET_SESSION_TTL", 600),
  },

  mail: {
    host: process.env.MAIL_HOST || "",
    port: int("MAIL_PORT", 465),
    username: process.env.MAIL_USERNAME || "",
    password: process.env.MAIL_PASSWORD || "",
    encryption: (process.env.MAIL_ENCRYPTION || "ssl").toLowerCase(),
    fromAddress: process.env.MAIL_FROM_ADDRESS || "",
    fromName: process.env.MAIL_FROM_NAME || "NosepinHouse",
  },

  auth: {
    bcryptRounds: int("BCRYPT_ROUNDS", 12),
    maxFailedLogins: int("AUTH_MAX_FAILED_LOGINS", 5),
    lockoutMinutes: int("AUTH_LOCKOUT_MINUTES", 15),
    sessionMaxAgeDays: int("AUTH_SESSION_MAX_AGE_DAYS", 7),
  },

  recommendation: {
    alpha: float("RECO_ALPHA", 0.4),
    weights: {
      VIEW: float("RECO_WEIGHT_VIEW", 1),
      WISHLIST_ADD: float("RECO_WEIGHT_WISHLIST", 3),
      CART_ADD: float("RECO_WEIGHT_CART", 4),
      PURCHASE: float("RECO_WEIGHT_PURCHASE", 5),
      RECOMMENDATION_CLICK: float("RECO_WEIGHT_RECO_CLICK", 1.5),
    },
    similarityTopK: int("RECO_SIMILARITY_TOP_K", 20),
    cacheTtlSeconds: int("RECO_CACHE_TTL", 300),
    interactionHalfLifeDays: float("RECO_HALF_LIFE_DAYS", 45),
  },

  jobs: {
    enabled: bool("JOBS_ENABLED", true),
    cronSecret: process.env.CRON_SECRET || "",
  },
};

/** Throws (production) or warns (development) about missing configuration. */
export function assertEnv() {
  const missing = [];
  for (const key of ["DATABASE_URL", "NEXTAUTH_SECRET"]) {
    if (!process.env[key]) missing.push(key);
  }
  if (config.otp.requireEmailVerification) {
    for (const key of ["MAIL_HOST", "MAIL_PORT", "MAIL_USERNAME", "MAIL_PASSWORD", "MAIL_FROM_ADDRESS"]) {
      if (!process.env[key]) missing.push(key);
    }
  }
  if (process.env.NEXTAUTH_SECRET && process.env.NEXTAUTH_SECRET.length < 32) {
    missing.push("NEXTAUTH_SECRET (must be at least 32 characters)");
  }
  if (missing.length === 0) return true;
  const message = `[config] Missing or invalid environment variables: ${missing.join(", ")}`;
  if (isProduction) throw new Error(message);
  console.warn(message);
  return false;
}

export default config;
