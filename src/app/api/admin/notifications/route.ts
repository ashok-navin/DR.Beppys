import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/session";
import {
  createManualResaleCycle,
  dispatchSingleWhatsAppReminder,
  getNotificationsDashboardData,
  updateNotificationSettingsInDb,
} from "@/lib/notifications-store";
import { createPushCampaign, getEngineOverview, processDueNotifications, updateEngineConfig } from "@/lib/notification-engine";
import { isDatabaseConfigured } from "@/lib/data-mode";
import { getWhatsAppServiceStatus } from "@/lib/whatsapp-service";
import { getPushServiceStatus } from "@/lib/push-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!getAdminSession(req)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const [data, engine] = await Promise.all([getNotificationsDashboardData(), getEngineOverview()]);
  const whatsappStatus = getWhatsAppServiceStatus(data.settings.whatsapp);
  const pushStatus = getPushServiceStatus(data.settings.browserPush);

  return NextResponse.json({
    success: true,
    ...data,
    whatsappStatus,
    pushStatus,
    // Consent-first engine (Phase 5): settings readiness, queue, attempts, consent counts
    engine,
  });
}

export async function PUT(req: NextRequest) {
  if (!getAdminSession(req)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    if (body && typeof body === "object" && "engineConfig" in body) {
      const session = getAdminSession(req)!;
      const config = await updateEngineConfig(body.engineConfig, session.email || session.sub);
      return NextResponse.json({ success: true, engine: { ...(await getEngineOverview()), config } });
    }
    const updated = await updateNotificationSettingsInDb(body);
    return NextResponse.json({
      success: true,
      settings: updated,
      whatsappStatus: getWhatsAppServiceStatus(updated.whatsapp),
      pushStatus: getPushServiceStatus(updated.browserPush),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update notification settings" },
      { status: 400 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!getAdminSession(req)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "send_single") {
      const category = body.category as "non_purchased" | "cart" | "resale";
      const recordId = String(body.recordId || "");
      if (!category || !recordId) {
        return NextResponse.json({ success: false, error: "category and recordId required" }, { status: 400 });
      }
      // Manual reminders only prepare a wa.me link for staff to send by hand. Automatic WhatsApp sending
      // goes through the consent-checked engine with approved templates.
      const settingsNow = (await getNotificationsDashboardData()).settings;
      if (getWhatsAppServiceStatus(settingsNow.whatsapp).mode === "live") {
        return NextResponse.json(
          { success: false, error: "Direct sending is off: WhatsApp messages now go through approved templates for customers who opted in." },
          { status: 409 }
        );
      }
      const res = await dispatchSingleWhatsAppReminder(category, recordId);
      return NextResponse.json({ success: res.ok, ...res });
    }

    if (action === "process_due") {
      const summary = await processDueNotifications();
      return NextResponse.json({ success: true, summary });
    }

    if (action === "send_browser_campaign") {
      if (!body.title || !body.body) {
        return NextResponse.json({ success: false, error: "Title and message body are required" }, { status: 400 });
      }
      // Queued for customers who turned browser notifications on; each is re-checked before sending
      const session = getAdminSession(req)!;
      const result = await createPushCampaign({
        title: String(body.title),
        body: String(body.body),
        url: body.targetUrl ? String(body.targetUrl) : "/",
        actor: session.email || session.sub,
      });
      if (!result.ok) return NextResponse.json({ success: false, error: result.error }, { status: 409 });
      return NextResponse.json({ success: true, campaign: { id: result.campaignId, queued: result.queued } });
    }

    if (action === "add_manual_resale" && isDatabaseConfigured()) {
      return NextResponse.json(
        { success: false, error: "Repeat-purchase reminders are paused until the client decides how they should work." },
        { status: 409 }
      );
    }

    if (action === "add_manual_resale") {
      if (!body.customerPhone || !body.productName) {
        return NextResponse.json(
          { success: false, error: "Customer mobile number and product name are required" },
          { status: 400 }
        );
      }
      const cycle = await createManualResaleCycle({
        customerName: String(body.customerName || "Valued Customer"),
        customerPhone: String(body.customerPhone),
        customerEmail: body.customerEmail ? String(body.customerEmail) : undefined,
        productId: String(body.productId || `manual-${Date.now()}`),
        productName: String(body.productName),
        productSlug: body.productSlug ? String(body.productSlug) : undefined,
        purchaseDate: body.purchaseDate ? String(body.purchaseDate) : undefined,
        usageDurationDays: Number(body.usageDurationDays || 90),
        remindDaysBefore: body.remindDaysBefore !== undefined ? Number(body.remindDaysBefore) : undefined,
      });
      return NextResponse.json({ success: true, cycle });
    }

    return NextResponse.json({ success: false, error: "Unknown notification action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Notification action failed" },
      { status: 500 }
    );
  }
}

