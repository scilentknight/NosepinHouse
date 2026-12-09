import { prisma } from "@/lib/prisma";
import { config } from "@/lib/config/env";
import { notificationService } from "@/modules/notification/service";
import MaterialRepository from "./repositories/MaterialRepository";
import MaterialService from "./services/MaterialService";
import MarketRateService from "./services/MarketRateService";
import MaterialController from "./controllers/MaterialController";

export const materialRepository = new MaterialRepository(prisma);
export const materialService = new MaterialService(materialRepository);
export const marketRateService = new MarketRateService({
  repository: materialRepository,
  materialService,
  notificationService,
  utcOffset: config.store.utcOffset,
});
export const materialController = new MaterialController(materialService, marketRateService);

export { MaterialRepository, MaterialService, MaterialController, MarketRateService };
