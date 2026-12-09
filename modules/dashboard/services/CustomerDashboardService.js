import { resolvePeriod, bucketKeys, formatLocalDate, parseOffset, PeriodError } from "@/lib/dashboard/periods";
import AppError from "@/core/errors/AppError";

const round = (v) => Number(Number(v).toFixed(2));
const CUSTOMER_PERIODS = new Set(["this_month", "90d", "this_year", "all", "custom"]);

/** A customer's own purchase dashboard (spend, orders, pieces, history) for a chosen period. */
export default class CustomerDashboardService {
  constructor(repository, { utcOffset = "+05:45" } = {}) {
    this.repo = repository;
    this.utcOffset = utcOffset;
  }

  async resolve(userId, key, custom) {
    if (!CUSTOMER_PERIODS.has(key)) throw new AppError("Unknown period.", 400);
    try {
      if (key !== "all") return resolvePeriod(key, custom, { offset: this.utcOffset });
      // All time: from the first order (or this year when there are none), bucketed by month.
      const base = resolvePeriod("this_year", {}, { offset: this.utcOffset });
      const first = await this.repo.firstOrderAt(userId);
      if (!first || first >= base.from) return { ...base, key: "all", label: "All time", bucket: "month" };
      const off = parseOffset(this.utcOffset);
      return { ...base, key: "all", label: "All time", from: first, fromDate: formatLocalDate(first, off), bucket: "month" };
    } catch (error) {
      if (error instanceof PeriodError) throw new AppError(error.message, 400);
      throw error;
    }
  }

  async getDashboard(userId, { period: key = "this_year", from, to } = {}) {
    const id = Number(userId);
    const period = await this.resolve(id, key, { from, to });
    const [totals, series, categories, history, snapshot] = await Promise.all([
      this.repo.totals(id, period.from, period.to),
      this.repo.series(id, period.from, period.to, period.offset, period.bucket),
      this.repo.categorySpend(id, period.from, period.to),
      this.repo.history(id, period.from, period.to),
      this.repo.snapshot(id),
    ]);
    const byBucket = new Map(series.map((r) => [r.bucket, r]));
    return {
      period: { key: period.key, label: period.label, from: period.fromDate, to: period.toDate, bucket: period.bucket },
      totals: {
        spent: round(totals.spent),
        orders: totals.orders,
        pieces: totals.pieces,
        saved: round(totals.saved),
        averageOrder: totals.orders ? round(totals.spent / totals.orders) : 0,
        onTheWay: snapshot.onTheWay,
        wishlist: snapshot.wishlist,
      },
      statuses: [
        { status: "PROCESSING", count: totals.processing },
        { status: "SHIPPED", count: totals.shipped },
        { status: "DELIVERED", count: totals.delivered },
        { status: "CANCELLED", count: totals.cancelled },
        { status: "RETURNED", count: totals.returned },
      ],
      chart: bucketKeys(period).map((bucket) => ({
        bucket,
        spent: round(byBucket.get(bucket)?.spent ?? 0),
        orders: byBucket.get(bucket)?.orders ?? 0,
      })),
      categories: categories.map((c) => ({ ...c, spent: round(c.spent) })),
      history,
    };
  }
}
