"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Leaf, Sparkles, ShieldCheck, Globe } from "lucide-react";
import { ScrollReveal } from "@/components/common/ScrollReveal";

const HIGHLIGHTS = [
  {
    icon: Leaf,
    title: "Neem & Bamboo",
    subtitle: "Natural materials",
  },
  {
    icon: Sparkles,
    title: "Daily Rituals",
    subtitle: "Care & crafts",
  },
  {
    icon: ShieldCheck,
    title: "Transparent",
    subtitle: "Honest copy",
  },
  {
    icon: Globe,
    title: "Wholesale",
    subtitle: "Export enquiries",
  },
];

interface LifestyleBannerProps {
  imageSrc?: string;
}

export const LifestyleBanner: React.FC<LifestyleBannerProps> = ({ imageSrc }) => {
  const displayImage = imageSrc || "/images/drbeepys/lifestyle-craft.jpg";

  return (
    <section className="py-12 sm:py-16 bg-[#F4F0E7] border-t border-[#E8E1D3] relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left Column */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <ScrollReveal>
            <div className="inline-flex items-center gap-2 mb-4 self-start">
              <span className="flex h-2 w-2 rounded-full bg-[#B81D24]" />
              <span className="text-[11px] font-accent uppercase text-[#9E7B1B]">
                Retail &amp; Export
              </span>
            </div>

            <div className="relative pl-5 mb-5">
              <span className="absolute left-0 top-1 bottom-1 w-1 rounded-full bg-gradient-to-b from-[#B81D24] to-[#C59B27]" />
              <h2 className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-bold text-[#1E1916] tracking-tight leading-[1.12]">
                Thoughtful Essentials for{" "}
                <span className="text-[#B81D24]">Everyday Living</span>
              </h2>
            </div>
            </ScrollReveal>

            <p className="text-sm text-[#66584E] leading-relaxed max-w-md mb-7 pl-1">
              Whether shopping for your daily personal care routine or enquiring about export
              and wholesale supply, Dr Beppy&apos;s brings together eco-conscious utility and
              timeless Indian craft.
            </p>

            <div className="flex flex-wrap items-center gap-3 mb-8 pl-1">
              <Link
                href="/shop"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-full bg-[#B81D24] hover:bg-[#96141A] text-white font-semibold text-sm transition-colors duration-fast shadow-sm group"
              >
                <span>Browse Shop</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-fast ease-standard [@media(hover:hover)]:group-hover:translate-x-1" />
              </Link>
              <Link
                href="/wholesale"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-full border border-[#C59B27] bg-white hover:bg-[#FBF7EA] text-[#1E1916] font-semibold text-sm transition-colors duration-fast"
              >
                <span>Wholesale &amp; Export</span>
              </Link>
            </div>

            <div data-reveal-stagger className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="flex flex-col items-center text-center bg-white border border-[#E8E1D3] rounded-2xl p-3 hover:border-[#C59B27] transition-colors"
                  >
                    <div className="w-9 h-9 rounded-full bg-[#FDF2F2] text-[#B81D24] flex items-center justify-center mb-2">
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-bold text-[#1E1916] leading-tight">
                      {item.title}
                    </span>
                    <span className="text-[11px] text-[#66584E] mt-0.5 leading-tight">
                      {item.subtitle}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column */}
          <div className="lg:col-span-6 flex items-center justify-center">
            <div data-reveal="scale" className="relative w-full max-w-xl aspect-[16/10] rounded-2xl sm:rounded-3xl overflow-hidden shadow-card border border-[#E8E1D3] group">
              <Image
                src={displayImage}
                alt="Dr Beppy's Eco Crafts & Daily Rituals"
                fill
                className="object-cover object-center transition-transform duration-slow ease-standard [@media(hover:hover)]:group-hover:scale-105"
                sizes="(min-width: 640px) 576px, 100vw"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
