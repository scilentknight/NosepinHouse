"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { useNotifications } from "@/components/notifications/useNotifications";
import { NotificationItem } from "@/components/notifications/NotificationItem";
import { POLL_INTERVAL_MS } from "@/lib/notifications/categories";

/** Header bell for admins: unread badge, recent notifications, mark read, link to the full history. */
export function AdminNotificationBell() {
  const router = useRouter();
  const { items, unread, loaded, markRead } = useNotifications({ intervalMs: POLL_INTERVAL_MS.admin });
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openNotification = (n) => {
    if (!n.read) markRead([n.id]);
    setOpen(false);
    if (n.link) router.push(n.link);
  };

  const badge = unread > 99 ? "99+" : String(unread);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
      >
        <Bell className="h-5 w-5" strokeWidth={1.8} aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#eb6834] px-1 text-[11px] font-semibold text-white ring-2 ring-white dark:ring-slate-900">
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-[4.5rem] z-50 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-slate-800">
            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              Notifications {unread > 0 && <span className="ml-1 text-xs font-medium text-[#eb6834]">{unread} unread</span>}
            </p>
            <button
              type="button"
              onClick={() => markRead()}
              disabled={unread === 0}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Mark all read
            </button>
          </div>

          <div className="max-h-[min(26rem,calc(100vh-12rem))] divide-y divide-gray-100 overflow-y-auto dark:divide-slate-800">
            {!loaded ? (
              <p className="px-4 py-8 text-center text-sm text-gray-400">Loading…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-gray-500">You&apos;re all caught up. New orders, payments and stock alerts will appear here.</p>
            ) : (
              items.map((n) => <NotificationItem key={n.id} notification={n} onOpen={openNotification} compact />)
            )}
          </div>

          <div className="flex items-center justify-between border-t border-gray-100 px-4 py-2.5 dark:border-slate-800">
            <span className="text-[11px] text-gray-400">Checks for updates every {POLL_INTERVAL_MS.admin / 1000}s</span>
            <Link href="/admin/notifications" onClick={() => setOpen(false)} className="text-xs font-semibold text-[#eb6834] hover:underline">
              View all
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminNotificationBell;
