import { invalidateAfter, onCatalogueChanged } from "@/lib/cache/invalidation";
import OrderRepository from "./repositories/OrderRepository";
import OrderService from "./services/OrderService";
import OrderController from "./controllers/OrderController";

const orderRepository = new OrderRepository();
const orderService = new OrderService(orderRepository);
// Status changes can restock items (cancel / return), which changes what is recommendable.
invalidateAfter(orderService, ["updateOrderStatus", "processAdminReturn", "cancelUserOrder"], onCatalogueChanged);
const orderController = new OrderController(orderService);

export { orderController };
