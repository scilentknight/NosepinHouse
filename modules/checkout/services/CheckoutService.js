import {
  applyCoupon,
  computeSubtotal,
  computeShippingAndTax,
  createOrderFromCart,
  loadValidatedCart,
  resolveShippingAddress,
  parseSelectedItems,
} from "@/lib/checkoutCore";
import { getPaymentSettings } from "@/lib/settings";
import { generateOrderNumber } from "@/lib/orderNumber";
import { buildEsewaFormFields, resolveEsewaConfig, checkEsewaStatus } from "@/lib/esewa";
import { notify } from "@/lib/notify";
import { sendMailBestEffort, orderConfirmationEmail, paymentConfirmationEmail } from "@/lib/mail";
import { notificationService } from "@/modules/notification/service";
import { renderInvoicePdf } from "@/lib/invoice";
import AppError from "@/core/errors/AppError";
import { formatPrice } from "@/lib/format";

/** Admin notifications for a newly placed order (deduplicated per order). */
function notifyAdminsOfOrder(order, { paid, customer }) {
  const link = `/admin/orders/${order.id}`;
  notificationService.notifyAdmins({
    type: "ORDER_NEW",
    title: `New order ${order.orderNumber}`,
    message: `${customer} placed an order for ${formatPrice(Number(order.total))} (${paid ? "paid via eSewa" : "cash on delivery"}).`,
    link,
    entityType: "order",
    entityId: order.id,
    dedupeKey: `order-new:${order.id}`,
  });
  if (paid) {
    notificationService.notifyAdmins({
      type: "PAYMENT_RECEIVED",
      title: "Payment received",
      message: `${formatPrice(Number(order.total))} received via eSewa for ${order.orderNumber}.`,
      link,
      entityType: "order",
      entityId: order.id,
      dedupeKey: `payment-received:${order.id}`,
    });
  }
}
import { interactionTrackingService } from "@/modules/recommendation";

export default class CheckoutService {
  async placeCodOrder(user, body) {
    if (body.paymentMethod !== "COD") {
      throw new AppError("Use /api/checkout/esewa/initiate for online payment", 400);
    }

    const shipping = await resolveShippingAddress(user, body);
    const selectedItems = parseSelectedItems(body);
    const cart = await loadValidatedCart(user.id, selectedItems);
    const subtotal = computeSubtotal(cart);

    const paymentSettings = await getPaymentSettings();
    if (!paymentSettings.codEnabled) {
      throw new AppError("Cash on Delivery is currently unavailable", 400);
    }
    if (paymentSettings.codMinOrderAmount && subtotal < Number(paymentSettings.codMinOrderAmount)) {
      throw new AppError(`Minimum order amount for Cash on Delivery is Rs ${Number(paymentSettings.codMinOrderAmount)}`, 400);
    }
    if (paymentSettings.codMaxOrderAmount && subtotal > Number(paymentSettings.codMaxOrderAmount)) {
      throw new AppError(`Maximum order amount for Cash on Delivery is Rs ${Number(paymentSettings.codMaxOrderAmount)}`, 400);
    }

    const { discount, couponId } = await applyCoupon(subtotal, body.couponCode);
    const { shippingFee, tax, taxLabel } = await computeShippingAndTax(shipping.country, subtotal, discount, shipping.municipalityId);

    const order = await createOrderFromCart({
      userId: user.id,
      shipping,
      cart,
      subtotal,
      discount,
      shippingFee,
      tax,
      taxLabel,
      couponId,
      paymentMethod: "COD",
      paymentSubMethod: null,
      paymentStatus: "PENDING",
      historyNote: "Order placed",
    });

    await notify(user.id, `Your order ${order.orderNumber} has been placed and is now Processing.`);
    notifyAdminsOfOrder(order, { paid: false, customer: shipping.fullName });

    for (const item of cart.items) {
      interactionTrackingService
        .trackEvent({
          userId: user.id,
          productId: item.productId,
          eventType: "PURCHASE",
          metadata: { orderNumber: order.orderNumber, quantity: item.quantity },
        })
        .catch(() => {});
    }

    const items = cart.items.map((item) => ({
      name: item.product.name,
      price: Number(item.product.price),
      quantity: item.quantity,
    }));

    let invoiceAttachment;
    try {
      const pdf = await renderInvoicePdf({
        orderNumber: order.orderNumber,
        placedAt: order.placedAt.toISOString(),
        fullName: shipping.fullName,
        phone: shipping.phone,
        email: shipping.email,
        line1: shipping.line1,
        line2: shipping.line2,
        city: shipping.city,
        state: shipping.state,
        postalCode: shipping.postalCode,
        country: shipping.country,
        paymentMethod: "COD",
        paymentStatus: order.paymentStatus,
        subtotal,
        discount,
        shippingFee,
        tax,
        taxLabel,
        total: Number(order.total),
        items,
      });
      invoiceAttachment = { filename: `invoice-${order.orderNumber}.pdf`, content: pdf, contentType: "application/pdf" };
    } catch (err) {
      console.error("[checkout] failed to generate invoice attachment:", err);
    }

    await sendMailBestEffort({
      to: shipping.email,
      ...orderConfirmationEmail({
        orderNumber: order.orderNumber,
        fullName: shipping.fullName,
        paymentMethod: "COD",
        items,
        subtotal,
        discount,
        shippingFee,
        tax,
        taxLabel,
        total: Number(order.total),
        shipping,
      }),
      attachments: invoiceAttachment ? [invoiceAttachment] : undefined,
    });

    return { orderNumber: order.orderNumber };
  }

  async initiateEsewaPayment(user, body, requestUrl) {
    const paymentSettings = await getPaymentSettings();
    if (!paymentSettings.esewaEnabled) {
      throw new AppError("Online payment via eSewa is currently unavailable", 400);
    }

    const shipping = await resolveShippingAddress(user, body, { persist: false });
    const cart = await loadValidatedCart(user.id);
    const subtotal = computeSubtotal(cart);
    const { discount } = await applyCoupon(subtotal, body.couponCode);
    const { shippingFee, tax, total } = await computeShippingAndTax(shipping.country, subtotal, discount, shipping.municipalityId);

    if (total <= 0) {
      throw new AppError("Order total must be greater than zero to pay online", 400);
    }

    const transactionUuid = generateOrderNumber();
    const baseUrl = (process.env.NEXTAUTH_URL ?? new URL(requestUrl).origin).replace(/\/$/, "");
    const returnUrl = `${baseUrl}/checkout/esewa/return?txn=${transactionUuid}`;
    const esewaConfig = resolveEsewaConfig(paymentSettings);
    const fields = buildEsewaFormFields({
      transactionUuid,
      productAmount: Math.max(0, subtotal - discount),
      taxAmount: tax,
      deliveryCharge: shippingFee,
      successUrl: returnUrl,
      failureUrl: returnUrl,
      config: esewaConfig,
    });

    return { transactionUuid, formUrl: esewaConfig.paymentUrl, fields };
  }

  async completeEsewaPayment(user, body) {
    const { prisma } = await import("@/lib/prisma");
    const transactionUuid = body.transactionUuid;
    if (!transactionUuid) throw new AppError("Missing transaction reference", 400);

    const existing = await prisma.order.findUnique({ where: { orderNumber: transactionUuid } });
    if (existing) return { orderNumber: existing.orderNumber, alreadyRecorded: true };

    const shipping = await resolveShippingAddress(user, body);
    const selectedItems = parseSelectedItems(body);
    const cart = await loadValidatedCart(user.id, selectedItems);
    const subtotal = computeSubtotal(cart);
    const { discount, couponId } = await applyCoupon(subtotal, body.couponCode);
    const { shippingFee, tax, taxLabel, total } = await computeShippingAndTax(shipping.country, subtotal, discount, shipping.municipalityId);

    const paymentSettings = await getPaymentSettings();
    const esewaConfig = resolveEsewaConfig(paymentSettings);
    const result = await checkEsewaStatus(transactionUuid, total, esewaConfig);

    if (result.status !== "COMPLETE") {
      throw new AppError(`Payment ${result.status.toLowerCase()} — no order was created. Your cart is unchanged.`, 402);
    }

    if (Math.abs(Number(result.total_amount) - total) > 0.01) {
      throw new AppError("The confirmed payment amount doesn't match your cart total. Please contact support before retrying.", 409);
    }

    const order = await createOrderFromCart({
      orderNumber: transactionUuid,
      userId: user.id,
      shipping,
      cart,
      subtotal,
      discount,
      shippingFee,
      tax,
      taxLabel,
      couponId,
      paymentMethod: "ONLINE",
      paymentSubMethod: "ESEWA",
      paymentStatus: "PAID",
      paymentReference: result.ref_id,
      historyNote: `Order placed — paid via eSewa (ref: ${result.ref_id ?? "n/a"})`,
    });

    await notify(user.id, `Your order ${order.orderNumber} has been placed and is now Processing.`);
    notifyAdminsOfOrder(order, { paid: true, customer: shipping.fullName });
    await sendMailBestEffort({ to: shipping.email, ...paymentConfirmationEmail({ ...order, total: Number(order.total), fullName: shipping.fullName }) });

    for (const item of cart.items) {
      interactionTrackingService
        .trackEvent({
          userId: user.id,
          productId: item.productId,
          eventType: "PURCHASE",
          metadata: { orderNumber: order.orderNumber, quantity: item.quantity },
        })
        .catch(() => {});
    }

    const items = cart.items.map((item) => ({
      name: item.product.name,
      price: Number(item.product.price),
      quantity: item.quantity,
    }));

    let invoiceAttachment;
    try {
      const pdf = await renderInvoicePdf({
        orderNumber: order.orderNumber,
        placedAt: order.placedAt.toISOString(),
        fullName: shipping.fullName,
        phone: shipping.phone,
        email: shipping.email,
        line1: shipping.line1,
        line2: shipping.line2,
        city: shipping.city,
        state: shipping.state,
        postalCode: shipping.postalCode,
        country: shipping.country,
        paymentMethod: "ONLINE",
        paymentStatus: order.paymentStatus,
        subtotal,
        discount,
        shippingFee,
        tax,
        taxLabel,
        total: Number(order.total),
        items,
      });
      invoiceAttachment = { filename: `invoice-${order.orderNumber}.pdf`, content: pdf, contentType: "application/pdf" };
    } catch (err) {
      console.error("[checkout] failed to generate invoice attachment:", err);
    }

    await sendMailBestEffort({
      to: shipping.email,
      ...orderConfirmationEmail({
        orderNumber: order.orderNumber,
        fullName: shipping.fullName,
        paymentMethod: "ONLINE",
        items,
        subtotal,
        discount,
        shippingFee,
        tax,
        taxLabel,
        total: Number(order.total),
        shipping,
      }),
      attachments: invoiceAttachment ? [invoiceAttachment] : undefined,
    });

    return { orderNumber: order.orderNumber, alreadyRecorded: false };
  }
}
