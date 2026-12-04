"use client";

import React from "react";
import { isAtelierImage } from "@/lib/category-image";
import Image from "next/image";
import { Droplet, Flame, Leaf, Sparkles, Sun, Trees } from "lucide-react";

const ATELIER_CONFIG: Record<
  string,
  {
    subtitle: string;
    gradient: string;
    accent: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  "8-herbs-thailam": {
    subtitle: "8 Botanical Herbs Blend",
    gradient: "from-[#1A291E] via-[#1E1916] to-[#262018]",
    accent: "#65B76E",
    icon: Droplet,
  },
  "oudh-perfumes": {
    subtitle: "Artisanal Oudh & Attars",
    gradient: "from-[#281915] via-[#1E1916] to-[#342318]",
    accent: "#E8D399",
    icon: Sparkles,
  },
  "divine-needs": {
    subtitle: "Sacred Daily Rituals",
    gradient: "from-[#2D1D14] via-[#1E1916] to-[#3A281A]",
    accent: "#E8D399",
    icon: Sun,
  },
  "home-incense-needs": {
    subtitle: "Pure Home Aromatics",
    gradient: "from-[#221D1B] via-[#1E1916] to-[#2F251E]",
    accent: "#C59B27",
    icon: Flame,
  },
  "wooden-crafts": {
    subtitle: "Handcrafted Neem & Teak",
    gradient: "from-[#2B1F17] via-[#1E1916] to-[#3B2A1E]",
    accent: "#E8D399",
    icon: Trees,
  },
  "bamboo-crafts": {
    subtitle: "Sustainable Bamboo Craft",
    gradient: "from-[#1E261B] via-[#1E1916] to-[#2E2A1C]",
    accent: "#C59B27",
    icon: Leaf,
  },
};


export const CategoryVisual: React.FC<{
  src?: string;
  alt: string;
  slug?: string;
  priority?: boolean;
  sizes?: string;
  className?: string;
}> = ({ src, alt, slug, priority = false, sizes = "(max-width: 640px) 50vw, 25vw", className = "" }) => {
  if (src && !isAtelierImage(src)) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        priority={priority}
        className={`object-cover object-center transition-transform duration-700 ease-out group-hover:scale-105 ${className}`}
        sizes={sizes}
      />
    );
  }

  const key = (src?.replace("atelier:", "") || slug || "oudh-perfumes").toLowerCase();
  const cfg = ATELIER_CONFIG[key] || {
    subtitle: "Dr Beppy's Collection",
    gradient: "from-[#261E19] via-[#1E1916] to-[#31241B]",
    accent: "#E8D399",
    icon: Sparkles,
  };
  const Icon = cfg.icon;

  return (
    <div
      className={`absolute inset-0 bg-gradient-to-br ${cfg.gradient} flex flex-col items-center justify-center p-4 text-center select-none`}
    >
      <div
        className="w-12 h-12 rounded-2xl border border-[#C59B27]/40 bg-white/5 flex items-center justify-center mb-2.5 shadow-inner"
        style={{ color: cfg.accent }}
      >
        <Icon className="w-6 h-6" />
      </div>
      <p className="font-serif text-sm font-bold text-[#FAF8F4] tracking-wide leading-snug">
        {alt}
      </p>
      <p className="text-[10px] uppercase tracking-[0.18em] text-[#C59B27] font-semibold mt-1">
        {cfg.subtitle}
      </p>
    </div>
  );
};

