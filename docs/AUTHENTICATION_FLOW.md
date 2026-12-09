# Authentication Flow

Sign-up with email OTP verification, credentials sign-in with lockout, password reset by OTP,
role-based access, and the security controls around each step.

| Piece | File |
|---|---|
| NextAuth configuration (JWT sessions, callbacks) | `lib/auth.js`, `app/api/auth/[...nextauth]/route.js` |
| Business logic | `modules/auth/services/AuthService.js` |
| OTP issue / verify | `modules/auth/services/OtpService.js` |
| Data access | `modules/auth/repositories/AuthRepository.js` |
| HTTP layer | `modules/auth/controllers/AuthController.js` |
| Password hashing | `lib/security/PasswordHasher.js` (bcrypt, cost `BCRYPT_ROUNDS`, default 12) |
| Rate limiting | `lib/security/RateLimiter.js` (MySQL-backed fixed window) |
| Email | `lib/mail.js` (`sendOtpMail`, templates) |
| Validation | `lib/validation/` (shared by the forms and the server) |
| Route guard | `proxy.js` |
| Server-side checks | `lib/session.js` (`getCurrentUser`, `requireUser`, `requireAdmin`) |

---

## 1. Registration with email verification

```
/register form ──POST /api/register──► AuthService.register(body, ip)
   1. validateOrThrow("register")          name, email, phone (per country), password policy
   2. rate limit  register:<ip>            5 per hour
   3. email already verified?  → field error "email taken"
      phone used by another account? → field error "phone taken"
   4. bcrypt hash the password
   5. create the user (emailVerified = null)  — or update an existing *unverified* account
   6. OtpService.issue(EMAIL_VERIFICATION)  → 6-digit code, HMAC stored, older codes invalidated
   7. sendOtpMail()  → "Account created. We've emailed you a verification code."
                       (if SMTP fails: account kept, user told to use "Resend code")
◄── { pendingVerification: true, data: { email, emailDelivered, expiresInSeconds, resendAvailableIn, codeLength } }

/verify-otp form ──POST /api/register/verify-otp──► AuthService.verifyEmail()
   1. validate { email, otp }  (digits only, exact length)
   2. rate limits  otp-verify:<email> 10 / 15 min,  otp-verify-ip:<ip> 30 / 15 min
   3. OtpService.verify()  (see §4)
   4. mark emailVerified, send the "account verified" email,
      notify admins (CUSTOMER_NEW, deduplicated)
◄── "Email verified successfully. You can now sign in."

"Resend code" ──POST /api/register/resend-otp──► AuthService.resendVerification()
   - rate limit otp-resend:<email> 5 / hour, plus the 30 s cooldown between codes
   - same response whether or not the account exists (no account enumeration)
```

If `REQUIRE_EMAIL_VERIFICATION=false`, accounts are verified at creation and no OTP is sent.

## 2. Sign-in

```
/login ──signIn("credentials")──► NextAuth authorize() ──► AuthService.authenticate(credentials, ip)
   1. validate { email, password }
   2. rate limits  login:<email> 10 / 15 min,  login-ip:<ip> 50 / 15 min
   3. unknown email → compare against a dummy bcrypt hash (same timing) → "Invalid email or password."
   4. lockedUntil in the future → "Account temporarily locked … try again in N minutes"
   5. isActive = false → "This account has been disabled."
   6. wrong password → failedLoginCount++ ; at AUTH_MAX_FAILED_LOGINS (5) lock for
      AUTH_LOCKOUT_MINUTES (15) and reset the counter
   7. email not verified → error code EMAIL_NOT_VERIFIED (the login page offers to resend the code
      and continue on /verify-otp)
   8. success → reset failures and the email rate limit, set lastLoginAt
◄── JWT session cookie (httpOnly) with { id, role, name, email, image }
```

- **Session:** a JWT strategy with a lifetime of `AUTH_SESSION_MAX_AGE_DAYS` (7 days).
- **Freshness:** every 5 minutes the `jwt` callback re-reads `role` and `isActive` from the database. A demoted or
  disabled account loses access within 5 minutes, without waiting for the session to expire.
- **Login errors** are generic ("Invalid email or password."), so they never reveal whether an email is registered.

## 3. Password reset (three steps)

```
1. /forgot-password ──POST /api/auth/forgot-password──► AuthService.forgotPassword()
     rate limits forgot:<email> 5 / hour, forgot-ip:<ip> 20 / hour
     if the account exists and is active: issue a PASSWORD_RESET OTP and email it
     always: "If an account exists for that email, we've sent a password reset code."

2. enter code ──POST /api/auth/verify-reset-otp──► AuthService.verifyResetOtp()
     OtpService.verify(PASSWORD_RESET)
     → creates a 32-byte random reset token; only its SHA-256 is stored (PasswordResetToken),
       valid PASSWORD_RESET_SESSION_TTL seconds (600)
     ◄── { resetToken, expiresInSeconds }

3. new password ──POST /api/auth/reset-password──► AuthService.resetPassword()
     token hash must exist, belong to this email's user and not be expired
     → new bcrypt hash; failedLoginCount = 0, lockedUntil = null;
       ALL reset tokens of the user deleted (single use)
     → an unverified email becomes verified (the mailbox was proven)
```

Signed-in customers use the same flow as "Change password" from their account page.

## 4. OTP design (`OtpService`)

| Property | Implementation |
|---|---|
| Generation | `crypto.randomInt` (CSPRNG). Length `EMAIL_OTP_LENGTH` (6), zero-padded. |
| Storage | Only `HMAC-SHA256(NEXTAUTH_SECRET, "purpose:email:code")`. A database leak does not reveal codes. |
| Expiry | `EMAIL_OTP_TTL` seconds (300). An expired code is consumed and the user is asked for a new one. |
| Single use | `consumedAt` is set through a conditional update (`WHERE consumedAt IS NULL`), so two concurrent requests can't both succeed |
| Replacement | Issuing a new code consumes all older unused codes for the same email and purpose |
| Attempts | `EMAIL_OTP_MAX_ATTEMPTS` (5) wrong guesses burn the code. The user sees "Incorrect code. N attempts left." |
| Comparison | `crypto.timingSafeEqual` on the hashes |
| Resend cooldown | `EMAIL_OTP_RESEND_COOLDOWN` seconds (30) between codes. The UI shows a countdown (`useCountdown`). |
| Purpose separation | EMAIL_VERIFICATION and PASSWORD_RESET codes are independent. The purpose is part of the HMAC. |
| Logging | Codes are never logged in production. In development, if SMTP is unavailable, the code is printed to the server console so the flow can be tested. |
| Cleanup | The `maintenance.cleanup` job deletes expired OTPs, reset tokens and rate-limit buckets |

## 5. Authorisation

| Layer | Rule |
|---|---|
| `proxy.js` | `/admin/*` requires a token with role ADMIN (others are sent to `/`, guests to `/login?callbackUrl=…`). `/account/*` and `/checkout/*` require a session. `/login`, `/register` and `/verify-otp` redirect signed-in users to `/admin` or `/account`. |
| Controllers | Every admin API calls `requireAdmin()` and every customer API calls `requireUser()`, independently of the proxy |
| Data scoping | Customer queries are always filtered by the session user id (orders, addresses, invoices, notifications), so another customer's resources can't be read by guessing ids |
| Session payload | The client session holds only `id`, `role`, `name`, `email` and `image`. Never password hashes or tokens. |

## 6. Email (SMTP)

- Credentials come only from environment variables (`MAIL_*`). Nothing is hard-coded, and nothing is exposed to the
  browser (no `NEXT_PUBLIC_` prefix).
- Mail is sent only on the server (Nodemailer). The admin can send a test email from Settings → Email.
- Failures are handled gracefully: `sendMailBestEffort` logs the SMTP error code on the server and returns
  `false`. Registration still succeeds and the user is told to resend the code.
- `assertEnv()` (run at startup from `instrumentation.js`) requires `MAIL_HOST`, `MAIL_PORT`,
  `MAIL_USERNAME`, `MAIL_PASSWORD` and `MAIL_FROM_ADDRESS` when email verification is on, plus `DATABASE_URL`
  and a `NEXTAUTH_SECRET` of at least 32 characters. Production refuses to start without them, and development prints a warning.

For a Gmail account, `MAIL_PASSWORD` must be an *App Password* (Google Account → Security → 2-Step
Verification → App passwords), not the account password.
