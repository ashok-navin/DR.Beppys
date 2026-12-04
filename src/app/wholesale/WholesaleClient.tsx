"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Loader2, PencilLine } from "lucide-react";
import {
  CategoryIcon,
  ContactIcon,
  DispatchIcon,
  ExportIcon,
  HandshakeIcon,
  QuoteDocIcon,
  WholesaleIcon,
} from "@/components/icons/BrandIcons";
import { LeafBurst } from "@/components/motion/MicroAnimations";

export type TradeCategory = { id: string; slug: string; name: string };

/* What happens after an enquiry: process only, no invented timelines, prices or minimums */
const STEPS = [
  { icon: ContactIcon, title: "Share your requirement", text: "Tell us the products, quantities and where they need to go." },
  { icon: HandshakeIcon, title: "Our trade desk reviews it", text: "We look at your volumes, packaging and destination." },
  { icon: QuoteDocIcon, title: "Commercial terms shared", text: "Wholesale pricing, minimum order quantities and dispatch schedules come directly to you." },
  { icon: DispatchIcon, title: "Confirm and dispatch", text: "Once you confirm, your order is prepared for dispatch." },
];

const QUANTITIES = ["Under 100 units", "100 – 500 units", "500 – 2,000 units", "2,000+ units"];

type Draft = {
  categories: string[];
  otherProducts: string;
  quantity: string;
  destination: "india" | "export";
  country: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  message: string;
};

const EMPTY: Draft = {
  categories: [],
  otherProducts: "",
  quantity: "",
  destination: "india",
  country: "",
  name: "",
  company: "",
  email: "",
  phone: "",
  message: "",
};

const DRAFT_KEY = "drbeepys_wholesale_draft_v1";
const FORM_STEPS = ["Requirement", "Your business", "Review & send"] as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validate(step: number, d: Draft): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    if (d.categories.length === 0 && !d.otherProducts.trim()) e.categories = "Pick at least one category, or tell us the product.";
    if (!d.quantity) e.quantity = "Choose an approximate quantity.";
    if (d.destination === "export" && !d.country.trim()) e.country = "Which country should we ship to?";
  }
  if (step === 1) {
    if (!d.name.trim()) e.name = "Please add your name.";
    if (!EMAIL_RE.test(d.email.trim())) e.email = "Please add a valid business email.";
  }
  return e;
}

const inputCls =
  "w-full px-4 py-3 text-sm rounded-2xl border bg-white text-[#1E1916] placeholder:text-[#A89A8C] transition-[border-color,box-shadow] focus:outline-none focus:border-[#B81D24] focus:ring-4 focus:ring-[#B81D24]/10";

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-[#1E1916] mb-1.5">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-[#B81D24]">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-[#8A7B6E]">{hint}</p>
      ) : null}
    </div>
  );
}

export function WholesaleClient({ categories }: { categories: TradeCategory[] }) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");
  const [done, setDone] = useState<{ ref?: string } | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [restored, setRestored] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  const loaded = useRef(false);

  // Restore an unfinished enquiry saved on this device
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Draft>;
        setDraft({ ...EMPTY, ...parsed, categories: Array.isArray(parsed.categories) ? parsed.categories : [] });
        setRestored(true);
      }
    } catch {
      /* ignore a broken draft */
    }
    loaded.current = true;
  }, []);

  // Save as they type (debounced), so nothing is lost if they leave
  useEffect(() => {
    if (!loaded.current || done) return;
    const t = window.setTimeout(() => {
      try {
        const empty = JSON.stringify(draft) === JSON.stringify(EMPTY);
        if (empty) localStorage.removeItem(DRAFT_KEY);
        else {
          localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
          setSavedAt(Date.now());
        }
      } catch {
        /* storage full or blocked: the form still works */
      }
    }, 500);
    return () => window.clearTimeout(t);
  }, [draft, done]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => {
      if (!e[key as string]) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  };

  const toggleCategory = (name: string) => {
    setDraft((d) => ({
      ...d,
      categories: d.categories.includes(name) ? d.categories.filter((c) => c !== name) : [...d.categories, name],
    }));
    setErrors((e) => {
      const next = { ...e };
      delete next.categories;
      return next;
    });
  };

  const scrollToForm = () => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const next = () => {
    const e = validate(step, draft);
    setErrors(e);
    if (Object.keys(e).length === 0) setStep((s) => Math.min(s + 1, FORM_STEPS.length - 1));
    else document.getElementById(`ws-${Object.keys(e)[0]}`)?.focus();
  };

  const goTo = (target: number) => {
    // Going back is always allowed; going forward only through valid steps
    if (target <= step) return setStep(target);
    for (let s = step; s < target; s++) {
      const e = validate(s, draft);
      if (Object.keys(e).length) {
        setStep(s);
        setErrors(e);
        return;
      }
    }
    setStep(target);
  };

  const submit = async () => {
    const first = validate(0, draft);
    const second = validate(1, draft);
    if (Object.keys(first).length || Object.keys(second).length) {
      setErrors({ ...first, ...second });
      setStep(Object.keys(first).length ? 0 : 1);
      return;
    }
    setSubmitting(true);
    setServerError("");
    const products = [...draft.categories, draft.otherProducts.trim()].filter(Boolean).join(", ");
    try {
      const res = await fetch("/api/wholesale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name.trim(),
          email: draft.email.trim(),
          phone: draft.phone.trim(),
          company: draft.company.trim(),
          country: draft.destination === "india" ? "India" : draft.country.trim(),
          productsInterested: products,
          quantityRange: draft.quantity,
          message: draft.message.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {}
        setDone({ ref: data.enquiry?.id ? String(data.enquiry.id) : undefined });
        setTimeout(scrollToForm, 50);
      } else {
        setServerError(data.error || "We couldn't send your enquiry. Please try again.");
      }
    } catch {
      setServerError("No connection. Your details are saved on this device, so you can try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const startOver = () => {
    setDraft(EMPTY);
    setStep(0);
    setDone(null);
    setRestored(false);
    setSavedAt(null);
  };

  const progress = done ? 100 : ((step + (Object.keys(validate(step, draft)).length ? 0.35 : 0.8)) / FORM_STEPS.length) * 100;
  const savedLabel = useMemo(() => (savedAt ? "Draft saved on this device" : ""), [savedAt]);

  return (
    <>
      {/* ───── Hero ───── */}
      <section className="relative overflow-hidden bg-[#1E1916] text-[#FAF8F4]">
        <div aria-hidden="true" className="absolute inset-0 opacity-[0.07] bg-[radial-gradient(circle_at_1px_1px,#E8D399_1px,transparent_0)] [background-size:22px_22px]" />
        <div aria-hidden="true" className="absolute -right-40 -top-40 w-[520px] h-[520px] rounded-full bg-[#B81D24]/20 blur-3xl" />
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-14 sm:py-20 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#E8D399]/30 bg-white/5 text-[10px] font-accent uppercase text-[#E8D399]">
              <ExportIcon className="w-4 h-4" /> Trade desk
            </span>
            <h1 className="mt-5 font-serif text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.05] tracking-tight">
              Wholesale <span className="text-[#E8D399]">&amp;</span> Export
            </h1>
            <p className="mt-5 max-w-xl text-[15px] sm:text-base leading-relaxed text-[#E6DDCF]">
              Bulk orders or export partnerships across our natural essentials, from neem and bamboo combs to wooden crafts,
              incense and herbal care. Share your requirement and our team replies with commercial terms.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={scrollToForm}
                className="group btn-shine inline-flex items-center gap-2.5 min-h-[50px] px-7 rounded-full bg-[#B81D24] hover:bg-[#9E1A20] text-white text-sm font-semibold shadow-[0_12px_30px_-10px_rgba(184,29,36,0.7)] transition-colors cursor-pointer"
              >
                Start your enquiry
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </button>
              <Link
                href="/shop"
                className="inline-flex items-center gap-2 min-h-[50px] px-7 rounded-full border border-white/25 hover:border-[#E8D399] hover:text-[#E8D399] text-sm font-semibold transition-colors"
              >
                Browse the range
              </Link>
            </div>
          </div>

          {/* Pallet with the collections orbiting it */}
          <div className="lg:col-span-5 hidden sm:flex justify-center">
            <div className="trade-orbit relative w-[320px] h-[320px]" aria-hidden="true">
              <span className="absolute inset-0 rounded-full border border-[#E8D399]/20" />
              <span className="absolute inset-10 rounded-full border border-dashed border-[#E8D399]/25" />
              <span className="group absolute inset-[92px] rounded-[36px] bg-gradient-to-br from-[#2E241E] to-[#191411] border border-[#E8D399]/25 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.7)] flex items-center justify-center">
                <WholesaleIcon className="w-[84px] h-[84px] text-[#E8D399] trade-hero-icon" />
              </span>
              <div className="trade-orbit-ring absolute inset-0">
                {categories.slice(0, 6).map((c, i, arr) => (
                  <span
                    key={c.id}
                    className="trade-orbit-chip absolute left-1/2 top-1/2 w-12 h-12 -ml-6 -mt-6 rounded-2xl bg-[#FAF8F4] text-[#7A5F14] shadow-lg flex items-center justify-center"
                    style={{ ["--angle" as string]: `${(360 / arr.length) * i}deg` }}
                  >
                    <CategoryIcon slug={c.slug} name={c.name} className="w-6 h-6" />
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ───── How it works ───── */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-20" aria-labelledby="how-title">
        <p className="text-[10px] font-accent uppercase text-[#9E7B1B]">How it works</p>
        <h2 id="how-title" className="mt-2 font-serif text-3xl sm:text-4xl font-bold text-[#1E1916]">
          From enquiry to dispatch
        </h2>
        <ol className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 relative">
          <span aria-hidden="true" className="hidden lg:block absolute top-8 left-[12%] right-[12%] h-px bg-[repeating-linear-gradient(90deg,#C59B27_0_6px,transparent_6px_12px)] opacity-60" />
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            return (
              <li key={s.title} className="group relative lg:px-5 bg-white lg:bg-transparent rounded-3xl border border-[#E8E1D3] lg:border-0 p-6 lg:p-0 lg:pb-2">
                <span className="relative z-10 w-16 h-16 rounded-2xl bg-white border border-[#E8E1D3] shadow-[0_10px_24px_-14px_rgba(30,25,22,0.4)] text-[#B81D24] flex items-center justify-center transition-transform duration-300 group-hover:-translate-y-1 lg:mx-auto">
                  <Icon className="w-8 h-8" />
                  <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#1E1916] text-[#E8D399] text-[11px] font-bold flex items-center justify-center tabular-nums">
                    {i + 1}
                  </span>
                </span>
                <h3 className="mt-5 lg:text-center font-serif text-lg font-bold text-[#1E1916]">{s.title}</h3>
                <p className="mt-1.5 lg:text-center text-sm text-[#66584E] leading-relaxed">{s.text}</p>
              </li>
            );
          })}
        </ol>
      </section>

      {/* ───── What you can source (adds straight to the enquiry) ───── */}
      {categories.length > 0 && (
        <section className="bg-white border-y border-[#E8E1D3]" aria-labelledby="range-title">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-16">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[10px] font-accent uppercase text-[#9E7B1B]">The range</p>
                <h2 id="range-title" className="mt-2 font-serif text-3xl font-bold text-[#1E1916]">
                  What would you like to source?
                </h2>
                <p className="mt-2 text-sm text-[#66584E]">Tap a collection to add it to your enquiry.</p>
              </div>
              <p className="text-sm font-semibold text-[#1E1916]" aria-live="polite">
                {draft.categories.length > 0 ? (
                  <button type="button" onClick={scrollToForm} className="inline-flex items-center gap-2 text-[#B81D24] cursor-pointer">
                    {draft.categories.length} added to your enquiry <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                ) : null}
              </p>
            </div>
            <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {categories.map((c) => {
                const on = draft.categories.includes(c.name);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleCategory(c.name)}
                    className={`group relative flex flex-col items-start gap-4 p-4 rounded-3xl border text-left transition-all duration-300 cursor-pointer ${
                      on
                        ? "bg-[#1E1916] border-[#1E1916] text-[#FAF8F4] shadow-[0_18px_36px_-18px_rgba(30,25,22,0.7)] -translate-y-0.5"
                        : "bg-[#FAF8F4] border-[#E8E1D3] text-[#1E1916] hover:border-[#C59B27] hover:-translate-y-0.5"
                    }`}
                  >
                    <span className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${on ? "bg-white/10 text-[#E8D399]" : "bg-white text-[#7A5F14]"}`}>
                      <CategoryIcon slug={c.slug} name={c.name} className="w-7 h-7" />
                    </span>
                    <span className="text-sm font-semibold leading-tight">{c.name}</span>
                    <span
                      className={`absolute top-3 right-3 w-6 h-6 rounded-full flex items-center justify-center transition-all duration-300 ${
                        on ? "bg-[#B81D24] text-white scale-100" : "bg-white border border-[#E8E1D3] text-transparent scale-90"
                      }`}
                      aria-hidden="true"
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={3} />
                    </span>
                    {on && <LeafBurst key={`burst-${c.id}`} count={6} />}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ───── Enquiry ───── */}
      <section id="enquiry" ref={formRef} className="scroll-mt-28 max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-20" aria-labelledby="enquiry-title">
        <div className="grid lg:grid-cols-12 gap-8">
          {/* Live summary: shows what will be sent */}
          <aside className="lg:col-span-4 order-2 lg:order-1">
            <div className="lg:sticky lg:top-32 rounded-3xl bg-[#1E1916] text-[#FAF8F4] p-6">
              <p className="text-[10px] font-accent uppercase text-[#E8D399]">Your enquiry</p>
              <dl className="mt-4 space-y-4 text-sm">
                <div>
                  <dt className="text-[#E6DDCF]/60 text-xs">Products</dt>
                  <dd className="mt-1 font-medium">
                    {draft.categories.length || draft.otherProducts.trim() ? (
                      [...draft.categories, draft.otherProducts.trim()].filter(Boolean).join(", ")
                    ) : (
                      <span className="text-[#E6DDCF]/40">Not chosen yet</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#E6DDCF]/60 text-xs">Quantity</dt>
                  <dd className="mt-1 font-medium">{draft.quantity || <span className="text-[#E6DDCF]/40">Not chosen yet</span>}</dd>
                </div>
                <div>
                  <dt className="text-[#E6DDCF]/60 text-xs">Destination</dt>
                  <dd className="mt-1 font-medium">
                    {draft.destination === "india" ? "Within India" : draft.country.trim() || <span className="text-[#E6DDCF]/40">Export: country not set</span>}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#E6DDCF]/60 text-xs">Contact</dt>
                  <dd className="mt-1 font-medium break-words">
                    {draft.name.trim() || draft.email.trim() ? (
                      [draft.name.trim(), draft.company.trim()].filter(Boolean).join(" · ") || draft.email.trim()
                    ) : (
                      <span className="text-[#E6DDCF]/40">Not added yet</span>
                    )}
                  </dd>
                </div>
              </dl>
              <div className="mt-6 pt-4 border-t border-white/10 text-xs text-[#E6DDCF]/70 min-h-[1.25rem]" aria-live="polite">
                {done ? "Sent to our trade desk" : savedLabel ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#65B76E]" /> {savedLabel}
                  </span>
                ) : null}
              </div>
            </div>
          </aside>

          {/* The form */}
          <div className="lg:col-span-8 order-1 lg:order-2 rounded-[2rem] bg-white border border-[#E8E1D3] shadow-[0_30px_60px_-30px_rgba(30,25,22,0.25)] overflow-hidden">
            {/* Progress */}
            <div className="px-6 sm:px-9 pt-7">
              <div className="flex items-center justify-between gap-4">
                <h2 id="enquiry-title" className="font-serif text-2xl sm:text-3xl font-bold text-[#1E1916]">
                  {done ? "Enquiry received" : "Trade enquiry"}
                </h2>
                {!done && (
                  <span className="text-xs font-semibold text-[#8A7B6E] tabular-nums">
                    Step {step + 1} of {FORM_STEPS.length}
                  </span>
                )}
              </div>
              <div className="mt-5 h-1.5 rounded-full bg-[#F1ECE2] overflow-hidden" role="progressbar" aria-label="Enquiry progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
                <span className="block h-full rounded-full bg-gradient-to-r from-[#C59B27] to-[#B81D24] transition-[width] duration-500 ease-out" style={{ width: `${progress}%` }} />
              </div>
              {!done && (
                <ol className="mt-4 grid grid-cols-3 gap-2">
                  {FORM_STEPS.map((label, i) => {
                    const state = i < step ? "done" : i === step ? "current" : "next";
                    return (
                      <li key={label}>
                        <button
                          type="button"
                          onClick={() => goTo(i)}
                          aria-current={state === "current" ? "step" : undefined}
                          className="w-full flex items-center gap-2 text-left cursor-pointer"
                        >
                          <span
                            className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[11px] font-bold transition-colors ${
                              state === "done" ? "bg-[#2F6B3A] text-white" : state === "current" ? "bg-[#1E1916] text-white" : "bg-[#F1ECE2] text-[#8A7B6E]"
                            }`}
                          >
                            {state === "done" ? <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" /> : i + 1}
                          </span>
                          <span className={`text-xs font-semibold truncate ${state === "current" ? "" : "hidden sm:inline"} ${state === "next" ? "text-[#8A7B6E]" : "text-[#1E1916]"}`}>{label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            <div className="px-6 sm:px-9 py-8">
              {restored && !done && step === 0 && (
                <div className="mb-6 flex items-center gap-3 rounded-2xl bg-[#FBF7EA] border border-[#C59B27]/30 px-4 py-3 text-sm text-[#5B4A12]">
                  <PencilLine className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>We kept the enquiry you started earlier.</span>
                  <button type="button" onClick={startOver} className="ml-auto text-xs font-semibold underline underline-offset-4 cursor-pointer">
                    Start fresh
                  </button>
                </div>
              )}

              {done ? (
                <div className="relative text-center py-6">
                  <div className="relative mx-auto w-28 h-28">
                    <span className="trade-done-ring absolute inset-0 rounded-full bg-[#F2F7EF]" />
                    <span className="relative w-28 h-28 rounded-full flex items-center justify-center text-[#2F6B3A]">
                      <WholesaleIcon className="w-14 h-14 trade-done-icon" />
                    </span>
                    <span className="trade-done-check absolute -right-1 bottom-2 w-9 h-9 rounded-full bg-[#2F6B3A] text-white flex items-center justify-center ring-4 ring-white">
                      <Check className="w-5 h-5" strokeWidth={3} aria-hidden="true" />
                    </span>
                    <LeafBurst count={10} />
                  </div>
                  <p className="mt-6 text-[15px] text-[#3B312B] max-w-md mx-auto leading-relaxed">
                    Thank you. Your enquiry is with our Wholesale &amp; Export desk, and we&apos;ll reply with commercial terms.
                  </p>
                  {done.ref && (
                    <p className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#FAF8F4] border border-[#E8E1D3] text-sm">
                      <span className="text-[#8A7B6E]">Reference</span>
                      <span className="font-semibold tabular-nums text-[#1E1916]">#{done.ref}</span>
                    </p>
                  )}
                  <div className="mt-8 flex flex-wrap justify-center gap-3">
                    <Link href="/shop" className="inline-flex items-center gap-2 min-h-[48px] px-6 rounded-full bg-[#1E1916] text-white text-sm font-semibold">
                      Explore the range
                    </Link>
                    <button type="button" onClick={startOver} className="inline-flex items-center gap-2 min-h-[48px] px-6 rounded-full border border-[#E8E1D3] text-sm font-semibold text-[#1E1916] hover:border-[#1E1916] cursor-pointer">
                      Send another enquiry
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (step < FORM_STEPS.length - 1) next();
                    else submit();
                  }}
                >
                  <div key={step} className="trade-step space-y-6">
                    {step === 0 && (
                      <>
                        <fieldset>
                          <legend className="block text-[13px] font-semibold text-[#1E1916] mb-2">Which collections?</legend>
                          {categories.length > 0 ? (
                            <div id="ws-categories" tabIndex={-1} className="flex flex-wrap gap-2 outline-none">
                              {categories.map((c) => {
                                const on = draft.categories.includes(c.name);
                                return (
                                  <button
                                    key={c.id}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => toggleCategory(c.name)}
                                    className={`group inline-flex items-center gap-2 pl-2 pr-3.5 py-1.5 rounded-full border text-[13px] font-medium transition-all cursor-pointer ${
                                      on ? "bg-[#1E1916] border-[#1E1916] text-white" : "bg-white border-[#E8E1D3] text-[#3B312B] hover:border-[#C59B27]"
                                    }`}
                                  >
                                    <span className={`w-7 h-7 rounded-full flex items-center justify-center ${on ? "bg-white/10 text-[#E8D399]" : "bg-[#FBF7EA] text-[#7A5F14]"}`}>
                                      {on ? <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" /> : <CategoryIcon slug={c.slug} name={c.name} className="w-4 h-4" />}
                                    </span>
                                    {c.name}
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                          <input
                            id={categories.length ? "ws-other" : "ws-categories"}
                            className={`${inputCls} mt-3 ${errors.categories ? "border-[#B81D24]" : "border-[#E8E1D3]"}`}
                            placeholder={categories.length ? "Something specific? e.g. Neem wood comb, wide tooth" : "e.g. Neem wood comb, bamboo comb"}
                            value={draft.otherProducts}
                            maxLength={300}
                            onChange={(e) => set("otherProducts", e.target.value)}
                            aria-invalid={Boolean(errors.categories)}
                            aria-describedby={errors.categories ? "ws-categories-error" : undefined}
                            aria-label="Specific products"
                          />
                          {errors.categories && (
                            <p id="ws-categories-error" role="alert" className="mt-1.5 text-xs font-medium text-[#B81D24]">
                              {errors.categories}
                            </p>
                          )}
                        </fieldset>

                        <fieldset>
                          <legend className="block text-[13px] font-semibold text-[#1E1916] mb-2">Approximate quantity</legend>
                          <div id="ws-quantity" tabIndex={-1} className="grid grid-cols-2 sm:grid-cols-4 gap-2 outline-none" role="radiogroup">
                            {QUANTITIES.map((q, i) => {
                              const on = draft.quantity === q;
                              return (
                                <button
                                  key={q}
                                  type="button"
                                  role="radio"
                                  aria-checked={on}
                                  onClick={() => set("quantity", q)}
                                  className={`relative flex flex-col items-start gap-2 p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                                    on ? "border-[#B81D24] bg-[#FDF2F2] ring-4 ring-[#B81D24]/10" : "border-[#E8E1D3] hover:border-[#C59B27]"
                                  }`}
                                >
                                  {/* Volume bars grow with the quantity */}
                                  <span className="flex items-end gap-0.5 h-5" aria-hidden="true">
                                    {[0, 1, 2, 3].map((b) => (
                                      <span
                                        key={b}
                                        className={`w-1.5 rounded-sm transition-colors ${b <= i ? (on ? "bg-[#B81D24]" : "bg-[#C59B27]") : "bg-[#EDE6D8]"}`}
                                        style={{ height: `${6 + b * 4}px` }}
                                      />
                                    ))}
                                  </span>
                                  <span className="text-[13px] font-semibold text-[#1E1916]">{q}</span>
                                </button>
                              );
                            })}
                          </div>
                          {errors.quantity && (
                            <p role="alert" className="mt-1.5 text-xs font-medium text-[#B81D24]">
                              {errors.quantity}
                            </p>
                          )}
                        </fieldset>

                        <fieldset>
                          <legend className="block text-[13px] font-semibold text-[#1E1916] mb-2">Where should it go?</legend>
                          <div className="inline-flex p-1 rounded-full bg-[#F4F0E7]" role="radiogroup">
                            {(["india", "export"] as const).map((d) => (
                              <button
                                key={d}
                                type="button"
                                role="radio"
                                aria-checked={draft.destination === d}
                                onClick={() => set("destination", d)}
                                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-semibold transition-all cursor-pointer ${
                                  draft.destination === d ? "bg-white text-[#1E1916] shadow-sm" : "text-[#66584E]"
                                }`}
                              >
                                {d === "export" ? <ExportIcon className="w-4 h-4" /> : <WholesaleIcon className="w-4 h-4" />}
                                {d === "india" ? "Within India" : "Export"}
                              </button>
                            ))}
                          </div>
                          {draft.destination === "export" && (
                            <div className="mt-3 max-w-sm trade-step">
                              <Field id="ws-country" label="Destination country" error={errors.country}>
                                <input
                                  id="ws-country"
                                  className={`${inputCls} ${errors.country ? "border-[#B81D24]" : "border-[#E8E1D3]"}`}
                                  value={draft.country}
                                  maxLength={80}
                                  autoComplete="country-name"
                                  onChange={(e) => set("country", e.target.value)}
                                  aria-invalid={Boolean(errors.country)}
                                  aria-describedby={errors.country ? "ws-country-error" : undefined}
                                />
                              </Field>
                            </div>
                          )}
                        </fieldset>
                      </>
                    )}

                    {step === 1 && (
                      <div className="grid sm:grid-cols-2 gap-5">
                        <Field id="ws-name" label="Your name *" error={errors.name}>
                          <input
                            id="ws-name"
                            className={`${inputCls} ${errors.name ? "border-[#B81D24]" : "border-[#E8E1D3]"}`}
                            value={draft.name}
                            maxLength={120}
                            autoComplete="name"
                            onChange={(e) => set("name", e.target.value)}
                            aria-invalid={Boolean(errors.name)}
                            aria-describedby={errors.name ? "ws-name-error" : undefined}
                          />
                        </Field>
                        <Field id="ws-company" label="Company">
                          <input id="ws-company" className={`${inputCls} border-[#E8E1D3]`} value={draft.company} maxLength={160} autoComplete="organization" onChange={(e) => set("company", e.target.value)} />
                        </Field>
                        <Field id="ws-email" label="Business email *" error={errors.email}>
                          <input
                            id="ws-email"
                            type="email"
                            className={`${inputCls} ${errors.email ? "border-[#B81D24]" : "border-[#E8E1D3]"}`}
                            value={draft.email}
                            maxLength={160}
                            autoComplete="email"
                            onChange={(e) => set("email", e.target.value)}
                            aria-invalid={Boolean(errors.email)}
                            aria-describedby={errors.email ? "ws-email-error" : undefined}
                          />
                        </Field>
                        <Field id="ws-phone" label="Phone / WhatsApp" hint="Optional, for a faster reply">
                          <input id="ws-phone" type="tel" className={`${inputCls} border-[#E8E1D3]`} value={draft.phone} maxLength={30} autoComplete="tel" onChange={(e) => set("phone", e.target.value)} />
                        </Field>
                      </div>
                    )}

                    {step === 2 && (
                      <>
                        <Field id="ws-message" label="Anything else?" hint="Packaging, labelling, timeline or questions for our team">
                          <textarea
                            id="ws-message"
                            rows={4}
                            className={`${inputCls} border-[#E8E1D3] resize-none`}
                            value={draft.message}
                            maxLength={2000}
                            onChange={(e) => set("message", e.target.value)}
                          />
                        </Field>
                        <div className="rounded-2xl bg-[#FAF8F4] border border-[#E8E1D3] divide-y divide-[#E8E1D3]">
                          {[
                            { label: "Products", value: [...draft.categories, draft.otherProducts.trim()].filter(Boolean).join(", "), step: 0 },
                            { label: "Quantity", value: draft.quantity, step: 0 },
                            { label: "Destination", value: draft.destination === "india" ? "Within India" : draft.country, step: 0 },
                            { label: "Contact", value: [draft.name, draft.company, draft.email, draft.phone].map((v) => v.trim()).filter(Boolean).join(" · "), step: 1 },
                          ].map((row) => (
                            <div key={row.label} className="flex items-start gap-4 px-4 py-3">
                              <span className="w-24 shrink-0 text-xs text-[#8A7B6E] pt-0.5">{row.label}</span>
                              <span className="flex-1 text-sm text-[#1E1916] break-words">{row.value || "—"}</span>
                              <button type="button" onClick={() => setStep(row.step)} className="text-xs font-semibold text-[#B81D24] cursor-pointer">
                                Edit
                              </button>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  {serverError && (
                    <div role="alert" className="mt-6 rounded-2xl bg-[#FDF2F2] border border-[#B81D24]/25 px-4 py-3 text-sm text-[#8F1A1F]">
                      {serverError}
                    </div>
                  )}

                  <div className="mt-8 flex items-center gap-3">
                    {step > 0 && (
                      <button
                        type="button"
                        onClick={() => setStep((s) => s - 1)}
                        className="inline-flex items-center gap-2 min-h-[50px] px-5 rounded-full text-sm font-semibold text-[#3B312B] hover:bg-[#F4F0E7] cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={submitting}
                      className="group ml-auto inline-flex items-center gap-2.5 min-h-[50px] px-7 rounded-full bg-[#B81D24] hover:bg-[#9E1A20] text-white text-sm font-semibold shadow-[0_12px_30px_-12px_rgba(184,29,36,0.7)] transition-colors disabled:opacity-70 cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Sending to our trade desk…
                        </>
                      ) : step < FORM_STEPS.length - 1 ? (
                        <>
                          Continue <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                        </>
                      ) : (
                        <>
                          Send enquiry <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
