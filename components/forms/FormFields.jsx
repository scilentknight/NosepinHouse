"use client";
import { forwardRef, useState } from "react";
import { Eye, EyeOff, Check, X, AlertCircle } from "lucide-react";
import { PHONE_COUNTRIES } from "@/lib/validation/phoneRules";
import { PASSWORD_POLICY } from "@/lib/validation/validationRules";

const inputBase =
  "w-full min-w-0 rounded-xl border bg-white px-4 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-secondary-500 focus:ring-2 focus:ring-secondary-100";

function FieldShell({ id, label, hint, error, children }) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-primary-900">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs leading-relaxed text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-gray-500">{hint}</p>
      ) : null}
    </div>
  );
}

export const TextField = forwardRef(function TextField({ label, hint, error, id, className = "", ...props }, ref) {
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <input
        ref={ref}
        id={id}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${inputBase} ${error ? "border-red-400" : "border-primary-100"} ${className}`}
        {...props}
      />
    </FieldShell>
  );
});

const PASSWORD_CHECKS = [
  { label: `${PASSWORD_POLICY.min}–${PASSWORD_POLICY.max} characters`, test: (v) => v.length >= PASSWORD_POLICY.min && v.length <= PASSWORD_POLICY.max },
  { label: "Uppercase letter", test: (v) => /[A-Z]/.test(v) },
  { label: "Lowercase letter", test: (v) => /[a-z]/.test(v) },
  { label: "Number", test: (v) => /\d/.test(v) },
  { label: "Special character", test: (v) => /[^A-Za-z0-9]/.test(v) },
];

/** Password input with a visibility toggle and (optionally) a live policy checklist. */
export const PasswordField = forwardRef(function PasswordField({ label = "Password", error, id, showPolicy = false, value = "", ...props }, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <FieldShell id={id} label={label} error={error}>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${inputBase} pr-12 ${error ? "border-red-400" : "border-primary-100"}`}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-gray-500 hover:text-primary-800"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      </div>
      {showPolicy && (
        <ul className="mt-1 grid grid-cols-1 gap-1 text-xs sm:grid-cols-2" aria-label="Password requirements">
          {PASSWORD_CHECKS.map((check) => {
            const passed = check.test(String(value));
            return (
              <li key={check.label} className={`flex items-center gap-1.5 ${passed ? "text-emerald-700" : "text-gray-500"}`}>
                {passed ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                {check.label}
              </li>
            );
          })}
        </ul>
      )}
    </FieldShell>
  );
});

/** Country calling-code dropdown + national number. Validation follows the selected country. */
export function PhoneField({ label = "Mobile number", codeProps, numberProps, error }) {
  const country = PHONE_COUNTRIES.find((c) => c.dialCode === codeProps.value) ?? PHONE_COUNTRIES[0];
  return (
    <FieldShell id={numberProps.id} label={label} error={error}>
      <div className="flex gap-2">
        <select
          id={codeProps.id}
          name={codeProps.name}
          value={codeProps.value || "+977"}
          onChange={codeProps.onChange}
          onBlur={codeProps.onBlur}
          aria-label="Country calling code"
          className={`w-[7.5rem] shrink-0 rounded-xl border bg-white px-2 py-3 text-sm text-gray-900 outline-none focus:border-secondary-500 focus:ring-2 focus:ring-secondary-100 ${error ? "border-red-400" : "border-primary-100"}`}
        >
          {PHONE_COUNTRIES.map((c) => (
            <option key={`${c.iso}${c.dialCode}`} value={c.dialCode}>
              {c.flag} {c.dialCode} {c.iso}
            </option>
          ))}
        </select>
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder={country.example}
          id={numberProps.id}
          name={numberProps.name}
          value={numberProps.value}
          onChange={numberProps.onChange}
          onBlur={numberProps.onBlur}
          aria-describedby={error ? `${numberProps.id}-error` : undefined}
          className={`${inputBase} ${error ? "border-red-400" : "border-primary-100"}`}
        />
      </div>
    </FieldShell>
  );
}

/** Readable list of every validation problem, shown above the submit button. */
export function ValidationSummary({ errors, labels = {}, message }) {
  const entries = Object.entries(errors ?? {});
  if (!entries.length && !message) return null;
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <p className="flex items-center gap-2 font-semibold">
        <AlertCircle className="h-4 w-4 shrink-0" />
        {entries.length ? "Please fix the following:" : message}
      </p>
      {entries.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-6">
          {entries.flatMap(([field, list]) =>
            (list ?? []).map((msg) => (
              <li key={`${field}-${msg}`}>
                <span className="font-medium">{labels[field] ?? field}:</span> {msg}
              </li>
            )),
          )}
        </ul>
      )}
    </div>
  );
}

/** Centered card used by every authentication page. */
export function AuthCard({ title, subtitle, children, footer }) {
  return (
    <div className="mx-auto flex min-h-[72vh] w-full max-w-md flex-col justify-center px-4 py-10 sm:py-14">
      <p className="text-center font-serif text-xs uppercase tracking-[0.35em] text-secondary-600">Nosepin House</p>
      <h1 className="mt-3 text-center font-serif text-3xl text-primary-900">{title}</h1>
      {subtitle && <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-relaxed text-gray-600">{subtitle}</p>}
      <div className="mt-8 rounded-2xl border border-primary-100 bg-white p-5 shadow-[0_10px_40px_-20px_rgba(56,28,25,0.35)] sm:p-7">{children}</div>
      {footer && <div className="mt-6 text-center text-sm text-gray-600">{footer}</div>}
    </div>
  );
}
