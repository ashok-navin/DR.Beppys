import React from "react";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { getProductsFromDb } from "@/lib/products-store";
import { ProductCard } from "@/components/shop/ProductCard";
import { ScrollReveal } from "@/components/common/ScrollReveal";

export const FeaturedProducts = async () => {
  const published = await getProductsFromDb("published");
  const featured = published.filter((p) => p.isFeatured);
  const featuredProducts = featured.length > 0 ? featured : published.slice(0, 5);

  if (featuredProducts.length === 0) return null;

  return (
    <section className="py-14 sm:py-20 bg-[#F4F0E7]/60 relative overflow-hidden border-b border-[#E8E1D3]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-8 sm:mb-10 gap-4">
          <ScrollReveal className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF2F2] border border-[#B81D24]/20 text-[#B81D24] text-xs font-accent uppercase">
              <Sparkles className="w-3.5 h-3.5 text-[#B81D24]" />
              <span>Daily Eco Essentials</span>
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#1E1916] tracking-tight leading-tight">
              Featured Essentials
            </h2>
            <p className="text-xs sm:text-sm text-[#66584E] max-w-lg leading-relaxed">
              Handpicked pure neem wood and bamboo combs under Daily Essentials, available with
              introductory launch offers.
            </p>
          </ScrollReveal>

          <Link
            href="/shop"
            className="group inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#B81D24] hover:text-[#96141A] transition-colors self-start sm:self-end pb-1 border-b border-[#B81D24]/30 hover:border-[#B81D24]"
          >
            <span>View All Products</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-fast ease-standard [@media(hover:hover)]:group-hover:translate-x-1" />
          </Link>
        </div>

        <div data-reveal-stagger className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 xl:gap-5">
          {featuredProducts.slice(0, 5).map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  );
};
