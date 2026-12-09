"use client";

import { useCallback, useSyncExternalStore } from "react";

const PREFERENCE_EVENT = "local-preference";
// Used when localStorage is unavailable, so a change still applies for this page view.
const memory = new Map();

function subscribePreference(callback) {
  window.addEventListener("storage", callback);
  window.addEventListener(PREFERENCE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(PREFERENCE_EVENT, callback);
  };
}

function readPreference(key) {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null; // storage blocked (private mode, policies)
  }
}

/**
 * A string preference stored in localStorage and shared by every component (and tab) using the
 * same key. The server render uses `fallback`; the saved value applies right after hydration.
 */
export function useLocalPreference(key, fallback) {
  const value = useSyncExternalStore(
    subscribePreference,
    () => readPreference(key) ?? fallback,
    () => fallback,
  );
  const setValue = useCallback(
    (next) => {
      memory.set(key, next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Not persisted across visits; the in-memory copy still applies now.
      }
      window.dispatchEvent(new Event(PREFERENCE_EVENT));
    },
    [key],
  );
  return [value, setValue];
}

/** Whether a CSS media query matches; false during the server render. */
export function useMediaQuery(query) {
  return useSyncExternalStore(
    (callback) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", callback);
      return () => mql.removeEventListener("change", callback);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
