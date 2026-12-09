import { bannerController } from "@/modules/banner";
import { audited } from "@/lib/audit";

export async function GET() {
  return bannerController.getBanners();
}

async function handlePOST(request) {
  return bannerController.createBanner(request);
}

export const POST = audited(handlePOST);
