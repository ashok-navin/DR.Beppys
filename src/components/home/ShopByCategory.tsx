"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Leaf } from "lucide-react";
import { Category } from "@/types";
import { ScrollReveal } from "@/components/common/ScrollReveal";
import { CategoryVisual } from "@/components/common/CategoryVisual";
import { CategoryIcon } from "@/components/icons/BrandIcons";

export const ShopByCategory: React.FC<{ initialCategories?: Category[] }> = ({ initialCategories }) => {
  const [liveCategories, setLiveCategories] = useState<Category[]>(
    (initialCategories ?? []).filter((c) => c.status !== "Unpublished" && c.status !== "Archived")
  );

  useEffect(() => {
    fetch("/api/categories?published=true")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.categories)) {
          setLiveCategories(
            data.categories.filter((c: Category) => c.status !== "Unpublished" && c.status !== "Archived")
          );
        }
      })
      .catch(() => {});
  }, []);

  if (liveCategories.length === 0) return null;

  return (
    <section
      id="categories"
      className="py-14 sm:py-20 relative overflow-hidden bg-[#FAF8F4] border-b border-[#E8E1D3]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <ScrollReveal className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FBF7EA] border border-[#C59B27]/35 text-[#9E7B1B] text-xs font-accent uppercase">
              <Leaf className="w-3.5 h-3.5 text-[#2E6B34]" />
              <span>Curated Collections</span>
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#1E1916] tracking-tight">
              Shop by Category
            </h2>
            <p className="text-xs sm:text-sm text-[#66584E] max-w-xl leading-relaxed">
              Explore our active collections — from Daily Eco Essentials to herbal care, oudh,
              wooden crafts, divine needs, and home incense.
            </p>
          </ScrollReveal>

          <Link
            href="/category"
            className="group inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#B81D24] hover:text-[#96141A] transition-colors self-start sm:self-end pb-1 border-b border-[#B81D24]/30 hover:border-[#B81D24]"
          >
            <span>Explore All Categories</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-fast ease-standard [@media(hover:hover)]:group-hover:translate-x-1" />
          </Link>
        </div>

        <div data-reveal-stagger className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
          {liveCategories.map((category) => (
            <Link
              key={category.id}
              href={`/category/${category.slug}`}
              className="group relative flex flex-col bg-white rounded-2xl p-3 sm:p-4 border border-[#E8E1D3] hover:border-[#C59B27] shadow-subtle hover:shadow-card-hover transition-[transform,border-color,box-shadow] duration-fast ease-standard [@media(hover:hover)]:hover:-translate-y-1 active:scale-[0.97] overflow-hidden"
            >
              <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden bg-[#F4F0E7] border border-[#E8E1D3]/70">
                <CategoryVisual
                  src={category.image || "/images/drbeepys/cat-daily-essentials.jpg"}
                  alt={category.name}
                  slug={category.slug}
                  sizes="(min-width: 1280px) 290px, (min-width: 1024px) 23vw, (min-width: 640px) 31vw, 46vw"
                />
                {category.parentId && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#1E1916]/85 text-[#E8D399] text-[9px] font-accent uppercase">
                    Collection
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-serif text-sm sm:text-base font-bold text-[#1E1916] group-hover:text-[#B81D24] transition-colors truncate">
                    {category.name}
                  </p>
                  <p className="text-[11px] text-[#66584E] mt-0.5">
                    {category.itemCount > 0 ? `${category.itemCount} products` : "Explore collection"}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-[#FBF7EA] border border-[#C59B27]/25 text-[#7A5F14] group-hover:bg-[#1E1916] group-hover:border-[#1E1916] group-hover:text-[#E8D399] flex items-center justify-center transition-colors duration-300 shrink-0">
                  <CategoryIcon slug={category.slug} name={category.name} className="w-5 h-5" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
};
