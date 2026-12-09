import { invalidateAfter, onCatalogueChanged } from "@/lib/cache/invalidation";
import CheckoutService from "./services/CheckoutService";
import CheckoutController from "./controllers/CheckoutController";

const checkoutService = new CheckoutService();
invalidateAfter(checkoutService, ["placeCodOrder", "completeEsewaPayment"], onCatalogueChanged);
const checkoutController = new CheckoutController(checkoutService);

export { checkoutController };
