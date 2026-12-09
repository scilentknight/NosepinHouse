"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ResponsiveContainer, ComposedChart, Bar, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { BarChart3, Gem, Heart, LineChart, PiggyBank, ReceiptText, Truck, Wallet } from "lucide-react";
import { StatusBadge } from "@/components/ui/Badge";
import { formatPrice } from "@/lib/format";

const PERIODS = [
  ["this_month", "This month"],
  ["90d", "Last 3 months"],
  ["this_year", "This year"],
  ["all", "All time"],
  ["custom", "Custom range"],
];
const STATUS_DOT = { PROCESSING: "bg-sky-500", SHIPPED: "bg-indigo-500", DELIVERED: "bg-emerald-500", CANCELLED: "bg-rose-500", RETURNED: "bg-amber-500" };
const MAROON = "#5b1a23";
const GOLD = "#b08a3e";

const todayLocal = () => new Date().toLocaleDateString("en-CA");
const compact = (v) => (v >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : String(v));
function bucketLabel(bucket, granularity) {
  const [y, m, d] = bucket.split("-").map(Number);
  return granularity === "month"
    ? new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })
    : new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function Stat({ icon: Icon, label, value, hint, href }) {
  const body = (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-500">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-lg font-semibold tabular-nums text-[#2a1a17]">{value}</span>
        <span className="block text-xs text-[#6b5a55]">{label}{hint ? ` · ${hint}` : ""}</span>
      </span>
    </>
  );
  const cls = "flex items-center gap-3 rounded-xl border border-[#eadfd0] bg-white p-3.5";
  return href ? <Link href={href} className={`${cls} hover:border-secondary-400`}>{body}</Link> : <div className={cls}>{body}</div>;
}

function SpendTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-[#eadfd0] bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-[#2a1a17]">{label}</p>
      <p className="mt-1 text-[#4f403b]">Spent {formatPrice(row.spent)}</p>
      <p className="text-[#4f403b]">{row.orders} order{row.orders === 1 ? "" : "s"}</p>
    </div>
  );
}

/** The customer's own purchase dashboard with a period filter (fetched per visitor, never cached publicly). */
export function CustomerDashboard() {
  const [period, setPeriod] = useState("this_year");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [chartType, setChartType] = useState("bar");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (period === "custom" && (!custom.from || !custom.to)) return;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ period });
    if (period === "custom") {
      params.set("from", custom.from);
      params.set("to", custom.to);
    }
    try {
      const res = await fetch(`/api/account/dashboard?${params}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || "Could not load your purchases.");
      setData(json.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [period, custom]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const rows = data?.chart.map((r) => ({ ...r, label: bucketLabel(r.bucket, data.period.bucket) })) ?? [];
  const hasSpend = rows.some((r) => r.orders > 0);
  const statusTotal = data?.statuses.reduce((s, r) => s + r.count, 0) ?? 0;
  const categoryMax = Math.max(1, ...(data?.categories.map((c) => c.spent) ?? [0]));

  return (
    <section aria-labelledby="purchases-heading" className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-secondary-600">Your purchases</p>
          <h2 id="purchases-heading" className="mt-1 font-serif text-3xl font-semibold text-primary-500">My dashboard</h2>
          {data && <p className="text-sm text-[#6b5a55]">{data.period.label} · {data.period.from} to {data.period.to}</p>}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-[#6b5a55]">
            Show
            <select
              value={period}
              onChange={(e) => {
                const next = e.target.value;
                if (next === "custom" && !custom.from && data) setCustom({ from: data.period.from, to: data.period.to });
                setPeriod(next);
              }}
              className="h-9 rounded-lg border border-[#eadfd0] bg-white px-3 text-sm text-[#2a1a17]"
            >
              {PERIODS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </label>
          {period === "custom" && (
            <>
              <label className="flex flex-col gap-1 text-xs text-[#6b5a55]">
                From
                <input type="date" max={todayLocal()} value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="h-9 rounded-lg border border-[#eadfd0] bg-white px-2 text-sm" />
              </label>
              <label className="flex flex-col gap-1 text-xs text-[#6b5a55]">
                To
                <input type="date" max={todayLocal()} value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="h-9 rounded-lg border border-[#eadfd0] bg-white px-2 text-sm" />
              </label>
            </>
          )}
        </div>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-red-600">{error} <button type="button" onClick={load} className="font-semibold underline">Try again</button></p>}

      {!data && loading && (
        <div className="mt-5 grid animate-pulse grid-cols-2 gap-3 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-16 rounded-xl bg-white" />)}
        </div>
      )}

      {data && (
        <div className={`mt-5 space-y-5 transition-opacity ${loading ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat icon={Wallet} label="Total spent" value={formatPrice(data.totals.spent)} hint={data.totals.orders ? `avg ${formatPrice(data.totals.averageOrder)}` : null} />
            <Stat icon={ReceiptText} label="Orders" value={data.totals.orders} href="/account/orders" />
            <Stat icon={Gem} label="Pieces bought" value={data.totals.pieces} />
            <Stat icon={PiggyBank} label="Saved with coupons" value={formatPrice(data.totals.saved)} />
            <Stat icon={Truck} label="On the way now" value={data.totals.onTheWay} href="/account/orders" />
            <Stat icon={Heart} label="In your wishlist" value={data.totals.wishlist} href="/wishlist" />
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <div className="rounded-xl border border-[#eadfd0] bg-white p-4 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#2a1a17]">Spending by {data.period.bucket}</h3>
                <div className="inline-flex rounded-lg border border-[#eadfd0] p-0.5">
                  {[["bar", "Bar chart", BarChart3], ["line", "Line chart", LineChart]].map(([key, text, Icon]) => (
                    <button key={key} type="button" aria-label={text} aria-pressed={chartType === key} onClick={() => setChartType(key)} className={`rounded-md p-1.5 ${chartType === key ? "bg-primary-500 text-white" : "text-[#6b5a55] hover:bg-[#fbf6ee]"}`}>
                      <Icon className="h-4 w-4" aria-hidden />
                    </button>
                  ))}
                </div>
              </div>
              {hasSpend ? (
                <div className="h-60 w-full" role="img" aria-label="Your spending over the selected period">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#9ca3af" strokeOpacity={0.25} vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6b5a55" }} tickLine={false} axisLine={false} minTickGap={16} />
                      <YAxis yAxisId="s" tick={{ fontSize: 11, fill: "#6b5a55" }} tickLine={false} axisLine={false} tickFormatter={compact} width={44} />
                      <YAxis yAxisId="o" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: "#6b5a55" }} tickLine={false} axisLine={false} width={24} />
                      <Tooltip content={<SpendTooltip />} cursor={{ fill: "rgba(91,26,35,0.05)" }} />
                      {chartType === "bar"
                        ? <Bar yAxisId="s" dataKey="spent" name="Spent" fill={MAROON} radius={[3, 3, 0, 0]} maxBarSize={26} />
                        : <Area yAxisId="s" type="monotone" dataKey="spent" name="Spent" stroke={MAROON} strokeWidth={2} fill={MAROON} fillOpacity={0.1} />}
                      <Line yAxisId="o" type="monotone" dataKey="orders" name="Orders" stroke={GOLD} strokeWidth={2} dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="flex h-60 items-center justify-center text-sm text-[#6b5a55]">No purchases in this period.</p>
              )}
              <div className="mt-2 flex gap-4 text-xs text-[#6b5a55]">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm bg-primary-500" />Spent</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm bg-secondary-500" />Orders</span>
              </div>
            </div>

            <div className="space-y-5">
              <div className="rounded-xl border border-[#eadfd0] bg-white p-4">
                <h3 className="text-sm font-semibold text-[#2a1a17]">What you buy</h3>
                {data.categories.length === 0 ? (
                  <p className="py-4 text-sm text-[#6b5a55]">Nothing yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {data.categories.map((c) => (
                      <li key={c.name}>
                        <div className="flex justify-between gap-2 text-sm">
                          <span className="truncate text-[#4f403b]">{c.name} <span className="text-xs text-[#6b5a55]">({c.pieces})</span></span>
                          <span className="shrink-0 tabular-nums text-[#2a1a17]">{formatPrice(c.spent)}</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-[#f3e6d3]">
                          <div className="h-1.5 rounded-full bg-secondary-500" style={{ width: `${(c.spent / categoryMax) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-[#eadfd0] bg-white p-4">
                <h3 className="text-sm font-semibold text-[#2a1a17]">Order status</h3>
                {statusTotal === 0 ? (
                  <p className="py-4 text-sm text-[#6b5a55]">No orders in this period.</p>
                ) : (
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {data.statuses.filter((s) => s.count).map((s) => (
                      <li key={s.status} className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 text-[#4f403b]"><span className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT[s.status]}`} />{s.status.charAt(0) + s.status.slice(1).toLowerCase()}</span>
                        <span className="tabular-nums text-[#2a1a17]">{s.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#eadfd0] bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#2a1a17]">Purchase history</h3>
              <Link href="/account/orders" className="text-xs font-semibold text-primary-500 hover:underline">All orders</Link>
            </div>
            {data.history.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#6b5a55]">
                No orders in this period. <Link href="/jewellery" className="font-medium text-primary-500 underline">Start shopping</Link>
              </p>
            ) : (
              <ul className="divide-y divide-[#eadfd0]">
                {data.history.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="flex -space-x-3">
                      {o.items.slice(0, 3).map((i) => (
                        <span key={i.id} className="relative h-11 w-11 overflow-hidden rounded-full border-2 border-white bg-[#f3e6d3]">
                          {i.image && <Image src={i.image} alt="" fill sizes="44px" className="object-cover" />}
                        </span>
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#2a1a17]">{o.items.map((i) => i.name).join(", ")}</p>
                      <p className="text-xs text-[#6b5a55]">
                        {o.orderNumber} · {new Date(o.placedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · {o.paymentMethod === "COD" ? "Cash on delivery" : "eSewa"}
                      </p>
                    </div>
                    <StatusBadge status={o.status} />
                    <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums text-primary-500">{formatPrice(o.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default CustomerDashboard;
