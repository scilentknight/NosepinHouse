import { settingsController } from "@/modules/settings";
import { audited } from "@/lib/audit";

async function handlePUT(request, { params }) {
  const { id: rawId } = await params;
  return settingsController.updateMunicipalityRate(request, Number(rawId));
}

async function handleDELETE(_request, { params }) {
  const { id: rawId } = await params;
  return settingsController.deleteMunicipalityRate(Number(rawId));
}

export const PUT = audited(handlePUT);
export const DELETE = audited(handleDELETE);
