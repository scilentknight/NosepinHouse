import { MESSAGES } from "./validationMessages.js";
import { validatePhoneForCountry, normalizePhoneNumber } from "./phoneRules.js";

/* ------------------------------------------------------------------ */
/* Policies (single source of truth, imported by docs/tests/UI hints)  */
/* ------------------------------------------------------------------ */

export const PASSWORD_POLICY = Object.freeze({ min: 8, max: 16 });
export const NAME_POLICY = Object.freeze({ minLetters: 2, max: 80 });
export const EMAIL_MAX = 191;

/* ------------------------------------------------------------------ */
/* Normalizers                                                         */
/* ------------------------------------------------------------------ */

export function collapseSpaces(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function capitalizeSegment(segment) {
  if (!segment) return segment;
  return segment.charAt(0).toLocaleUpperCase() + segment.slice(1).toLocaleLowerCase();
}

/**
 * "  ram   THAPA " -> "Ram Thapa"; "mary-jane o'neil" -> "Mary-Jane O'Neil".
 * Capitalizes each word (and each hyphen/apostrophe part) — never upper-cases the whole name.
 */
export function normalizeName(value) {
  return collapseSpaces(value)
    .split(" ")
    .map((word) => word.split(/([-'])/).map(capitalizeSegment).join(""))
    .join(" ");
}

export function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

export { normalizePhoneNumber };

/* ------------------------------------------------------------------ */
/* Predicates — each returns an error message (string) or null         */
/* ------------------------------------------------------------------ */

const NAME_WORD = /^[\p{L}]+(?:['-][\p{L}]+)*\.?$/u;

export function checkName(value) {
  const name = collapseSpaces(value);
  const letters = (name.match(/\p{L}/gu) || []).length;
  if (letters < NAME_POLICY.minLetters) return MESSAGES.name.tooShort;
  if (name.length > NAME_POLICY.max) return MESSAGES.name.tooLong;
  if (!name.split(" ").every((w) => NAME_WORD.test(w))) return MESSAGES.name.invalidChars;
  if (!name.includes(" ")) return MESSAGES.name.fullName;
  return null;
}

const EMAIL_RE = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24}$/;

export function checkEmail(value) {
  const email = normalizeEmail(value);
  if (email.length > EMAIL_MAX) return MESSAGES.email.tooLong;
  if (!EMAIL_RE.test(email) || email.includes("..")) return MESSAGES.email.invalid;
  return null;
}

/** Returns every violated password rule (not just the first), so the UI can list them all. */
export function passwordViolations(value) {
  const pwd = String(value ?? "");
  const out = [];
  if (pwd.length < PASSWORD_POLICY.min) out.push(MESSAGES.password.minLength(PASSWORD_POLICY.min));
  if (pwd.length > PASSWORD_POLICY.max) out.push(MESSAGES.password.maxLength(PASSWORD_POLICY.max));
  if (!/[A-Z]/.test(pwd)) out.push(MESSAGES.password.uppercase);
  if (!/[a-z]/.test(pwd)) out.push(MESSAGES.password.lowercase);
  if (!/\d/.test(pwd)) out.push(MESSAGES.password.number);
  if (!/[^A-Za-z0-9]/.test(pwd)) out.push(MESSAGES.password.special);
  return out;
}

export function checkPhone(countryCode, number) {
  return validatePhoneForCountry(countryCode, number, MESSAGES.phone);
}

export function checkOtp(value, length = 6) {
  return new RegExp(`^\\d{${length}}$`).test(String(value ?? "")) ? null : MESSAGES.otp.invalid(length);
}

/* ------------------------------------------------------------------ */
/* Rule factories used by schemas in commonSchemas.js                  */
/* A rule is (value, allData) => string | string[] | null              */
/* ------------------------------------------------------------------ */

export const rules = {
  name: () => (v) => checkName(v),
  email: () => (v) => checkEmail(v),
  password: () => (v) => {
    const list = passwordViolations(v);
    return list.length ? list : null;
  },
  /** Phone rule reads the country code from a sibling field. */
  phone: (countryField = "phoneCountryCode") => (v, all) => checkPhone(all[countryField], v),
  /** Phone fixed to one country (e.g. Nepal-only delivery addresses). */
  phoneFor: (countryCode) => (v) => checkPhone(countryCode, v),
  otp: (length) => (v) => checkOtp(v, length),
  matches: (otherField, message) => (v, all) => (v === all[otherField] ? null : message),
  differsFrom: (otherField, message) => (v, all) => (v !== all[otherField] ? null : message),
  minLength: (label, min) => (v) => (String(v ?? "").length >= min ? null : MESSAGES.text.tooShort(label, min)),
  maxLength: (label, max) => (v) => (String(v ?? "").length <= max ? null : MESSAGES.text.tooLong(label, max)),
  oneOf: (label, values) => (v) => (values.includes(v) ? null : MESSAGES.oneOf(label)),
  positiveInt: (label) => (v) => (Number.isInteger(v) && v > 0 ? null : MESSAGES.number.positive(label)),
  number: (label, { min, integer } = {}) => (v) => {
    if (typeof v !== "number" || Number.isNaN(v)) return MESSAGES.number.invalid(label);
    if (integer && !Number.isInteger(v)) return MESSAGES.number.integer(label);
    if (min != null && v < min) return MESSAGES.number.min(label, min);
    return null;
  },
};

/* Value coercers for form data that arrives as strings */
export const coerce = {
  trim: (v) => (v == null ? v : String(v).trim()),
  collapse: (v) => (v == null ? v : collapseSpaces(v)),
  int: (v) => (v === "" || v == null ? v : Number.parseInt(v, 10)),
  number: (v) => (v === "" || v == null ? v : Number(v)),
  bool: (v) => v === true || v === "true" || v === "on" || v === 1 || v === "1",
};
