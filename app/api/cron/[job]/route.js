import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { config } from "@/lib/config/env";
import { getCurrentUser } from "@/lib/session";
import { runJob } from "@/lib/jobs/scheduler";
import { JOBS } from "@/lib/jobs/definitions";

function hasCronSecret(request) {
  const secret = config.jobs.cronSecret;
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!secret || !given || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

const json = (body, status) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Trigger a scheduled job: external cron with `Authorization: Bearer $CRON_SECRET`, or a signed-in admin. */
export async function POST(request, { params }) {
  const { job } = await params;
  if (!hasCronSecret(request)) {
    const user = await getCurrentUser();
    if (user?.role !== "ADMIN") return json({ success: false, message: "Unauthorized", data: null }, 401);
  }
  if (!JOBS[job]) return json({ success: false, message: "Unknown job", data: null }, 404);

  const result = await runJob(job);
  if (result.skipped) return json({ success: false, message: "Job is already running", data: result }, 409);
  return json({ success: result.ok, message: result.ok ? "Job completed" : "Job failed", data: result }, result.ok ? 200 : 500);
}
