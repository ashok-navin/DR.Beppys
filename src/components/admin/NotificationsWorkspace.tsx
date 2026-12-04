"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  Bell,
  MessageCircle,
  ShoppingCart,
  RefreshCw,
  Eye,
  Send,
  Save,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Phone,
  Clock,
  Sparkles,
  Plus,
} from "lucide-react";
import {
  BrowserPushCampaign,
  CartAbandonmentRecord,
  NonPurchasedEvent,
  NotificationLogItem,
  NotificationSettings,
  Product,
  PushSubscriptionRecord,
  ResaleCycleRecord,
} from "@/types";

export type NotificationTab = "overview" | "non-purchased" | "browser" | "cart" | "resale";

interface DashboardPayload {
  settings: NotificationSettings;
  nonPurchased: NonPurchasedEvent[];
  cartAbandonments: CartAbandonmentRecord[];
  pushSubscriptions: PushSubscriptionRecord[];
  browserCampaigns: BrowserPushCampaign[];
  resaleCycles: ResaleCycleRecord[];
  logs: NotificationLogItem[];
  whatsappStatus: { configured: boolean; provider: string; mode: "live" | "provision" };
  pushStatus: { browserNotificationApiSupported: boolean; vapidConfigured: boolean; mode: "vapid" | "live_browser" };
}

const TABS: { id: NotificationTab; label: string; href: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "API & Storefront Icons", href: "/admin/notifications", icon: Bell },
  { id: "non-purchased", label: "1. Non-Purchased", href: "/admin/notifications/non-purchased", icon: Eye },
  { id: "browser", label: "2. Browser Push", href: "/admin/notifications/browser", icon: Sparkles },
  { id: "cart", label: "3. Cart Products", href: "/admin/notifications/cart", icon: ShoppingCart },
  { id: "resale", label: "4. Resale Cycles", href: "/admin/notifications/resale", icon: RefreshCw },
];

const inputCls =
  "w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]/70 text-[#1E1916] focus:outline-none focus:border-[#B81D24] focus:bg-white transition-all";

export const NotificationsWorkspace: React.FC<{ activeTab: NotificationTab }> = ({ activeTab }) => {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [runningCron, setRunningCron] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Browser campaign composer state
  const [pushTitle, setPushTitle] = useState("Fresh Batch Now Live at Dr Beppy's");
  const [pushBody, setPushBody] = useState("Explore pure Neem Wood Combs & fresh 8 Herbs Thailam today.");
  const [pushUrl, setPushUrl] = useState("/shop");
  const [pushAudience, setPushAudience] = useState<"all_subscribed" | "logged_in_only">("logged_in_only");
  const [sendingPush, setSendingPush] = useState(false);

  // Manual resale cycle entry
  const [manualResale, setManualResale] = useState({
    customerName: "",
    customerPhone: "",
    productId: "",
    usageDurationDays: "90",
  });
  const [savingResale, setSavingResale] = useState(false);

  const notify = (type: "success" | "error" | "info", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [notifRes, prodRes] = await Promise.all([
        fetch("/api/admin/notifications"),
        fetch("/api/products"),
      ]);
      const notifJson = await notifRes.json();
      if (notifJson.success) {
        setData(notifJson);
        setSettings(notifJson.settings);
      }
      const prodJson = await prodRes.json();
      if (prodJson.success && Array.isArray(prodJson.products)) {
        setProducts(prodJson.products);
        if (prodJson.products.length > 0 && !manualResale.productId) {
          setManualResale((prev) => ({ ...prev, productId: prodJson.products[0].id }));
        }
      }
    } catch {
      notify("error", "Could not load notification settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (json.success) {
        setSettings(json.settings);
        notify("success", "Notification settings & templates saved cleanly.");
        await loadAll();
      } else {
        notify("error", json.error || "Failed to save settings.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSendSingle = async (category: "non_purchased" | "cart" | "resale", recordId: string) => {
    setBusyId(recordId);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_single", category, recordId }),
      });
      const json = await res.json();
      if (json.success) {
        notify(
          "success",
          json.mode === "live"
            ? "WhatsApp reminder delivered via configured API!"
            : "Queued in Provision Mode! Use the wa.me button in logs or connect WhatsApp Cloud API for auto-dispatch."
        );
      } else {
        notify("error", json.error || "Failed to send WhatsApp reminder.");
      }
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleRunDueCheck = async (category?: "non_purchased" | "cart" | "resale") => {
    setRunningCron(true);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "process_due", category }),
      });
      const json = await res.json();
      if (json.success) {
        notify(
          "info",
          json.summary.heldForConsent
            ? `${json.summary.heldForConsent} due reminder(s) held: automated WhatsApp sending needs customer opt-in records, which are not set up yet.`
            : `Processed ${json.summary.processed} due record(s): ${json.summary.sent} dispatched, ${json.summary.failed} failed.`
        );
        await loadAll();
      }
    } finally {
      setRunningCron(false);
    }
  };

  const handleBroadcastBrowserPush = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingPush(true);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_browser_campaign",
          title: pushTitle,
          body: pushBody,
          targetUrl: pushUrl,
          audience: pushAudience,
        }),
      });
      const json = await res.json();
      if (json.success) {
        notify(
          "success",
          `Browser push campaign queued for ${json.campaign.sentCount} opted-in customer(s)! Active logged-in sessions will display it via Service Worker.`
        );
        await loadAll();
      } else {
        notify("error", json.error || "Failed to broadcast browser notification.");
      }
    } finally {
      setSendingPush(false);
    }
  };

  const handleUpdateProductUsageDays = async (productId: string, daysText: string) => {
    const days = Math.max(0, Number(daysText) || 0);
    setBusyId(`prod-${productId}`);
    try {
      const res = await fetch("/api/products", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: productId, usageDurationDays: days }),
      });
      const json = await res.json();
      if (json.success) {
        setProducts((prev) =>
          prev.map((p) => (p.id === productId ? { ...p, usageDurationDays: days } : p))
        );
        notify("success", `Updated consumption cycle to ${days} days.`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleAddManualResale = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === manualResale.productId);
    if (!prod || !manualResale.customerPhone.trim()) {
      notify("error", "Enter customer mobile number and select a product.");
      return;
    }
    setSavingResale(true);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_manual_resale",
          customerName: manualResale.customerName || "Customer",
          customerPhone: manualResale.customerPhone,
          productId: prod.id,
          productName: prod.name,
          productSlug: prod.slug,
          usageDurationDays: Number(manualResale.usageDurationDays) || 90,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setManualResale((p) => ({ ...p, customerName: "", customerPhone: "" }));
        notify("success", "Resale cycle scheduled cleanly.");
        await loadAll();
      } else {
        notify("error", json.error || "Could not schedule resale cycle.");
      }
    } finally {
      setSavingResale(false);
    }
  };

  return (
    <AdminShell>
      <div className="max-w-7xl mx-auto space-y-6 pb-12">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#9E7B1B]">
              Retention &amp; Customer Engagement Hub
            </p>
            <h1 className="text-2xl font-serif font-bold text-[#1E1916] mt-0.5">
              Notifications &amp; WhatsApp Automation
            </h1>
            <p className="text-xs text-[#66584E] mt-1">
              Manage browse reminders, browser push alerts, abandoned cart WhatsApp recovery, and consumable resale cycles.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.whatsappStatus && (
              <span
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 ${
                  data.whatsappStatus.configured
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-[#FBF7EA] text-[#9E7B1B] border-[#C59B27]/40"
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                {data.whatsappStatus.configured
                  ? `WhatsApp Live (${data.whatsappStatus.provider})`
                  : "WhatsApp Provision Mode"}
              </span>
            )}
            <button
              type="button"
              onClick={() => handleRunDueCheck()}
              disabled={runningCron}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1E1916] hover:bg-[#B81D24] text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
            >
              {runningCron ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5 text-[#E8D399]" />}
              Run Due Reminders Now
            </button>
          </div>
        </div>

        {/* Sub-navigation tabs matching the 4 sidebar sub-options */}
        <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-[#E8E1D3]">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <Link
                key={t.id}
                href={t.href}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  active
                    ? "bg-[#B81D24] text-white shadow-xs"
                    : "text-[#66584E] hover:bg-[#FAF8F4] hover:text-[#1E1916]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </Link>
            );
          })}
        </div>

        {toast && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              toast.type === "error"
                ? "bg-red-50 border-red-200 text-red-700"
                : toast.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-[#FBF7EA] border-[#C59B27]/40 text-[#9E7B1B]"
            }`}
          >
            {toast.type === "error" ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        )}

        {loading || !settings || !data ? (
          <div className="bg-white rounded-2xl border border-[#E8E1D3] p-12 flex items-center justify-center gap-3 text-sm text-[#66584E]">
            <Loader2 className="w-5 h-5 animate-spin text-[#B81D24]" />
            <span>Loading notification queues and templates...</span>
          </div>
        ) : (
          <>
            {/* OVERVIEW / STOREFRONT ICONS & WHATSAPP API PROVISION */}
            {activeTab === "overview" && (
              <form onSubmit={handleSaveSettings} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl border border-[#E8E1D3] p-4">
                    <p className="text-[11px] font-bold uppercase text-[#9E7B1B]">Non-Purchased Views</p>
                    <p className="text-2xl font-bold text-[#1E1916] mt-1">{data.nonPurchased.length}</p>
                    <p className="text-xs text-[#66584E] mt-0.5">Tracked browse reminders</p>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#E8E1D3] p-4">
                    <p className="text-[11px] font-bold uppercase text-[#9E7B1B]">Browser Push Opt-Ins</p>
                    <p className="text-2xl font-bold text-[#1E1916] mt-1">{data.pushSubscriptions.length}</p>
                    <p className="text-xs text-[#66584E] mt-0.5">Logged-in browser subscribers</p>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#E8E1D3] p-4">
                    <p className="text-[11px] font-bold uppercase text-[#9E7B1B]">Cart Abandonments</p>
                    <p className="text-2xl font-bold text-[#1E1916] mt-1">
                      {data.cartAbandonments.filter((c) => c.status === "active" || c.status === "sent").length}
                    </p>
                    <p className="text-xs text-[#66584E] mt-0.5">Waiting cart recovery</p>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#E8E1D3] p-4">
                    <p className="text-[11px] font-bold uppercase text-[#9E7B1B]">Resale Cycles</p>
                    <p className="text-2xl font-bold text-[#1E1916] mt-1">{data.resaleCycles.length}</p>
                    <p className="text-xs text-[#66584E] mt-0.5">Scheduled repurchase alerts</p>
                  </div>
                </div>

                {/* Storefront Floating Icons */}
                <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E8E1D3]/60 pb-3">
                    <div>
                      <h2 className="font-bold text-[#1E1916] flex items-center gap-2">
                        <Phone className="w-4 h-4 text-[#B81D24]" />
                        Main Website Floating WhatsApp &amp; Call Icons
                      </h2>
                      <p className="text-xs text-[#66584E]">
                        Displayed on customer-facing storefront pages so shoppers can call or message Dr Beppy&apos;s instantly.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.whatsapp.showFloatingWidgets}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            whatsapp: { ...settings.whatsapp, showFloatingWidgets: e.target.checked },
                          })
                        }
                      />
                      <span>Show Floating Icons</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">
                        WhatsApp Support Number (with country code)
                      </label>
                      <input
                        value={settings.whatsapp.floatingWhatsappNumber}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            whatsapp: { ...settings.whatsapp, floatingWhatsappNumber: e.target.value },
                          })
                        }
                        placeholder="Country code + number, digits only"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">
                        Direct Call Phone Number
                      </label>
                      <input
                        value={settings.whatsapp.floatingCallNumber}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            whatsapp: { ...settings.whatsapp, floatingCallNumber: e.target.value },
                          })
                        }
                        placeholder="Phone number shown to customers"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">
                        Pre-filled Customer WhatsApp Greeting
                      </label>
                      <input
                        value={settings.whatsapp.defaultGreeting}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            whatsapp: { ...settings.whatsapp, defaultGreeting: e.target.value },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>
                </div>

                {/* WhatsApp API Credentials Provision */}
                <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-4">
                  <div className="border-b border-[#E8E1D3]/60 pb-3">
                    <h2 className="font-bold text-[#1E1916] flex items-center gap-2">
                      <MessageCircle className="w-4 h-4 text-emerald-600" />
                      WhatsApp Automation Gateway (Provision / Live API)
                    </h2>
                    <p className="text-xs text-[#66584E]">
                      Keep in Provision Mode while setting up, or connect Meta WhatsApp Cloud API / Interakt / AiSensy / WATI Webhook anytime.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Delivery Mode / Provider</label>
                      <select
                        value={settings.whatsapp.provider}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            whatsapp: {
                              ...settings.whatsapp,
                              provider: e.target.value as NotificationSettings["whatsapp"]["provider"],
                            },
                          })
                        }
                        className={inputCls}
                      >
                        <option value="provision">Provision Mode (Queue + Click-to-WhatsApp Links)</option>
                        <option value="meta_cloud">Meta WhatsApp Cloud API (Official Graph API)</option>
                        <option value="webhook">Custom WhatsApp Provider Webhook (AiSensy / Interakt / WATI / Twilio)</option>
                      </select>
                    </div>
                    <div>
                      <p className="block text-xs font-bold text-[#1E1916] mb-1">API access token</p>
                      <p className="text-xs text-stone-500 leading-relaxed rounded-xl bg-stone-50 border border-stone-200 px-3 py-2.5">
                        Kept only on the server for security. Set <code className="font-mono">WHATSAPP_ACCESS_TOKEN</code> in the
                        hosting environment.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Meta Phone Number ID</label>
                      <input
                        value={settings.whatsapp.phoneNumberId}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            whatsapp: { ...settings.whatsapp, phoneNumberId: e.target.value },
                          })
                        }
                        placeholder="Required for Meta Cloud API"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Custom Webhook URL</label>
                      <input
                        value={settings.whatsapp.webhookUrl}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            whatsapp: { ...settings.whatsapp, webhookUrl: e.target.value },
                          })
                        }
                        placeholder="https://your-whatsapp-provider.com/send"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#B81D24] hover:bg-[#96141A] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                      Save Gateway &amp; Storefront Icon Settings
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* 1. NON-PURCHASED NOTIFICATION */}
            {activeTab === "non-purchased" && (
              <div className="space-y-6">
                <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E8E1D3]/60 pb-3">
                    <div>
                      <h2 className="font-bold text-[#1E1916]">1. Non-Purchased Browse Reminder Settings</h2>
                      <p className="text-xs text-[#66584E]">
                        Automatically follows up via WhatsApp when a logged-in shopper views products but leaves without buying.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.nonPurchased.enabled}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            nonPurchased: { ...settings.nonPurchased, enabled: e.target.checked },
                          })
                        }
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Wait Hours Before Sending Reminder</label>
                      <input
                        type="number"
                        min={1}
                        value={settings.nonPurchased.delayHours}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            nonPurchased: { ...settings.nonPurchased, delayHours: Number(e.target.value) || 4 },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Cooldown Hours (Avoid Repeat Spam)</label>
                      <input
                        type="number"
                        min={1}
                        value={settings.nonPurchased.cooldownHours}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            nonPurchased: { ...settings.nonPurchased, cooldownHours: Number(e.target.value) || 48 },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1E1916] mb-1">
                      WhatsApp Message Template (Vars: {"{{customerName}}, {{productName}}, {{productPrice}}, {{productUrl}}"})
                    </label>
                    <textarea
                      rows={3}
                      value={settings.nonPurchased.template}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          nonPurchased: { ...settings.nonPurchased, template: e.target.value },
                        })
                      }
                      className={inputCls}
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleRunDueCheck("non_purchased")}
                      disabled={runningCron}
                      className="px-4 py-2 rounded-xl border border-[#E8E1D3] text-xs font-bold text-[#1E1916] hover:bg-[#FAF8F4] cursor-pointer"
                    >
                      Process Due Browse Reminders
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#B81D24] text-white text-xs font-bold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" /> Save Settings
                    </button>
                  </div>
                </form>

                <QueueTable
                  title="Browsed Products Queue (Not Yet Purchased)"
                  emptyText="No non-purchased product views recorded yet. Signed-in shoppers with a mobile number viewing any product page are tracked automatically."
                  rows={data.nonPurchased.map((r) => ({
                    id: r.id,
                    customer: r.customerName,
                    phone: r.customerPhone,
                    item: `${r.productName} (Rs ${r.productPrice})`,
                    timing: `Viewed ${new Date(r.viewedAt).toLocaleString("en-IN")} | Due ${new Date(r.reminderScheduledAt).toLocaleString("en-IN")}`,
                    status: r.status,
                  }))}
                  busyId={busyId}
                  onSend={(id) => handleSendSingle("non_purchased", id)}
                />
              </div>
            )}

            {/* 2. BROWSER NOTIFICATIONS */}
            {activeTab === "browser" && (
              <div className="space-y-6">
                <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E8E1D3]/60 pb-3">
                    <div>
                      <h2 className="font-bold text-[#1E1916]">2. Browser Push Notification Provision</h2>
                      <p className="text-xs text-[#66584E]">
                        Prompts logged-in browser users to enable notifications via Service Worker (/sw.js) and supports VAPID Web Push keys.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.browserPush.enabled}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            browserPush: { ...settings.browserPush, enabled: e.target.checked },
                          })
                        }
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Welcome Prompt Title</label>
                      <input
                        value={settings.browserPush.welcomeTitle}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            browserPush: { ...settings.browserPush, welcomeTitle: e.target.value },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Welcome Prompt Subtitle</label>
                      <input
                        value={settings.browserPush.welcomeBody}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            browserPush: { ...settings.browserPush, welcomeBody: e.target.value },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">VAPID Public Key (Optional)</label>
                      <input
                        value={settings.browserPush.vapidPublicKey}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            browserPush: { ...settings.browserPush, vapidPublicKey: e.target.value },
                          })
                        }
                        placeholder="Optional for background push when tab closed"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <p className="block text-xs font-bold text-[#1E1916] mb-1">VAPID private key</p>
                      <p className="text-xs text-stone-500 leading-relaxed rounded-xl bg-stone-50 border border-stone-200 px-3 py-2.5">
                        Kept only on the server for security. Set <code className="font-mono">VAPID_PRIVATE_KEY</code> in the hosting
                        environment.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E1916] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.browserPush.autoPromptLoggedIn}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            browserPush: { ...settings.browserPush, autoPromptLoggedIn: e.target.checked },
                          })
                        }
                      />
                      <span>Auto-show notification opt-in banner for signed-in storefront customers</span>
                    </label>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#B81D24] text-white text-xs font-bold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" /> Save Push Settings
                    </button>
                  </div>
                </form>

                {/* Send Browser Notification Broadcast */}
                <form onSubmit={handleBroadcastBrowserPush} className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-4">
                  <h3 className="font-bold text-[#1E1916]">Send Live Browser Notification to Logged-In Shoppers</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Notification Title</label>
                      <input
                        value={pushTitle}
                        onChange={(e) => setPushTitle(e.target.value)}
                        className={inputCls}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Click Target URL</label>
                      <input
                        value={pushUrl}
                        onChange={(e) => setPushUrl(e.target.value)}
                        placeholder="/shop"
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1E1916] mb-1">Notification Message</label>
                    <textarea
                      rows={2}
                      value={pushBody}
                      onChange={(e) => setPushBody(e.target.value)}
                      className={inputCls}
                      required
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <select
                      value={pushAudience}
                      onChange={(e) => setPushAudience(e.target.value as "all_subscribed" | "logged_in_only")}
                      className="px-3.5 py-2 rounded-xl border border-[#E8E1D3] text-xs font-semibold bg-[#FAF8F4]"
                    >
                      <option value="logged_in_only">Logged-In Customers Only</option>
                      <option value="all_subscribed">All Opted-In Browsers</option>
                    </select>
                    <button
                      type="submit"
                      disabled={sendingPush}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E1916] hover:bg-[#B81D24] text-white text-xs font-bold cursor-pointer"
                    >
                      {sendingPush ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5 text-[#E8D399]" />}
                      Broadcast Browser Notification
                    </button>
                  </div>
                </form>

                {/* Subscribers List */}
                <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-3">
                  <h3 className="font-bold text-[#1E1916]">
                    Browser Notification Subscribers ({data.pushSubscriptions.length})
                  </h3>
                  {data.pushSubscriptions.length === 0 ? (
                    <p className="text-xs text-[#66584E]">
                      No customers have enabled browser alerts yet. Once a customer logs in on the storefront and clicks &ldquo;Allow Alerts&rdquo;, they appear here.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="border-b border-[#E8E1D3] text-[#66584E] uppercase text-[10px]">
                          <tr>
                            <th className="py-2 pr-3">Customer</th>
                            <th className="py-2 pr-3">Contact</th>
                            <th className="py-2 pr-3">Permission</th>
                            <th className="py-2">Subscribed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {data.pushSubscriptions.map((s) => (
                            <tr key={s.id}>
                              <td className="py-2.5 pr-3 font-semibold text-[#1E1916]">{s.customerName}</td>
                              <td className="py-2.5 pr-3 text-[#66584E]">{s.customerPhone || s.customerEmail || "Browser Session"}</td>
                              <td className="py-2.5 pr-3">
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] uppercase">
                                  {s.permission}
                                </span>
                              </td>
                              <td className="py-2.5 text-[#66584E]">{new Date(s.createdAt).toLocaleString("en-IN")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 3. CART PRODUCTS NOTIFICATIONS */}
            {activeTab === "cart" && (
              <div className="space-y-6">
                <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E8E1D3]/60 pb-3">
                    <div>
                      <h2 className="font-bold text-[#1E1916]">3. Cart Products Abandonment WhatsApp Settings</h2>
                      <p className="text-xs text-[#66584E]">
                        Sends WhatsApp reminders when a customer adds products to cart without completing checkout.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.cartAbandonment.enabled}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            cartAbandonment: { ...settings.cartAbandonment, enabled: e.target.checked },
                          })
                        }
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">Delay Minutes After Last Cart Edit</label>
                      <input
                        type="number"
                        min={5}
                        value={settings.cartAbandonment.delayMinutes}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            cartAbandonment: {
                              ...settings.cartAbandonment,
                              delayMinutes: Number(e.target.value) || 60,
                            },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">
                        WhatsApp Cart Message Template (Vars: {"{{customerName}}, {{productName}}, {{subtotal}}, {{cartUrl}}"})
                      </label>
                      <textarea
                        rows={2}
                        value={settings.cartAbandonment.template}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            cartAbandonment: { ...settings.cartAbandonment, template: e.target.value },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleRunDueCheck("cart")}
                      disabled={runningCron}
                      className="px-4 py-2 rounded-xl border border-[#E8E1D3] text-xs font-bold text-[#1E1916] hover:bg-[#FAF8F4] cursor-pointer"
                    >
                      Process Due Cart Reminders
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#B81D24] text-white text-xs font-bold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" /> Save Cart Settings
                    </button>
                  </div>
                </form>

                <QueueTable
                  title="Pending Cart Products Waiting for Checkout"
                  emptyText="No active abandoned carts yet. When logged-in shoppers add items to cart without checking out, their cart appears here."
                  rows={data.cartAbandonments.map((c) => ({
                    id: c.id,
                    customer: c.customerName,
                    phone: c.customerPhone,
                    item: `${c.items.map((i) => `${i.productName} ×${i.quantity}`).join(", ")} (Rs ${c.subtotal})`,
                    timing: `Updated ${new Date(c.updatedAt).toLocaleString("en-IN")} | Due ${new Date(c.reminderScheduledAt).toLocaleString("en-IN")}`,
                    status: c.status,
                  }))}
                  busyId={busyId}
                  onSend={(id) => handleSendSingle("cart", id)}
                />
              </div>
            )}

            {/* 4. RESALE NOTIFICATIONS */}
            {activeTab === "resale" && (
              <div className="space-y-6">
                <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E8E1D3]/60 pb-3">
                    <div>
                      <h2 className="font-bold text-[#1E1916]">4. Resale / Repurchase Consumption Cycle Settings</h2>
                      <p className="text-xs text-[#66584E]">
                        Example: 10ml Thailam lasts 90 days (3 months). Schedules automatic WhatsApp reorder reminder before customer runs out.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.resaleReminder.enabled}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            resaleReminder: { ...settings.resaleReminder, enabled: e.target.checked },
                          })
                        }
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">
                        Default Days Before Run-Out to Remind
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={settings.resaleReminder.defaultRemindDaysBefore}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            resaleReminder: {
                              ...settings.resaleReminder,
                              defaultRemindDaysBefore: Number(e.target.value) || 0,
                            },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-[#1E1916] mb-1">
                        Resale Reminder Template (Vars: {"{{customerName}}, {{productName}}, {{purchaseDate}}, {{dueDate}}, {{daysRemaining}}, {{productUrl}}"})
                      </label>
                      <textarea
                        rows={2}
                        value={settings.resaleReminder.template}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            resaleReminder: { ...settings.resaleReminder, template: e.target.value },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleRunDueCheck("resale")}
                      disabled={runningCron}
                      className="px-4 py-2 rounded-xl border border-[#E8E1D3] text-xs font-bold text-[#1E1916] hover:bg-[#FAF8F4] cursor-pointer"
                    >
                      Process Due Resale Reminders
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#B81D24] text-white text-xs font-bold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" /> Save Resale Template
                    </button>
                  </div>
                </form>

                {/* Configure Per-Product Consumption Days */}
                <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-3">
                  <h3 className="font-bold text-[#1E1916]">
                    Configure Product Usage Duration (Days until Refill / Resale)
                  </h3>
                  <p className="text-xs text-[#66584E]">
                    Set e.g. <span className="font-bold">90</span> days (3 months) for 10ml Thailam or <span className="font-bold">0</span> for non-consumables.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {products.slice(0, 12).map((p) => (
                      <div key={p.id} className="p-3 rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]/60 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#1E1916] truncate">{p.name}</p>
                          <p className="text-[10px] text-[#66584E]">{p.category}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="number"
                            min={0}
                            defaultValue={p.usageDurationDays || 0}
                            onBlur={(e) => {
                              if (Number(e.target.value) !== Number(p.usageDurationDays || 0)) {
                                handleUpdateProductUsageDays(p.id, e.target.value);
                              }
                            }}
                            className="w-16 px-2 py-1 text-xs font-bold rounded-lg border border-[#E8E1D3] bg-white text-center"
                            title="Days before reorder reminder"
                          />
                          <span className="text-[10px] text-[#66584E]">days</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Add Manual Resale Cycle (useful for testing or offline orders) */}
                <form onSubmit={handleAddManualResale} className="bg-white rounded-2xl border border-[#E8E1D3] p-5 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#9E7B1B]">
                    Schedule Manual / Test Resale Cycle
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <input
                      value={manualResale.customerName}
                      onChange={(e) => setManualResale({ ...manualResale, customerName: e.target.value })}
                      placeholder="Customer Name"
                      className={inputCls}
                    />
                    <input
                      value={manualResale.customerPhone}
                      onChange={(e) => setManualResale({ ...manualResale, customerPhone: e.target.value })}
                      placeholder="Mobile e.g. 9876543210"
                      className={inputCls}
                      required
                    />
                    <select
                      value={manualResale.productId}
                      onChange={(e) => setManualResale({ ...manualResale, productId: e.target.value })}
                      className={inputCls}
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={manualResale.usageDurationDays}
                      onChange={(e) => setManualResale({ ...manualResale, usageDurationDays: e.target.value })}
                      placeholder="Usage Days (e.g. 90)"
                      className={inputCls}
                    />
                    <button
                      type="submit"
                      disabled={savingResale}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E1916] text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Schedule
                    </button>
                  </div>
                </form>

                <QueueTable
                  title="Customer Consumable Resale Schedule"
                  emptyText="No repurchase cycles scheduled yet. Orders containing products with Usage Duration Days > 0 are scheduled here automatically."
                  rows={data.resaleCycles.map((r) => ({
                    id: r.id,
                    customer: r.customerName,
                    phone: r.customerPhone,
                    item: `${r.productName} (${r.usageDurationDays}d cycle)`,
                    timing: `Bought ${new Date(r.purchaseDate).toLocaleDateString("en-IN")} | Remind ${new Date(r.reminderDate).toLocaleDateString("en-IN")}`,
                    status: r.status,
                  }))}
                  busyId={busyId}
                  onSend={(id) => handleSendSingle("resale", id)}
                />
              </div>
            )}

            {/* Shared Dispatch Log */}
            <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-3">
              <h3 className="font-bold text-[#1E1916]">Recent Notification Dispatch Log ({data.logs.length})</h3>
              {data.logs.length === 0 ? (
                <p className="text-xs text-[#66584E]">No reminders dispatched yet.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {data.logs.slice(0, 20).map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl border border-[#E8E1D3]/80 bg-[#FAF8F4]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[#1E1916]">{log.recipientName}</span>
                          <span className="text-[#66584E] font-mono">{log.recipientContact}</span>
                          <span className="px-2 py-0.5 rounded-full bg-stone-200 text-[#1E1916] text-[10px] font-bold uppercase">
                            {log.category.replace("_", " ")}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              log.status === "sent"
                                ? "bg-emerald-100 text-emerald-800"
                                : log.status === "failed"
                                ? "bg-red-100 text-red-700"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {log.status}
                          </span>
                        </div>
                        <p className="text-[#66584E] truncate">{log.messagePreview}</p>
                      </div>
                      {log.waDeepLink && (
                        <a
                          href={log.waDeepLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" /> Open in WhatsApp
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
};

function QueueTable({
  title,
  emptyText,
  rows,
  busyId,
  onSend,
}: {
  title: string;
  emptyText: string;
  rows: { id: string; customer: string; phone: string; item: string; timing: string; status: string }[];
  busyId: string | null;
  onSend: (id: string) => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-3">
      <h3 className="font-bold text-[#1E1916]">
        {title} ({rows.length})
      </h3>
      {rows.length === 0 ? (
        <p className="text-xs text-[#66584E]">{emptyText}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-[#E8E1D3] text-[#66584E] uppercase text-[10px]">
              <tr>
                <th className="py-2 pr-3">Customer</th>
                <th className="py-2 pr-3">Mobile</th>
                <th className="py-2 pr-3">Product / Details</th>
                <th className="py-2 pr-3">Schedule</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="py-3 pr-3 font-semibold text-[#1E1916]">{row.customer}</td>
                  <td className="py-3 pr-3 font-mono text-[#66584E]">{row.phone}</td>
                  <td className="py-3 pr-3 text-[#1E1916]">{row.item}</td>
                  <td className="py-3 pr-3 text-[#66584E]">{row.timing}</td>
                  <td className="py-3 pr-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        row.status === "sent" || row.status === "converted" || row.status === "reordered"
                          ? "bg-emerald-100 text-emerald-800"
                          : row.status === "failed"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onSend(row.id)}
                      disabled={busyId === row.id}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      {busyId === row.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Send className="w-3 h-3" />
                      )}
                      Send WhatsApp
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

