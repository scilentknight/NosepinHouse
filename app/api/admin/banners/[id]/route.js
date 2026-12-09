import { bannerController } from "@/modules/banner";
import { audited } from "@/lib/audit";

export async function GET(request, context) {
  return bannerController.getBannerById(request, context);
}

async function handlePUT(request, context) {
  return bannerController.updateBanner(request, context);
}

async function handleDELETE(request, context) {
  return bannerController.deleteBanner(request, context);
}

export const PUT = audited(handlePUT);
export const DELETE = audited(handleDELETE);
