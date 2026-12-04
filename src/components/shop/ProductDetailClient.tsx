"use client";

import React, { useState, useEffect, useId, useRef } from "react";
import Image from "next/image";
import { ShoppingBag, Minus, Plus } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { Product, ProductVariant } from "@/types";
import { useCart } from "@/context/CartContext";
import { Button } from "@/components/ui/Button";
import { WishlistHeart } from "@/components/ui/WishlistHeart";
import { UnavailableIllustration } from "@/components/illustrations";
import { DURATION, EASE } from "@/lib/motion";
import { isProductOutOfStock, useAddToCartFeedback } from "./ProductCard";

interface ProductDetailClientProps {
  product: Product;
}

export const ProductDetailClient: React.FC<ProductDetailClientProps> = ({ product }) => {
  const { addToCart } = useCart();
  const [quantity, setQuantity] = useState(1);
  const reasonId = useId();
  const atcRef = useRef<HTMLDivElement>(null);
  const [showSticky, setShowSticky] = useState(false);

  useEffect(() => {
    // Record product view for signed-in shoppers with mobile number (non-purchased reminder queue)
    fetch("/api/notifications/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "product_view",
        productId: product.id,
        productName: product.name,
        productSlug: product.slug,
        productImage: product.image,
        productPrice: product.price,
      }),
    }).catch(() => {});
  }, [product.id, product.name, product.slug, product.image, product.price]);

  // Use product variants if available, otherwise fallback to product.weight
  const variantList: ProductVariant[] =
    product.variants && product.variants.length > 0
      ? product.variants
      : [{ size: product.weight || "Standard", price: product.price }];

  const [selectedVariant, setSelectedVariant] = useState<ProductVariant>(variantList[0]);

  const currentPrice = selectedVariant?.price || product.price;
  const isOutOfStock = isProductOutOfStock(product);
  const { state, lineQty, markAttempt } = useAddToCartFeedback(product.id, selectedVariant.size);

  // Mobile sticky add-to-cart: shown once the main button has scrolled out of view (no scroll handler)
  useEffect(() => {
    const el = atcRef.current;
    if (!el || isOutOfStock || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        // Only when the button is above the viewport (scrolled past), not before reaching it
        setShowSticky(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [isOutOfStock]);

  // Tell fixed UI (toasts) how much space the sticky bar takes, so nothing overlaps it on mobile
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--sticky-bar-h", showSticky && !isOutOfStock ? "76px" : "0px");
    return () => root.style.setProperty("--sticky-bar-h", "0px");
  }, [showSticky, isOutOfStock]);

  const handleAddToCart = (e?: React.MouseEvent) => {
    if (isOutOfStock) return;
    markAttempt();
    addToCart(
      {
        ...product,
        price: currentPrice,
        weight: selectedVariant.size,
      },
      quantity,
      selectedVariant.size,
      e
    );
  };

  const idleLabel = lineQty > 0 ? "Add more" : `Add to Cart – ₹${currentPrice * quantity}`;

  const atcButton = (extra = "", size: "md" | "lg" = "lg") => (
    <Button
      variant="primary"
      size={size}
      state={state}
      successLabel="Added ✓"
      icon={<ShoppingBag className="w-5 h-5 shrink-0" aria-hidden="true" />}
      onClick={handleAddToCart}
      className={`!rounded-2xl ${extra}`}
    >
      {idleLabel}
    </Button>
  );

  const stepBtn =
    "w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-colors duration-fast text-stone-600 hover:bg-stone-100 active:scale-[0.94] disabled:text-stone-300 disabled:cursor-not-allowed disabled:hover:bg-transparent";

  return (
    <div className="space-y-6">
      {/* Weight / Pack Size Selector */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="block text-xs font-semibold text-stone-700 uppercase tracking-wider" id={`${reasonId}-size`}>
            Select Pack Size / Quantity
          </span>
          <span className="text-xs text-[#B81D24] font-bold">
            Selected: {selectedVariant.size} (₹{currentPrice})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3" role="group" aria-labelledby={`${reasonId}-size`}>
          {variantList.map((v) => (
            <button
              key={v.size}
              type="button"
              aria-pressed={selectedVariant.size === v.size}
              onClick={() => setSelectedVariant(v)}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold border transition-colors duration-fast ${
                selectedVariant.size === v.size
                  ? "border-[#B81D24] bg-[#FDF2F2] text-[#B81D24] ring-2 ring-[#B81D24]/20 font-bold shadow-xs"
                  : "border-stone-200 bg-white text-stone-700 hover:border-stone-300"
              }`}
            >
              <span>{v.size}</span>
              {v.price && <span className="ml-1.5 opacity-80 font-normal">- ₹{v.price}</span>}
            </button>
          ))}
        </div>
      </div>

      {isOutOfStock && (
        <div className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-[#FAF8F4] p-4">
          <UnavailableIllustration size="sm" />
          <div>
            <p className="font-serif text-lg font-bold text-[#1E1916]">Currently unavailable</p>
            <p id={reasonId} className="text-xs text-stone-500 mt-1 leading-relaxed">
              This product is out of stock, so it can&apos;t be added to your cart right now. You can save it to your
              wishlist.
            </p>
          </div>
        </div>
      )}

      {/* Quantity & Add to Cart button */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 pt-2">
        <div className="flex items-center gap-3">
          <div
            className="flex-1 sm:flex-initial flex items-center justify-between border border-stone-200 rounded-2xl bg-white shadow-2xs h-12 px-0.5"
            role="group"
            aria-label="Quantity"
          >
            <button
              type="button"
              disabled={isOutOfStock || quantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className={stepBtn}
              aria-label="Decrease quantity"
            >
              <Minus className="w-4 h-4" aria-hidden="true" />
            </button>
            <span
              className={`w-10 text-center font-bold text-sm tabular-nums ${isOutOfStock ? "text-stone-400" : "text-stone-900"}`}
              aria-live="polite"
            >
              {quantity}
            </span>
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={() => setQuantity((q) => q + 1)}
              className={stepBtn}
              aria-label="Increase quantity"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <WishlistHeart
            productId={product.id}
            productName={product.name}
            productImage={product.image}
            className="sm:hidden !w-12 !h-12 !rounded-2xl shrink-0"
          />
        </div>

        <div ref={atcRef} className="w-full sm:flex-1">
          {isOutOfStock ? (
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              aria-disabled="true"
              aria-describedby={reasonId}
              onClick={(e) => e.preventDefault()}
              className="!rounded-2xl opacity-60 cursor-not-allowed active:!scale-100"
            >
              Out of stock
            </Button>
          ) : (
            atcButton("w-full")
          )}
        </div>

        <WishlistHeart
          productId={product.id}
          productName={product.name}
          productImage={product.image}
          className="hidden sm:flex !w-12 !h-12 !rounded-2xl shrink-0"
        />
      </div>

      {/* Trust badges removed: certification, delivery-speed and guarantee claims are pending client confirmation. */}

      {/* Mobile sticky add-to-cart bar: sits directly above the bottom nav, hidden on lg+ */}
      <AnimatePresence>
        {showSticky && !isOutOfStock && (
          <m.div
            key="sticky-atc"
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1, transition: { duration: DURATION.base, ease: EASE.entrance } }}
            exit={{ y: "100%", opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
            className="lg:hidden fixed left-0 right-0 bottom-[var(--mobile-nav-h)] z-30 bg-white/95 backdrop-blur-md border-t border-stone-200 shadow-[0_-4px_24px_rgba(0,0,0,0.08)] px-4 py-2.5 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
            role="region"
            aria-label="Add to cart"
          >
            <div className="flex items-center gap-3 max-w-3xl mx-auto">
              <div className="relative w-11 h-11 shrink-0 rounded-lg overflow-hidden bg-[#FAF8F4] border border-stone-200">
                <Image src={product.image} alt="" fill sizes="44px" className="object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#1E1916] truncate">{product.name}</p>
                <p className="text-sm font-bold text-[#1E1916] tabular-nums">
                  ₹{currentPrice}
                  <span className="ml-1 text-[11px] font-normal text-stone-500">· {selectedVariant.size}</span>
                </p>
              </div>
              <Button
                variant="primary"
                size="md"
                state={state}
                successLabel="Added ✓"
                icon={<ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />}
                onClick={handleAddToCart}
                className="shrink-0 min-w-[128px]"
              >
                {lineQty > 0 ? "Add more" : "Add to cart"}
              </Button>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};
