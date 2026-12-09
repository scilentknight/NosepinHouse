"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
export function NavigationProgress() {
    const pathname = usePathname();
    const [loading, setLoading] = useState(false);
    const [progress, setProgress] = useState(0);
    const timerRef = useRef(null);
    const resetRef = useRef(null);
    // A new pathname means the navigation finished: jump to 100% (state adjusted during render
    // rather than in an effect, as React recommends).
    const [seenPathname, setSeenPathname] = useState(pathname);
    if (seenPathname !== pathname) {
        setSeenPathname(pathname);
        if (loading) {
            setProgress(100);
        }
    }
    useEffect(() => {
        const handleClick = (event) => {
            const target = event.target;
            const link = target.closest("a");
            if (!link)
                return;
            const href = link.getAttribute("href");
            // Ignore external / special links
            if (!href ||
                href.startsWith("#") ||
                href.startsWith("http") ||
                href.startsWith("mailto:") ||
                href.startsWith("tel:") ||
                link.target === "_blank") {
                return;
            }
            // Ignore Ctrl/Cmd/Shift/Alt clicks
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
                return;
            }
            // Ignore current page
            if (href === window.location.pathname) {
                return;
            }
            // Clear existing timers (including a pending reset from the previous navigation)
            if (timerRef.current) {
                clearInterval(timerRef.current);
            }
            if (resetRef.current) {
                clearTimeout(resetRef.current);
                resetRef.current = null;
            }
            setLoading(true);
            setProgress(5);
            // Smoothly increase progress
            timerRef.current = setInterval(() => {
                setProgress((current) => {
                    // Never go beyond 90% until navigation finishes
                    if (current >= 90) {
                        return current;
                    }
                    // Slow down as it gets closer to 90%
                    let increment;
                    if (current < 20) {
                        increment = 2;
                    }
                    else if (current < 50) {
                        increment = 1;
                    }
                    else if (current < 75) {
                        increment = 0.5;
                    }
                    else {
                        increment = 0.2;
                    }
                    return Math.min(current + increment, 90);
                });
            }, 100);
        };
        document.addEventListener("click", handleClick);
        return () => {
            document.removeEventListener("click", handleClick);
            if (timerRef.current) {
                clearInterval(timerRef.current);
            }
        };
    }, []);
    // Navigation completed: stop the creep, fade out, then reset.
    const finished = loading && progress === 100;
    useEffect(() => {
        if (!finished)
            return;
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
        const timer = setTimeout(() => {
            setLoading(false);
            resetRef.current = setTimeout(() => {
                resetRef.current = null;
                setProgress(0);
            }, 2000);
        }, 500);
        return () => clearTimeout(timer);
    }, [finished]);
    return (<div className={`fixed left-0 top-0 z-[9999] h-[3px] transition-opacity duration-300 ${loading ? "opacity-100" : "opacity-0"}`} style={{
            width: `${progress}%`,
            backgroundColor: "#ef4444",
            boxShadow: "0 0 8px rgba(239, 68, 68, 0.7)",
            transition: "width 200ms ease-out, opacity 300ms ease-in-out",
        }}/>);
}
