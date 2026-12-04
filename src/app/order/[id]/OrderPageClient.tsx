"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, Copy, CreditCard, LifeBuoy, MapPin, Package, Phone, RotateCcw, ShoppingBag } from "lucide-react";
import { m } from "motion/react";
import type { Order } from "@/types";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, Skeleton, StatusRow } from "@/components/ui/Feedback";
import { NoResultsIllustration, TRACKING_ILLUSTRATIONS } from "@/components/illustrations";
import { Money } from "@/components/shop/CartDrawer";
import { OrderTracker, formatOrderTime } from "@/components/orders/OrderTracker";
import {
  ORDER_STATUS_DESCRIPTION,
  ORDER_STATUS_LABEL,
  PAYMENT_STATUS_LABEL,
  normalizeOrderStatus,
  normalizePaymentStatus,
} from "@/lib/order-lifecycle";
import { PAYMENT_STATUS_TONE, TonePill } from "@/components/ui/StatusTone";
import { fadeUp, staggerDelay } from "@/lib/motion";

type LoadState = "loading" | "ready" | "not_found" | "error";

function formatPlaced(order: Order): string {
  const d = order.createdAt ? new Date(order.createdAt) : null;
  if (d && !Number.isNaN(d.getTime())) {
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  }
  return order.date || "";
}

export function OrderPageClient({ id, token }: { id: string; token: string }) {
  const [state, setState] = useState<LoadState>("loading");
  const [order, setOrder] = useState<Order | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastStatus = useRef<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  const load = useCallback(
    async (mode: "initial" | "refresh") => {
      if (mode === "refresh") {
        setRefreshing(true);
        setRefreshError("");
      }
      try {
        const qs = new URLSearchParams({ id });
        if (token) qs.set("t", token);
        const res = await fetch(`/api/orders/track?${qs.toString()}`, { cache: "no-store" });
        if (!mounted.current) return;
        if (res.status === 404 || res.status === 400 || res.status === 403) {
          // Missing order and "not yours" get the same answer (order numbers cannot be probed)
          setState("not_found");
          setOrder(null);
          return;
        }
        const data = await res.json().catch(() => null);
        if (!mounted.current) return;
        if (!res.ok || !data?.success || !data.order) throw new Error(data?.error || `HTTP ${res.status}`);

        const next: Order = data.order;
        const nextStatus = normalizeOrderStatus(next.status);
        if (lastStatus.current && lastStatus.current !== nextStatus) {
          setAnnouncement(`Order status updated: ${ORDER_STATUS_LABEL[nextStatus]}`);
        } else if (mode === "refresh") {
          setAnnouncement("Order status is up to date.");
        }
        lastStatus.current = nextStatus;
        setOrder(next);
        setFetchedAt(typeof data.fetchedAt === "string" ? data.fetchedAt : "");
        setState("ready");
      } catch {
        if (!mounted.current) return;
        if (mode === "refresh") {
          setRefreshError("We couldn't refresh this order. Check your connection and try again.");
        } else {
          setState("error");
        }
      } finally {
        if (mounted.current && mode === "refresh") setRefreshing(false);
      }
    },
    [id, token]
  );

  useEffect(() => {
    load("initial");
  }, [load]);

  const copyOrderId = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable: the number stays visible to copy by hand
    }
  };

  if (state === "loading") return <OrderPageSkeleton />;

  if (state === "not_found") {
    return (
      <section className="min-h-[60vh] flex items-center justify-center py-12 px-4">
        <div className="bg-white rounded-3xl px-6 py-10 sm:p-10 max-w-md w-full border border-stone-100 shadow-card">
          <EmptyState
            illustration={<NoResultsIllustration size="md" />}
            title="We couldn't find that order"
            actions={
              <>
                <ButtonLink href="/account">Sign in to see your orders</ButtonLink>
                <ButtonLink href="/shop" variant="secondary">
                  Continue shopping
                </ButtonLink>
              </>
            }
          >
            Please use the full link from your order confirmation or email, or sign in to the account you ordered with.
          </EmptyState>
        </div>
      </section>
    );
  }

  if (state === "error" || !order) {
    return (
      <section className="min-h-[60vh] flex items-center justify-center py-12 px-4">
        <div className="max-w-md w-full">
          <StatusRow
            tone="error"
            title="We couldn't load this order"
            action={
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setState("loading");
                  load("initial");
                }}
                icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
              >
                Retry
              </Button>
            }
          >
            Check your connection and try again.
          </StatusRow>
        </div>
      </section>
    );
  }

  const status = normalizeOrderStatus(order.status);
  const payment = normalizePaymentStatus(order.paymentStatus);
  const cancelled = status === "cancelled";
  // A cancelled order that was never paid has nothing outstanding; "Payment pending" would read as money still owed.
  const paymentPill = cancelled && payment === "pending"
    ? { tone: "neutral" as const, label: "No payment due" }
    : { tone: PAYMENT_STATUS_TONE[payment], label: PAYMENT_STATUS_LABEL[payment] };
  const updatedText = fetchedAt ? formatOrderTime(fetchedAt) : "";
  const HeroIllustration = TRACKING_ILLUSTRATIONS[status];
  const itemCount = order.items.reduce((n, i) => n + (Number(i.quantity) || 0), 0);
  const card = "bg-white rounded-3xl border border-stone-200/80 shadow-card";
  // Cards rise in one after another (skipped automatically for reduced motion)
  const rise = (i: number) => ({ ...fadeUp, animate: { ...fadeUp.animate, transition: { ...fadeUp.animate.transition, delay: staggerDelay(i) } } });

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>

      {/* ── Hero: where the order is right now ── */}
      <m.div {...rise(0)} className={`${card} overflow-hidden`}>
        <div className="grid sm:grid-cols-[220px_1fr]">
          <div
            className={`relative flex items-center justify-center py-6 sm:py-8 ${
              cancelled ? "bg-[#FDF2F2]" : status === "delivered" ? "bg-[#EEF5EF]" : "bg-[#FBF7EA]"
            }`}
          >
            <span aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_50%_55%,rgba(255,255,255,0.9),transparent_65%)]" />
            <span className="relative">
              <HeroIllustration key={status} size="md" />
            </span>
          </div>

          <div className="p-5 sm:p-7 flex flex-col gap-4 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-accent uppercase text-[#B81D24]">Order {order.id}</p>
                <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#1E1916] mt-1 leading-tight">{ORDER_STATUS_LABEL[status]}</h1>
                <p className="text-sm text-stone-600 mt-1">{ORDER_STATUS_DESCRIPTION[status]}</p>
              </div>
              <button
                type="button"
                onClick={copyOrderId}
                className="min-h-[44px] px-4 rounded-full border border-stone-200 text-xs font-semibold text-[#1E1916] hover:border-[#1E1916] transition-colors duration-fast inline-flex items-center gap-1.5 shrink-0"
                aria-label={copied ? "Order number copied" : `Copy order number ${order.id}`}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-status-success animate-pop" strokeWidth={3} aria-hidden="true" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" /> Copy order no.
                  </>
                )}
              </button>
              <span className="sr-only" role="status" aria-live="polite">
                {copied ? "Order number copied to clipboard" : ""}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-stone-500">
              <span>
                Placed <span className="font-semibold text-stone-700">{formatPlaced(order)}</span>
              </span>
              <span aria-hidden="true" className="hidden sm:inline-block w-1 h-1 rounded-full bg-stone-300" />
              <span>
                {itemCount} item{itemCount === 1 ? "" : "s"} · <Money value={Number(order.totalAmount) || 0} className="font-semibold text-stone-700" />
              </span>
              <span aria-hidden="true" className="hidden sm:inline-block w-1 h-1 rounded-full bg-stone-300" />
              <TonePill tone={paymentPill.tone}>{paymentPill.label}</TonePill>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-stone-100">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => load("refresh")}
                state={refreshing ? "loading" : "idle"}
                loadingLabel="Checking…"
                icon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Refresh status
              </Button>
              {updatedText && (
                <span className="text-xs text-stone-500">
                  Last checked <time dateTime={fetchedAt}>{updatedText}</time>
                </span>
              )}
            </div>
            {refreshError && <StatusRow tone="error" title={refreshError} />}
          </div>
        </div>
      </m.div>

      {/* ── Journey (a cancelled order has no journey; the hero already says so) ── */}
      {!cancelled && (
        <m.div {...rise(1)} className={`${card} p-5 sm:p-7 mt-5`}>
          <h2 className="font-serif text-lg font-bold text-[#1E1916] mb-5">Delivery journey</h2>
          <OrderTracker order={order} showIllustration={false} showSummary={false} />
        </m.div>
      )}

      <div className="grid lg:grid-cols-[1fr_320px] gap-5 mt-5 items-start">
        {/* ── Items + totals ── */}
        <m.div {...rise(2)} className={`${card} p-5 sm:p-7`}>
          <h2 className="font-serif text-lg font-bold text-[#1E1916] mb-1">Your items</h2>
          <ul className="divide-y divide-stone-100">
            {order.items.map((item, idx) => (
              <li key={`${item.id}-${item.weight || ""}-${idx}`} className="flex items-center gap-4 py-4">
                <div className="relative w-16 h-16 rounded-2xl overflow-hidden bg-[#F4F0E7] border border-stone-100 shrink-0">
                  {item.image ? (
                    <Image src={item.image} alt="" fill sizes="64px" className="object-cover" />
                  ) : (
                    <span className="absolute inset-0 flex items-center justify-center text-stone-400">
                      <Package className="w-6 h-6" aria-hidden="true" />
                    </span>
                  )}
                  <span className="absolute -top-0 right-0 min-w-[20px] h-5 px-1 rounded-bl-lg bg-[#1E1916] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    ×{item.quantity}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-[#1E1916] truncate">{item.name}</p>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {item.weight && item.weight !== "Standard" ? `${item.weight} · ` : ""}₹{Number(item.price).toLocaleString("en-IN")} each
                  </p>
                </div>
                <Money value={Number(item.price) * Number(item.quantity)} className="font-bold text-sm text-[#1E1916] shrink-0" />
              </li>
            ))}
          </ul>
          <dl className="mt-2 rounded-2xl bg-[#FAF8F4] border border-stone-100 p-4 space-y-2 text-sm">
            <div className="flex justify-between text-stone-600">
              <dt>Subtotal</dt>
              <dd>
                <Money value={Number(order.subtotal) || 0} className="font-semibold text-[#1E1916]" />
              </dd>
            </div>
            <div className="flex justify-between text-stone-600">
              <dt>Delivery</dt>
              <dd className="font-semibold text-[#1E1916]">
                {Number(order.deliveryCharge) > 0 ? <Money value={Number(order.deliveryCharge)} /> : "Free"}
              </dd>
            </div>
            {Number(order.discount) > 0 && (
              <div className="flex justify-between text-[#2F6B3A]">
                <dt>Discount{order.couponCode ? ` (${order.couponCode})` : ""}</dt>
                <dd className="font-semibold">
                  − <Money value={Number(order.discount)} />
                </dd>
              </div>
            )}
            <div className="flex justify-between items-baseline border-t border-stone-200 pt-3">
              <dt className="font-bold text-[#1E1916]">Total</dt>
              <dd>
                <Money value={Number(order.totalAmount) || 0} className="font-bold text-2xl text-[#1E1916] tabular-nums" />
              </dd>
            </div>
          </dl>
        </m.div>

        {/* ── Side column: address, payment, help ── */}
        <div className="space-y-5">
          <m.div {...rise(3)} className={`${card} p-5`}>
            <h2 className="text-[11px] font-accent uppercase text-stone-500 flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#B81D24]" aria-hidden="true" /> Delivering to
            </h2>
            <p className="text-sm font-semibold text-[#1E1916] mt-3">{order.customer.fullName}</p>
            <p className="text-sm text-stone-600 whitespace-pre-line mt-1 leading-relaxed">{order.customer.address}</p>
            {order.customer.phone && (
              <p className="text-xs text-stone-500 mt-3 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" aria-hidden="true" /> +91 {order.customer.phone}
              </p>
            )}
          </m.div>

          <m.div {...rise(4)} className={`${card} p-5`}>
            <h2 className="text-[11px] font-accent uppercase text-stone-500 flex items-center gap-2">
              <CreditCard className="w-3.5 h-3.5 text-[#B81D24]" aria-hidden="true" /> Payment
            </h2>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#1E1916]">{order.paymentMethod || "—"}</p>
              <TonePill tone={paymentPill.tone}>{paymentPill.label}</TonePill>
            </div>
            {!cancelled && payment === "pending" && /cash on delivery|cod/i.test(order.paymentMethod || "") && (
              <p className="text-xs text-stone-500 mt-2 leading-relaxed">Pay when your parcel arrives.</p>
            )}
          </m.div>

          <m.div {...rise(5)} className="rounded-3xl bg-[#1E1916] text-[#FAF8F4] p-5">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <LifeBuoy className="w-4 h-4 text-[#E8D399]" aria-hidden="true" /> Need help with this order?
            </h2>
            <p className="text-xs text-[#CFC6B8] mt-1.5 leading-relaxed">Mention order {order.id} so we can find it quickly.</p>
            <div className="flex flex-col gap-2 mt-4">
              <ButtonLink href="/contact" variant="primary" size="sm" fullWidth>
                Contact us
              </ButtonLink>
              <ButtonLink href="/shop" variant="ghost" size="sm" fullWidth className="!text-[#FAF8F4] hover:!bg-white/10" icon={<ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />}>
                Continue shopping
              </ButtonLink>
            </div>
          </m.div>
        </div>
      </div>
    </section>
  );
}

export function OrderPageSkeleton() {
  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-5" aria-busy="true">
      <span className="sr-only" role="status">
        Loading your order…
      </span>
      <div className="bg-white rounded-3xl border border-stone-200/80 p-5 sm:p-7 space-y-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-8 w-56 max-w-full" />
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-48" />
      </div>
      <div className="bg-white rounded-3xl border border-stone-200/80 p-5 sm:p-7">
        <div className="flex justify-between mb-5">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-11 w-28 !rounded-full" />
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <Skeleton className="w-24 h-24 shrink-0" />
          <div className="w-full space-y-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-8 w-full sm:hidden" />
            ))}
            <Skeleton className="h-12 w-full hidden sm:block" />
          </div>
        </div>
      </div>
      <div className="bg-white rounded-3xl border border-stone-200/80 p-5 sm:p-7 space-y-3">
        <Skeleton className="h-6 w-20" />
        {[0, 1].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="w-14 h-14 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
        <Skeleton className="h-16 w-full" />
      </div>
    </section>
  );
}
