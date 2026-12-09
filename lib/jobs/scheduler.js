import { config } from "@/lib/config/env";
import { jobRunner } from "./JobRunner";
import { JOBS } from "./definitions";

const STARTED = Symbol.for("nosepinhouse.scheduler");

export function runJob(name) {
  const job = JOBS[name];
  if (!job) return null;
  return jobRunner.run(name, job.run, { leaseSeconds: job.leaseSeconds ?? 600, retries: job.retries ?? 2 });
}

/**
 * In-process scheduler for long-running Node deployments (`next start`, Docker, VPS).
 * Each job first runs shortly after boot (staggered), then every intervalSeconds.
 * Serverless deployments should set JOBS_ENABLED=false and call /api/cron/<job> instead.
 * The JobRun lease keeps multiple instances from running the same job concurrently.
 */
export function startScheduler() {
  if (!config.jobs.enabled || globalThis[STARTED]) return false;
  globalThis[STARTED] = true;
  Object.entries(JOBS).forEach(([name, job], index) => {
    const tick = () => runJob(name).catch((error) => console.error(`[jobs] ${name}:`, error?.message));
    const first = setTimeout(tick, 15000 + index * 5000);
    const every = setInterval(tick, job.intervalSeconds * 1000);
    first.unref?.();
    every.unref?.();
  });
  console.info(`[jobs] scheduler started (${Object.keys(JOBS).length} jobs)`);
  return true;
}
