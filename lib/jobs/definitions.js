import { prisma } from "@/lib/prisma";
import { rateLimiter } from "@/lib/security/RateLimiter";
import { recommendationService } from "@/modules/recommendation";
import { notificationService, notificationRepository } from "@/modules/notification/service";
import { otpService, authRepository } from "@/modules/auth";
import { marketRateService } from "@/modules/material";

const DAY_MS = 86400000;
const today = () => new Date().toISOString().slice(0, 10);
const DEFAULT_LOW_STOCK = 5;
const MAX_INDIVIDUAL_ALERTS = 5;

/** Low-stock / out-of-stock admin alerts. One per product per day (dedupeKey), summarised when many. */
async function stockAlerts() {
  const products = await prisma.product.findMany({
    where: {
      deletedAt: null,
      status: "PUBLISHED",
      OR: [
        { stock: { lte: 0 } },
        { lowStockAlert: null, stock: { lte: DEFAULT_LOW_STOCK } },
        { stock: { lte: prisma.product.fields.lowStockAlert } },
      ],
    },
    select: { id: true, name: true, stock: true },
    orderBy: { stock: "asc" },
  });
  const out = products.filter((p) => p.stock <= 0);
  const low = products.filter((p) => p.stock > 0);
  let sent = 0;

  for (const [list, kind] of [
    [out, "STOCK_OUT"],
    [low, "STOCK_LOW"],
  ]) {
    if (!list.length) continue;
    if (list.length > MAX_INDIVIDUAL_ALERTS) {
      const names = list.slice(0, 5).map((p) => `${p.name} (${p.stock})`).join(", ");
      sent += await notificationService.notifyAdmins({
        type: kind,
        title: kind === "STOCK_OUT" ? `${list.length} products are out of stock` : `${list.length} products are running low`,
        message: list.length > 5 ? `${names} and ${list.length - 5} more` : names,
        link: "/admin/products",
        dedupeKey: `${kind.toLowerCase()}-summary:${today()}`,
      });
      continue;
    }
    for (const p of list) {
      sent += await notificationService.notifyAdmins({
        type: kind,
        title: kind === "STOCK_OUT" ? "Out of stock" : "Low stock",
        message: kind === "STOCK_OUT" ? `${p.name} is out of stock.` : `${p.name} has only ${p.stock} left.`,
        link: `/admin/products/${p.id}`,
        entityType: "product",
        entityId: p.id,
        dedupeKey: `${kind.toLowerCase()}:${p.id}:${today()}`,
      });
    }
  }
  return { outOfStock: out.length, lowStock: low.length, notifications: sent };
}

/** Daily reminder about orders still PROCESSING after 24 hours. */
async function pendingOrderAlerts() {
  const count = await prisma.order.count({
    where: { status: "PROCESSING", placedAt: { lt: new Date(Date.now() - DAY_MS) } },
  });
  if (!count) return { pending: 0, notifications: 0 };
  const notifications = await notificationService.notifyAdmins({
    type: "ORDER_PENDING",
    title: `${count} order${count === 1 ? "" : "s"} waiting over 24 hours`,
    message: "These orders are still processing. Ship or update them to keep customers informed.",
    link: "/admin/orders?status=PROCESSING",
    dedupeKey: `orders-pending:${today()}`,
  });
  return { pending: count, notifications };
}

/** Removes expired security artefacts and old read notifications / recommendation logs. */
async function cleanup() {
  const [otps, buckets, resetTokens, notifications, recLogs] = await Promise.all([
    otpService.purgeExpired(),
    rateLimiter.purgeExpired(),
    authRepository.purgeExpiredResetTokens(),
    notificationRepository.purgeOld(90),
    prisma.recommendationLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 180 * DAY_MS) } } }),
  ]);
  const count = (r) => (typeof r === "number" ? r : r?.count ?? 0);
  return {
    otps: count(otps),
    rateLimitBuckets: count(buckets),
    resetTokens: count(resetTokens),
    notifications: count(notifications),
    recommendationLogs: count(recLogs),
  };
}

/**
 * Today's gold and silver base rates from FENEGOSIDA. The federation publishes around 10:30 AM
 * Nepal time; checking every 30 minutes from 10:00 to 17:00 picks the rate up soon after and any
 * same-day revision, without calling their server through the night.
 */
async function marketRates() {
  const local = new Date(Date.now() + marketRateService.offset * 60000);
  const hour = local.getUTCHours();
  if (hour < 10 || hour >= 17) return { skipped: true, reason: "Outside 10:00 to 17:00 Nepal time." };
  return marketRateService.applyToday({ trigger: "schedule" });
}

/**
 * Scheduled jobs. intervalSeconds is how often the in-process scheduler runs them; the same
 * jobs can be triggered by an external cron through POST /api/cron/<name>.
 */
export const JOBS = {
  "recommendations.refresh": {
    description: "Rebuild the recommendation model; persist popularity, trending and similarity tables",
    intervalSeconds: 30 * 60,
    leaseSeconds: 15 * 60,
    run: () => recommendationService.refresh(),
  },
  "inventory.stock-alerts": {
    description: "Notify admins about low-stock and out-of-stock products",
    intervalSeconds: 60 * 60,
    run: stockAlerts,
  },
  "orders.pending-alerts": {
    description: "Remind admins about orders processing for more than 24 hours",
    intervalSeconds: 3 * 60 * 60,
    run: pendingOrderAlerts,
  },
  "materials.market-rates": {
    description: "Save today's gold and silver base rates from FENEGOSIDA (10:00 to 17:00 Nepal time)",
    intervalSeconds: 30 * 60,
    leaseSeconds: 5 * 60,
    retries: 1,
    run: marketRates,
  },
  "maintenance.cleanup": {
    description: "Purge expired OTPs, rate-limit buckets, reset tokens and old logs",
    intervalSeconds: 6 * 60 * 60,
    run: cleanup,
  },
};
