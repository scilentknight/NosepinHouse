import crypto from "crypto";
import AppError from "@/core/errors/AppError";
import { validateOrThrow, ValidationError, MESSAGES } from "@/lib/validation";
import { config } from "@/lib/config/env";
import { RATE_LIMITS } from "@/lib/security/RateLimiter";
import { sendOtpMail, sendMailBestEffort, registrationOtpEmail, passwordResetOtpEmail, accountVerifiedEmail } from "@/lib/mail";

const PURPOSE = { VERIFY: "EMAIL_VERIFICATION", RESET: "PASSWORD_RESET" };

/**
 * Registration, email verification, login guard and OTP-based password reset.
 * Collaborators are injected (see modules/auth/index.js) so the service is testable.
 */
export default class AuthService {
  constructor({ authRepository, otpService, passwordHasher, rateLimiter, notificationService, authConfig = config }) {
    this.repo = authRepository;
    this.otp = otpService;
    this.hasher = passwordHasher;
    this.limiter = rateLimiter;
    this.notifications = notificationService;
    this.config = authConfig;
  }

  otpMeta() {
    return {
      expiresInSeconds: this.config.otp.ttlSeconds,
      resendAvailableIn: this.config.otp.resendCooldownSeconds,
      codeLength: this.config.otp.length,
    };
  }

  /* ------------------------------ Registration ------------------------------ */

  async register(body, ip) {
    const data = validateOrThrow("register", body);
    await this.limiter.enforce(`register:${ip}`, RATE_LIMITS.register, "Too many sign-up attempts from this network.");

    const existing = await this.repo.findByEmail(data.email);
    if (existing?.emailVerified) throw ValidationError.field("email", MESSAGES.email.taken);

    const phoneOwner = await this.repo.findByPhone(data.phoneCountryCode, data.phone);
    if (phoneOwner && phoneOwner.id !== existing?.id) throw ValidationError.field("phone", MESSAGES.phone.taken);

    const passwordHash = await this.hasher.hash(data.password);
    const profile = { name: data.name, phoneCountryCode: data.phoneCountryCode, phone: data.phone, passwordHash };
    const requireVerification = this.config.otp.requireEmailVerification;

    // An unverified account with this email may re-register (e.g. typo'd password): we update it
    // instead of failing, but the OTP resend cooldown still applies.
    const user = existing
      ? await this.repo.updateUser(existing.id, profile)
      : await this.repo.createUser({ ...profile, email: data.email, emailVerified: requireVerification ? null : new Date() });

    if (!requireVerification) {
      await this.onAccountVerified(user);
      return { pendingVerification: false, message: "Account created. You can now sign in.", data: { email: user.email } };
    }

    const { code } = await this.otp.issue({ email: user.email, purpose: PURPOSE.VERIFY, userId: user.id, enforceCooldown: Boolean(existing) });
    const delivered = await sendOtpMail(user.email, code, registrationOtpEmail(code, this.config.otp.ttlSeconds));
    return {
      pendingVerification: true,
      message: delivered
        ? "Account created. We've emailed you a verification code."
        : "Account created, but we couldn't send the email right now. Use “Resend code” in a moment.",
      data: { email: user.email, emailDelivered: delivered, ...this.otpMeta() },
    };
  }

  async verifyEmail(body, ip) {
    const { email, otp } = validateOrThrow("verifyOtp", body);
    await this.limiter.enforce(`otp-verify:${email}`, RATE_LIMITS.otpVerify);
    await this.limiter.enforce(`otp-verify-ip:${ip}`, { ...RATE_LIMITS.otpVerify, limit: 30 });

    const user = await this.repo.findByEmail(email);
    if (!user) throw new AppError("No verification code. Please request a new code.", 400);
    if (user.emailVerified) return { message: "Your email is already verified. You can sign in.", alreadyVerified: true };

    await this.otp.verify({ email, purpose: PURPOSE.VERIFY, code: otp });
    const verified = await this.repo.markEmailVerified(user.id);
    await this.onAccountVerified(verified);
    return { message: "Email verified successfully. You can now sign in." };
  }

  async resendVerification(body) {
    const { email } = validateOrThrow("resendOtp", body);
    await this.limiter.enforce(`otp-resend:${email}`, RATE_LIMITS.otpResend, "Too many code requests.");

    const user = await this.repo.findByEmail(email);
    // Same response whether or not the account exists, to avoid account enumeration.
    if (user && !user.emailVerified) {
      const { code } = await this.otp.issue({ email, purpose: PURPOSE.VERIFY, userId: user.id });
      await sendOtpMail(email, code, registrationOtpEmail(code, this.config.otp.ttlSeconds));
    }
    return { message: "If this email is awaiting verification, a new code has been sent.", data: this.otpMeta() };
  }

  async onAccountVerified(user) {
    await sendMailBestEffort({ to: user.email, ...accountVerifiedEmail(user) });
    await this.notifications.notifyAdmins({
      type: "CUSTOMER_NEW",
      title: "New customer registered",
      message: `${user.name} (${user.email}) created an account.`,
      link: `/admin/customers/${user.id}`,
      entityType: "User",
      entityId: user.id,
      dedupeKey: `customer-new:${user.id}`,
    });
  }

  /* --------------------------------- Login ---------------------------------- */

  /**
   * Used by NextAuth's credentials provider. Throws Error(message) for user-facing failures
   * (NextAuth forwards the message to the sign-in page); returns the session user on success.
   */
  async authenticate(credentials, ip) {
    const parsed = validateOrThrow("login", credentials ?? {});
    const { email, password } = parsed;

    const ipLimit = await this.limiter.consume(`login-ip:${ip}`, { ...RATE_LIMITS.login, limit: 50 });
    const emailLimit = await this.limiter.consume(`login:${email}`, RATE_LIMITS.login);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      throw new Error("Too many sign-in attempts. Please wait a few minutes and try again.");
    }

    const user = await this.repo.findByEmail(email);
    if (!user) {
      // Compare against a throwaway hash so unknown emails take as long as wrong passwords.
      this.dummyHash ??= await this.hasher.hash(crypto.randomBytes(16).toString("hex"));
      await this.hasher.verify(password, this.dummyHash);
      throw new Error("Invalid email or password.");
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new Error(`Account temporarily locked after repeated failed sign-ins. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
    }
    if (!user.isActive) throw new Error("This account has been disabled. Please contact support.");

    const valid = await this.hasher.verify(password, user.passwordHash);
    if (!valid) {
      const result = await this.repo.recordFailedLogin(user.id, {
        maxFailed: this.config.auth.maxFailedLogins,
        lockoutMinutes: this.config.auth.lockoutMinutes,
      });
      throw new Error(
        result.locked
          ? `Too many failed attempts. Your account is locked for ${this.config.auth.lockoutMinutes} minutes.`
          : "Invalid email or password.",
      );
    }
    if (this.config.otp.requireEmailVerification && !user.emailVerified) {
      throw new Error("EMAIL_NOT_VERIFIED");
    }

    await this.repo.recordSuccessfulLogin(user.id);
    await this.limiter.reset(`login:${email}`);
    return { id: user.id, name: user.name, email: user.email, role: user.role, image: user.image };
  }

  /* ----------------------------- Password reset ----------------------------- */

  async forgotPassword(body, ip) {
    const { email } = validateOrThrow("forgotPassword", body);
    await this.limiter.enforce(`forgot:${email}`, RATE_LIMITS.forgotPassword, "Too many reset requests.");
    await this.limiter.enforce(`forgot-ip:${ip}`, { ...RATE_LIMITS.forgotPassword, limit: 20 }, "Too many reset requests.");

    const user = await this.repo.findByEmail(email);
    if (user && user.isActive) {
      const { code } = await this.otp.issue({ email, purpose: PURPOSE.RESET, userId: user.id });
      await sendOtpMail(email, code, passwordResetOtpEmail(code, this.config.otp.ttlSeconds));
    }
    return {
      message: "If an account exists for that email, we've sent a password reset code.",
      data: { email, ...this.otpMeta() },
    };
  }

  /** Step 2: exchange a valid reset OTP for a short-lived, single-use reset session token. */
  async verifyResetOtp(body, ip) {
    const { email, otp } = validateOrThrow("verifyOtp", body);
    await this.limiter.enforce(`otp-verify:${email}`, RATE_LIMITS.otpVerify);
    await this.limiter.enforce(`otp-verify-ip:${ip}`, { ...RATE_LIMITS.otpVerify, limit: 30 });

    const user = await this.repo.findByEmail(email);
    if (!user) throw new AppError("No active verification code. Please request a new code.", 400);
    await this.otp.verify({ email, purpose: PURPOSE.RESET, code: otp });

    const resetToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(resetToken).digest("hex");
    await this.repo.createPasswordResetToken(user.id, tokenHash, new Date(Date.now() + this.config.otp.resetSessionSeconds * 1000));
    return { message: "Code verified. Choose a new password.", data: { resetToken, expiresInSeconds: this.config.otp.resetSessionSeconds } };
  }

  /** Step 3: set the new password. */
  async resetPassword(body) {
    const data = validateOrThrow("resetPassword", body);
    const tokenHash = crypto.createHash("sha256").update(data.resetToken).digest("hex");
    const record = await this.repo.findResetToken(tokenHash);
    const user = record ? await this.repo.findByEmail(data.email) : null;
    if (!record || !user || record.userId !== user.id || record.expiresAt.getTime() < Date.now()) {
      throw new AppError("Your reset session has expired. Please request a new code.", 400);
    }
    const passwordHash = await this.hasher.hash(data.password);
    await this.repo.resetPassword(user.id, passwordHash);
    // A completed reset also proves ownership of the mailbox.
    if (!user.emailVerified) await this.repo.markEmailVerified(user.id);
    return { message: "Password updated. You can now sign in with your new password." };
  }
}
