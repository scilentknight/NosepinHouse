/**
 * Reporting periods for the admin dashboard, in the store's local time zone.
 * Every period is a half-open UTC interval [from, to) plus the immediately preceding period of
 * the same length for comparison. Pure functions (unit-tested).
 */
const DAY_MS = 86400000;
const MAX_CUSTOM_DAYS = 366;

export const PERIODS = {
  today: "Today",
  yesterday: "Yesterday",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  this_month: "This month",
  last_month: "Last month",
  this_year: "This year",
  custom: "Custom range",
};

/** "+05:45" → 345 minutes. */
export function parseOffset(offset = "+05:45") {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(offset);
  if (!m) throw new Error(`Invalid UTC offset: ${offset}`);
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/** Local calendar parts of an instant in the store's zone. */
function localParts(date, offsetMin) {
  const shifted = new Date(date.getTime() + offsetMin * 60000);
  return { y: shifted.getUTCFullYear(), m: shifted.getUTCMonth(), d: shifted.getUTCDate() };
}

/** UTC instant of local midnight for a local calendar date (month/day may overflow; Date.UTC normalises). */
function localMidnight(y, m, d, offsetMin) {
  return new Date(Date.UTC(y, m, d) - offsetMin * 60000);
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatLocalDate(date, offsetMin) {
  const { y, m, d } = localParts(date, offsetMin);
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export class PeriodError extends Error {}

export function resolvePeriod(key, { from, to } = {}, { now = new Date(), offset = "+05:45" } = {}) {
  const off = parseOffset(offset);
  const { y, m, d } = localParts(now, off);
  const todayStart = localMidnight(y, m, d, off);
  const tomorrow = localMidnight(y, m, d + 1, off);
  const lastDays = (days) => ({ from: localMidnight(y, m, d - (days - 1), off), to: tomorrow });

  let range;
  switch (key) {
    case "today":
      range = { from: todayStart, to: tomorrow };
      break;
    case "yesterday":
      range = { from: localMidnight(y, m, d - 1, off), to: todayStart };
      break;
    case "7d":
      range = lastDays(7);
      break;
    case "30d":
      range = lastDays(30);
      break;
    case "90d":
      range = lastDays(90);
      break;
    case "this_month":
      range = { from: localMidnight(y, m, 1, off), to: tomorrow };
      break;
    case "last_month":
      range = { from: localMidnight(y, m - 1, 1, off), to: localMidnight(y, m, 1, off) };
      break;
    case "this_year":
      range = { from: localMidnight(y, 0, 1, off), to: tomorrow };
      break;
    case "custom": {
      const a = ISO_DATE.exec(from ?? "");
      const b = ISO_DATE.exec(to ?? "");
      if (!a || !b) throw new PeriodError("Choose a start and end date (YYYY-MM-DD).");
      const start = localMidnight(+a[1], +a[2] - 1, +a[3], off);
      const end = localMidnight(+b[1], +b[2] - 1, +b[3] + 1, off); // inclusive end date
      if (formatLocalDate(start, off) !== from || formatLocalDate(new Date(end.getTime() - DAY_MS), off) !== to) {
        throw new PeriodError("One of the dates does not exist.");
      }
      if (end <= start) throw new PeriodError("The start date must be on or before the end date.");
      if (start >= tomorrow) throw new PeriodError("The range cannot start in the future.");
      if ((end - start) / DAY_MS > MAX_CUSTOM_DAYS) throw new PeriodError(`Custom ranges are limited to ${MAX_CUSTOM_DAYS} days.`);
      range = { from: start, to: end > tomorrow ? tomorrow : end };
      break;
    }
    default:
      throw new PeriodError("Unknown period.");
  }

  const length = range.to - range.from;
  const days = Math.round(length / DAY_MS);
  return {
    key,
    label: PERIODS[key],
    ...range,
    days,
    previous: { from: new Date(range.from.getTime() - length), to: range.from },
    bucket: days > 92 ? "month" : "day",
    offset,
    // Inclusive local dates, for display and the custom-range inputs.
    fromDate: formatLocalDate(range.from, off),
    toDate: formatLocalDate(new Date(range.to.getTime() - 1), off),
  };
}

/** Every bucket key in the period, so the chart shows zero days instead of skipping them. */
export function bucketKeys(period) {
  const off = parseOffset(period.offset);
  const keys = [];
  if (period.bucket === "month") {
    const s = localParts(period.from, off);
    const e = localParts(new Date(period.to.getTime() - 1), off);
    for (let y = s.y, m = s.m; y < e.y || (y === e.y && m <= e.m); m === 11 ? ((m = 0), (y += 1)) : (m += 1)) {
      keys.push(`${y}-${String(m + 1).padStart(2, "0")}`);
    }
    return keys;
  }
  for (let t = period.from.getTime(); t < period.to.getTime(); t += DAY_MS) keys.push(formatLocalDate(new Date(t), off));
  return keys;
}

/** Percentage change, or null when there is no baseline (never a fake "+100%"). */
export function percentChange(current, previous) {
  if (!previous) return null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}
