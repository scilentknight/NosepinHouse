/**
 * Runs once per server instance before requests are handled (Next.js instrumentation hook).
 * Only the Node.js runtime validates configuration and starts the job scheduler; the Edge
 * runtime (proxy.js) has neither Prisma nor timers.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { assertEnv } = await import("./lib/config/env.js");
  assertEnv();
  const { startScheduler } = await import("./lib/jobs/scheduler.js");
  startScheduler();
}
