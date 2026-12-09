/**
 * Country-specific phone validation (Strategy pattern): each country owns its own rule, so Nepal's
 * "98/97/96 + 10 digits" rule is never applied to other countries. Numbers are stored as
 * { phoneCountryCode: "+977", phone: "<national number without trunk 0>" }.
 *
 * Add a country by appending an entry; no other code needs to change.
 */
export const PHONE_COUNTRIES = [
  {
    iso: "NP", name: "Nepal", dialCode: "+977", flag: "🇳🇵", example: "9861252006",
    pattern: /^(98|97|96)\d{8}$/,
    explain(digits) {
      if (digits.length !== 10) return "Nepal mobile number must be exactly 10 digits.";
      if (!/^(98|97|96)/.test(digits)) return "Nepal mobile number must start with 98, 97, or 96.";
      return "Please enter a valid Nepal mobile number.";
    },
  },
  {
    iso: "IN", name: "India", dialCode: "+91", flag: "🇮🇳", example: "9812345678",
    pattern: /^[6-9]\d{9}$/,
    explain: () => "Indian mobile number must be 10 digits starting with 6, 7, 8 or 9.",
  },
  {
    iso: "US", name: "United States", dialCode: "+1", flag: "🇺🇸", example: "2025550123",
    pattern: /^[2-9]\d{2}[2-9]\d{6}$/,
    explain: () => "US number must be 10 digits (area code + number).",
  },
  {
    iso: "GB", name: "United Kingdom", dialCode: "+44", flag: "🇬🇧", example: "7400123456",
    pattern: /^7\d{9}$/,
    explain: () => "UK mobile number must be 10 digits starting with 7 (omit the leading 0).",
  },
  {
    iso: "AU", name: "Australia", dialCode: "+61", flag: "🇦🇺", example: "412345678",
    pattern: /^4\d{8}$/,
    explain: () => "Australian mobile number must be 9 digits starting with 4 (omit the leading 0).",
  },
  {
    iso: "AE", name: "United Arab Emirates", dialCode: "+971", flag: "🇦🇪", example: "501234567",
    pattern: /^5\d{8}$/,
    explain: () => "UAE mobile number must be 9 digits starting with 5.",
  },
  {
    iso: "QA", name: "Qatar", dialCode: "+974", flag: "🇶🇦", example: "33123456",
    pattern: /^[3567]\d{7}$/,
    explain: () => "Qatar mobile number must be 8 digits starting with 3, 5, 6 or 7.",
  },
  {
    iso: "SA", name: "Saudi Arabia", dialCode: "+966", flag: "🇸🇦", example: "512345678",
    pattern: /^5\d{8}$/,
    explain: () => "Saudi mobile number must be 9 digits starting with 5.",
  },
  {
    iso: "MY", name: "Malaysia", dialCode: "+60", flag: "🇲🇾", example: "123456789",
    pattern: /^1\d{8,9}$/,
    explain: () => "Malaysian mobile number must be 9–10 digits starting with 1.",
  },
  {
    iso: "JP", name: "Japan", dialCode: "+81", flag: "🇯🇵", example: "9012345678",
    pattern: /^[789]0\d{8}$/,
    explain: () => "Japanese mobile number must be 10 digits starting with 70, 80 or 90.",
  },
  {
    iso: "KR", name: "South Korea", dialCode: "+82", flag: "🇰🇷", example: "1012345678",
    pattern: /^10\d{7,8}$/,
    explain: () => "Korean mobile number must start with 10 and be 9–10 digits.",
  },
  {
    iso: "CA", name: "Canada", dialCode: "+1", flag: "🇨🇦", example: "4165550123",
    pattern: /^[2-9]\d{2}[2-9]\d{6}$/,
    explain: () => "Canadian number must be 10 digits (area code + number).",
  },
];

export const DEFAULT_PHONE_COUNTRY = "+977";

/** Looks up a strategy by dial code ("+977") or ISO code ("NP"). */
export function findPhoneCountry(codeOrIso) {
  if (!codeOrIso) return null;
  const key = String(codeOrIso).trim().toUpperCase();
  const dial = key.startsWith("+") ? key : null;
  return PHONE_COUNTRIES.find((c) => (dial ? c.dialCode === dial : c.iso === key)) ?? null;
}

/** Strips spaces, dashes, brackets and a single leading trunk "0" — but keeps letters so they can be rejected. */
export function normalizePhoneNumber(value) {
  if (value == null) return "";
  let s = String(value).replace(/[\s\-().]/g, "");
  if (/^0\d+$/.test(s)) s = s.slice(1);
  return s;
}

/**
 * Validates a national number against the selected country's rule.
 * @returns {string|null} an error message, or null when valid
 */
export function validatePhoneForCountry(countryCode, rawNumber, messages) {
  const country = findPhoneCountry(countryCode);
  if (!country) return countryCode ? messages.unsupportedCountry : messages.countryRequired;
  const digits = normalizePhoneNumber(rawNumber);
  if (!/^\d+$/.test(digits)) return messages.digitsOnly;
  return country.pattern.test(digits) ? null : country.explain(digits);
}

/** "+977" + "9861252006" -> "+977 9861252006" for display. */
export function formatPhone(countryCode, number) {
  if (!number) return "";
  return countryCode ? `${countryCode} ${number}` : number;
}
