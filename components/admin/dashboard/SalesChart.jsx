"use client";

import { ResponsiveContainer, ComposedChart, Area, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from "recharts";
import { formatPrice } from "@/lib/format";

// Revenue colour follows the theme via currentColor (navy in light mode, sky in dark mode).
const REVENUE = "currentColor";
const ORANGE = "#eb6834";
const PROFIT = "#059669";
const LOSS = "#e11d48";

/** Chart views offered by the dashboard. */
export const CHART_METRICS = [
  ["sales", "Sales & orders"],
  ["orders", "Orders"],
  ["profit", "Profit & loss"],
];

function label(bucket, granularity) {
  if (granularity === "month") {
    const [y, m] = bucket.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
  }
  const [y, m, d] = bucket.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

const compact = (v) => {
  const a = Math.abs(v);
  const s = a >= 1e7 ? `${(a / 1e7).toFixed(1)}Cr` : a >= 1e5 ? `${(a / 1e5).toFixed(1)}L` : a >= 1e3 ? `${Math.round(a / 1e3)}k` : String(a);
  return v < 0 ? `-${s}` : s;
};

function ChartTooltip({ active, payload, label: bucketLabel }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-gray-700 dark:bg-gray-900">
      <p className="font-semibold text-gray-900 dark:text-gray-100">{bucketLabel}</p>
      <p className="mt-1 text-gray-600 dark:text-gray-300">Sales {formatPrice(row.revenue)}</p>
      <p className="text-gray-600 dark:text-gray-300">
        {row.orders} order{row.orders === 1 ? "" : "s"}
        {row.lostOrders ? ` · ${row.lostOrders} cancelled/returned` : ""}
      </p>
      <p className="text-emerald-700 dark:text-emerald-400">Profit (est.) {formatPrice(row.profit)}</p>
      <p className="text-rose-700 dark:text-rose-400">Loss {formatPrice(row.loss)}</p>
    </div>
  );
}

/**
 * Period chart. metric: "sales" (revenue + order bars), "orders" (order count, kept vs lost),
 * or "profit" (estimated gross profit vs value lost to cancels/returns). type: "bar" | "line".
 */
export function SalesChart({ data, granularity, metric = "sales", type = "bar" }) {
  const rows = data.map((d) => ({ ...d, label: label(d.bucket, granularity), lossNeg: -(d.loss ?? 0) }));
  const hasData = rows.some((r) => r.revenue > 0 || r.orders > 0 || r.lostOrders > 0);
  if (!hasData) {
    return <div className="flex h-64 items-center justify-center text-sm text-gray-400">No orders in this period.</div>;
  }
  const line = type === "line";
  // Recharts needs its own elements as direct children, so this returns an element (not a component).
  const series = ({ dataKey, name, fill, stackId }) => (line
    ? <Line key={dataKey} type="monotone" dataKey={dataKey} name={name} stroke={fill} strokeWidth={2} dot={rows.length <= 31 ? { r: 2 } : false} activeDot={{ r: 4 }} />
    : <Bar key={dataKey} dataKey={dataKey} name={name} fill={fill} stackId={stackId} radius={stackId ? 0 : [3, 3, 0, 0]} maxBarSize={22} />);
  const axis = { tick: { fontSize: 11, fill: "#9ca3af" }, tickLine: false, axisLine: false };

  return (
    <div className="h-64 w-full text-[#0f2747] sm:h-72 dark:text-sky-400" role="img" aria-label={`${metric === "profit" ? "Profit and loss" : metric === "orders" ? "Orders" : "Sales and orders"} over the selected period`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#9ca3af" strokeOpacity={0.25} vertical={false} />
          <XAxis dataKey="label" {...axis} minTickGap={16} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(15,39,71,0.05)" }} />

          {metric === "sales" && (
            <>
              <YAxis yAxisId="rev" {...axis} tickFormatter={compact} width={48} />
              <YAxis yAxisId="ord" orientation="right" allowDecimals={false} {...axis} width={28} />
              {line ? (
                <>
                  <Area yAxisId="rev" type="monotone" dataKey="revenue" name="Sales" stroke={REVENUE} strokeWidth={2} fill={REVENUE} fillOpacity={0.12} />
                  <Line yAxisId="ord" type="monotone" dataKey="orders" name="Orders" stroke={ORANGE} strokeWidth={2} dot={false} />
                </>
              ) : (
                <>
                  <Bar yAxisId="rev" dataKey="revenue" name="Sales" fill={REVENUE} radius={[3, 3, 0, 0]} maxBarSize={22} />
                  <Line yAxisId="ord" type="monotone" dataKey="orders" name="Orders" stroke={ORANGE} strokeWidth={2} dot={false} />
                </>
              )}
            </>
          )}

          {metric === "orders" && (
            <>
              <YAxis allowDecimals={false} {...axis} width={32} />
              {series({ dataKey: "orders", name: "Kept orders", fill: ORANGE, stackId: line ? undefined : "o" })}
              {series({ dataKey: "lostOrders", name: "Cancelled / returned", fill: LOSS, stackId: line ? undefined : "o" })}
            </>
          )}

          {metric === "profit" && (
            <>
              <YAxis {...axis} tickFormatter={compact} width={52} />
              <ReferenceLine y={0} stroke="#9ca3af" />
              {series({ dataKey: "profit", name: "Profit (est.)", fill: PROFIT })}
              {series({ dataKey: "lossNeg", name: "Loss", fill: LOSS })}
            </>
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Colour key matching the series drawn for a metric. */
export function ChartLegend({ metric }) {
  const items = metric === "profit"
    ? [["bg-emerald-600", "Profit (est.)"], ["bg-rose-600", "Loss (cancelled & returned)"]]
    : metric === "orders"
      ? [["bg-[#eb6834]", "Kept orders"], ["bg-rose-600", "Cancelled / returned"]]
      : [["bg-[#0f2747] dark:bg-sky-400", "Sales"], ["bg-[#eb6834]", "Orders"]];
  return (
    <div className="mt-2 flex flex-wrap gap-4 text-xs text-gray-500">
      {items.map(([cls, text]) => (
        <span key={text} className="inline-flex items-center gap-1.5"><span className={`h-2 w-3 rounded-sm ${cls}`} />{text}</span>
      ))}
    </div>
  );
}

export default SalesChart;
