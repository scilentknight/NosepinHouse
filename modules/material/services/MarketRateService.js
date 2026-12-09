import { fetchNepalMetalRates, SOURCE_NAME } from "@/lib/rates/fenegosida";
import { formatLocalDate, parseOffset } from "@/lib/dashboard/periods";
import { parseDateOnly } from "@/lib/jewellery/rate-calculator";

export const AUTO_NOTE_PREFIX = `${SOURCE_NAME} auto`;
const MAX_DAILY_CHANGE = 0.1; // a jump above 10% is held back for a person to check
// Grams in one unit. A metric carat is exactly 0.2 g, so a per-carat price is a fifth of the per-gram price.
const UNIT_FACTOR = { GRAM: 1, KILOGRAM: 1000, MILLIGRAM: 0.001, CARAT: 0.2 };
const METAL_BY_NAME = { GOLD: "gold", SILVER: "silver" };

/** Which feed metal a material is: code or name exactly "Gold" / "Silver". */
function metalOf(material) {
  return METAL_BY_NAME[String(material.code).toUpperCase()] ?? METAL_BY_NAME[String(material.name).trim().toUpperCase()] ?? null;
}

/** The purity the market quotes: 24K / 999 (fine), else the highest fineness. Never a guess beyond that. */
function finePurity(purities) {
  const fine = purities.find((p) => /\b24\s*K\b|999/i.test(`${p.code} ${p.name}`));
  if (fine) return fine;
  const withFineness = purities.filter((p) => Number(p.fineness) > 0);
  if (!withFineness.length) return null;
  return withFineness.reduce((best, p) => (Number(p.fineness) > Number(best.fineness) ? p : best));
}

const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Daily gold and silver base rates from FENEGOSIDA: a live suggestion for the admin form, and an
 * automatic update that saves today's rate through the normal createBaseRate path (so derived
 * purities and product prices recalculate exactly as for a manual save).
 */
export default class MarketRateService {
  constructor({ repository, materialService, notificationService, utcOffset = "+05:45" }) {
    this.repo = repository;
    this.materials = materialService;
    this.notifications = notificationService;
    this.offset = parseOffset(utcOffset);
  }

  /** Today's date in the store's zone, "YYYY-MM-DD". */
  localDate(date = new Date()) {
    return formatLocalDate(date, this.offset);
  }

  /** For each gold/silver material: the live rate in its own unit and the fine purity it applies to. */
  async suggestions({ fresh = false } = {}) {
    const [feed, metals] = await Promise.all([fetchNepalMetalRates({ fresh }), this.repo.findPreciousMetals()]);
    const publishedDate = this.localDate(new Date(feed.publishedAt));
    const items = metals.map((material) => {
      const metal = metalOf(material);
      const base = { materialId: material.id, materialName: material.name, unit: material.unit };
      if (!metal) return { ...base, available: false, reason: "FENEGOSIDA only publishes gold and silver." };
      const factor = UNIT_FACTOR[material.unit];
      if (!factor) return { ...base, available: false, reason: `Rates are per gram; this material is priced per ${material.unit.toLowerCase()}.` };
      const purity = finePurity(material.purities);
      if (!purity) return { ...base, available: false, reason: "Add a 24K or 999 purity so the market rate has something to apply to." };
      const quote = feed[metal];
      return {
        ...base,
        available: true,
        metal,
        purityId: purity.id,
        purityName: purity.name,
        rate: round2(quote.perGram * factor),
        previousRate: quote.previousPerGram ? round2(quote.previousPerGram * factor) : null,
        publishedAt: quote.publishedAt,
        publishedDate,
      };
    });
    return { source: feed.source, publishedAt: feed.publishedAt, publishedDate, today: this.localDate(), items };
  }

  /**
   * Saves today's market rate for every gold/silver material, unless:
   * the federation has not published today's rate yet, a person already saved today's rate by hand,
   * the saved automatic rate is already current, or the rate moved more than 10% (admins are told).
   */
  async applyToday({ trigger = "schedule", fresh = true } = {}) {
    const live = await this.suggestions({ fresh });
    const results = [];
    if (live.publishedDate !== live.today) {
      return { applied: 0, results, reason: `${SOURCE_NAME} has not published a rate for ${live.today} yet.` };
    }
    const rateDate = parseDateOnly(live.today);
    for (const item of live.items) {
      if (!item.available) {
        results.push({ material: item.materialName, status: "skipped", reason: item.reason });
        continue;
      }
      const existing = await this.repo.findBaseRateOn(item.materialId, rateDate);
      const isAuto = existing?.notes?.startsWith(AUTO_NOTE_PREFIX);
      if (existing && !isAuto) {
        results.push({ material: item.materialName, status: "kept", reason: "A rate was entered by hand today." });
        continue;
      }
      if (existing && existing.purityId === item.purityId && Number(existing.rate) === item.rate) {
        results.push({ material: item.materialName, status: "current", rate: item.rate });
        continue;
      }
      const last = await this.repo.findLatestBaseRateBefore(item.materialId, item.purityId, rateDate);
      const change = last ? Math.abs(item.rate - Number(last.rate)) / Number(last.rate) : 0;
      if (change > MAX_DAILY_CHANGE) {
        results.push({ material: item.materialName, status: "held", rate: item.rate, reason: `Moved ${(change * 100).toFixed(1)}% since the last rate.` });
        await this.notifications.notifyAdmins({
          type: "SYSTEM",
          title: `${item.materialName} rate not updated`,
          message: `${SOURCE_NAME} shows NPR ${item.rate.toLocaleString("en-IN")} per ${item.unit.toLowerCase()}, ${(change * 100).toFixed(1)}% from the last rate. Check it and save it by hand if correct.`,
          link: "/admin/material-rates",
          dedupeKey: `market-rate-held:${item.materialId}:${live.today}`,
        });
        continue;
      }
      await this.materials.createBaseRate({
        materialId: item.materialId,
        purityId: item.purityId,
        rate: item.rate,
        rateDate: live.today,
        notes: `${AUTO_NOTE_PREFIX} · published ${this.localTime(item.publishedAt)}`,
      });
      results.push({ material: item.materialName, status: "updated", rate: item.rate, purity: item.purityName });
    }
    const updated = results.filter((r) => r.status === "updated");
    if (updated.length && trigger === "schedule") {
      await this.notifications.notifyAdmins({
        type: "SYSTEM",
        title: "Today's metal rates updated",
        message: updated.map((r) => `${r.material} (${r.purity}) NPR ${r.rate.toLocaleString("en-IN")}`).join(", ") + ` from ${SOURCE_NAME}.`,
        link: "/admin/material-rates",
        dedupeKey: `market-rate-updated:${live.today}`,
      });
    }
    return { applied: updated.length, date: live.today, results };
  }

  /** "10:34" in the store's zone. */
  localTime(iso) {
    const t = new Date(new Date(iso).getTime() + this.offset * 60000);
    if (Number.isNaN(t.getTime())) return null;
    return `${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
  }
}
