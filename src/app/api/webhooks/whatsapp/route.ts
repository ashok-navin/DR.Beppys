import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { applyWhatsAppStatus, withdrawWhatsAppByPhone } from "@/lib/notification-engine";
import { isOptOutMessage } from "@/lib/notification-rules";
import { verifyMetaSignature } from "@/lib/notification-channels";

export const dynamic = "force-dynamic";

/** Meta's subscription handshake: echo hub.challenge when the verify token matches. */
export async function GET(req: NextRequest) {
  const p = new URL(req.url).searchParams;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  const token = Buffer.from(p.get("hub.verify_token") || "");
  const want = Buffer.from(expected || "");
  const ok = want.length > 0 && p.get("hub.mode") === "subscribe" && token.length === want.length && crypto.timingSafeEqual(token, want);
  if (!ok) return new NextResponse("Forbidden", { status: 403 });
  return new NextResponse(p.get("hub.challenge") || "", { status: 200, headers: { "Content-Type": "text/plain" } });
}

type MetaPayload = {
  entry?: {
    changes?: {
      value?: {
        statuses?: { id?: string; status?: string; timestamp?: string }[];
        messages?: { from?: string; type?: string; text?: { body?: string }; button?: { text?: string } }[];
      };
    }[];
  }[];
};

/** Delivery receipts update attempts; a STOP reply withdraws WhatsApp consent for that number. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET?.trim())) {
    return NextResponse.json({ success: false }, { status: 401 });
  }
  let payload: MetaPayload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }

  let statuses = 0;
  let optOuts = 0;
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const s of change.value?.statuses ?? []) {
        if (!s.id || !s.status) continue;
        const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
        if (await applyWhatsAppStatus(s.id, s.status, at)) statuses++;
      }
      for (const m of change.value?.messages ?? []) {
        const text = m.text?.body ?? m.button?.text;
        if (m.from && isOptOutMessage(text)) optOuts += await withdrawWhatsAppByPhone(m.from);
      }
    }
  }
  // Always 200 for a valid signature so Meta doesn't retry receipts we've already handled
  return NextResponse.json({ success: true, statuses, optOuts });
}
