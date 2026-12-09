import { notificationRepository, notificationService } from "./service";
import NotificationRepository from "./repositories/NotificationRepository";
import NotificationService from "./services/NotificationService";
import NotificationController from "./controllers/NotificationController";

export const notificationController = new NotificationController(notificationService);

export { notificationRepository, notificationService };
export { NotificationRepository, NotificationService, NotificationController };
