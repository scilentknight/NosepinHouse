"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowDownRight, ArrowUpRight, Banknote, CircleDollarSign, Lightbulb, Package, PackageX, RefreshCw,
  ShoppingBag, TrendingUp, Truck, Undo2, UserPlus, Users, Star, AlertTriangle, MousePointerClick,
  Boxes, FolderTree, Receipt, Wallet, CalendarDays, BarChart3, LineChart,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/Badge";
import { formatPrice } from "@/lib/format";
import { SalesChart, ChartLegend, CHART_METRICS } from "@/components/admin/dashboard/SalesChart";
import { RecommendationAnalyticsCard } from "@/components/admin/recommendation/RecommendationAnalyticsCard";

const PERIOD_OPTIONS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
  ["90d", "Last 90 days"],
  ["this_month", "This month"],
  ["last_month", "Last month"],
  ["this_year", "This year"],
  ["custom", "Custom range"],
];

const STATUS_COLORS = { PROCESSING: "bg-sky-500", SHIPPED: "bg-indigo-500", DELIVERED: "bg-emerald-500", CANCELLED: "bg-rose-500", RETURNED: "bg-amber-500" };
const TONE = {
  positive: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200",
  warning: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
  neutral: "border-gray-200 bg-white text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300",
};

const num = (v) => Number(v ?? 0).toLocaleString("en-IN");
const ago = (value) => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (mins < 60) return mins < 1 ? "just now" : `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} hr ago`;
  const days = Math.round(mins / 1440);
  return days === 1 ? "yesterday" : `${days} days ago`;
};
const todayLocal = () => new Date().toLocaleDateString("en-CA");

function Delta({ change, invert = false }) {
  if (change == null) return <span className="text-xs text-gray-400">no prior data</span>;
  const good = invert ? change <= 0 : change >= 0;
  const Icon = change >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${good ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {Math.abs(change)}%<span className="sr-only"> {change >= 0 ? "increase" : "decrease"} vs previous period</span>
    </span>
  );
}

function Kpi({ icon: Icon, label, value, delta, hint, tone = "text-[#0f2747] dark:text-sky-300" }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-soft dark:border-gray-800 dark:bg-gray-900">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</p>
        <Icon className={`h-4 w-4 ${tone}`} aria-hidden />
      </div>
      <p className="mt-2 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100 sm:text-2xl">{value}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {delta}
        {hint && <span className="text-xs text-gray-400">{hint}</span>}
      </div>
    </div>
  );
}

function Card({ title, action, children, className = "" }) {
  return (
    <section className={`rounded-xl border border-gray-200 bg-white p-4 shadow-soft dark:border-gray-800 dark:bg-gray-900 sm:p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const Empty = ({ children }) => <p className="py-8 text-center text-sm text-gray-400">{children}</p>;

function Thumb({ src, name }) {
  return (
    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-gray-100 dark:bg-gray-800">
      {src ? <Image src={src} alt="" fill sizes="40px" className="object-cover" /> : <span className="flex h-full items-center justify-center text-[11px] font-semibold text-gray-500">{name?.slice(0, 2)}</span>}
    </div>
  );
}

export default function AdminDashboardPage() {
  const [period, setPeriod] = useState("30d");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [chartMetric, setChartMetric] = useState("sales");
  const [chartType, setChartType] = useState("bar");

  const load = useCallback(async () => {
    if (period === "custom" && (!custom.from || !custom.to)) return;
    setStatus((s) => (s === "ready" ? "refreshing" : "loading"));
    setError("");
    const params = new URLSearchParams({ period });
    if (period === "custom") {
      params.set("from", custom.from);
      params.set("to", custom.to);
    }
    try {
      const res = await fetch(`/api/admin/dashboard?${params}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || "Could not load the dashboard.");
      setData(json.data);
      setUpdatedAt(new Date());
      setStatus("ready");
    } catch (e) {
      setError(e.message);
      setStatus((s) => (s === "refreshing" ? "ready" : "error"));
    }
  }, [period, custom]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Dashboard</h1>
        <p className="mt-1 text-sm text-gray-500">
          {data ? `${data.period.label} · ${data.period.from === data.period.to ? data.period.from : `${data.period.from} to ${data.period.to}`}` : "Store performance"}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-gray-500">
          Period
          <select
            value={period}
            onChange={(e) => {
              const next = e.target.value;
              if (next === "custom" && !custom.from && data) setCustom({ from: data.period.from, to: data.period.to });
              setPeriod(next);
            }}
            className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
          >
            {PERIOD_OPTIONS.map(([value, text]) => (
              <option key={value} value={value}>{text}</option>
            ))}
          </select>
        </label>
        {period === "custom" && (
          <>
            <label className="flex flex-col gap-1 text-xs text-gray-500">
              From
              <input type="date" max={todayLocal()} value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-gray-500">
              To
              <input type="date" max={todayLocal()} value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100" />
            </label>
          </>
        )}
        <button
          type="button"
          onClick={load}
          disabled={status === "loading" || status === "refreshing"}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
        >
          <RefreshCw className={`h-4 w-4 ${status === "refreshing" ? "animate-spin" : ""}`} aria-hidden />
          Refresh
        </button>
      </div>
    </div>
  );

  if (status === "loading" && !data) {
    return (
      <div className="space-y-6">
        {header}
        <div className="grid animate-pulse grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-28 rounded-xl bg-white dark:bg-gray-900" />)}
        </div>
        <div className="h-72 animate-pulse rounded-xl bg-white dark:bg-gray-900" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-6">
        {header}
        <div role="alert" className="rounded-xl border border-rose-200 bg-white p-6 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-gray-900">
          {error || "Could not load the dashboard."}{" "}
          <button type="button" onClick={load} className="font-semibold underline">Try again</button>
        </div>
      </div>
    );
  }

  const { kpis, work, catalogue, today, totals } = data;
  const todayCards = [
    { label: "Today's sales", value: formatPrice(today.sales.value), change: today.sales.change, icon: CircleDollarSign, tone: "text-[#0f2747] dark:text-sky-300" },
    { label: "Today's orders", value: num(today.orders.value), change: today.orders.change, icon: ShoppingBag, tone: "text-[#eb6834]" },
    { label: "Today's profit (est.)", value: formatPrice(today.profit.value), change: today.profit.change, icon: TrendingUp, tone: "text-emerald-600" },
    {
      label: "Today's loss",
      value: formatPrice(today.loss.value),
      change: today.loss.change,
      invert: true,
      icon: Undo2,
      tone: "text-rose-600",
      hint: `${today.loss.cancelled} cancelled · ${today.loss.returned} returned`,
    },
  ];
  const totalCards = [
    { label: "Products", value: num(totals.products), icon: Boxes, href: "/admin/products" },
    { label: "Categories", value: num(totals.categories), icon: FolderTree, href: "/admin/categories" },
    { label: "Orders", value: num(totals.orders), icon: Receipt, href: "/admin/orders" },
    { label: "Total sales", value: formatPrice(totals.sales), icon: Wallet, href: "/admin/orders" },
    { label: "Customers", value: num(totals.customers), icon: Users, href: "/admin/customers" },
  ];
  const statusTotal = data.statusBreakdown.reduce((s, r) => s + r.count, 0);
  const paymentTotal = data.payments.reduce((s, r) => s + r.revenue, 0);
  const categoryMax = Math.max(1, ...data.categories.map((c) => c.revenue));
  const queue = [
    { label: "To pack", value: work.processing, icon: Package, href: "/admin/orders?status=PROCESSING" },
    { label: "In transit", value: work.shipped, icon: Truck, href: "/admin/orders?status=SHIPPED" },
    { label: "COD to collect", value: work.codToCollect, icon: Banknote, href: "/admin/orders?paymentMethod=COD&paymentStatus=PENDING" },
    { label: "Return requests", value: work.returnRequests, icon: Undo2, href: "/admin/orders" },
    { label: "Reviews to moderate", value: work.pendingReviews, icon: Star, href: "/admin/reviews" },
    { label: "Low / out of stock", value: `${catalogue.lowStock} / ${catalogue.outOfStock}`, icon: PackageX, href: "/admin/products" },
  ];

  return (
    <div className="space-y-6">
      {header}
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}

      {data.insights.length > 0 && (
        <section aria-label="Insights" className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {data.insights.map((insight) => {
            const body = (
              <>
                {insight.tone === "warning" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
                <span>{insight.text}</span>
              </>
            );
            const cls = `flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${TONE[insight.tone]}`;
            return insight.href ? (
              <Link key={insight.text} href={insight.href} className={`${cls} hover:shadow-sm`}>{body}</Link>
            ) : (
              <div key={insight.text} className={cls}>{body}</div>
            );
          })}
        </section>
      )}

      <section aria-labelledby="today-heading">
        <h2 id="today-heading" className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-gray-500">
          <CalendarDays className="h-3.5 w-3.5" aria-hidden /> Today <span className="font-normal normal-case tracking-normal text-gray-400">vs yesterday</span>
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {todayCards.map((c) => (
            <Kpi key={c.label} icon={c.icon} tone={c.tone} label={c.label} value={c.value} delta={<Delta change={c.change} invert={c.invert} />} hint={c.hint} />
          ))}
        </div>
      </section>

      <section aria-labelledby="totals-heading">
        <h2 id="totals-heading" className="mb-2 text-xs font-semibold text-gray-500">Store at a glance <span className="font-normal normal-case tracking-normal text-gray-400">all time</span></h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {totalCards.map((c) => (
            <Link key={c.label} href={c.href} className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-soft transition-colors hover:border-[#eb6834]/50 dark:border-gray-800 dark:bg-gray-900">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0f2747]/5 text-[#0f2747] dark:bg-sky-400/10 dark:text-sky-300">
                <c.icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">{c.value}</span>
                <span className="block text-xs text-gray-500">{c.label}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <h2 className="-mb-3 text-xs font-semibold text-gray-500">Selected period <span className="font-normal normal-case tracking-normal text-gray-400">{data.period.label}</span></h2>
      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={CircleDollarSign} label="Revenue" value={formatPrice(kpis.revenue.value)} delta={<Delta change={kpis.revenue.change} />} hint={`collected ${formatPrice(kpis.collected.value)}`} />
        <Kpi icon={ShoppingBag} label="Orders" value={num(kpis.orders.value)} delta={<Delta change={kpis.orders.change} />} />
        <Kpi icon={TrendingUp} label="Average order value" value={formatPrice(kpis.averageOrderValue.value)} delta={<Delta change={kpis.averageOrderValue.change} />} />
        <Kpi
          icon={Banknote}
          tone="text-emerald-600"
          label="Gross profit (est.)"
          value={formatPrice(kpis.grossProfit.value)}
          delta={<Delta change={kpis.grossProfit.change} />}
          hint={kpis.grossProfit.margin != null ? `${kpis.grossProfit.margin}% margin · ${kpis.grossProfit.costCoverage}% of sales costed` : "no costed sales"}
        />
        <Kpi
          icon={Undo2}
          tone="text-rose-600"
          label="Lost to cancels & returns"
          value={formatPrice(kpis.lostRevenue.value)}
          delta={<Delta change={kpis.lostRevenue.change} invert />}
          hint={`${kpis.lostRevenue.cancelled} cancelled · ${kpis.lostRevenue.returned} returned`}
        />
        <Kpi icon={UserPlus} label="New customers" value={num(kpis.newCustomers.value)} delta={<Delta change={kpis.newCustomers.change} />} hint={`${num(catalogue.customers)} total`} />
        <Kpi
          icon={MousePointerClick}
          label="Visitor → buyer"
          value={kpis.conversion.value == null ? "—" : `${kpis.conversion.value}%`}
          delta={null}
          hint={kpis.conversion.visitors ? `${num(kpis.conversion.buyers)} buyers of ${num(kpis.conversion.visitors)} product viewers` : "no tracked product views"}
        />
        <Kpi icon={Users} label="Products live" value={num(catalogue.published)} delta={null} hint={`${catalogue.drafts} drafts · stock value ${formatPrice(catalogue.stockRetailValue)}`} />
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card
          className="lg:col-span-8"
          title={`${CHART_METRICS.find(([k]) => k === chartMetric)[1]} by ${data.period.bucket}`}
          action={updatedAt && <span className="text-xs text-gray-400">Updated {updatedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div role="tablist" aria-label="Chart data" className="inline-flex rounded-lg border border-gray-200 p-0.5 dark:border-gray-700">
              {CHART_METRICS.map(([key, text]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={chartMetric === key}
                  onClick={() => setChartMetric(key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${chartMetric === key ? "bg-[#0f2747] text-white dark:bg-sky-500" : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"}`}
                >
                  {text}
                </button>
              ))}
            </div>
            <div className="inline-flex rounded-lg border border-gray-200 p-0.5 dark:border-gray-700" aria-label="Chart type">
              {[["bar", "Bar chart", BarChart3], ["line", "Line chart", LineChart]].map(([key, text, Icon]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={text}
                  aria-pressed={chartType === key}
                  onClick={() => setChartType(key)}
                  className={`rounded-md p-1.5 ${chartType === key ? "bg-[#0f2747] text-white dark:bg-sky-500" : "text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800"}`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                </button>
              ))}
            </div>
          </div>
          <SalesChart data={data.chart} granularity={data.period.bucket} metric={chartMetric} type={chartType} />
          <ChartLegend metric={chartMetric} />
        </Card>

        <Card className="lg:col-span-4" title="Orders by status">
          {statusTotal === 0 ? (
            <Empty>No orders in this period.</Empty>
          ) : (
            <>
              <div className="flex h-3 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                {data.statusBreakdown.filter((s) => s.count).map((s) => (
                  <div key={s.status} className={STATUS_COLORS[s.status]} style={{ width: `${(s.count / statusTotal) * 100}%` }} title={`${s.status}: ${s.count}`} />
                ))}
              </div>
              <ul className="mt-4 space-y-2 text-sm">
                {data.statusBreakdown.map((s) => (
                  <li key={s.status} className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-gray-700 dark:text-gray-300"><span className={`h-2.5 w-2.5 rounded-full ${STATUS_COLORS[s.status]}`} />{s.status.charAt(0) + s.status.slice(1).toLowerCase()}</span>
                    <span className="tabular-nums text-gray-900 dark:text-gray-100">{s.count}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h3 className="mt-6 border-t border-gray-100 pt-4 text-xs font-semibold text-gray-500 dark:border-gray-800">Payments</h3>
          {data.payments.length === 0 ? (
            <Empty>No payments in this period.</Empty>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {data.payments.map((p) => (
                <li key={`${p.method}-${p.status}`} className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-gray-700 dark:text-gray-300">{p.method === "COD" ? "Cash on delivery" : "eSewa"} · {p.status.toLowerCase()}</span>
                  <span className="ml-auto whitespace-nowrap tabular-nums text-gray-900 dark:text-gray-100">{formatPrice(p.revenue)} <span className="text-xs text-gray-400">({Math.round((p.revenue / (paymentTotal || 1)) * 100)}%)</span></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <section aria-label="Work queue" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {queue.map((q) => (
          <Link key={q.label} href={q.href} className="rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-soft transition-colors hover:border-[#eb6834]/50 dark:border-gray-800 dark:bg-gray-900">
            <q.icon className="h-4 w-4 text-[#eb6834]" aria-hidden />
            <p className="mt-2 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">{q.value}</p>
            <p className="text-xs text-gray-500">{q.label}</p>
          </Link>
        ))}
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7" title="Top products" action={<span className="text-xs text-gray-400">by revenue</span>}>
          {data.topProducts.length === 0 ? (
            <Empty>No products sold in this period.</Empty>
          ) : (
            <ol className="space-y-3">
              {data.topProducts.map((p) => (
                <li key={p.productId ?? p.name} className="flex items-center gap-3">
                  <Thumb src={p.image} name={p.name} />
                  <div className="min-w-0 flex-1">
                    {p.productId ? (
                      <Link href={`/admin/products/${p.productId}`} className="block truncate text-sm font-medium text-gray-900 hover:underline dark:text-gray-100">{p.name}</Link>
                    ) : (
                      <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{p.name}</p>
                    )}
                    <p className="text-xs text-gray-400">{p.units} sold{p.stock != null ? ` · ${p.stock} in stock` : ""}</p>
                  </div>
                  <p className="shrink-0 whitespace-nowrap text-sm font-medium tabular-nums text-gray-900 dark:text-gray-100">{formatPrice(p.revenue)}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card className="lg:col-span-5" title="Revenue by category">
          {data.categories.length === 0 ? (
            <Empty>No category sales yet.</Empty>
          ) : (
            <ul className="space-y-3">
              {data.categories.map((c) => (
                <li key={c.name}>
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate text-gray-700 dark:text-gray-300">{c.name}</span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums text-gray-900 dark:text-gray-100">{formatPrice(c.revenue)}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800">
                    <div className="h-1.5 rounded-full bg-[#0f2747] dark:bg-sky-400" style={{ width: `${(c.revenue / categoryMax) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7" title="Recent orders" action={<Link href="/admin/orders" className="text-xs font-medium text-[#eb6834] hover:underline">View all</Link>}>
          {data.recentOrders.length === 0 ? (
            <Empty>No orders yet.</Empty>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {data.recentOrders.map((o) => (
                <li key={o.id}>
                  <Link href={`/admin/orders/${o.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{o.orderNumber}</p>
                      <p className="truncate text-xs text-gray-500">{o.fullName} · {o.itemCount} item{o.itemCount === 1 ? "" : "s"} · {ago(o.placedAt)}</p>
                    </div>
                    <StatusBadge status={o.status} />
                    <span className="w-28 shrink-0 whitespace-nowrap text-right text-sm tabular-nums text-gray-900 dark:text-gray-100">{formatPrice(o.total)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-5" title="Stock to watch" action={<Link href="/admin/products" className="text-xs font-medium text-[#eb6834] hover:underline">Products</Link>}>
          {data.lowStock.length === 0 ? (
            <Empty>Every published product is above its alert level.</Empty>
          ) : (
            <ul className="space-y-2.5">
              {data.lowStock.map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <Thumb src={p.image} name={p.name} />
                  <Link href={`/admin/products/${p.id}`} className="min-w-0 flex-1 truncate text-sm text-gray-800 hover:underline dark:text-gray-200">{p.name}</Link>
                  <span className={`text-sm font-semibold tabular-nums ${p.stock <= 0 ? "text-rose-600" : "text-amber-600"}`}>{p.stock <= 0 ? "Sold out" : `${p.stock} left`}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <RecommendationAnalyticsCard days={Math.max(1, data.period.days)} />
    </div>
  );
}
