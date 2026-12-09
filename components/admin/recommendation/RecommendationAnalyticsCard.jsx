"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Eye, MousePointerClick, ShoppingCart, Percent } from "lucide-react";

const STRATEGY_LABELS = {
  HYBRID: "Hybrid",
  CONTENT_BASED: "Content-based",
  COLLABORATIVE: "Collaborative",
  POPULARITY: "Popularity (cold start)",
  NEW_ARRIVALS: "New arrivals (cold start)",
};

const fmt = (n) => (n == null ? "—" : Number(n).toLocaleString());
const pct = (n) => (n == null ? "—" : `${n}%`);

function Tile({ icon: Icon, label, value, hint, tone }) {
  return (
    <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800/60">
      <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
        <Icon className={`h-3.5 w-3.5 ${tone}`} aria-hidden />
        {label}
      </div>
      <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-gray-100">{value}</p>
      <p className="text-[11px] text-gray-400">{hint}</p>
    </div>
  );
}

/**
 * Recommendation performance from real data only: impressions are products actually served
 * (RecommendationLog), clicks are RECOMMENDATION_CLICK events, conversions are later cart-adds
 * or purchases of the clicked product by the same visitor. Rates show "—" without data.
 */
export function RecommendationAnalyticsCard({ days = 30 }) {
  const [data, setData] = useState(null);
  const [state, setState] = useState("loading");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/recommendations/analytics?days=${days}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json) => {
        if (cancelled) return;
        setData(json.data);
        setState("ready");
      })
      .catch(() => !cancelled && setState("error"));
    return () => {
      cancelled = true;
    };
  }, [days]);

  if (state === "loading") {
    return (
      <div className="animate-pulse rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
        <div className="mb-4 h-5 w-48 rounded bg-gray-200 dark:bg-gray-700" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded bg-gray-100 dark:bg-gray-800" />
          ))}
        </div>
      </div>
    );
  }
  if (state === "error" || !data) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
        Recommendation analytics are unavailable right now.
      </div>
    );
  }

  const { model } = data;
  const strategyTotal = Object.values(data.strategies).reduce((a, b) => a + b, 0);

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-soft dark:border-gray-800 dark:bg-gray-900">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3 dark:border-gray-800">
        <div className="flex items-center gap-2">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Hybrid recommendation engine</h2>
            <p className="text-xs text-gray-500">Last {data.days} days · model built from {fmt(model.events)} interaction{model.events === 1 ? "" : "s"} by {fmt(model.visitors)} visitor{model.visitors === 1 ? "" : "s"}</p>
          </div>
        </div>
        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          α {model.alpha} content · β {model.beta} collaborative
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile icon={Eye} tone="text-gray-500" label="Impressions" value={fmt(data.impressions)} hint={`${fmt(data.recommendationRequests)} lists served`} />
        <Tile icon={MousePointerClick} tone="text-gray-500" label="Clicks" value={fmt(data.clicks)} hint="On recommended products" />
        <Tile icon={Percent} tone="text-gray-500" label="Click-through rate" value={pct(data.clickThroughRate)} hint="Clicks ÷ impressions" />
        <Tile icon={ShoppingCart} tone="text-gray-500" label="Conversion" value={pct(data.conversionRate)} hint={`${fmt(data.conversions)} clicked items later added to cart or bought`} />
      </div>

      {strategyTotal > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold text-gray-700 dark:text-gray-300">How lists were produced</h3>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
            {Object.entries(data.strategies).map(([key, count], i) => (
              <div
                key={key}
                title={`${STRATEGY_LABELS[key] ?? key}: ${count}`}
                className={["bg-amber-600", "bg-amber-400", "bg-emerald-500", "bg-sky-500", "bg-gray-400"][i % 5]}
                style={{ width: `${(count / strategyTotal) * 100}%` }}
              />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-500">
            {Object.entries(data.strategies).map(([key, count]) => (
              <li key={key}>
                {STRATEGY_LABELS[key] ?? key}: {Math.round((count / strategyTotal) * 100)}%
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4">
        <h3 className="mb-2 text-xs font-semibold text-gray-700 dark:text-gray-300">Most-clicked recommendations</h3>
        {data.topClicked.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-200 p-3 text-xs text-gray-500 dark:border-gray-700">
            No recommendation clicks recorded in this period yet.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-100 dark:divide-gray-800 dark:border-gray-800">
            {data.topClicked.map((item) => (
              <li key={item.productId} className="flex items-center justify-between p-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded bg-gray-100 dark:bg-gray-800">
                    {item.image && <Image src={item.image} alt="" fill sizes="32px" className="object-cover" />}
                  </div>
                  <span className="truncate font-medium text-gray-800 dark:text-gray-200">{item.name ?? `Product #${item.productId}`}</span>
                </div>
                <span className="ml-2 shrink-0 font-semibold text-primary-700">{item.clicks} clicks</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
