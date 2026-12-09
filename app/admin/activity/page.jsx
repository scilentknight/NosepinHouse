"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { timeAgo } from "@/lib/format";

const VERBS = {
  create: "Created",
  update: "Updated",
  delete: "Deleted",
  restore: "Restored",
  permanent: "Permanently deleted",
  status: "Changed status of",
  return: "Processed return for",
  duplicate: "Duplicated",
  reorder: "Reordered",
  bulk: "Bulk change on",
  test: "Sent a test for",
  password: "Changed password for",
  generate: "Generated",
};

/** Admin pages that exist for a single record, so entries can link to what changed. */
const DETAIL_PAGES = {
  product: "/admin/products",
  order: "/admin/orders",
  customer: "/admin/customers",
  category: "/admin/categories",
  brand: "/admin/brands",
  coupon: "/admin/coupons",
  material: "/admin/materials",
};

function humanize(log) {
  const parts = log.action.split(".");
  const last = parts[parts.length - 1];
  const verb = VERBS[last] ?? last.replace(/-/g, " ");
  const subject = parts.slice(0, -1).join(" › ").replace(/-/g, " ") || log.entityType;
  return `${verb} ${subject}`;
}

function details(meta) {
  if (!meta) return null;
  const bits = [];
  if (meta.status && typeof meta.status === "string") bits.push(`status → ${meta.status}`);
  if (typeof meta.isActive === "boolean") bits.push(meta.isActive ? "activated" : "deactivated");
  if (meta.action) bits.push(`action: ${meta.action}`);
  if (meta.ids?.length) bits.push(`${meta.idCount ?? meta.ids.length} item${(meta.idCount ?? meta.ids.length) === 1 ? "" : "s"}`);
  if (meta.fields?.length) bits.push(`fields: ${meta.fields.slice(0, 8).join(", ")}${meta.fields.length > 8 ? "…" : ""}`);
  return bits.join(" · ");
}

export default function ActivityLogPage() {
  const [entityType, setEntityType] = useState("");
  const [state, setState] = useState({ items: [], entityTypes: [], nextCursor: null, status: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(
    async (cursor) => {
      const params = new URLSearchParams({ limit: "30" });
      if (entityType) params.set("entityType", entityType);
      if (cursor) params.set("cursor", String(cursor));
      const res = await fetch(`/api/admin/audit-logs?${params}`, { cache: "no-store" });
      if (!res.ok) throw new Error("load failed");
      return (await res.json()).data;
    },
    [entityType],
  );

  const reload = useCallback(() => {
    fetchPage(null)
      .then((data) => setState({ ...data, status: "ready" }))
      .catch(() => setState((s) => ({ ...s, status: "error" })));
  }, [fetchPage]);

  useEffect(() => {
    let active = true;
    fetchPage(null)
      .then((data) => active && setState({ ...data, status: "ready" }))
      .catch(() => active && setState((s) => ({ ...s, status: "error" })));
    return () => {
      active = false;
    };
  }, [fetchPage]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const data = await fetchPage(state.nextCursor);
      setState((s) => ({ ...data, items: [...s.items, ...data.items], status: "ready" }));
    } catch {
      setState((s) => ({ ...s, status: "error" }));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Activity log</h1>
          <p className="mt-1 text-sm text-gray-500">
            Every change made in the admin panel: who made it, when and to what. Changed field names are recorded, not their values.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="activity-filter">Filter by type</label>
          <select
            id="activity-filter"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="">All types</option>
            {state.entityTypes.map((t) => (
              <option key={t.entityType} value={t.entityType}>
                {t.entityType.replace(/-/g, " ")} ({t.count})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
          </button>
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-soft dark:border-slate-800 dark:bg-slate-900">
        {state.status === "loading" ? (
          <p className="px-4 py-12 text-center text-sm text-gray-400">Loading activity…</p>
        ) : state.status === "error" && state.items.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-gray-500">
            The activity log could not be loaded.{" "}
            <button type="button" onClick={reload} className="font-medium text-[#eb6834] hover:underline">Try again</button>
          </p>
        ) : state.items.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-gray-500">No admin changes recorded yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-slate-800">
            {state.items.map((log) => {
              const base = DETAIL_PAGES[log.entityType];
              const info = details(log.metadata);
              return (
                <li key={log.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
                  <time
                    dateTime={new Date(log.createdAt).toISOString()}
                    title={new Date(log.createdAt).toLocaleString()}
                    className="shrink-0 text-xs text-gray-400 sm:w-24 sm:pt-0.5"
                  >
                    {timeAgo(log.createdAt)}
                  </time>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-gray-900 dark:text-gray-100">
                      <span className="font-semibold">{log.actor?.name ?? "Deleted user"}</span>{" "}
                      <span className="text-gray-600 dark:text-gray-300">{humanize(log).toLowerCase()}</span>
                      {log.entityId &&
                        (base ? (
                          <Link href={`${base}/${log.entityId}`} className="ml-1 font-medium text-[#eb6834] hover:underline">#{log.entityId}</Link>
                        ) : (
                          <span className="ml-1 text-gray-500">#{log.entityId}</span>
                        ))}
                    </p>
                    {info && <p className="mt-0.5 break-words text-xs text-gray-500">{info}</p>}
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-gray-400" title="IP address the request came from (as reported by the proxy)">
                    {log.ip ?? ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {state.nextCursor && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {loadingMore ? "Loading…" : "Load older"}
          </button>
        </div>
      )}
    </div>
  );
}
