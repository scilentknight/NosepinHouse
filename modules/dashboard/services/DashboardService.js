import { resolvePeriod, bucketKeys, percentChange, PeriodError } from "@/lib/dashboard/periods";
import AppError from "@/core/errors/AppError";

const round = (v, digits = 2) => Number(Number(v).toFixed(digits));
const share = (part, whole) => (whole ? round((part / whole) * 100, 1) : null);

/**
 * Admin dashboard metrics. Every number comes from the database for the selected period; rates
 * and changes are null when there is no denominator, and estimates are labelled as such.
 */
export default class DashboardService {
  constructor(dashboardRepository, { utcOffset = "+05:45" } = {}) {
    this.repo = dashboardRepository;
    this.utcOffset = utcOffset;
  }

  resolve(periodKey, custom) {
    try {
      return resolvePeriod(periodKey || "30d", custom, { offset: this.utcOffset });
    } catch (error) {
      if (error instanceof PeriodError) throw new AppError(error.message, 400);
      throw error;
    }
  }

  async getDashboard({ period: periodKey, from, to } = {}) {
    const period = this.resolve(periodKey, { from, to });
    const prev = period.previous;

    // "Today" cards are fixed to today (vs yesterday), whatever period is selected.
    const today = this.resolve("today");
    const [cur, before, profit, prevProfit, series, topProducts, categories, payments, customers, prevCustomers, visitors, snapshot, lowStock, recentOrders,
      profitSeries, totals, todayTotals, yesterdayTotals, todayProfit, yesterdayProfit] =
      await Promise.all([
        this.repo.orderTotals(period.from, period.to),
        this.repo.orderTotals(prev.from, prev.to),
        this.repo.profit(period.from, period.to),
        this.repo.profit(prev.from, prev.to),
        this.repo.series(period.from, period.to, period.offset, period.bucket),
        this.repo.topProducts(period.from, period.to),
        this.repo.categoryRevenue(period.from, period.to),
        this.repo.paymentMix(period.from, period.to),
        this.repo.customerCounts(period.from, period.to),
        this.repo.customerCounts(prev.from, prev.to),
        this.repo.productVisitors(period.from, period.to),
        this.repo.snapshot(),
        this.repo.lowStockList(),
        this.repo.recentOrders(),
        this.repo.profitSeries(period.from, period.to, period.offset, period.bucket),
        this.repo.storeTotals(),
        this.repo.orderTotals(today.from, today.to),
        this.repo.orderTotals(today.previous.from, today.previous.to),
        this.repo.profit(today.from, today.to),
        this.repo.profit(today.previous.from, today.previous.to),
      ]);

    const aov = cur.orders ? cur.revenue / cur.orders : 0;
    const prevAov = before.orders ? before.revenue / before.orders : 0;
    const kpis = {
      revenue: { value: round(cur.revenue), previous: round(before.revenue), change: percentChange(cur.revenue, before.revenue) },
      collected: { value: round(cur.collected), previous: round(before.collected), change: percentChange(cur.collected, before.collected) },
      orders: { value: cur.orders, previous: before.orders, change: percentChange(cur.orders, before.orders) },
      averageOrderValue: { value: round(aov), previous: round(prevAov), change: percentChange(aov, prevAov) },
      newCustomers: { value: customers.newInRange, previous: prevCustomers.newInRange, change: percentChange(customers.newInRange, prevCustomers.newInRange) },
      grossProfit: {
        value: round(profit.grossProfit),
        previous: round(prevProfit.grossProfit),
        change: percentChange(profit.grossProfit, prevProfit.grossProfit),
        // Share of item revenue whose cost price is known; profit covers only that share.
        costCoverage: share(profit.costedRevenue, profit.itemRevenue),
        margin: share(profit.grossProfit, profit.costedRevenue),
        estimated: true,
      },
      lostRevenue: {
        value: round(cur.lostValue),
        previous: round(before.lostValue),
        change: percentChange(cur.lostValue, before.lostValue),
        cancelled: cur.cancelled,
        returned: cur.returned,
      },
      // Only reported when product views were tracked in the period.
      conversion: { value: visitors ? share(cur.buyers, visitors) : null, buyers: cur.buyers, visitors },
    };

    const byBucket = new Map(series.map((r) => [r.bucket, r]));
    const profitByBucket = new Map(profitSeries.map((r) => [r.bucket, r.profit]));
    const chart = bucketKeys(period).map((key) => ({
      bucket: key,
      revenue: round(byBucket.get(key)?.revenue ?? 0),
      orders: byBucket.get(key)?.orders ?? 0,
      lostOrders: byBucket.get(key)?.lostOrders ?? 0,
      // Loss = value of orders cancelled or returned in the bucket.
      loss: round(byBucket.get(key)?.lostValue ?? 0),
      profit: round(profitByBucket.get(key) ?? 0),
    }));

    const statusBreakdown = [
      { status: "PROCESSING", count: cur.processing },
      { status: "SHIPPED", count: cur.shipped },
      { status: "DELIVERED", count: cur.delivered },
      { status: "CANCELLED", count: cur.cancelled },
      { status: "RETURNED", count: cur.returned },
    ];

    const data = {
      period: { key: period.key, label: period.label, from: period.fromDate, to: period.toDate, days: period.days, bucket: period.bucket },
      kpis,
      chart,
      statusBreakdown,
      topProducts,
      categories,
      payments,
      catalogue: { ...snapshot.catalogue, customers: customers.total },
      totals: { ...totals, sales: round(totals.sales), customers: customers.total },
      today: {
        sales: { value: round(todayTotals.revenue), change: percentChange(todayTotals.revenue, yesterdayTotals.revenue) },
        orders: { value: todayTotals.orders, change: percentChange(todayTotals.orders, yesterdayTotals.orders) },
        profit: { value: round(todayProfit.grossProfit), change: percentChange(todayProfit.grossProfit, yesterdayProfit.grossProfit) },
        loss: {
          value: round(todayTotals.lostValue),
          change: percentChange(todayTotals.lostValue, yesterdayTotals.lostValue),
          cancelled: todayTotals.cancelled,
          returned: todayTotals.returned,
        },
      },
      work: snapshot.work,
      lowStock,
      recentOrders: recentOrders.map((o) => ({ ...o, total: Number(o.total), itemCount: o._count.items, _count: undefined })),
    };
    data.insights = this.insights(data, cur);
    return data;
  }

  /** Plain-language observations, each derived from numbers shown elsewhere on the page. */
  insights({ kpis, chart, topProducts, categories, catalogue, work, period }, cur) {
    const out = [];
    const { revenue, averageOrderValue, grossProfit } = kpis;
    if (revenue.change != null && Math.abs(revenue.change) >= 5) {
      out.push({
        tone: revenue.change > 0 ? "positive" : "warning",
        text: `Revenue is ${revenue.change > 0 ? "up" : "down"} ${Math.abs(revenue.change)}% on the previous ${period.days} day${period.days === 1 ? "" : "s"}.`,
      });
    } else if (revenue.value === 0) {
      out.push({ tone: "neutral", text: `No completed or in-progress orders in ${period.label.toLowerCase()}.` });
    }
    if (averageOrderValue.change != null && Math.abs(averageOrderValue.change) >= 10) {
      out.push({ tone: averageOrderValue.change > 0 ? "positive" : "neutral", text: `Average order value moved ${averageOrderValue.change > 0 ? "up" : "down"} ${Math.abs(averageOrderValue.change)}%.` });
    }
    const best = chart.reduce((a, b) => (b.revenue > (a?.revenue ?? 0) ? b : a), null);
    if (best && best.revenue > 0 && chart.length > 1) {
      out.push({ tone: "neutral", text: `Best ${period.bucket === "month" ? "month" : "day"} was ${best.bucket} with ${best.orders} order${best.orders === 1 ? "" : "s"}.` });
    }
    const totalCategory = categories.reduce((s, c) => s + c.revenue, 0);
    if (categories.length > 1 && totalCategory > 0) {
      out.push({ tone: "neutral", text: `${categories[0].name} brought in ${share(categories[0].revenue, totalCategory)}% of item revenue.` });
    }
    const atRisk = topProducts.filter((p) => p.stock != null && p.stock <= 2);
    if (atRisk.length) {
      out.push({ tone: "warning", text: `${atRisk.map((p) => p.name).slice(0, 2).join(" and ")} ${atRisk.length === 1 ? "is a top seller" : "are top sellers"} with ${atRisk.length === 1 ? `${atRisk[0].stock} left` : "2 or fewer left"}. Restock soon.`, href: "/admin/products" });
    }
    const placed = cur.orders + cur.cancelled + cur.returned;
    const lossRate = share(cur.cancelled + cur.returned, placed);
    if (placed >= 5 && lossRate >= 10) {
      out.push({ tone: "warning", text: `${lossRate}% of orders were cancelled or returned (${cur.cancelled + cur.returned} of ${placed}).`, href: "/admin/orders" });
    }
    if (grossProfit.costCoverage != null && grossProfit.costCoverage < 80) {
      out.push({ tone: "neutral", text: `Profit covers ${grossProfit.costCoverage}% of revenue. Add cost prices to more products for a fuller picture.`, href: "/admin/products" });
    }
    if (catalogue.outOfStock > 0) {
      out.push({ tone: "warning", text: `${catalogue.outOfStock} published product${catalogue.outOfStock === 1 ? " is" : "s are"} out of stock and hidden from recommendations.`, href: "/admin/products" });
    }
    if (work.codToCollect > 0) {
      out.push({ tone: "neutral", text: `${work.codToCollect} cash-on-delivery order${work.codToCollect === 1 ? "" : "s"} still to collect payment for.`, href: "/admin/orders" });
    }
    return out.slice(0, 6);
  }
}
