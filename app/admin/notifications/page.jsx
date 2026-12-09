"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, RefreshCw } from "lucide-react";
import { NotificationItem } from "@/components/notifications/NotificationItem";
import { announceNotificationsChanged, NOTIFICATIONS_CHANGED } from "@/components/notifications/useNotifications";
import { NOTIFICATION_CATEGORIES } from "@/lib/notifications/categories";

const TABS = [{ key: "all", label: "All" }, ...Object.entries(NOTIFICATION_CATEGORIES).map(([key, c]) => ({ key, label: c.label }))];
const PAGE_SIZE = 20;

export default function AdminNotificationsPage() {
  const router = useRouter();
  const [category, setCategory] = useState("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [list, setList] = useState({ items: [], nextCursor: null, unread: 0, unreadByCategory: {}, status: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(
    async (cursor) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), category });
      if (unreadOnly) params.set("unread", "1");
      if (cursor) params.set("cursor", String(cursor));
      const res = await fetch(`/api/notifications?${params}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load notifications.");
      return (await res.json()).data;
    },
    [category, unreadOnly],
  );

  const reload = useCallback(async () => {
    try {
      const data = await fetchPage(null);
      setList({ ...data, status: "ready" });
    } catch {
      setList((l) => ({ ...l, status: "error" }));
    }
  }, [fetchPage]);

  useEffect(() => {
    let active = true;
    fetchPage(null)
      .then((data) => active && setList({ ...data, status: "ready" }))
      .catch(() => active && setList((l) => ({ ...l, status: "error" })));
    return () => {
      active = false;
    };
  }, [fetchPage]);

  // Keep counts in step when the header bell marks something read.
  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_CHANGED, reload);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, reload);
  }, [reload]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const data = await fetchPage(list.nextCursor);
      setList((l) => ({ ...data, items: [...l.items, ...data.items], status: "ready" }));
    } catch {
      setList((l) => ({ ...l, status: "error" }));
    } finally {
      setLoadingMore(false);
    }
  };

  const patch = async (body) => {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) announceNotificationsChanged();
  };

  const markAll = async () => {
    setList((l) => ({ ...l, items: unreadOnly ? [] : l.items.map((n) => ({ ...n, read: true })) }));
    await patch(category === "all" ? {} : { category });
  };

  const open = async (n) => {
    if (!n.read) {
      setList((l) => ({ ...l, items: l.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)) }));
      await patch({ ids: [n.id] });
    }
    if (n.link) router.push(n.link);
  };

  const tabUnread = (key) => (key === "all" ? list.unread : list.unreadByCategory?.[key] ?? 0);
  const currentUnread = tabUnread(category);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Notifications</h1>
          <p className="mt-1 text-sm text-gray-500">
            Orders, payments, stock alerts and new customers. The header bell checks for new ones every 15 seconds.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
          </button>
          <button
            type="button"
            onClick={markAll}
            disabled={currentUnread === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2747] px-3 py-2 text-sm font-medium text-white hover:bg-[#163763] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <CheckCheck className="h-4 w-4" aria-hidden /> Mark {category === "all" ? "all" : NOTIFICATION_CATEGORIES[category].label.toLowerCase()} read
          </button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Notification categories" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
          {TABS.map((t) => {
            const count = tabUnread(t.key);
            const active = category === t.key;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(t.key)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#0f2747] text-white dark:bg-sky-600"
                    : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700"
                }`}
              >
                {t.label}
                {count > 0 && (
                  <span className={`rounded-full px-1.5 text-[11px] font-semibold ${active ? "bg-white/20 text-white" : "bg-orange-100 text-[#eb6834] dark:bg-orange-500/15"}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-600 dark:text-slate-300">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} className="h-4 w-4 rounded border-gray-300 accent-[#eb6834]" />
          Unread only
        </label>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-soft dark:border-slate-800 dark:bg-slate-900">
        {list.status === "loading" ? (
          <p className="px-4 py-12 text-center text-sm text-gray-400">Loading notifications…</p>
        ) : list.status === "error" && list.items.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-gray-500">
            Notifications could not be loaded.{" "}
            <button type="button" onClick={reload} className="font-medium text-[#eb6834] hover:underline">Try again</button>
          </p>
        ) : list.items.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-gray-500">{unreadOnly ? "No unread notifications here." : "Nothing here yet."}</p>
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-slate-800">
            {list.items.map((n) => (
              <NotificationItem key={n.id} notification={n} onOpen={open} />
            ))}
          </div>
        )}
      </div>

      {list.nextCursor && (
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
