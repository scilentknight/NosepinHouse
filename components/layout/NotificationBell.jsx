"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Bell } from "lucide-react";
import { useNotifications } from "@/components/notifications/useNotifications";
import { NotificationItem } from "@/components/notifications/NotificationItem";
import { POLL_INTERVAL_MS } from "@/lib/notifications/categories";

/** Storefront bell for signed-in customers. Renders nothing (and never polls) when signed out. */
export function NotificationBell() {
  const { status } = useSession();
  if (status !== "authenticated") return null;
  return <CustomerNotificationBell />;
}

function CustomerNotificationBell() {
  const router = useRouter();
  const { items, unread, loaded, markRead } = useNotifications({ intervalMs: POLL_INTERVAL_MS.customer });
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false);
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

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        className="relative rounded-full p-2 text-gray-600 hover:bg-gray-100"
      >
        <Bell className="h-5 w-5" strokeWidth={1.75} aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-secondary-500 px-0.5 text-[11px] font-semibold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-4 top-20 z-50 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl animate-fade-in sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-80">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <p className="text-sm font-semibold text-gray-900">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={() => markRead()} className="text-xs font-medium text-gray-500 hover:text-gray-800">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 divide-y divide-gray-50 overflow-y-auto">
            {!loaded ? (
              <p className="px-4 py-6 text-center text-sm text-gray-400">Loading…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-gray-500">No notifications yet</p>
            ) : (
              items.map((n) => <NotificationItem key={n.id} notification={n} onOpen={openNotification} compact />)
            )}
          </div>
        </div>
      )}
    </div>
  );
}
