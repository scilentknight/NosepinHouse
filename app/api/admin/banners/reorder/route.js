import { bannerController } from "@/modules/banner";
import { audited } from "@/lib/audit";

async function handlePOST(request) {
  return bannerController.reorderBanners(request);
}

export const POST = audited(handlePOST);
