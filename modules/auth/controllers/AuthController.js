import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { clientIp } from "@/lib/security/RateLimiter";

/** Thin HTTP layer: parse body, delegate to AuthService, shape the JSON response. */
export default class AuthController {
  constructor(authService) {
    this.authService = authService;
  }

  async handle(request, action) {
    try {
      const body = await request.json().catch(() => ({}));
      const result = await action(body, clientIp(request));
      const { message, data = null, ...rest } = result;
      return NextResponse.json({ success: true, message, data, ...rest });
    } catch (error) {
      const response = handleApiError(error);
      if (error?.retryAfterSeconds) response.headers.set("Retry-After", String(error.retryAfterSeconds));
      return response;
    }
  }

  register(request) {
    return this.handle(request, (body, ip) => this.authService.register(body, ip));
  }

  verifyOtp(request) {
    return this.handle(request, (body, ip) => this.authService.verifyEmail(body, ip));
  }

  resendOtp(request) {
    return this.handle(request, (body) => this.authService.resendVerification(body));
  }

  forgotPassword(request) {
    return this.handle(request, (body, ip) => this.authService.forgotPassword(body, ip));
  }

  verifyResetOtp(request) {
    return this.handle(request, (body, ip) => this.authService.verifyResetOtp(body, ip));
  }

  resetPassword(request) {
    return this.handle(request, (body) => this.authService.resetPassword(body));
  }
}
