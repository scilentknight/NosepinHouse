import { reviewController } from "@/modules/review";
import { audited } from "@/lib/audit";

async function handlePATCH(request, context) {
  return reviewController.updateReviewStatus(request, context);
}

async function handleDELETE(request, context) {
  return reviewController.deleteReview(request, context);
}

export const PATCH = audited(handlePATCH);
export const DELETE = audited(handleDELETE);
