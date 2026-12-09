"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";

/**
 * Sort dropdown for narrow screens, styled like the header's category menu (the browser's
 * native <select> list can't be styled). Each option carries the full listing URL for that
 * sort, built on the server, so choosing one simply navigates there.
 */
export function SortSelect({ options, value }) {
    const router = useRouter();
    const listId = useId();
    const rootRef = useRef(null);
    const buttonRef = useRef(null);
    const optionRefs = useRef([]);
    const [open, setOpen] = useState(false);
    const selectedIndex = Math.max(0, options.findIndex((o) => o.key === value));
    const selected = options[selectedIndex];

    // Close on a tap or click outside, and on Escape.
    useEffect(() => {
        if (!open) return;
        function onPointerDown(event) {
            if (!rootRef.current?.contains(event.target)) setOpen(false);
        }
        function onKeyDown(event) {
            if (event.key === "Escape") {
                setOpen(false);
                buttonRef.current?.focus();
            }
        }
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        // Put keyboard focus on the current choice when the list opens.
        optionRefs.current[selectedIndex]?.focus();
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open, selectedIndex]);

    function choose(option) {
        setOpen(false);
        buttonRef.current?.focus();
        if (option.key !== value) router.push(option.href);
    }

    function onListKeyDown(event) {
        const current = optionRefs.current.indexOf(document.activeElement);
        let next = null;
        if (event.key === "ArrowDown") next = Math.min(options.length - 1, current + 1);
        else if (event.key === "ArrowUp") next = Math.max(0, current - 1);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = options.length - 1;
        else if (event.key === "Tab") setOpen(false);
        if (next !== null) {
            event.preventDefault();
            optionRefs.current[next]?.focus();
        }
    }

    return (<div ref={rootRef} className="flex items-center gap-2 text-sm">
      <span className="shrink-0 text-gray-500">Sort by</span>

      <div className="relative">
        <button ref={buttonRef} type="button" onClick={() => setOpen((current) => !current)} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-label={`Sort by: ${selected?.label}`} className="flex min-h-[40px] items-center gap-2 rounded-full border border-[#E8DDD2] bg-white py-2 pl-4 pr-3 text-sm font-medium text-[#4F403B] shadow-soft outline-none transition focus-visible:ring-2 focus-visible:ring-primary-100">
          <span className="whitespace-nowrap">{selected?.label}</span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-[#6b5a55] transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2}/>
        </button>

        {open && (<div id={listId} role="listbox" aria-label="Sort by" onKeyDown={onListKeyDown} className="absolute right-0 top-full z-[60] mt-1 w-56 max-w-[calc(100vw-2rem)] rounded-xl border border-[#E8DDD2] bg-white p-1.5 shadow-xl">
            {options.map((option, index) => {
                const isSelected = option.key === value;
                return (<button key={option.key} ref={(el) => {
                        optionRefs.current[index] = el;
                    }} type="button" role="option" aria-selected={isSelected} onClick={() => choose(option)} className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm outline-none transition-colors hover:bg-[#FBF6EE] focus-visible:bg-[#FBF6EE] ${isSelected ? "font-medium text-primary-600" : "text-[#4F403B]"}`}>
                  <span>{option.label}</span>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-primary-600" strokeWidth={2}/>}
                </button>);
            })}
          </div>)}
      </div>
    </div>);
}
