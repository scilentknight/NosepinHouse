"use client";

import { useEffect } from "react";

const SESSION_STORAGE_KEY = "nh_rec_session_id";
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

function newSessionId() {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `guest_${random.replace(/[^A-Za-z0-9_-]/g, "")}`;
}

/**
 * Anonymous visitor id used to personalise recommendations before sign-in. Contains no personal
 * data; on sign-in the server attaches this history to the account.
 */
export function getOrCreateSessionId() {
  if (typeof window === "undefined") return null;
  try {
    let sid = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!sid || !SESSION_ID_PATTERN.test(sid)) {
      sid = newSessionId();
      window.localStorage.setItem(SESSION_STORAGE_KEY, sid);
    }
    if (!document.cookie.includes(`nh_session_id=${sid}`)) {
      document.cookie = `nh_session_id=${sid}; path=/; max-age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    }
    return sid;
  } catch {
    return null;
  }
}

function track(body) {
  const sid = getOrCreateSessionId();
  return fetch("/api/recommendations/track", {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json", ...(sid ? { "x-session-id": sid } : {}) },
    body: JSON.stringify(body),
  }).catch(() => {});
}

export function trackRecommendationClick(productId, strategy) {
  return track({ productId, eventType: "RECOMMENDATION_CLICK", metadata: { strategy } });
}

/** Records a product view after one second on the page (server de-duplicates within 10 min). */
export function ProductViewTracker({ productId }) {
  useEffect(() => {
    if (!productId) return;
    const timer = setTimeout(() => track({ productId: Number(productId), eventType: "VIEW" }), 1000);
    return () => clearTimeout(timer);
  }, [productId]);

  return null;
}
