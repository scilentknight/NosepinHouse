"use client";
import { useCallback, useEffect, useState } from "react";

/** Seconds-remaining countdown based on an absolute deadline (survives re-renders and tab sleep). */
export function useCountdown(initialSeconds = 0) {
  const [deadline, setDeadline] = useState(() => (initialSeconds > 0 ? Date.now() + initialSeconds * 1000 : 0));
  const [remaining, setRemaining] = useState(initialSeconds);

  useEffect(() => {
    if (!deadline) return undefined;
    const tick = () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadline]);

  const restart = useCallback((seconds) => {
    setDeadline(seconds > 0 ? Date.now() + seconds * 1000 : 0);
    setRemaining(Math.max(0, seconds));
  }, []);

  return { remaining, running: remaining > 0, restart };
}

export function formatSeconds(total) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s}s`;
}
