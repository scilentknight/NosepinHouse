import { prisma } from "@/lib/prisma";

const n = (v) => Number(v ?? 0); // MySQL SUM/COUNT come back as Decimal / BigInt

/**
 * All dashboard numbers are aggregated in the database (no order lists are pulled into memory).
 * Revenue counts orders that are not CANCELLED or RETURNED; "collected" additionally requires
 * paymentStatus = PAID. Ranges are half-open [from, to) in UTC; `tzOffset` (e.g. "+05:45") is only
 * used to bucket the chart by the store's local calendar day.
 */
export default class DashboardRepository {
  async orderTotals(from, to) {
    const [row] = await prisma.$queryRaw`
      SELECT
        COUNT(*) AS allOrders,
        SUM(status NOT IN ('CANCELLED','RETURNED')) AS orders,
        COALESCE(SUM(CASE WHEN status NOT IN ('CANCELLED','RETURNED') THEN total END), 0) AS revenue,
        COALESCE(SUM(CASE WHEN status NOT IN ('CANCELLED','RETURNED') AND paymentStatus = 'PAID' THEN total END), 0) AS collected,
        SUM(status = 'PROCESSING') AS processing,
        SUM(status = 'SHIPPED') AS shipped,
        SUM(status = 'DELIVERED') AS delivered,
        SUM(status = 'CANCELLED') AS cancelled,
        SUM(status = 'RETURNED') AS returned,
        COALESCE(SUM(CASE WHEN status IN ('CANCELLED','RETURNED') THEN total END), 0) AS lostValue,
        COALESCE(SUM(CASE WHEN status NOT IN ('CANCELLED','RETURNED') THEN discount END), 0) AS discounts,
        COUNT(DISTINCT CASE WHEN status NOT IN ('CANCELLED','RETURNED') THEN userId END) AS buyers
      FROM \`Order\`
      WHERE placedAt >= ${from} AND placedAt < ${to}`;
    return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, n(v)]));
  }

  /** Gross profit on line items whose cost was snapshotted at checkout (OrderItem.unitCost). */
  async profit(from, to) {
    const [row] = await prisma.$queryRaw`
      SELECT
        COALESCE(SUM(oi.price * oi.quantity), 0) AS itemRevenue,
        COALESCE(SUM(CASE WHEN oi.unitCost IS NOT NULL THEN oi.price * oi.quantity END), 0) AS costedRevenue,
        COALESCE(SUM(CASE WHEN oi.unitCost IS NOT NULL THEN (oi.price - oi.unitCost) * oi.quantity END), 0) AS grossProfit,
        COALESCE(SUM(oi.quantity), 0) AS units
      FROM OrderItem oi
      JOIN \`Order\` o ON o.id = oi.orderId
      WHERE o.placedAt >= ${from} AND o.placedAt < ${to} AND o.status NOT IN ('CANCELLED','RETURNED')`;
    return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, n(v)]));
  }

  async series(from, to, tzOffset, bucket) {
    const format = bucket === "month" ? "%Y-%m" : "%Y-%m-%d";
    const rows = await prisma.$queryRaw`
      SELECT
        DATE_FORMAT(CONVERT_TZ(placedAt, '+00:00', ${tzOffset}), ${format}) AS bucket,
        COALESCE(SUM(CASE WHEN status NOT IN ('CANCELLED','RETURNED') THEN total END), 0) AS revenue,
        SUM(status NOT IN ('CANCELLED','RETURNED')) AS orders,
        SUM(status IN ('CANCELLED','RETURNED')) AS lostOrders,
        COALESCE(SUM(CASE WHEN status IN ('CANCELLED','RETURNED') THEN total END), 0) AS lostValue
      FROM \`Order\`
      WHERE placedAt >= ${from} AND placedAt < ${to}
      GROUP BY bucket
      ORDER BY bucket`;
    return rows.map((r) => ({ bucket: r.bucket, revenue: n(r.revenue), orders: n(r.orders), lostOrders: n(r.lostOrders), lostValue: n(r.lostValue) }));
  }

  /** Gross profit per chart bucket (costed line items of kept orders), same bucketing as series(). */
  async profitSeries(from, to, tzOffset, bucket) {
    const format = bucket === "month" ? "%Y-%m" : "%Y-%m-%d";
    const rows = await prisma.$queryRaw`
      SELECT
        DATE_FORMAT(CONVERT_TZ(o.placedAt, '+00:00', ${tzOffset}), ${format}) AS bucket,
        COALESCE(SUM(CASE WHEN oi.unitCost IS NOT NULL THEN (oi.price - oi.unitCost) * oi.quantity END), 0) AS profit
      FROM OrderItem oi
      JOIN \`Order\` o ON o.id = oi.orderId
      WHERE o.placedAt >= ${from} AND o.placedAt < ${to} AND o.status NOT IN ('CANCELLED','RETURNED')
      GROUP BY bucket
      ORDER BY bucket`;
    return rows.map((r) => ({ bucket: r.bucket, profit: n(r.profit) }));
  }

  /** All-time store totals for the "at a glance" cards. */
  async storeTotals() {
    const [products, categories, [orders]] = await Promise.all([
      prisma.product.count({ where: { deletedAt: null } }),
      prisma.category.count({ where: { deletedAt: null } }),
      prisma.$queryRaw`
        SELECT
          SUM(status NOT IN ('CANCELLED','RETURNED')) AS orders,
          COALESCE(SUM(CASE WHEN status NOT IN ('CANCELLED','RETURNED') THEN total END), 0) AS sales
        FROM \`Order\``,
    ]);
    return { products, categories, orders: n(orders.orders), sales: n(orders.sales) };
  }

  async topProducts(from, to, limit = 6) {
    const rows = await prisma.$queryRaw`
      SELECT oi.productId, MAX(oi.name) AS name, MAX(p.slug) AS slug, MAX(COALESCE(p.featuredImage, oi.image)) AS image,
             MAX(p.stock) AS stock, SUM(oi.quantity) AS units, SUM(oi.price * oi.quantity) AS revenue
      FROM OrderItem oi
      JOIN \`Order\` o ON o.id = oi.orderId
      LEFT JOIN Product p ON p.id = oi.productId
      WHERE o.placedAt >= ${from} AND o.placedAt < ${to} AND o.status NOT IN ('CANCELLED','RETURNED')
      GROUP BY oi.productId
      ORDER BY revenue DESC
      LIMIT ${limit}`;
    return rows.map((r) => ({
      productId: r.productId,
      name: r.name,
      slug: r.slug,
      image: r.image,
      stock: r.stock == null ? null : n(r.stock),
      units: n(r.units),
      revenue: n(r.revenue),
    }));
  }

  async categoryRevenue(from, to) {
    const rows = await prisma.$queryRaw`
      SELECT COALESCE(c.name, 'Uncategorised') AS name, SUM(oi.price * oi.quantity) AS revenue, SUM(oi.quantity) AS units
      FROM OrderItem oi
      JOIN \`Order\` o ON o.id = oi.orderId
      LEFT JOIN Product p ON p.id = oi.productId
      LEFT JOIN Category c ON c.id = p.categoryId
      WHERE o.placedAt >= ${from} AND o.placedAt < ${to} AND o.status NOT IN ('CANCELLED','RETURNED')
      GROUP BY name
      ORDER BY revenue DESC`;
    return rows.map((r) => ({ name: r.name, revenue: n(r.revenue), units: n(r.units) }));
  }

  async paymentMix(from, to) {
    const rows = await prisma.order.groupBy({
      by: ["paymentMethod", "paymentStatus"],
      where: { placedAt: { gte: from, lt: to }, status: { notIn: ["CANCELLED", "RETURNED"] } },
      _count: { _all: true },
      _sum: { total: true },
    });
    return rows.map((r) => ({ method: r.paymentMethod, status: r.paymentStatus, orders: r._count._all, revenue: n(r._sum.total) }));
  }

  async customerCounts(from, to) {
    const [total, newInRange] = await Promise.all([
      prisma.user.count({ where: { role: "USER" } }),
      prisma.user.count({ where: { role: "USER", createdAt: { gte: from, lt: to } } }),
    ]);
    return { total, newInRange };
  }

  /** Distinct visitors (signed-in users or anonymous sessions) who viewed at least one product. */
  async productVisitors(from, to) {
    const [row] = await prisma.$queryRaw`
      SELECT COUNT(DISTINCT COALESCE(CONCAT('u', userId), CONCAT('s', sessionId))) AS visitors
      FROM ProductInteraction
      WHERE eventType = 'VIEW' AND createdAt >= ${from} AND createdAt < ${to}`;
    return n(row.visitors);
  }

  /** Current catalogue / work-queue state (not tied to the selected period). */
  async snapshot() {
    const [catalogue] = await prisma.$queryRaw`
      SELECT
        SUM(status = 'PUBLISHED') AS published,
        SUM(status = 'DRAFT') AS drafts,
        SUM(status = 'PUBLISHED' AND stock <= 0) AS outOfStock,
        SUM(status = 'PUBLISHED' AND stock > 0 AND stock <= COALESCE(lowStockAlert, 5)) AS lowStock,
        COALESCE(SUM(CASE WHEN status = 'PUBLISHED' AND stock > 0 THEN stock * COALESCE(costPrice, 0) END), 0) AS stockCostValue,
        COALESCE(SUM(CASE WHEN status = 'PUBLISHED' AND stock > 0 THEN stock * price END), 0) AS stockRetailValue
      FROM Product
      WHERE deletedAt IS NULL`;
    const [processing, shipped, codToCollect, returnRequests, pendingReviews] = await Promise.all([
      prisma.order.count({ where: { status: "PROCESSING" } }),
      prisma.order.count({ where: { status: "SHIPPED" } }),
      prisma.order.count({ where: { paymentMethod: "COD", paymentStatus: "PENDING", status: { notIn: ["CANCELLED", "RETURNED"] } } }),
      prisma.order.count({ where: { returnRequested: true, status: "DELIVERED" } }),
      prisma.review.count({ where: { status: "PENDING" } }),
    ]);
    return {
      catalogue: Object.fromEntries(Object.entries(catalogue).map(([k, v]) => [k, n(v)])),
      work: { processing, shipped, codToCollect, returnRequests, pendingReviews },
    };
  }

  async lowStockList(limit = 8) {
    const rows = await prisma.$queryRaw`
      SELECT id, name, sku, featuredImage AS image, stock, COALESCE(lowStockAlert, 5) AS alertAt
      FROM Product
      WHERE deletedAt IS NULL AND status = 'PUBLISHED' AND stock <= COALESCE(lowStockAlert, 5)
      ORDER BY stock ASC, id ASC
      LIMIT ${limit}`;
    return rows.map((r) => ({ ...r, stock: n(r.stock), alertAt: n(r.alertAt) }));
  }

  async recentOrders(limit = 8) {
    return prisma.order.findMany({
      orderBy: { placedAt: "desc" },
      take: limit,
      select: { id: true, orderNumber: true, fullName: true, status: true, paymentMethod: true, paymentStatus: true, total: true, placedAt: true, _count: { select: { items: true } } },
    });
  }
}
