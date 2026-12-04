import { NextRequest, NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/session";
import { rateLimitAsync } from "@/lib/rate-limit";
import { recordCart, recordProductInterest } from "@/lib/notification-engine";
import { getProductByIdFromDb } from "@/lib/products-store";

export const dynamic = "force-dynamic";

/**
 * Product-view and cart events for reminder scheduling. Signed-in customers only (guest eligibility
 * is pending a client decision). Product names come from the catalogue, never from the request,
 * and nothing is stored unless the customer has reminder consent (checked in the engine).
 */
export async function POST(req: NextRequest) {
  const session = getCustomerSession(req);
  if (!session) return NextResponse.json({ success: true, skipped: "not_signed_in" });
  const limited = await rateLimitAsync(req, "notif-track", 120, 10 * 60_000, session.sub);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 });
  }

  try {
    if (body.type === "product_view" && typeof body.productId === "string") {
      const product = await getProductByIdFromDb(body.productId.slice(0, 50));
      if (!product) return NextResponse.json({ success: true, skipped: "unknown_product" });
      const r = await recordProductInterest(session.sub, { id: product.id, name: product.name, slug: product.slug });
      return NextResponse.json({ success: true, tracked: r.recorded });
    }

    if (body.type === "cart_update" && Array.isArray(body.items)) {
      const lines = [];
      let subtotal = 0;
      for (const raw of body.items.slice(0, 50)) {
        const id = String((raw as Record<string, unknown>)?.productId ?? "").slice(0, 50);
        const quantity = Math.max(0, Math.min(99, Math.floor(Number((raw as Record<string, unknown>)?.quantity) || 0)));
        if (!id || !quantity) continue;
        const product = await getProductByIdFromDb(id);
        if (!product) continue;
        lines.push({ productId: product.id, productName: product.name, quantity });
        subtotal += (Number(product.price) || 0) * quantity;
      }
      const r = await recordCart(session.sub, lines, subtotal);
      return NextResponse.json({ success: true, tracked: r.version > 0 });
    }

    return NextResponse.json({ success: false, error: "Invalid track type" }, { status: 400 });
  } catch {
    // Tracking must never break the storefront
    return NextResponse.json({ success: true, skipped: "unavailable" });
  }
}
