/**
 * Nepal's daily gold and silver rates from FENEGOSIDA (Federation of Nepal Gold and Silver Dealers'
 * Association), the body that sets them each morning. This is the public JSON feed behind
 * fenegosida.org, not a documented API, so everything is validated and any change in its shape
 * makes the fetch fail loudly instead of saving a wrong rate.
 *
 * The feed's field is named "...PerGram" but holds the price for 10 grams or 1 tola, as each
 * rateType label says ("छापावाल सुन (१० ग्राम)" = fine gold per 10 g). We read the 10-gram rows.
 */
const FEED_URL = "https://api.fenegosida.org/api/website/v1/Dashboard/today";
const CACHE_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 10000;
export const SOURCE_NAME = "FENEGOSIDA";

const METALS = [
  { key: "gold", word: "सुन", label: "Fine gold" },
  { key: "silver", word: "चाँदी", label: "Silver" },
];
const TEN_GRAM = /१०\s*ग्राम|10\s*(g|gm|gram)/i;

let cache = null;

const positive = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

/** Pure parser (unit-testable): feed rows → { publishedAt, gold, silver } with per-gram prices. */
export function parseFeed(rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("The rate feed returned no rows.");
  const result = { source: SOURCE_NAME, publishedAt: null };
  for (const metal of METALS) {
    const row = rows.find((r) => typeof r?.rateType === "string" && r.rateType.includes(metal.word) && TEN_GRAM.test(r.rateType));
    const per10g = positive(row?.todayBaseRatePerGram);
    if (!per10g) throw new Error(`The rate feed has no 10-gram ${metal.label.toLowerCase()} rate.`);
    const previous10g = positive(row.yestardayBaseRatePerGram);
    const publishedAt = new Date(row.todayDate);
    if (Number.isNaN(publishedAt.getTime())) throw new Error("The rate feed has an unreadable date.");
    result.publishedAt ??= publishedAt.toISOString();
    result[metal.key] = {
      label: metal.label,
      per10Gram: per10g,
      perGram: Math.round((per10g / 10) * 100) / 100,
      previousPerGram: previous10g ? Math.round((previous10g / 10) * 100) / 100 : null,
      publishedAt: publishedAt.toISOString(),
    };
  }
  return result;
}

/** Today's rates, cached for ten minutes so page loads do not hit the federation's server. */
export async function fetchNepalMetalRates({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  const response = await fetch(FEED_URL, {
    headers: { Accept: "application/json", "User-Agent": "NosepinHouse-rates/1.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`The rate feed answered ${response.status}.`);
  const data = parseFeed(await response.json());
  cache = { at: Date.now(), data };
  return data;
}
