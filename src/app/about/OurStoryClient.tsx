"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { Leaf, Sparkles, ShieldCheck, Globe, ArrowRight } from "lucide-react";

interface OurStoryClientProps {
  siteImages?: Record<string, string>;
}

const CATEGORIES_OVERVIEW = [
  "Daily Essentials (Daily Eco Essentials)",
  "8 Herbs Thailam",
  "Oudh & Perfumes",
  "Wooden Crafts",
  "Divine Needs",
  "Home Incense Needs",
  "Bamboo Crafts",
];

export const OurStoryClient: React.FC<OurStoryClientProps> = ({ siteImages }) => {
  const heroImg = siteImages?.story_hero_slide_1 || "/images/drbeepys/hero-desktop.jpg";
  const storyBanner = siteImages?.story_promise_banner || "/images/drbeepys/brand-story-banner.jpg";

  return (
    <div className="bg-[#FAF8F4]">
      {/* Hero Banner */}
      <section className="relative py-16 sm:py-24 bg-[#1E1916] text-[#FAF8F4] overflow-hidden">
        <div className="absolute inset-0 opacity-30">
          <Image src={heroImg} alt="About Dr Beppy's" fill className="object-cover" sizes="100vw" />
        </div>
        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-[#C59B27]/40 text-[#E8D399] text-xs font-bold uppercase tracking-wider">
            <Leaf className="w-3.5 h-3.5 text-[#C59B27]" />
            <span>About Dr Beppy&apos;s</span>
          </div>
          <h1 className="font-serif text-3xl sm:text-5xl font-bold tracking-tight">
            Crafted Around Natural Materials &amp; Everyday Utility
          </h1>
          <p className="text-sm sm:text-base text-[#CFC6B8] max-w-2xl mx-auto leading-relaxed">
            Dr Beppy&apos;s brings together eco-conscious personal care essentials, traditional
            herbal categories, natural fragrances, and artisan wooden and bamboo crafts in a
            transparent online shopping experience.
          </p>
        </div>
      </section>

      {/* Core Focus */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#9E7B1B]">
            Our Focus
          </p>
          <h2 className="font-serif text-3xl font-bold text-[#1E1916]">
            Thoughtful Products Across Seven Curated Categories
          </h2>
          <p className="text-sm sm:text-base text-[#66584E] leading-relaxed">
            Our initial collection launches with our Daily Eco Essentials range — featuring Pure
            Neem Wood combs (Dual Tooth Comb, Detangle Comb, Pin Tail Comb), our Wooden Scalp
            Massager, and our Bamboo Hair Comb — designed for everyday hair care and oil
            application.
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            {CATEGORIES_OVERVIEW.map((cat) => (
              <li
                key={cat}
                className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[#1E1916] bg-white border border-[#E8E1D3] rounded-xl px-3.5 py-2.5"
              >
                <span className="w-2 h-2 rounded-full bg-[#B81D24] shrink-0" />
                <span>{cat}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-6">
          <div className="relative aspect-[4/3] rounded-3xl overflow-hidden border border-[#E8E1D3] shadow-card">
            <Image src={storyBanner} alt="Dr Beppy's Craftsmanship" fill className="object-cover" sizes="600px" />
          </div>
        </div>
      </section>

      {/* Pillars */}
      <section className="bg-[#F4F0E7] border-y border-[#E8E1D3] py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-2">
            <Sparkles className="w-6 h-6 text-[#B81D24]" />
            <h3 className="font-serif text-lg font-bold text-[#1E1916]">Material Clarity</h3>
            <p className="text-xs sm:text-sm text-[#66584E] leading-relaxed">
              Every product listing states its core material — Pure Neem wood or Bamboo — with
              honest descriptions and verified imagery.
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-2">
            <ShieldCheck className="w-6 h-6 text-[#2E6B34]" />
            <h3 className="font-serif text-lg font-bold text-[#1E1916]">Transparent Offers</h3>
            <p className="text-xs sm:text-sm text-[#66584E] leading-relaxed">
              Clear selling prices and introductory offers without misleading urgency or
              unverified claims.
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-2">
            <Globe className="w-6 h-6 text-[#9E7B1B]" />
            <h3 className="font-serif text-lg font-bold text-[#1E1916]">Wholesale &amp; Export</h3>
            <p className="text-xs sm:text-sm text-[#66584E] leading-relaxed">
              Dedicated trade enquiry desk for bulk buyers and international partners.
            </p>
          </div>
        </div>

        <div className="text-center mt-10 flex justify-center gap-4 flex-wrap px-4">
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 px-7 py-3 rounded-full bg-[#B81D24] hover:bg-[#96141A] text-white text-sm font-semibold"
          >
            <span>Explore Shop</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/wholesale"
            className="inline-flex items-center gap-2 px-7 py-3 rounded-full border border-[#C59B27] bg-white text-[#1E1916] text-sm font-semibold"
          >
            <span>Wholesale Enquiry</span>
          </Link>
        </div>
      </section>
    </div>
  );
};
