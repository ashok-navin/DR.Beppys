import { Order } from "@/types";
import { sendMail } from "./mailer";
import { SITE_CONFIG } from "./site-config";
import { orderAccessToken } from "./session";
import {
  ORDER_STATUS_DESCRIPTION,
  ORDER_STATUS_LABEL,
  OrderStatus,
  PAYMENT_STATUS_LABEL,
  notifiesCustomer,
} from "./order-lifecycle";

/**
 * Transactional order emails (placed / confirmed / shipped / out for delivery / delivered / cancelled).
 * Uses the store SMTP settings; when SMTP is not configured nothing is sent and nothing fails.
 * Content states only facts from the order — no delivery estimates.
 */

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function orderPageUrl(orderId: string): string {
  const base = (SITE_CONFIG.url || "").replace(/\/$/, "");
  return `${base}/order/${encodeURIComponent(orderId)}?t=${orderAccessToken(orderId)}`;
}

function rupees(n: number): string {
  return `₹${Number(n || 0).toLocaleString("en-IN")}`;
}

export function renderOrderEmail(order: Order, status: OrderStatus): { subject: string; html: string } {
  const isNew = status === "placed" || (status === "confirmed" && (order.history?.length || 0) <= 1);
  const subject = isNew
    ? `Order ${order.id} received — ${SITE_CONFIG.name}`
    : `Order ${order.id}: ${ORDER_STATUS_LABEL[status]} — ${SITE_CONFIG.name}`;
  const lines = order.items
    .map(
      (i) =>
        `<tr><td style="padding:6px 0;color:#1E1916">${esc(i.name)}${i.weight && i.weight !== "Standard" ? ` · ${esc(i.weight)}` : ""} × ${i.quantity}</td><td style="padding:6px 0;text-align:right;color:#1E1916">${rupees(i.price * i.quantity)}</td></tr>`
    )
    .join("");
  const html = `
<div style="background:#FAF8F4;padding:24px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #E8E1D3;border-radius:16px;padding:28px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#B81D24;font-weight:bold">${esc(SITE_CONFIG.name)}</p>
    <h1 style="margin:0 0 8px;font-size:22px;color:#1E1916">${isNew ? "Thank you for your order" : esc(ORDER_STATUS_LABEL[status])}</h1>
    <p style="margin:0 0 16px;color:#66584E;font-size:14px">${esc(ORDER_STATUS_DESCRIPTION[status])}</p>
    <p style="margin:0 0 16px;font-size:14px;color:#1E1916">Order <strong>${esc(order.id)}</strong> · ${esc(PAYMENT_STATUS_LABEL[order.paymentStatus])} · ${esc(order.paymentMethod)}</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;border-top:1px solid #F4F0E7">${lines}
      <tr><td style="padding:6px 0;color:#66584E">Delivery</td><td style="padding:6px 0;text-align:right;color:#66584E">${rupees(order.deliveryCharge)}</td></tr>
      ${order.discount ? `<tr><td style="padding:6px 0;color:#66584E">Discount</td><td style="padding:6px 0;text-align:right;color:#66584E">−${rupees(order.discount)}</td></tr>` : ""}
      <tr><td style="padding:8px 0;font-weight:bold;color:#1E1916;border-top:1px solid #F4F0E7">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold;color:#1E1916;border-top:1px solid #F4F0E7">${rupees(order.totalAmount)}</td></tr>
    </table>
    <p style="margin:20px 0"><a href="${esc(orderPageUrl(order.id))}" style="background:#B81D24;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold;font-size:14px;display:inline-block">View your order</a></p>
    <p style="margin:0;color:#66584E;font-size:12px">Delivering to: ${esc(order.customer.fullName)}, ${esc(order.customer.address)}</p>
  </div>
</div>`;
  return { subject, html };
}

export async function sendOrderStatusEmail(order: Order, status: OrderStatus): Promise<{ sent: boolean; error?: string }> {
  const to = order.customer?.email?.trim();
  if (!to || to === "guest@example.com") return { sent: false, error: "No customer email" };
  const isCreation = (order.history?.length || 0) <= 1;
  if (!isCreation && !notifiesCustomer(status)) return { sent: false };
  const { subject, html } = renderOrderEmail(order, status);
  const res = await sendMail({ to, subject, html });
  return { sent: res.success, error: res.error };
}
