import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/session";
import { hasPermission, requiredApiPermission, requiredPagePermission } from "@/lib/permissions";
import { recordAdminAction } from "@/lib/audit-log";
import { catalogEntryExists } from "@/lib/catalog-existence";

/**
 * Central access control.
 *  - /admin/* pages need a valid admin session cookie (except /admin/login).
 *  - /api/* is ADMIN-ONLY by default. Only the endpoints listed below are reachable without an admin session.
 *    "route" entries are public at this layer but enforce their own checks inside the route handler
 *    (customer session, ownership, role-dependent output, ...).
 */
export const config = {
  runtime: "nodejs",
  matcher: ["/api/:path*", "/admin/:path*", "/product/:slug", "/category/:slug"],
};

const PUBLIC_GET = [
  "/api/products",
  "/api/categories",
  "/api/combos",
  "/api/reviews",
  "/api/coupons", // route returns only active coupons / validates a code
  "/api/spotlight",
  "/api/everyday-needs",
  "/api/settings", // route strips private fields for non-admins
  "/api/blog",
  "/api/blog/categories",
  "/api/pages",
  "/api/navigation",
  "/api/auth/google",
  "/api/auth/callback/google",
  "/api/customers", // route: lookup is minimal, full list is admin-only
  "/api/orders", // route: ?mine=1 needs a customer session, everything else is admin-only
  "/api/customers/me",
  "/api/customers/addresses", // route: requires a customer session; only the owner's addresses
  "/api/orders/status", // route: needs the unguessable Razorpay order id; returns minimal state
  "/api/orders/track", // route: signed order token or the owning customer's session
  "/api/notifications/public-config", // storefront widget config (no secrets)
  "/api/notifications/subscribe", // route: returns nothing without a customer session
  "/api/cron/notifications", // route: requires CRON_SECRET bearer token or an admin session
  "/api/customers/notification-preferences", // route: requires a customer session; only their own
  "/api/webhooks/whatsapp", // route: Meta's verify-token handshake (WHATSAPP_VERIFY_TOKEN)
];

const PUBLIC_POST = [
  "/api/orders", // storefront checkout (server re-prices and verifies payment)
  "/api/customers", // sign-up
  "/api/customers/login",
  "/api/customers/logout",
  "/api/customers/forgot",
  "/api/customers/reset",
  "/api/contact",
  "/api/wholesale",
  "/api/subscribers",
  "/api/create-order",
  "/api/checkout-feedback",
  "/api/admin/login",
  "/api/admin/logout",
  "/api/razorpay-webhook", // authenticated by Razorpay's HMAC signature inside the route
  "/api/coupons", // route: only action "validate" is public
  "/api/reviews", // route: non-admin reviews are stored as pending
  "/api/notifications/subscribe", // route: requires a customer session
  "/api/notifications/track", // route: requires a customer session
  "/api/cron/notifications", // route: requires CRON_SECRET bearer token or an admin session
  "/api/customers/addresses", // route: requires a customer session
  "/api/webhooks/whatsapp", // route: X-Hub-Signature-256 HMAC (WHATSAPP_APP_SECRET) checked on the raw body
  "/api/notifications/click", // route: only records a click for a signed attempt id
  "/api/assistant/chat", // route: shopping assistant; rate-limited, catalogue-only, stores nothing
];

const PUBLIC_PUT = [
  "/api/customers", // route: a customer may only update their own profile
  "/api/customers/notification-preferences", // route: requires a customer session; only their own
  "/api/customers/addresses", // route: requires a customer session; only the owner's addresses
];

const PUBLIC_DELETE = [
  "/api/notifications/subscribe", // route: requires a customer session; only their own device
  "/api/customers/addresses", // route: requires a customer session; only the owner's addresses
];

function matches(list: string[], pathname: string): boolean {
  return list.some((p) => pathname === p || pathname === p + "/");
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const method = req.method.toUpperCase();

  // ---- Product / category pages: unknown slugs get a real 404 status ----
  const catalog = pathname.match(/^\/(product|category)\/([^/]+)\/?$/);
  if (catalog && (method === "GET" || method === "HEAD")) {
    let slug = catalog[2];
    try {
      slug = decodeURIComponent(slug);
    } catch {
      // malformed escape: look up as-is
    }
    if (!(await catalogEntryExists(catalog[1] as "product" | "category", slug))) {
      // Any path without a route renders app/not-found.tsx
      return NextResponse.rewrite(new URL("/__not-found", req.url), { status: 404 });
    }
    return NextResponse.next();
  }

  // ---- Admin pages ----
  if (pathname.startsWith("/admin")) {
    if (pathname === "/admin/login" || pathname === "/admin/login/") return NextResponse.next();
    const session = getAdminSession(req);
    if (!session) {
      const url = req.nextUrl.clone();
      url.pathname = "/admin/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    // Role check: pages a role cannot use send it back to the dashboard with a notice
    const needed = requiredPagePermission(pathname);
    if (needed && !hasPermission(session.adminRole, needed)) {
      const url = req.nextUrl.clone();
      url.pathname = "/admin/dashboard";
      url.search = "?denied=1";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // ---- API ----
  if (method === "OPTIONS") return NextResponse.next();

  const isPublic =
    ((method === "GET" || method === "HEAD") && matches(PUBLIC_GET, pathname)) ||
    (method === "POST" && matches(PUBLIC_POST, pathname)) ||
    (method === "PUT" && matches(PUBLIC_PUT, pathname)) ||
    (method === "DELETE" && matches(PUBLIC_DELETE, pathname));

  if (isPublic) return NextResponse.next();

  const admin = getAdminSession(req);
  if (admin) {
    const needed = requiredApiPermission(pathname, method);
    if (needed && !hasPermission(admin.adminRole, needed)) {
      return NextResponse.json(
        { success: false, error: "Your role does not allow this action.", permission: needed },
        { status: 403 }
      );
    }
    // Audit trail: who attempted which change, when (outcome is recorded by the feature, e.g. order history)
    if (method !== "GET" && method !== "HEAD") {
      recordAdminAction({
        actorEmail: admin.email || admin.sub,
        actorRole: admin.adminRole,
        action: method,
        target: pathname + (req.nextUrl.search || ""),
        ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
      });
    }
    return NextResponse.next();
  }

  return NextResponse.json(
    { success: false, error: "Unauthorized. Please sign in as admin." },
    { status: 401 }
  );
}
