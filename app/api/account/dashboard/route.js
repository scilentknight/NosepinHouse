import { customerDashboardController } from "@/modules/dashboard";

export async function GET(request) {
  return customerDashboardController.getDashboard(request);
}
