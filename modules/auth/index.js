import { prisma } from "@/lib/prisma";
import { passwordHasher } from "@/lib/security/PasswordHasher";
import { rateLimiter } from "@/lib/security/RateLimiter";
import { notificationService } from "@/modules/notification/service";
import AuthRepository from "./repositories/AuthRepository";
import OtpService from "./services/OtpService";
import AuthService from "./services/AuthService";
import AuthController from "./controllers/AuthController";

export const authRepository = new AuthRepository(prisma);
export const otpService = new OtpService(prisma);
export const authService = new AuthService({
  authRepository,
  otpService,
  passwordHasher,
  rateLimiter,
  notificationService,
});
export const authController = new AuthController(authService);

export { AuthRepository, AuthService, AuthController, OtpService };
