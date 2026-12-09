import { prisma } from "@/lib/prisma";

const n = (v) => Number(v ?? 0); // MySQL SUM/COUNT come back as Decimal / BigInt

/**
 * A signed-in customer's own purchase figures. Every query is scoped to one userId; "spent"
 * counts orders that were not cancelled or returned. Ranges are half-open [from, to) in UTC.
 */
export default class CustomerDashboardRepository {
  async firstOrderAt(userId) {
    const first = await prisma.order.findFirst({ where: { userId }, orderBy: { placedAt: "asc" }, select: { placedAt: true } });
    return first?.placedAt ?? null;
  }

  async totals(userId, from, to) {
    const [row] = await prisma.$queryRaw`
      SELECT
        SUM(status NOT IN ('CANCELLED','RETURNED')) AS orders,
        COALESCE(SUM(CASE WHEN status NOT IN ('CANCELLED','RETURNED') THEN total END), 0) AS spent,
        COALESCE(SUM(CASE WHEN status NOT IN ('CANCELLED','RETURNED') THEN discount END), 0) AS saved,
        SUM(status = 'CANCELLED') AS cancelled,
        SUM(status = 'RETURNED') AS returned,
        SUM(status = 'PROCESSING') AS processing,
        SUM(status = 'SHIPPED') AS shipped,
        SUM(status = 'DELIVERED') AS delivered
      FROM \`Order\`
      WHERE userId = ${userId} AND placedAt >= ${from} AND placedAt < ${to}`;
    const [items] = await prisma.$queryRaw`
      SELECT COALESCE(SUM(oi.quantity), 0) AS pieces
      FROM OrderItem oi
      JOIN \`Order\` o ON o.id = oi.orderId
      WHERE o.userId = ${userId} AND o.placedAt >= ${from} AND o.placedAt < ${to} AND o.status NOT IN ('CANCELLED','RETURNED')`;
    return { ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, n(v)])), pieces: n(items.pieces) };
  }

  async series(userId, from, to, tzOffset, bucket) {
    const format = bucket === "month" ? "%Y-%m" : "%Y-%m-%d";
    const rows = await prisma.$queryRaw`
      SELECT
        DATE_FORMAT(CONVERT_TZ(placedAt, '+00:00', ${tzOffset}), ${format}) AS bucket,
        COALESCE(SUM(CASE WHEN status NOT IN ('CANCELLED','RETURNED') THEN total END), 0) AS spent,
        SUM(status NOT IN ('CANCELLED','RETURNED')) AS orders
      FROM \`Order\`
      WHERE userId = ${userId} AND placedAt >= ${from} AND placedAt < ${to}
      GROUP BY bucket
      ORDER BY bucket`;
    return rows.map((r) => ({ bucket: r.bucket, spent: n(r.spent), orders: n(r.orders) }));
  }

  async categorySpend(userId, from, to) {
    const rows = await prisma.$queryRaw`
      SELECT COALESCE(c.name, 'Other') AS name, SUM(oi.price * oi.quantity) AS spent, SUM(oi.quantity) AS pieces
      FROM OrderItem oi
      JOIN \`Order\` o ON o.id = oi.orderId
      LEFT JOIN Product p ON p.id = oi.productId
      LEFT JOIN Category c ON c.id = p.categoryId
      WHERE o.userId = ${userId} AND o.placedAt >= ${from} AND o.placedAt < ${to} AND o.status NOT IN ('CANCELLED','RETURNED')
      GROUP BY name
      ORDER BY spent DESC
      LIMIT 6`;
    return rows.map((r) => ({ name: r.name, spent: n(r.spent), pieces: n(r.pieces) }));
  }

  async history(userId, from, to, limit = 20) {
    const orders = await prisma.order.findMany({
      where: { userId, placedAt: { gte: from, lt: to } },
      orderBy: { placedAt: "desc" },
      take: limit,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        total: true,
        placedAt: true,
        paymentMethod: true,
        items: { select: { id: true, name: true, image: true, quantity: true, product: { select: { slug: true, featuredImage: true } } } },
      },
    });
    return orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      total: n(o.total),
      placedAt: o.placedAt.toISOString(),
      paymentMethod: o.paymentMethod,
      items: o.items.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, slug: i.product?.slug ?? null, image: i.image ?? i.product?.featuredImage ?? null })),
    }));
  }

  /** Not tied to the filter: what is on its way right now, and the wishlist size. */
  async snapshot(userId) {
    const [onTheWay, wishlist] = await Promise.all([
      prisma.order.count({ where: { userId, status: { in: ["PROCESSING", "SHIPPED"] } } }),
      prisma.wishlistItem.count({ where: { wishlist: { userId } } }),
    ]);
    return { onTheWay, wishlist };
  }
}


