"use client";

import React, { useState, useEffect } from "react";
import { fetchPublicSettings } from "@/lib/public-settings";
import Link from "next/link";
import {
  MapPin,
  Phone,
  Clock,
  Mail,
} from "lucide-react";
import { Logo } from "@/components/common/Logo";
import { BRAND } from "@/lib/brand-tokens";
import { PaperPlane } from "@/components/motion/MicroAnimations";

const QUICK_LINKS = [
  { name: "Home", href: "/" },
  { name: "Shop All", href: "/shop" },
  { name: "Categories", href: "/category" },
  { name: "Blog & Journal", href: "/blog" },
  { name: "Wholesale & Export", href: "/wholesale" },
  { name: "About Us", href: "/about" },
  { name: "Contact Us", href: "/contact" },
];

const POLICY_LINKS = [
  { name: "FAQ", href: "/faq" },
  { name: "Shipping & Returns", href: "/shipping" },
  { name: "Privacy Policy", href: "/privacy" },
  { name: "Terms & Conditions", href: "/terms" },
];

export const Footer: React.FC = () => {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("Thank you! You are subscribed to updates.");

  const [storeSettings, setStoreSettings] = useState({
    storeName: BRAND.name,
    storeEmail: BRAND.supportEmail,
    storePhone: "",
    storeAddress: "",
    shopTimings: "",
  });

  useEffect(() => {
    fetchPublicSettings().then((settings) => {
      if (settings) {
        setStoreSettings((prev) => ({
          storeName: settings.storeName || prev.storeName,
          storeEmail: settings.storeEmail || prev.storeEmail,
          storePhone: settings.storePhone || "",
          storeAddress: settings.storeAddress || "",
          shopTimings: settings.shopTimings || "",
        }));
      }
    });
  }, []);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus("error");
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    setStatus("loading");
    try {
      const res = await fetch("/api/subscribers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), source: "footer" }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setStatus("success");
        setSuccessMessage(
          data.isDuplicate
            ? "You are already subscribed to updates!"
            : "Thank you! You are now subscribed to updates."
        );
        setEmail("");
        setTimeout(() => setStatus("idle"), 5000);
      } else {
        setStatus("error");
        setErrorMessage(data.error || "Subscription failed. Please try again.");
      }
    } catch {
      setStatus("error");
      setErrorMessage("Failed to subscribe. Please try again.");
    }
  };

  return (
    <footer className="bg-[#1E1916] text-[#ECE6D8] pt-14 pb-8 relative overflow-hidden border-t border-[#C59B27]/25">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-6 pb-12 border-b border-white/10">
          {/* Brand Summary */}
          <div className="lg:col-span-3 space-y-4">
            <Logo variant="light" size="lg" brandName={storeSettings.storeName} />
            <p className="text-xs sm:text-sm text-[#CFC6B8] leading-relaxed max-w-sm mt-3">
              Thoughtfully crafted natural essentials across neem wood combs, bamboo care,
              herbal formulations, fragrances, and home rituals.
            </p>
          </div>

          {/* Quick Links */}
          <div className="lg:col-span-2">
            <h4 className="text-xs font-bold tracking-[0.18em] text-[#C59B27] uppercase mb-4">
              Explore
            </h4>
            <ul className="space-y-2 text-xs sm:text-sm text-[#CFC6B8]">
              {QUICK_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="hover:text-[#E8D399] transition-colors inline-block">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Customer Care & Policies */}
          <div className="lg:col-span-2">
            <h4 className="text-xs font-bold tracking-[0.18em] text-[#C59B27] uppercase mb-4">
              Policies
            </h4>
            <ul className="space-y-2 text-xs sm:text-sm text-[#CFC6B8]">
              {POLICY_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="hover:text-[#E8D399] transition-colors inline-block">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Store Contact */}
          <div className="lg:col-span-2">
            <h4 className="text-xs font-bold tracking-[0.18em] text-[#C59B27] uppercase mb-4">
              Contact
            </h4>
            <ul className="space-y-2.5 text-xs text-[#CFC6B8]">
              {storeSettings.storeEmail && (
                <li className="flex items-start gap-2">
                  <Mail className="w-4 h-4 text-[#C59B27] shrink-0 mt-0.5" />
                  <a href={`mailto:${storeSettings.storeEmail}`} className="hover:text-[#E8D399] break-all">
                    {storeSettings.storeEmail}
                  </a>
                </li>
              )}
              {storeSettings.storePhone && (
                <li className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#C59B27] shrink-0" />
                  <a href={`tel:${storeSettings.storePhone.replace(/\s+/g, "")}`} className="hover:text-[#E8D399]">
                    {storeSettings.storePhone}
                  </a>
                </li>
              )}
              {storeSettings.storeAddress &&
                !storeSettings.storeAddress.toLowerCase().includes("editable via admin") && (
                  <li className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#C59B27] shrink-0 mt-0.5" />
                    <span>{storeSettings.storeAddress}</span>
                  </li>
                )}
              {storeSettings.shopTimings &&
                !storeSettings.shopTimings.toLowerCase().includes("editable in admin") && (
                  <li className="flex items-start gap-2">
                    <Clock className="w-4 h-4 text-[#C59B27] shrink-0 mt-0.5" />
                    <span>{storeSettings.shopTimings}</span>
                  </li>
                )}
            </ul>
          </div>

          {/* Newsletter */}
          <div className="lg:col-span-3">
            <h4 className="text-xs font-bold tracking-[0.18em] text-[#C59B27] uppercase mb-3">
              Newsletter
            </h4>
            <p className="text-xs text-[#CFC6B8] mb-3.5 leading-relaxed">
              Receive new collection releases, journal guides, and introductory offers.
            </p>

            {status === "success" ? (
              <div className="p-3 bg-white/10 border border-[#C59B27]/40 rounded-xl flex items-center gap-2 text-[#E8D399] text-xs">
                <PaperPlane className="text-[#C59B27]" />
                <span>{successMessage}</span>
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="space-y-2">
                <div className="flex items-center rounded-full bg-[#FAF8F4] p-1 min-h-[42px] focus-within:ring-2 focus-within:ring-[#C59B27]">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (status === "error") setStatus("idle");
                    }}
                    placeholder="Enter your email"
                    className="flex-1 min-w-0 px-3 py-1.5 text-xs text-[#1E1916] bg-transparent placeholder-[#66584E] focus:outline-none"
                    aria-label="Email address for newsletter"
                  />
                  <button
                    type="submit"
                    disabled={status === "loading"}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[#B81D24] hover:bg-[#96141A] text-white text-xs font-semibold transition-colors shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {status === "loading" ? "..." : "Subscribe"}
                  </button>
                </div>
                {status === "error" && <p className="text-[11px] text-red-300 pl-3">{errorMessage}</p>}
              </form>
            )}
          </div>
        </div>

        {/* Bottom Strip */}
        <div className="pt-7 flex flex-col md:flex-row items-center justify-between text-[11px] sm:text-xs text-[#B5AB9C] gap-3 text-center md:text-left">
          <p>© {new Date().getFullYear()} {storeSettings.storeName}. All rights reserved.</p>

          <div className="flex items-center gap-2 flex-wrap justify-center">
            <span className="px-2.5 py-0.5 rounded bg-white/10 text-[#FAF8F4] font-semibold text-[10px]">
              UPI
            </span>
            <span className="px-2.5 py-0.5 rounded bg-white/10 text-[#FAF8F4] font-semibold text-[10px]">
              Cards
            </span>
            <span className="px-2.5 py-0.5 rounded bg-white/10 text-[#FAF8F4] font-semibold text-[10px]">
              Net Banking
            </span>
          </div>

          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-[#E8D399] transition-colors">
              Privacy Policy
            </Link>
            <span>•</span>
            <Link href="/terms" className="hover:text-[#E8D399] transition-colors">
              Terms
            </Link>
            <span>•</span>
            <Link href="/shipping" className="hover:text-[#E8D399] transition-colors">
              Shipping
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
