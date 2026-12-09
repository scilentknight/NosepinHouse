import { prisma } from "@/lib/prisma";
import AuditLogRepository from "./repositories/AuditLogRepository";
import AuditLogService from "./services/AuditLogService";
import AuditLogController from "./controllers/AuditLogController";

export const auditLogService = new AuditLogService(new AuditLogRepository(prisma));
export const auditLogController = new AuditLogController(auditLogService);

export { AuditLogRepository, AuditLogService, AuditLogController };
