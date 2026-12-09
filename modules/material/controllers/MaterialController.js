import { ok, handleApiError } from "@/lib/api";
import { requireAdmin } from "@/lib/session";

export default class MaterialController {
  constructor(materialService, marketRateService) {
    this.materialService = materialService;
    this.marketRateService = marketRateService;
  }

  async getMaterials() {
    try {
      await requireAdmin();
      const materials = await this.materialService.getMaterials();
      return ok(materials);
    } catch (error) {
      return handleApiError(error);
    }
  }

  async getMaterialById(request, { params }) {
    try {
      await requireAdmin();
      const resolvedParams = await params;
      const id = resolvedParams.id;
      const material = await this.materialService.getMaterialById(id);
      return ok(material);
    } catch (error) {
      return handleApiError(error);
    }
  }

  async createMaterial(request) {
    try {
      await requireAdmin();
      const body = await request.json();
      const material = await this.materialService.createMaterial(body);
      return ok(material, "Material created successfully");
    } catch (error) {
      return handleApiError(error);
    }
  }

  async updateMaterial(request, { params }) {
    try {
      await requireAdmin();
      const resolvedParams = await params;
      const id = resolvedParams.id;
      const body = await request.json();
      const material = await this.materialService.updateMaterial(id, body);
      return ok(material, "Material updated successfully");
    } catch (error) {
      return handleApiError(error);
    }
  }

  async deleteMaterial(request, { params }) {
    try {
      await requireAdmin();
      const resolvedParams = await params;
      const id = resolvedParams.id;
      const name = await this.materialService.deleteMaterial(id);
      return ok({ id }, `Material "${name}" deleted successfully`);
    } catch (error) {
      return handleApiError(error);
    }
  }

  async getMaterialRates(request) {
    try {
      await requireAdmin();
      const { searchParams } = new URL(request.url);
      const data = await this.materialService.getMaterialRates(searchParams);
      return ok(data);
    } catch (error) {
      return handleApiError(error);
    }
  }

  async createBaseRate(request) {
    try {
      await requireAdmin();
      const body = await request.json();
      const { data, message } = await this.materialService.createBaseRate(body);
      return ok(data, message);
    } catch (error) {
      return handleApiError(error);
    }
  }

  /** GET: today's FENEGOSIDA gold/silver rates for the form. A feed failure is reported, not thrown. */
  async getMarketRates() {
    try {
      await requireAdmin();
      try {
        return ok(await this.marketRateService.suggestions());
      } catch (error) {
        console.error("[market-rates] fetch failed:", error?.message);
        return ok({ items: [], error: "Could not reach FENEGOSIDA. Enter today's rate by hand." });
      }
    } catch (error) {
      return handleApiError(error);
    }
  }

  /** POST: save today's market rates now (same rules as the daily job). */
  async applyMarketRates() {
    try {
      await requireAdmin();
      const result = await this.marketRateService.applyToday({ trigger: "admin" });
      const message = result.reason ?? (result.applied ? `Updated ${result.applied} rate${result.applied === 1 ? "" : "s"} from FENEGOSIDA.` : "No rates needed updating.");
      return ok(result, message);
    } catch (error) {
      if (!(error?.status || error?.statusCode)) {
        console.error("[market-rates] apply failed:", error?.message);
        return handleApiError(Object.assign(new Error("Could not update rates from FENEGOSIDA. Try again or enter them by hand."), { status: 502 }));
      }
      return handleApiError(error);
    }
  }
}
