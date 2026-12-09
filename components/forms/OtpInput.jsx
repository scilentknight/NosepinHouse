"use client";
import { useEffect, useRef } from "react";

/**
 * Accessible N-box one-time-code input (default 6).
 *  - digits only; typing advances focus, Backspace on an empty box moves back
 *  - ArrowLeft/ArrowRight/Home/End navigation
 *  - pasting the full code (or SMS autofill via autocomplete="one-time-code") fills every box
 *  - inputMode="numeric" opens the number pad on mobile
 */
export function OtpInput({ length = 6, value = "", onChange, onComplete, disabled = false, error = false, autoFocus = true, label = "Verification code" }) {
  const refs = useRef([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);

  function emit(next) {
    const code = next.join("").slice(0, length);
    onChange?.(code);
    if (code.length === length && !next.includes("")) onComplete?.(code);
  }

  function focusAt(index) {
    const el = refs.current[Math.max(0, Math.min(length - 1, index))];
    el?.focus();
    el?.select();
  }

  function fillFrom(index, text) {
    const clean = text.replace(/\D/g, "");
    if (!clean) return;
    const next = [...digits];
    let cursor = index;
    for (const ch of clean) {
      if (cursor >= length) break;
      next[cursor++] = ch;
    }
    emit(next);
    focusAt(cursor >= length ? length - 1 : cursor);
  }

  function handleChange(index, event) {
    const raw = event.target.value;
    if (raw.length > 1) return fillFrom(index, raw); // autofill / IME may insert several digits
    const ch = raw.replace(/\D/g, "");
    const next = [...digits];
    next[index] = ch;
    emit(next);
    if (ch && index < length - 1) focusAt(index + 1);
  }

  function handleKeyDown(index, event) {
    switch (event.key) {
      case "Backspace":
        if (!digits[index] && index > 0) {
          event.preventDefault();
          const next = [...digits];
          next[index - 1] = "";
          emit(next);
          focusAt(index - 1);
        }
        break;
      case "ArrowLeft":
        event.preventDefault();
        focusAt(index - 1);
        break;
      case "ArrowRight":
        event.preventDefault();
        focusAt(index + 1);
        break;
      case "Home":
        event.preventDefault();
        focusAt(0);
        break;
      case "End":
        event.preventDefault();
        focusAt(length - 1);
        break;
      default:
        if (event.key.length === 1 && !/\d/.test(event.key) && !event.ctrlKey && !event.metaKey) event.preventDefault();
    }
  }

  return (
    <div role="group" aria-label={label} className="flex justify-center gap-2 sm:gap-3">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => (refs.current[index] = el)}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={index === 0 ? length : 1}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${index + 1} of ${length}`}
          aria-invalid={error || undefined}
          onChange={(e) => handleChange(index, e)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={(e) => {
            e.preventDefault();
            fillFrom(index, e.clipboardData.getData("text"));
          }}
          onFocus={(e) => e.target.select()}
          className={`h-12 w-10 rounded-xl border bg-white text-center text-xl font-semibold text-primary-900 outline-none transition sm:h-14 sm:w-12 sm:text-2xl ${
            error ? "border-red-400 ring-2 ring-red-100" : "border-primary-200 focus:border-secondary-500 focus:ring-2 focus:ring-secondary-100"
          } disabled:bg-gray-50 disabled:text-gray-400`}
        />
      ))}
    </div>
  );
}

export default OtpInput;
