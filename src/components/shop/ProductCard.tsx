"use client";

import React, { useCallback, useEffect, useId, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { Eye, ShoppingBag } from "lucide-react";
import { Product } from "@/types";
import { useCart } from "@/context/CartContext";
import { Button, useFlashState, type ButtonState } from "@/components/ui/Button";
import { WishlistHeart } from "@/components/ui/WishlistHeart";

/** True when the store reports the product as unavailable. */
export function isProductOutOfStock(product: Pick<Product, "stock" | "inStock">): boolean {
  return (typeof product.stock === "number" && product.stock <= 0) || product.inStock === false;
}

/**
 * Shared add-to-cart button state for cards, the product page, its sticky bar and quick view.
 * The button only flashes "success" when the cart line really grew after the click
 * (addToCart may refuse or cap the add for stock reasons, and then shows its own warning toast).
 */
export function useAddToCartFeedback(productId: string | undefined, selectedWeight?: string, ms = 1500) {
  const { cart } = useCart();
  const [state, flash] = useFlashState(ms);
  const lineQty = cart
    .filter(
      (item) =>
        item.product.id === productId &&
        (!selectedWeight || (item.selectedWeight || item.product.weight || "Standard") === selectedWeight)
    )
    .reduce((sum, item) => sum + item.quantity, 0);

  const attempt = useRef<{ before: number; at: number } | null>(null);

  useEffect(() => {
    const a = attempt.current;
    if (a && lineQty > a.before && Date.now() - a.at < 2000) {
      attempt.current = null;
      flash();
    }
  }, [lineQty, flash]);

  /** Call right before addToCart(). */
  const markAttempt = useCallback(() => {
    attempt.current = { before: lineQty, at: Date.now() };
  }, [lineQty]);

  return { state: state as ButtonState, lineQty, markAttempt };
}

interface ProductCardProps {
  product: Product;
  priority?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, priority = false }) => {
  const { addToCart, openQuickView } = useCart();
  const reasonId = useId();
  const { state, lineQty, markAttempt } = useAddToCartFeedback(product.id);

  const displayedTitle = product.displayName || product.name;
  const isOutOfStock = isProductOutOfStock(product);
  const hasConfirmedMrp = product.mrp !== undefined && product.mrp > product.price;

  return (
    <div
      className={[
        "group relative bg-white rounded-2xl border border-[#E8E1D3] shadow-subtle flex flex-col overflow-hidden",
        "transition-[transform,box-shadow,border-color] duration-fast ease-standard",
        "[@media(hover:hover)]:hover:-translate-y-1 [@media(hover:hover)]:hover:shadow-card-hover [@media(hover:hover)]:hover:border-[#C59B27]",
        "[@media(hover:none)]:active:scale-[0.98] [@media(hover:none)]:active:duration-instant",
        "has-[a[data-card-link]:focus-visible]:ring-2 has-[a[data-card-link]:focus-visible]:ring-[#C59B27] has-[a[data-card-link]:focus-visible]:ring-offset-2",
      ].join(" ")}
    >
      {/* Image Box */}
      <div data-cursor="view" className="card-media relative aspect-[4/3] w-full bg-[#FAF8F4] border-b border-[#F4F0E7] overflow-hidden">
        {isOutOfStock ? (
          <div className="absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-full text-[10px] font-accent uppercase bg-stone-700/90 text-white">
            Out of stock
          </div>
        ) : product.offerBadge ? (
          <div className="absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-full text-[9px] font-accent uppercase bg-[#B81D24] text-white shadow-xs">
            {product.offerBadge}
          </div>
        ) : null}

        <Image
          src={product.image}
          alt={displayedTitle}
          fill
          priority={priority}
          className={`object-cover object-center ${
            isOutOfStock ? "opacity-60 grayscale-[30%]" : ""
          }`}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
        />

        <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openQuickView(product);
            }}
            className="relative w-9 h-9 rounded-full bg-white/95 text-[#66584E] shadow-xs border border-[#E8E1D3] flex items-center justify-center transition-colors duration-fast hover:text-[#B81D24] active:scale-[0.94] before:absolute before:-inset-1 before:content-['']"
            aria-label={`Quick view ${displayedTitle}`}
          >
            <Eye className="w-4 h-4" aria-hidden="true" />
          </button>

          <WishlistHeart
            productId={product.id}
            productName={displayedTitle}
            productImage={product.image}
            size="sm"
            className="before:absolute before:-inset-1 before:content-['']"
          />
        </div>
      </div>

      {/* Card Body */}
      <div className="p-4 flex-1 flex flex-col justify-between bg-white">
        <div>
          <p className="text-[10px] font-accent uppercase text-[#9E7B1B] mb-1">{product.category}</p>
          {/* Stretched link: the whole card is one keyboard stop that opens the product page */}
          <Link
            href={`/product/${product.slug}`}
            data-card-link
            className="after:absolute after:inset-0 after:z-[1] after:content-['']"
          >
            <h3 className="font-serif font-bold text-base text-[#1E1916] group-hover:text-[#B81D24] transition-colors duration-fast line-clamp-2 leading-snug">
              {displayedTitle}
            </h3>
          </Link>
          {product.offerLabel && (
            <p className="text-[11px] font-semibold text-[#B81D24] mt-1.5 leading-snug">{product.offerLabel}</p>
          )}
        </div>

        <div className="mt-4">
          <div className="flex items-baseline gap-2 mb-3">
            <span className="font-sans tabular-nums font-bold text-xl text-[#1E1916]">₹{product.price}</span>
            {hasConfirmedMrp && <span className="text-xs text-[#66584E] line-through">₹{product.mrp}</span>}
          </div>

          {isOutOfStock ? (
            <>
              <Button
                variant="secondary"
                size="md"
                fullWidth
                aria-disabled="true"
                aria-describedby={reasonId}
                onClick={(e) => e.preventDefault()}
                className="relative z-10 !rounded-xl !text-xs opacity-60 cursor-not-allowed active:!scale-100"
                aria-label={`Add ${displayedTitle} to cart`}
              >
                Add to cart
              </Button>
              <p id={reasonId} className="mt-1.5 text-[11px] font-semibold text-stone-500 text-center">
                Out of stock
              </p>
            </>
          ) : (
            <>
              <Button
                variant="primary"
                size="md"
                fullWidth
                state={state}
                successLabel="Added"
                icon={<ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  markAttempt();
                  addToCart(product, 1, undefined, e);
                }}
                className="relative z-10 !rounded-xl !text-xs tracking-wide"
                aria-label={
                  state === "success"
                    ? `Added ${displayedTitle} to cart`
                    : lineQty > 0
                    ? `Add another ${displayedTitle} to cart, ${lineQty} in cart`
                    : `Add ${displayedTitle} to cart`
                }
              >
                {lineQty > 0 ? `Add more (${lineQty})` : "Add to cart"}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
