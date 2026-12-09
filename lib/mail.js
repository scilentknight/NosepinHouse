import nodemailer from "nodemailer";
import { getEmailSettings } from "@/lib/settings";
import { config, isProduction } from "@/lib/config/env";

export class MailNotConfiguredError extends Error {
    constructor() {
        super("Email sending is not configured or enabled");
    }
}

let cachedTransport = null;

/**
 * SMTP transport. The MAIL_* environment variables (Gmail SMTP by default) are the source of
 * truth; the admin "Email settings" page is only used as a fallback when MAIL_HOST is unset.
 * Credentials never leave the server.
 */
async function resolveTransport() {
    if (config.mail.host && config.mail.username && config.mail.password) {
        if (!cachedTransport) {
            cachedTransport = {
                from: `"${config.mail.fromName}" <${config.mail.fromAddress || config.mail.username}>`,
                transporter: nodemailer.createTransport({
                    host: config.mail.host,
                    port: config.mail.port,
                    secure: config.mail.encryption === "ssl" || config.mail.port === 465,
                    requireTLS: config.mail.encryption === "tls",
                    auth: { user: config.mail.username, pass: config.mail.password },
                }),
            };
        }
        return cachedTransport;
    }
    const settings = await getEmailSettings();
    if (!settings.enabled || !settings.smtpHost || !settings.fromEmail) {
        throw new MailNotConfiguredError();
    }
    return {
        from: `"${settings.fromName}" <${settings.fromEmail}>`,
        transporter: nodemailer.createTransport({
            host: settings.smtpHost,
            port: settings.smtpPort,
            secure: settings.secure,
            auth: settings.smtpUser ? { user: settings.smtpUser, pass: settings.smtpPassword ?? undefined } : undefined,
        }),
    };
}

export async function sendMail(options) {
    const { from, transporter } = await resolveTransport();
    return transporter.sendMail({
        from,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
        attachments: options.attachments,
    });
}

/** Best-effort send — never throws, since email delivery must not block order placement. */
export async function sendMailBestEffort(options) {
    try {
        await sendMail(options);
        return true;
    }
    catch (error) {
        if (!(error instanceof MailNotConfiguredError)) {
            // Log the SMTP failure reason only (never the message body, which may hold an OTP).
            console.error("[mail] send failed:", error?.code ?? "", error?.message ?? error);
        }
        return false;
    }
}

/**
 * Sends an OTP email and returns whether it was delivered. In development only, when SMTP is
 * not usable, the code is printed to the server console so the flow can be tested locally.
 * It is never logged in production.
 */
export async function sendOtpMail(to, otp, template) {
    const delivered = await sendMailBestEffort({ to, ...template });
    if (!delivered && !isProduction) {
        console.warn(`[mail:dev] SMTP unavailable — OTP for ${to}: ${otp}`);
    }
    return delivered;
}

const SITE_URL = (process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
const BRAND_PRIMARY = "#5b2a22";
const BRAND_SECONDARY = "#8a5a2b";
const BRAND_GOLD = "#c9a45c";
const BRAND_ACCENT = "#2f7d4f";
function formatMoney(amount) {
    return `Rs ${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function escapeHtml(value) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}
function button(label, href, color = BRAND_PRIMARY) {
    return `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;">
      <tr>
        <td align="center" bgcolor="${color}" style="border-radius:8px;">
          <a href="${href}" target="_blank" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;font-family:Arial,Helvetica,sans-serif;">
            ${label}
          </a>
        </td>
      </tr>
    </table>`;
}
/**
 * Shared table-based layout for every transactional email. Kept deliberately
 * simple (no CSS grid/flexbox, no external images) so it renders consistently
 * across Gmail, Outlook, and mobile mail clients.
 */
function emailLayout({ preheader, bodyHtml }) {
    const year = new Date().getFullYear();
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="light" />
<title>NOSEPIN HOUSE</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f1ea;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f6f1ea;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 1px 4px rgba(15,15,15,0.08);">
          <tr>
            <td bgcolor="${BRAND_PRIMARY}" style="background-color:${BRAND_PRIMARY};background-image:linear-gradient(135deg,${BRAND_PRIMARY},${BRAND_SECONDARY});padding:26px 32px;">
              <span style="font-size:22px;font-weight:700;letter-spacing:3px;color:#ffffff;font-family:Georgia,serif;">NOSEPIN HOUSE</span><br /><span style="font-size:11px;letter-spacing:2px;color:${BRAND_GOLD};font-family:Arial,Helvetica,sans-serif;">FINE JEWELLERY &middot; KATHMANDU</span>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td bgcolor="#fafafa" style="background-color:#fafafa;padding:20px 32px;border-top:1px solid #eeeeee;">
              <p style="margin:0;font-size:12px;line-height:18px;color:#9ca3af;font-family:Arial,Helvetica,sans-serif;">
                This is an automated message from NOSEPIN HOUSE — please don't reply directly to this email.
              </p>
              <p style="margin:6px 0 0;font-size:12px;line-height:18px;color:#9ca3af;font-family:Arial,Helvetica,sans-serif;">
                &copy; ${year} NOSEPIN HOUSE. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
export function orderConfirmationEmail(order) {
    const itemRows = order.items
        .map((item) => `
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid #f3f4f6;font-size:14px;color:#111827;font-family:Arial,Helvetica,sans-serif;">
          ${escapeHtml(item.name)}
        </td>
        <td align="center" style="padding:12px 0;border-bottom:1px solid #f3f4f6;font-size:14px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">
          &times;${item.quantity}
        </td>
        <td align="right" style="padding:12px 0;border-bottom:1px solid #f3f4f6;font-size:14px;color:#111827;font-family:Arial,Helvetica,sans-serif;white-space:nowrap;">
          ${formatMoney(item.price * item.quantity)}
        </td>
      </tr>`)
        .join("");
    const discountRow = order.discount > 0
        ? `<tr>
          <td style="padding:4px 0;font-size:14px;color:${BRAND_ACCENT};font-family:Arial,Helvetica,sans-serif;">Discount</td>
          <td></td>
          <td align="right" style="padding:4px 0;font-size:14px;color:${BRAND_ACCENT};font-family:Arial,Helvetica,sans-serif;">
            -${formatMoney(order.discount)}
          </td>
        </tr>`
        : "";
    const shippingRow = `<tr>
          <td style="padding:4px 0;font-size:14px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">Shipping</td>
          <td></td>
          <td align="right" style="padding:4px 0;font-size:14px;color:#111827;font-family:Arial,Helvetica,sans-serif;">
            ${order.shippingFee > 0 ? formatMoney(order.shippingFee) : "Free"}
          </td>
        </tr>`;
    const taxRow = order.tax > 0
        ? `<tr>
          <td style="padding:4px 0;font-size:14px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">${escapeHtml(order.taxLabel ?? "Tax")}</td>
          <td></td>
          <td align="right" style="padding:4px 0;font-size:14px;color:#111827;font-family:Arial,Helvetica,sans-serif;">
            ${formatMoney(order.tax)}
          </td>
        </tr>`
        : "";
    const addressLines = [
        order.shipping.line1,
        order.shipping.line2,
        `${order.shipping.city}, ${order.shipping.state}${order.shipping.postalCode ? ` ${order.shipping.postalCode}` : ""}`,
        order.shipping.country,
    ]
        .filter(Boolean)
        .map((line) => escapeHtml(line))
        .join("<br />");
    const bodyHtml = `
    <h1 style="margin:0 0 6px;font-size:21px;color:#111827;font-family:Arial,Helvetica,sans-serif;">
      Thanks for your order, ${escapeHtml(order.fullName)}!
    </h1>
    <p style="margin:0 0 24px;font-size:14px;line-height:20px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">
      Your order <strong style="color:#111827;">${escapeHtml(order.orderNumber)}</strong> has been placed and is now being processed. We'll email you again once it ships.
    </p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:8px;">
      <thead>
        <tr>
          <th align="left" style="padding:0 0 8px;border-bottom:2px solid #e5e7eb;font-size:11px;text-transform:uppercase;letter-spacing:0.4px;color:#9ca3af;font-family:Arial,Helvetica,sans-serif;">Item</th>
          <th align="center" style="padding:0 0 8px;border-bottom:2px solid #e5e7eb;font-size:11px;text-transform:uppercase;letter-spacing:0.4px;color:#9ca3af;font-family:Arial,Helvetica,sans-serif;">Qty</th>
          <th align="right" style="padding:0 0 8px;border-bottom:2px solid #e5e7eb;font-size:11px;text-transform:uppercase;letter-spacing:0.4px;color:#9ca3af;font-family:Arial,Helvetica,sans-serif;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${itemRows}
      </tbody>
    </table>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr>
        <td style="padding:10px 0 4px;font-size:14px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">Subtotal</td>
        <td></td>
        <td align="right" style="padding:10px 0 4px;font-size:14px;color:#111827;font-family:Arial,Helvetica,sans-serif;">${formatMoney(order.subtotal)}</td>
      </tr>
      ${discountRow}
      ${shippingRow}
      ${taxRow}
      <tr>
        <td style="padding:10px 0 0;border-top:1px solid #e5e7eb;font-size:16px;font-weight:700;color:#111827;font-family:Arial,Helvetica,sans-serif;">Total</td>
        <td style="border-top:1px solid #e5e7eb;"></td>
        <td align="right" style="padding:10px 0 0;border-top:1px solid #e5e7eb;font-size:16px;font-weight:700;color:#111827;font-family:Arial,Helvetica,sans-serif;">${formatMoney(order.total)}</td>
      </tr>
    </table>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr>
        <td width="50%" valign="top" style="background-color:#f9fafb;border-radius:10px;padding:16px 18px;font-family:Arial,Helvetica,sans-serif;">
          <p style="margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:0.4px;color:#9ca3af;font-weight:700;">Shipping Address</p>
          <p style="margin:0;font-size:13px;line-height:19px;color:#374151;">
            ${escapeHtml(order.fullName)}<br />${addressLines}<br />${escapeHtml(order.shipping.phone)}
          </p>
        </td>
        <td width="12"></td>
        <td width="50%" valign="top" style="background-color:#f9fafb;border-radius:10px;padding:16px 18px;font-family:Arial,Helvetica,sans-serif;">
          <p style="margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:0.4px;color:#9ca3af;font-weight:700;">Payment Method</p>
          <p style="margin:0;font-size:13px;line-height:19px;color:#374151;">
            ${order.paymentMethod === "COD" ? "Cash on Delivery" : "eSewa (Paid Online)"}
          </p>
        </td>
      </tr>
    </table>

    ${button("View Order", `${SITE_URL}/account/orders`)}
  `;
    const textItems = order.items.map((item) => `  - ${item.name} x${item.quantity}: ${formatMoney(item.price * item.quantity)}`).join("\n");
    const text = `Hi ${order.fullName},

Your order ${order.orderNumber} has been placed and is now being processed.

Items:
${textItems}

Subtotal: ${formatMoney(order.subtotal)}${order.discount > 0 ? `\nDiscount: -${formatMoney(order.discount)}` : ""}
Shipping: ${order.shippingFee > 0 ? formatMoney(order.shippingFee) : "Free"}${order.tax > 0 ? `\n${order.taxLabel ?? "Tax"}: ${formatMoney(order.tax)}` : ""}
Total: ${formatMoney(order.total)}

Shipping to: ${order.fullName}, ${order.shipping.line1}${order.shipping.line2 ? `, ${order.shipping.line2}` : ""}, ${order.shipping.city}, ${order.shipping.state}${order.shipping.postalCode ? ` ${order.shipping.postalCode}` : ""}, ${order.shipping.country}
Payment: ${order.paymentMethod === "COD" ? "Cash on Delivery" : "eSewa (Paid Online)"}

View your order: ${SITE_URL}/account/orders`;
    return {
        subject: `Order ${order.orderNumber} confirmed`,
        html: emailLayout({ preheader: `Your NOSEPIN HOUSE order ${order.orderNumber} is confirmed.`, bodyHtml }),
        text,
    };
}
export function welcomeEmail(user) {
    const bodyHtml = `
    <h1 style="margin:0 0 6px;font-size:21px;color:#111827;font-family:Arial,Helvetica,sans-serif;">Welcome to NOSEPIN HOUSE, ${escapeHtml(user.name)}!</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:21px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">
      Your email is verified and your account is ready. Explore nosepins, earrings, necklaces and bridal sets, and save the pieces you love to your wishlist.
    </p>
    ${button("Start Shopping", `${SITE_URL}/jewellery`)}
  `;
    return {
        subject: "Welcome to NOSEPIN HOUSE",
        html: emailLayout({ preheader: "Your NOSEPIN HOUSE account is ready.", bodyHtml }),
        text: `Hi ${user.name}, welcome to NOSEPIN HOUSE! Your account has been created successfully. Start shopping: ${SITE_URL}/jewellery`,
    };
}
export function orderStatusUpdateEmail(order, message) {
    const bodyHtml = `
    <h1 style="margin:0 0 6px;font-size:21px;color:#111827;font-family:Arial,Helvetica,sans-serif;">
      Update on order ${escapeHtml(order.orderNumber)}
    </h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:21px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">
      Hi ${escapeHtml(order.fullName)},
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">
      <tr>
        <td style="background-color:#f9fafb;border-left:4px solid ${BRAND_PRIMARY};border-radius:6px;padding:16px 18px;font-size:14px;line-height:21px;color:#374151;font-family:Arial,Helvetica,sans-serif;">
          ${escapeHtml(message)}
        </td>
      </tr>
    </table>
    ${button("View Order", `${SITE_URL}/account/orders`)}
  `;
    return {
        subject: `Update on your order ${order.orderNumber}`,
        html: emailLayout({ preheader: message, bodyHtml }),
        text: `Hi ${order.fullName}, ${message}\n\nView your order: ${SITE_URL}/account/orders`,
    };
}
function otpBlock(otp) {
    const digits = escapeHtml(String(otp))
        .split("")
        .map((d) => `<td style="width:44px;height:52px;border:1px solid #e3d6c3;border-radius:8px;background:#fbf7f1;font-size:26px;font-weight:700;color:${BRAND_PRIMARY};text-align:center;font-family:Arial,Helvetica,sans-serif;">${d}</td><td width="6"></td>`)
        .join("");
    return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px;"><tr>${digits}</tr></table>`;
}
function otpEmailTemplate({ otp, ttlSeconds, heading, intro, footer, subject }) {
    const minutes = Math.max(1, Math.round(ttlSeconds / 60));
    const bodyHtml = `
    <h1 style="margin:0 0 6px;font-size:21px;color:#111827;font-family:Georgia,serif;">${heading}</h1>
    <p style="margin:0 0 18px;font-size:14px;line-height:21px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">${intro}</p>
    ${otpBlock(otp)}
    <p style="margin:0 0 12px;font-size:14px;line-height:21px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">
      This code expires in <strong style="color:#111827;">${minutes} minute${minutes === 1 ? "" : "s"}</strong> and can be used once. Never share it with anyone &mdash; NOSEPIN HOUSE staff will never ask for it.
    </p>
    <p style="margin:20px 0 0;font-size:12px;line-height:18px;color:#9ca3af;font-family:Arial,Helvetica,sans-serif;">${footer}</p>`;
    return {
        subject,
        html: emailLayout({ preheader: `${heading} — code expires in ${minutes} minutes.`, bodyHtml }),
        text: `${heading}\n\n${intro}\n\nYour code: ${otp}\n\nIt expires in ${minutes} minutes and can be used once.\n\n${footer}`,
    };
}
export function registrationOtpEmail(otp, ttlSeconds) {
    return otpEmailTemplate({
        otp,
        ttlSeconds,
        subject: "Your NOSEPIN HOUSE verification code",
        heading: "Verify your email",
        intro: "Thank you for creating your NOSEPIN HOUSE account. Enter this code to verify your email address:",
        footer: "If you did not create an account, you can safely ignore this email.",
    });
}
export function passwordResetOtpEmail(otp, ttlSeconds) {
    return otpEmailTemplate({
        otp,
        ttlSeconds,
        subject: "Your NOSEPIN HOUSE password reset code",
        heading: "Reset your password",
        intro: "We received a request to reset your NOSEPIN HOUSE password. Enter this code to continue:",
        footer: "If you didn't request a password reset, ignore this email &mdash; your password stays unchanged.",
    });
}
export function accountVerifiedEmail(user) {
    return welcomeEmail(user);
}
export function paymentConfirmationEmail(order) {
    const reference = order.paymentReference ? ` (reference ${escapeHtml(order.paymentReference)})` : "";
    const bodyHtml = `
    <h1 style="margin:0 0 6px;font-size:21px;color:#111827;font-family:Georgia,serif;">Payment received</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:21px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">
      Hi ${escapeHtml(order.fullName)}, we've received <strong style="color:#111827;">${formatMoney(Number(order.total))}</strong>
      for order <strong style="color:#111827;">${escapeHtml(order.orderNumber)}</strong>${reference}. Thank you!
    </p>
    ${button("View Order", `${SITE_URL}/account/orders`)}`;
    return {
        subject: `Payment received for order ${order.orderNumber}`,
        html: emailLayout({ preheader: `Payment received for order ${order.orderNumber}.`, bodyHtml }),
        text: `Hi ${order.fullName}, we've received ${formatMoney(Number(order.total))} for order ${order.orderNumber}. View your order: ${SITE_URL}/account/orders`,
    };
}
