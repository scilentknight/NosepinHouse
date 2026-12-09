import { prisma } from "@/lib/prisma";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs a named job at most once at a time across every server instance.
 *
 * Duplicate prevention: a lease row in JobRun (lockedUntil). Acquiring the lease is a single
 * conditional UPDATE … WHERE lockedUntil IS NULL OR lockedUntil < now, which only one
 * instance can win. A crashed run's lease simply expires.
 * Retries: up to `retries` extra attempts with exponential backoff (2s, 4s, 8s…).
 * Logging: status, duration, run/fail counts and the last error message are stored on the row
 * (never stack traces or payloads).
 */
export class JobRunner {
  constructor(db = prisma, logger = console) {
    this.db = db;
    this.logger = logger;
  }

  async acquire(name, leaseSeconds) {
    const now = new Date();
    await this.db.jobRun.upsert({ where: { name }, create: { name }, update: {} });
    const { count } = await this.db.jobRun.updateMany({
      where: { name, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      data: { lockedUntil: new Date(now.getTime() + leaseSeconds * 1000), lastStartedAt: now },
    });
    return count === 1;
  }

  async run(name, task, { leaseSeconds = 600, retries = 2 } = {}) {
    if (!(await this.acquire(name, leaseSeconds))) return { name, skipped: true, reason: "already running" };

    const started = Date.now();
    let attempt = 0;
    let lastError = null;
    try {
      while (attempt <= retries) {
        try {
          const result = await task();
          await this.finish(name, { status: "SUCCESS", started, error: null });
          this.logger.info?.(`[jobs] ${name} ok in ${Date.now() - started}ms`);
          return { name, ok: true, attempts: attempt + 1, durationMs: Date.now() - started, result };
        } catch (error) {
          lastError = error;
          attempt += 1;
          if (attempt <= retries) await sleep(2000 * 2 ** (attempt - 1));
        }
      }
      const message = String(lastError?.message ?? lastError).slice(0, 500);
      await this.finish(name, { status: "FAILED", started, error: message });
      this.logger.error?.(`[jobs] ${name} failed after ${attempt} attempts: ${message}`);
      return { name, ok: false, attempts: attempt, durationMs: Date.now() - started, error: message };
    } finally {
      await this.db.jobRun.update({ where: { name }, data: { lockedUntil: null } }).catch(() => {});
    }
  }

  async finish(name, { status, started, error }) {
    await this.db.jobRun.update({
      where: { name },
      data: {
        lastFinishedAt: new Date(),
        lastStatus: status,
        lastError: error,
        lastDurationMs: Date.now() - started,
        runCount: { increment: 1 },
        ...(status === "FAILED" ? { failCount: { increment: 1 } } : {}),
      },
    });
  }

  status() {
    return this.db.jobRun.findMany({ orderBy: { name: "asc" } });
  }
}

export const jobRunner = new JobRunner();
export default jobRunner;
