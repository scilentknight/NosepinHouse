import { uploadController } from "@/modules/upload";
import { audited } from "@/lib/audit";

export const runtime = "nodejs";

async function handlePOST(request) {
  return uploadController.adminUpload(request);
}

export const POST = audited(handlePOST);
