import { settingsController } from "@/modules/settings";
import { audited } from "@/lib/audit";

async function handlePUT(request, { params }) {
  const { id: rawId } = await params;
  return settingsController.updateTaxRate(request, Number(rawId));
}

async function handlePATCH(request, { params }) {
  const { id: rawId } = await params;
  return settingsController.toggleTaxRateActive(request, Number(rawId));
}

async function handleDELETE(_request, { params }) {
  const { id: rawId } = await params;
  return settingsController.deleteTaxRate(Number(rawId));
}

export const PUT = audited(handlePUT);
export const PATCH = audited(handlePATCH);
export const DELETE = audited(handleDELETE);
