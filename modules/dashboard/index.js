import { config } from "@/lib/config/env";
import DashboardRepository from "./repositories/DashboardRepository";
import DashboardService from "./services/DashboardService";
import DashboardController from "./controllers/DashboardController";
import CustomerDashboardRepository from "./repositories/CustomerDashboardRepository";
import CustomerDashboardService from "./services/CustomerDashboardService";
import CustomerDashboardController from "./controllers/CustomerDashboardController";

const dashboardRepository = new DashboardRepository();
const dashboardService = new DashboardService(dashboardRepository, { utcOffset: config.store.utcOffset });
const dashboardController = new DashboardController(dashboardService);

const customerDashboardService = new CustomerDashboardService(new CustomerDashboardRepository(), { utcOffset: config.store.utcOffset });
const customerDashboardController = new CustomerDashboardController(customerDashboardService);

export { dashboardService, dashboardController, customerDashboardService, customerDashboardController };
