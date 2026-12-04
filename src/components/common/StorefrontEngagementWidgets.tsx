"use client";

import React, { useEffect, useState, useRef } from "react";
import { usePathname } from "next/navigation";
import { Bell, MessageCircle, Phone, X } from "lucide-react";
import { useCart } from "@/context/CartContext";

interface PublicEngagementConfig {
  showFloatingWidgets: boolean;
  floatingWhatsappNumber: string;
  floatingCallNumber: string;
  defaultGreeting: string;
  /** Web Push can really send (VAPID set and a reminder type configured) */
  browserPushEnabled: boolean;
  vapidPublicKey: string;
  consentText?: { browser_push?: string };
}

interface CustomerSessionInfo {
  id: string;
  name: string;
  email: string;
  phone?: string;
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export const StorefrontEngagementWidgets: React.FC = () => {
  const pathname = usePathname();
  const { cart, subtotal } = useCart();

  const [config, setConfig] = useState<PublicEngagementConfig | null>(null);
  const [customer, setCustomer] = useState<CustomerSessionInfo | null>(null);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [pushError, setPushError] = useState("");

  const isAdminRoute = pathname?.startsWith("/admin");
  const lastCartFingerprintRef = useRef<string>("");

  // Load public engagement config + current signed-in customer
  useEffect(() => {
    if (isAdminRoute) return;

    fetch("/api/notifications/public-config")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.config) setConfig(d.config);
      })
      .catch(() => {});

    fetch("/api/customers/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.success && d.customer) {
          setCustomer(d.customer);
        } else {
          setCustomer(null);
        }
      })
      .catch(() => setCustomer(null));
  }, [isAdminRoute, pathname]);

  // Offer browser reminders to signed-in shoppers only when they can really be sent.
  // Nothing is subscribed or recorded until the shopper clicks "Turn on".
  useEffect(() => {
    if (isAdminRoute || !config?.browserPushEnabled || !config.vapidPublicKey || !customer) return;
    if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) return;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem("drbeepys_push_prompt_dismissed") === "1";
    } catch {}
    if (Notification.permission === "default" && !dismissed) setShowPushPrompt(true);
  }, [isAdminRoute, config, customer]);

  // Sync cart changes to server for Cart Abandonment WhatsApp reminders when logged-in with mobile number
  useEffect(() => {
    if (isAdminRoute || !customer) return;
    const fingerprint = JSON.stringify(
      cart.map((c) => `${c.product.id}:${c.selectedWeight || ""}:${c.quantity}`)
    );
    if (fingerprint === lastCartFingerprintRef.current) return;

    const timer = setTimeout(() => {
      lastCartFingerprintRef.current = fingerprint;
      fetch("/api/notifications/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "cart_update",
          items: cart.map((c) => ({
            productId: c.product.id,
            productName: c.product.name,
            weight: c.selectedWeight || c.product.weight,
            price: c.product.price,
            quantity: c.quantity,
            image: c.product.image,
          })),
          subtotal,
        }),
      }).catch(() => {});
    }, 1500);

    return () => clearTimeout(timer);
  }, [cart, subtotal, customer, isAdminRoute]);

  const dismissPushPrompt = () => {
    setShowPushPrompt(false);
    try {
      localStorage.setItem("drbeepys_push_prompt_dismissed", "1");
    } catch {}
  };

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window) || !config?.vapidPublicKey) return;
    setSubscribing(true);
    setPushError("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setShowPushPrompt(false);
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub =
        (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey) }));
      const res = await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), consent: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setPushError(data.error || "Couldn't turn on notifications. Try again from your account.");
        return;
      }
      setShowPushPrompt(false);
    } catch {
      setPushError("This browser couldn't turn on notifications.");
    } finally {
      setSubscribing(false);
    }
  };

  if (isAdminRoute) return null;

  const waDigits = (config?.floatingWhatsappNumber || "").replace(/\D/g, "");
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
        config?.defaultGreeting || "Hi Dr Beppy's! I would like help with your products."
      )}`
    : "";
  const callNumber = config?.floatingCallNumber || "";
  const telHref = callNumber ? `tel:${callNumber.replace(/\s+/g, "")}` : "";
  // Hidden until real contact numbers are configured in Admin (no placeholder numbers)
  const showFloating = config ? config.showFloatingWidgets : false;

  return (
    <>
      {/* Browser Notification Opt-in Banner for Signed-In Shoppers */}
      {showPushPrompt && customer && (
        <div className="fixed bottom-24 left-4 lg:bottom-6 lg:left-6 z-40 max-w-xs bg-[#1E1916] text-[#FAF8F4] rounded-2xl border border-[#C59B27]/50 shadow-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-[#E8D399]">
              <Bell className="w-4 h-4 shrink-0" />
              <p className="text-xs font-bold">Cart &amp; product reminders</p>
            </div>
            <button
              type="button"
              onClick={dismissPushPrompt}
              className="w-8 h-8 -m-1.5 flex items-center justify-center text-stone-400 hover:text-white cursor-pointer"
              aria-label="Dismiss notification prompt"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-[#CFC6B8] leading-relaxed">
            {config?.consentText?.browser_push ||
              "Show browser notifications on this device about my cart and products I viewed. I can turn this off in my account at any time."}
          </p>
          {pushError && (
            <p role="alert" className="text-[11px] text-[#F3B4B7]">
              {pushError}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleEnableBrowserAlerts}
              disabled={subscribing}
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#B81D24] hover:bg-[#96141A] text-white text-xs font-bold cursor-pointer transition-colors disabled:opacity-60"
            >
              {subscribing ? "Turning on…" : "Turn on"}
            </button>
            <button
              type="button"
              onClick={dismissPushPrompt}
              className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-[#CFC6B8] text-xs font-semibold cursor-pointer"
            >
              No thanks
            </button>
          </div>
        </div>
      )}

      {/* Floating WhatsApp & Call Icons on Main Customer Pages */}
      {showFloating && (waHref || telHref) && (
        <div
          aria-label="Direct Customer Support Actions"
          className="fixed bottom-[calc(5rem+var(--assistant-offset,0px))] right-4 lg:bottom-[calc(1.5rem+var(--assistant-offset,0px))] lg:right-6 z-40 flex flex-col gap-2.5 items-end"
        >
          {telHref && (
            <a
              href={telHref}
              title={`Call ${callNumber}`}
              aria-label={`Call ${callNumber}`}
              className="group flex items-center gap-2 rounded-full bg-[#1E1916] hover:bg-[#B81D24] text-[#FAF8F4] border border-[#C59B27]/50 shadow-[0_6px_22px_rgba(30,25,22,0.28)] px-3.5 py-3 transition-all duration-200 hover:scale-105"
            >
              <Phone className="w-5 h-5 text-[#E8D399]" />
              <span className="hidden group-hover:inline-block text-xs font-bold pr-1 whitespace-nowrap">
                Call Us
              </span>
            </a>
          )}

          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              title="Chat with Dr Beppy's on WhatsApp"
              aria-label="Chat on WhatsApp"
              className="group flex items-center gap-2 rounded-full bg-[#25D366] hover:bg-[#1EB956] text-white shadow-[0_6px_22px_rgba(37,211,102,0.38)] px-3.5 py-3 transition-all duration-200 hover:scale-105"
            >
              <MessageCircle className="w-5 h-5 fill-white/15" />
              <span className="hidden group-hover:inline-block text-xs font-bold pr-1 whitespace-nowrap">
                WhatsApp
              </span>
            </a>
          )}
        </div>
      )}
    </>
  );
};

