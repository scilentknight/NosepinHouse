"use client";

import { ShoppingBag, CreditCard, Package, Users, Info } from "lucide-react";
import { timeAgo } from "@/lib/format";

const CATEGORY_STYLE = {
  orders: { icon: ShoppingBag, tone: "bg-orange-50 text-[#eb6834] dark:bg-orange-500/10" },
  payments: { icon: CreditCard, tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400" },
  inventory: { icon: Package, tone: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400" },
  customers: { icon: Users, tone: "bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400" },
  system: { icon: Info, tone: "bg-slate-100 text-slate-600 dark:bg-slate-500/10 dark:text-slate-300" },
};

/** One notification row. Clicking it marks it read and, when it has a link, opens that page. */
export function NotificationItem({ notification: n, onOpen, compact = false }) {
  const { icon: Icon, tone } = CATEGORY_STYLE[n.category] ?? CATEGORY_STYLE.system;
  return (
    <button
      type="button"
      onClick={() => onOpen(n)}
      className={`flex w-full items-start gap-3 px-4 text-left transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:hover:bg-white/5 dark:focus-visible:bg-white/5 ${compact ? "py-3" : "py-4"} ${n.read ? "" : "bg-orange-50/40 dark:bg-orange-500/[0.04]"}`}
    >
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tone}`}>
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className={`text-sm ${n.read ? "font-medium text-gray-700 dark:text-gray-300" : "font-semibold text-gray-900 dark:text-gray-100"}`}>
            {n.title || "Notification"}
          </span>
          <time dateTime={new Date(n.createdAt).toISOString()} className="shrink-0 whitespace-nowrap text-xs text-gray-400">
            {timeAgo(n.createdAt)}
          </time>
        </span>
        <span className={`mt-0.5 block text-sm text-gray-500 dark:text-gray-400 ${compact ? "line-clamp-2" : ""}`}>{n.message}</span>
      </span>
      {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#eb6834]" aria-label="Unread" />}
    </button>
  );
}
