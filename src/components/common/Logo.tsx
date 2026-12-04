"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Leaf } from "lucide-react";
import { BRAND } from "@/lib/brand-tokens";

interface LogoProps {
  variant?: "dark" | "light";
  className?: string;
  size?: "sm" | "md" | "lg";
  logoUrl?: string;
  brandName?: string;
}

export const Logo: React.FC<LogoProps> = ({
  variant = "dark",
  className = "",
  size = "md",
  logoUrl,
  brandName,
}) => {
  const isLight = variant === "light";
  const [imgError, setImgError] = useState(false);

  const displayBrand = brandName || BRAND.name;
  const src = logoUrl || BRAND.logoPath;
  // The approved wordmark is wide (~6.4:1), so heights stay small to fit mobile headers
  const heightClass = size === "sm" ? "h-5 sm:h-6" : size === "lg" ? "h-8 sm:h-10" : "h-6 sm:h-8";

  return (
    <Link
      href="/"
      className={`inline-flex items-center group transition-transform duration-300 hover:scale-[1.02] ${className}`}
      aria-label={`${displayBrand} Home`}
    >
      <div className={`relative ${heightClass} w-auto flex items-center gap-2.5`}>
        {!imgError && src ? (
          <div
            className={`relative ${heightClass} flex items-center rounded-lg overflow-hidden ${
              ""
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={`${displayBrand} Logo`}
              width={943}
              height={148}
              onError={() => setImgError(true)}
              className="h-full w-auto object-contain transition-opacity duration-300"
              loading="eager"
            />
          </div>
        ) : (
          <div className="flex items-center gap-2 select-none">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center border ${
                isLight
                  ? "bg-white/10 border-[#C59B27]/60 text-[#C59B27]"
                  : "bg-[#FDF2F2] border-[#C59B27]/50 text-[#B81D24]"
              }`}
            >
              <Leaf className="w-4 h-4" />
            </div>
            <span
              className={`font-serif text-lg sm:text-2xl font-bold tracking-tight ${
                isLight ? "text-white" : "text-[#1E1916]"
              }`}
            >
              {displayBrand}
            </span>
          </div>
        )}
      </div>
    </Link>
  );
};
