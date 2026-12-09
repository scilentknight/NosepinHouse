import { ok, handleApiError } from "@/lib/api";
import { requireAdmin } from "@/lib/session";

export default class DashboardController {
  constructor(dashboardService) {
    this.dashboardService = dashboardService;
  }

  /** GET /api/admin/dashboard?period=30d | period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD */
  async getDashboard(request) {
    try {
      await requireAdmin();
      const params = new URL(request.url).searchParams;
      const data = await this.dashboardService.getDashboard({
        period: params.get("period") ?? "30d",
        from: params.get("from"),
        to: params.get("to"),
      });
      const response = ok(data);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch (error) {
      return handleApiError(error);
    }
  }
}
