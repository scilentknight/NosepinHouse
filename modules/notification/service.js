import { prisma } from "@/lib/prisma";
import NotificationRepository from "./repositories/NotificationRepository";
import NotificationService from "./services/NotificationService";

/**
 * Service instances without the HTTP controller. Modules that send notifications (auth, orders,
 * jobs) import from here, which avoids the cycle controller -> lib/api -> session -> auth -> here.
 */
export const notificationRepository = new NotificationRepository(prisma);
export const notificationService = new NotificationService(notificationRepository);
