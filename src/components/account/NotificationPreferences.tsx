"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, MessageCircle, Loader2 } from "lucide-react";

type ConsentState = "granted" | "withdrawn" | "none";
type Channel = "whatsapp" | "browser_push";

interface PrefsResponse {
  consent: Record<Channel, { state: ConsentState; recordedAt?: string }>;
  preferences: { cart: boolean; interest: boolean; repeat: boolean };
  activePushDevices: number;
  available: Record<Channel, boolean>;
  /** Reminder types the store actually runs; only these are offered */
  activeTypes: Array<"cart" | "interest" | "repeat">;
  hasValidMobile: boolean;
  consentText: Record<Channel, string>;
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const raw = window.atob((base64String + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function Switch({ checked, disabled, onChange, labelledBy }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; labelledBy: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative shrink-0 w-12 h-7 rounded-full transition-colors duration-fast disabled:opacity-50 ${checked ? "bg-[#2F6B3A]" : "bg-stone-300"}`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform duration-fast ease-standard ${checked ? "translate-x-5" : ""}`}
      />
    </button>
  );
}

/**
 * Reminder consent for the signed-in customer. Each change is saved immediately and recorded with
 * the wording shown here; turning a channel off also cancels anything already queued.
 */
export function NotificationPreferences() {
  const [data, setData] = useState<PrefsResponse | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/customers/notification-preferences", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error();
      setData(json);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const put = async (key: string, body: Record<string, unknown>, okText: string) => {
    setBusy(key);
    setMessage(null);
    try {
      const res = await fetch("/api/customers/notification-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setMessage({ tone: "error", text: json.error || "Couldn't save. Try again." });
      } else {
        setMessage({ tone: "ok", text: okText });
      }
      await load();
    } catch {
      setMessage({ tone: "error", text: "Network error. Try again." });
    } finally {
      setBusy(null);
    }
  };

  const turnOnBrowser = async () => {
    setBusy("browser_push");
    setMessage(null);
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator)) throw new Error("This browser doesn't support notifications.");
      const cfg = await fetch("/api/notifications/public-config").then((r) => r.json());
      const key = cfg?.config?.vapidPublicKey;
      if (!key) throw new Error("Browser notifications aren't available yet.");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("Notifications are blocked for this site in your browser settings.");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));
      const res = await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), consent: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error || "Couldn't turn on notifications.");
      setMessage({ tone: "ok", text: "Browser reminders are on for this device." });
      await load();
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Couldn't turn on notifications." });
    } finally {
      setBusy(null);
    }
  };

  if (loadError) {
    return (
      <section aria-labelledby="notif-heading" className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6">
        <h3 id="notif-heading" className="font-serif text-lg font-bold text-[#1E1916]">Reminders</h3>
        <p className="text-sm text-stone-500 mt-1">
          Your reminder settings couldn&apos;t load.{" "}
          <button type="button" onClick={load} className="font-semibold text-[#B81D24] underline underline-offset-2">
            Try again
          </button>
        </p>
      </section>
    );
  }
  if (!data) {
    return (
      <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 text-sm text-stone-500 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin motion-status" aria-hidden="true" /> Loading reminder settings…
      </section>
    );
  }

  const wa = data.consent.whatsapp.state === "granted";
  const push = data.consent.browser_push.state === "granted";
  const showWa = data.available.whatsapp || wa;
  const showPush = data.available.browser_push || push;
  const anyOn = wa || push;
  const typeChoices = (
    [
      ["cart", "Items left in my cart"],
      ["interest", "Products I looked at"],
    ] as const
  ).filter(([cat]) => data.activeTypes.includes(cat));

  return (
    <section aria-labelledby="notif-heading" className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 space-y-5">
      <div>
        <h3 id="notif-heading" className="font-serif text-lg font-bold text-[#1E1916]">Reminders</h3>
        <p className="text-xs sm:text-sm text-stone-500 mt-0.5">Off unless you turn them on. You can change this any time.</p>
      </div>

      {!showWa && !showPush && (
        <p className="text-sm text-stone-500 rounded-xl bg-stone-50 border border-stone-100 p-3.5">
          Cart and product reminders aren&apos;t offered by the store yet.
        </p>
      )}

      {showWa && (
        <div className="flex items-start gap-3.5">
          <span className="w-9 h-9 shrink-0 rounded-xl bg-[#EEF5EF] text-[#2F6B3A] flex items-center justify-center" aria-hidden="true">
            <MessageCircle className="w-4.5 h-4.5" />
          </span>
          <div className="flex-1 min-w-0">
            <p id="notif-wa" className="text-sm font-semibold text-[#1E1916]">WhatsApp reminders</p>
            <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{data.consentText.whatsapp}</p>
            {!data.hasValidMobile && !wa && (
              <p className="text-xs text-[#7A5F14] mt-1">Add a valid mobile number to your profile to turn this on.</p>
            )}
          </div>
          <Switch
            checked={wa}
            labelledBy="notif-wa"
            disabled={busy !== null || (!wa && (!data.hasValidMobile || !data.available.whatsapp))}
            onChange={(v) => put("whatsapp", { channel: "whatsapp", granted: v }, v ? "WhatsApp reminders are on." : "WhatsApp reminders are off.")}
          />
        </div>
      )}

      {showPush && (
        <div className="flex items-start gap-3.5">
          <span className="w-9 h-9 shrink-0 rounded-xl bg-[#FBF7EA] text-[#7A5F14] flex items-center justify-center" aria-hidden="true">
            <Bell className="w-4.5 h-4.5" />
          </span>
          <div className="flex-1 min-w-0">
            <p id="notif-push" className="text-sm font-semibold text-[#1E1916]">Browser notifications</p>
            <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{data.consentText.browser_push}</p>
            {push && (
              <p className="text-xs text-stone-500 mt-1">
                On for {data.activePushDevices} device{data.activePushDevices === 1 ? "" : "s"}.
                {data.available.browser_push && (
                  <>
                    {" "}
                    <button type="button" onClick={turnOnBrowser} disabled={busy !== null} className="font-semibold text-[#B81D24] underline underline-offset-2">
                      Add this device
                    </button>
                  </>
                )}
              </p>
            )}
          </div>
          <Switch
            checked={push}
            labelledBy="notif-push"
            disabled={busy !== null || (!push && !data.available.browser_push)}
            onChange={(v) => (v ? turnOnBrowser() : put("browser_push", { channel: "browser_push", granted: false }, "Browser notifications are off."))}
          />
        </div>
      )}

      {anyOn && typeChoices.length > 0 && (
        <div role="group" aria-labelledby="notif-types" className="pt-4 border-t border-stone-100">
          <p id="notif-types" className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-1">Remind me about</p>
          {typeChoices.map(([cat, label]) => (
            <label key={cat} className="flex items-center gap-3 min-h-[40px] text-sm text-[#1E1916] cursor-pointer">
              <input
                type="checkbox"
                className="w-4.5 h-4.5 accent-[#B81D24]"
                checked={data.preferences[cat]}
                disabled={busy !== null}
                onChange={(e) => put(cat, { category: cat, enabled: e.target.checked }, "Saved.")}
              />
              {label}
            </label>
          ))}
        </div>
      )}

      <p aria-live="polite" className={`text-xs min-h-[1rem] ${message?.tone === "error" ? "text-[#96141A]" : "text-[#2F6B3A]"}`}>
        {busy ? "Saving…" : message?.text}
      </p>
    </section>
  );
}
