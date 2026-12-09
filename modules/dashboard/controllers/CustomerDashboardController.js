import { ok, handleApiError } from "@/lib/api";
import { requireUser } from "@/lib/session";

export default class CustomerDashboardController {
  constructor(service) {
    this.service = service;
  }

  /** GET /api/account/dashboard?period=this_year | all | 90d | this_month | custom&from&to — the caller's own data only. */
  async getDashboard(request) {
    try {
      const user = await requireUser();
      const params = new URL(request.url).searchParams;
      const data = await this.service.getDashboard(user.id, {
        period: params.get("period") ?? "this_year",
        from: params.get("from"),
        to: params.get("to"),
      });
      const response = ok(data);
      // Personal data: never cache publicly.
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch (error) {
      return handleApiError(error);
    }
  }
}
