import { couponController } from "@/modules/coupon";
import { audited } from "@/lib/audit";

export async function GET(request, context) {
  return couponController.getAdminCouponById(request, context);
}

async function handlePUT(request, context) {
  return couponController.updateCoupon(request, context);
}

async function handlePATCH(request, context) {
  return couponController.toggleCouponActive(request, context);
}

async function handleDELETE(request, context) {
  return couponController.deleteCoupon(request, context);
}

export const PUT = audited(handlePUT);
export const PATCH = audited(handlePATCH);
export const DELETE = audited(handleDELETE);
