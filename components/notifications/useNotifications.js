"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Fired after any page changes read state, so every bell refreshes at once instead of on its next poll. */
export const NOTIFICATIONS_CHANGED = "notifications:changed";

export function announceNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}

const RECENT_LIMIT = 15;

function mergeNewest(existing, incoming) {
  const seen = new Set(incoming.map((n) => n.id));
  return [...incoming, ...existing.filter((n) => !seen.has(n.id))].slice(0, RECENT_LIMIT);
}

/**
 * Recent notifications plus unread counts for the signed-in user, kept fresh by polling
 * (`intervalMs`). Polling pauses while the tab is hidden, catches up when it becomes visible,
 * and stops for good on 401/403 so a signed-out page never hammers the API.
 */
export function useNotifications({ enabled = true, intervalMs = 60000 } = {}) {
  const [state, setState] = useState({ items: [], unread: 0, unreadByCategory: {}, loaded: false });
  const latestId = useRef(0);
  const stopped = useRef(false);

  const request = useCallback(async (url, init) => {
    if (stopped.current) return null;
    try {
      const res = await fetch(url, { cache: "no-store", ...init });
      if (res.status === 401 || res.status === 403) {
        stopped.current = true;
        return null;
      }
      if (!res.ok) return null;
      return (await res.json()).data ?? null;
    } catch {
      return null; // offline or aborted: try again on the next tick
    }
  }, []);

  const applyFull = useCallback((data) => {
    if (!data) return;
    latestId.current = data.latestId;
    setState({ items: data.items, unread: data.unread, unreadByCategory: data.unreadByCategory, loaded: true });
  }, []);

  const load = useCallback(
    () => request(`/api/notifications?limit=${RECENT_LIMIT}`).then(applyFull),
    [request, applyFull],
  );

  const poll = useCallback(async () => {
    const data = await request(`/api/notifications/poll?after=${latestId.current}`);
    if (!data) return;
    latestId.current = Math.max(latestId.current, data.latestId);
    setState((s) => ({
      ...s,
      items: data.items.length ? mergeNewest(s.items, data.items) : s.items,
      unread: data.unread,
      unreadByCategory: data.unreadByCategory,
      loaded: true,
    }));
  }, [request]);

  useEffect(() => {
    if (!enabled) return undefined;
    stopped.current = false;
    request(`/api/notifications?limit=${RECENT_LIMIT}`).then(applyFull);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") poll();
    }, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(NOTIFICATIONS_CHANGED, load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(NOTIFICATIONS_CHANGED, load);
    };
  }, [enabled, intervalMs, request, applyFull, load, poll]);

  /** ids: mark those; omitted: mark everything. Optimistic, then reconciled with the server. */
  const markRead = useCallback(
    async (ids) => {
      const only = ids ? new Set(ids) : null;
      setState((s) => {
        const items = s.items.map((n) => (!n.read && (!only || only.has(n.id)) ? { ...n, read: true } : n));
        const cleared = only ? s.items.filter((n) => !n.read && only.has(n.id)).length : s.unread;
        return { ...s, items, unread: Math.max(0, s.unread - cleared) };
      });
      const data = await request("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ids ? { ids } : {}),
      });
      if (data) setState((s) => ({ ...s, unread: data.unread, unreadByCategory: data.unreadByCategory }));
    },
    [request],
  );

  return { ...state, markRead, refresh: load };
}
