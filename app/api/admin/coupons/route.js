import { couponController } from "@/modules/coupon";
import { audited } from "@/lib/audit";

export async function GET(request) {
  return couponController.getAdminCoupons(request);
}

async function handlePOST(request) {
  return couponController.createCoupon(request);
}

export const POST = audited(handlePOST);
