"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Leaf, Sparkles, ShieldCheck, Globe, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useCarouselAutoplay } from "@/hooks/useCarouselAutoplay";

interface HeroShowcaseItem {
  id: string;
  name: string;
  badge: string;
  price: number;
  offerText: string;
  image: string;
  description: string;
  link: string;
}

const MOBILE_SHOWCASE: HeroShowcaseItem[] = [
  {
    id: "dual-tooth",
    name: "NEEM WOOD COMB",
    badge: "60% INTRODUCTORY OFFER",
    price: 99,
    offerText: "@ just ₹99",
    image: "/images/drbeepys/prod-dual-tooth-comb.jpg",
    description: "Made of Pure Neem wood; preferred for both detangling and normal comb use.",
    link: "/product/dual-tooth-comb",
  },
  {
    id: "bamboo",
    name: "BAMBOO HAIR COMB",
    badge: "60% INTRODUCTORY OFFER",
    price: 380,
    offerText: "@ just ₹380",
    image: "/images/drbeepys/prod-bamboo-comb.jpg",
    description: "Made of exquisite Bamboo; designed for deep combing and use with coconut oil.",
    link: "/product/bamboo-hair-comb",
  },
  {
    id: "massager",
    name: "WOODEN SCALP MASSAGER",
    badge: "50% INTRODUCTORY OFFER",
    price: 180,
    offerText: "@ just ₹180",
    image: "/images/drbeepys/prod-scalp-massager.jpg",
    description: "Made of Pure Neem wood for smooth head massage and regular scalp care.",
    link: "/product/wooden-scalp-massager",
  },
];

const AUTOPLAY_MS = 4200;

interface HeroBannerProps {
  desktopImage?: string;
  mobileImage1?: string;
  mobileImage2?: string;
  mobileImage3?: string;
}

/** Slide dots (44 px hit area, small visual pill) plus the pause/play control. */
function SlideControls({
  slides,
  activeIdx,
  onSelect,
  autoplayAllowed,
  userPaused,
  onTogglePaused,
}: {
  slides: HeroShowcaseItem[];
  activeIdx: number;
  onSelect: (idx: number) => void;
  autoplayAllowed: boolean;
  userPaused: boolean;
  onTogglePaused: () => void;
}) {
  return (
    <div className="flex items-center justify-center">
      {slides.map((s, idx) => {
        const active = activeIdx === idx;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelect(idx)}
            aria-label={`Show ${s.name} (slide ${idx + 1} of ${slides.length})`}
            aria-current={active ? "true" : undefined}
            className="w-11 h-11 flex items-center justify-center cursor-pointer"
          >
            <span
              aria-hidden="true"
              className={`block h-1.5 w-5 rounded-full transition-transform duration-base ease-standard ${
                active ? "scale-x-100 bg-[#B81D24]" : "scale-x-[0.3] bg-[#D8CEBA]"
              }`}
            />
          </button>
        );
      })}
      {/* Rendered only after hydration and never under reduced motion (autoplay does not run then). */}
      {autoplayAllowed ? (
        <button
          type="button"
          onClick={onTogglePaused}
          aria-label={userPaused ? "Play slideshow" : "Pause slideshow"}
          className="w-11 h-11 ml-1 rounded-full flex items-center justify-center cursor-pointer border bg-white border-[#E8E1D3] text-[#1E1916] hover:border-[#C59B27] transition-colors duration-fast"
        >
          {userPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
        </button>
      ) : (
        <span aria-hidden="true" className="w-11 h-11 ml-1" />
      )}
    </div>
  );
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  desktopImage,
  mobileImage1,
  mobileImage2,
  mobileImage3,
}) => {
  const desktopImg = desktopImage || "/images/drbeepys/hero-desktop.jpg";
  const slides = [
    { ...MOBILE_SHOWCASE[0], image: mobileImage1 || MOBILE_SHOWCASE[0].image },
    { ...MOBILE_SHOWCASE[1], image: mobileImage2 || MOBILE_SHOWCASE[1].image },
    { ...MOBILE_SHOWCASE[2], image: mobileImage3 || MOBILE_SHOWCASE[2].image },
  ];

  const [activeIdx, setActiveIdx] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const next = () => setActiveIdx((p) => (p + 1) % slides.length);
  const prev = () => setActiveIdx((p) => (p - 1 + slides.length) % slides.length);

  const { running, autoplayAllowed, userPaused, togglePaused, containerProps } = useCarouselAutoplay({
    intervalMs: AUTOPLAY_MS,
    onTick: next,
    resetKey: activeIdx,
  });

  const current = slides[activeIdx];

  /**
   * All slides are stacked in a frame that is reserved with a cream background, and cross-fade on opacity.
   * The first slide is the only visible one in the server HTML, so the frame is never blank.
   */
  const renderSlideImages = (sizes: string, hoverZoom: boolean) =>
    slides.map((s, idx) => {
      const active = idx === activeIdx;
      return (
        <Image
          key={s.id}
          src={s.image}
          alt={active ? s.name : ""}
          aria-hidden={active ? undefined : true}
          fill
          priority={idx === 0}
          className={`object-cover object-center transition-[opacity,transform] duration-base ease-standard ${
            active ? "opacity-100" : "opacity-0"
          } ${hoverZoom ? "[@media(hover:hover)]:group-hover:scale-105" : ""}`}
          sizes={sizes}
        />
      );
    });

  const controls = (
    <SlideControls
      slides={slides}
      activeIdx={activeIdx}
      onSelect={setActiveIdx}
      autoplayAllowed={autoplayAllowed}
      userPaused={userPaused}
      onTogglePaused={togglePaused}
    />
  );

  return (
    <section className="relative w-full overflow-hidden bg-[#1E1916]">
      {/* The page's single <h1>; the visible headlines below are presentational copies per breakpoint. */}
      <h1 className="sr-only">Dr Beppy&apos;s handcrafted neem &amp; bamboo care: natural rituals crafted for modern living</h1>

      {/* Desktop Luxury Editorial Hero */}
      <div className="hidden lg:flex relative w-full min-h-[540px] xl:min-h-[590px] items-center">
        <div className="absolute inset-0 z-0 overflow-hidden">
          <Image
            src={desktopImg}
            alt=""
            fill
            priority
            className="object-cover object-center hero-kenburns"
            // Hidden below lg, so mobile only fetches the smallest candidate for the preload.
            sizes="(min-width: 1024px) 100vw, 1px"
          />
        </div>

        <div className="absolute inset-0 bg-gradient-to-r from-[#1E1916]/95 via-[#1E1916]/75 to-[#1E1916]/25 z-[1] pointer-events-none" />

        <div className="relative z-10 max-w-7xl mx-auto px-8 xl:px-14 w-full py-14 grid grid-cols-12 gap-10 items-center">
          {/* Left Editorial Copy */}
          <div className="col-span-7 space-y-5 hero-seq">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-[#C59B27]/40 text-[#E8D399] text-[11px] font-accent uppercase">
              <Leaf className="w-3.5 h-3.5 text-[#C59B27]" />
              <span>Daily Essentials &bull; Daily Eco Essentials</span>
            </div>

            <p aria-hidden="true" className="font-serif text-4xl xl:text-[54px] font-bold text-[#FAF8F4] tracking-tight leading-[1.08]">
              Handcrafted Neem &amp;{" "}
              <span className="text-[#E8D399]">Bamboo Care</span>
              <span className="block text-2xl xl:text-3xl font-normal text-[#DFD7C8] mt-2">
                Natural rituals crafted for modern living.
              </span>
            </p>

            <p className="text-sm xl:text-base text-[#CFC6B8] leading-relaxed max-w-xl">
              Discover pure neem wood combs, wide-tooth detanglers, pin tail styling combs,
              wooden scalp massagers, and exquisite bamboo hair combs — now open with
              introductory launch pricing.
            </p>

            <div className="flex items-center gap-4 pt-1">
              <Link
                href="/category/daily-eco-essentials"
                className="btn-shine inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-[#B81D24] hover:bg-[#96141A] text-white font-semibold text-sm tracking-wide transition-colors duration-fast ease-standard shadow-[0_6px_24px_rgba(184,29,36,0.4)] group"
              >
                <span>Shop Daily Eco Essentials</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-fast ease-standard [@media(hover:hover)]:group-hover:translate-x-1" />
              </Link>
              <Link
                href="/shop"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full border border-[#C59B27]/50 text-[#FAF8F4] hover:bg-white/10 font-semibold text-sm transition-colors duration-fast"
              >
                <span>Explore Full Catalogue</span>
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-5 max-w-lg pt-5 border-t border-white/15">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-white/10 border border-[#C59B27]/40 flex items-center justify-center text-[#C59B27] shrink-0">
                  <Leaf className="w-4 h-4" />
                </div>
                <span className="text-xs font-medium text-[#ECE6D8] leading-tight">
                  Pure Neem &amp; Bamboo
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-white/10 border border-[#C59B27]/40 flex items-center justify-center text-[#C59B27] shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <span className="text-xs font-medium text-[#ECE6D8] leading-tight">
                  Transparent Pricing
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-white/10 border border-[#C59B27]/40 flex items-center justify-center text-[#C59B27] shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <span className="text-xs font-medium text-[#ECE6D8] leading-tight">
                  Retail &amp; Export Ready
                </span>
              </div>
            </div>
          </div>

          {/* Right Product Spotlight Card */}
          <div className="col-span-5 flex justify-end hero-float">
            <div
              role="region"
              aria-roledescription="carousel"
              aria-label="Introductory offers"
              {...containerProps}
              className="w-full max-w-[390px] bg-[#FAF8F4] rounded-3xl p-5 shadow-2xl border border-[#C59B27]/35"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] font-accent uppercase px-2.5 py-1 rounded-full bg-[#FDF2F2] text-[#B81D24] border border-[#B81D24]/20">
                  {current.badge}
                </span>
              </div>

              <Link
                href={current.link}
                aria-label={`${current.name}, ₹${current.price}`}
                className="block relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-[#F4F0E7] border border-[#E8E1D3] mb-4 group"
              >
                {renderSlideImages("(min-width: 1024px) 360px, 1px", true)}
              </Link>

              <div aria-live={running ? "off" : "polite"} className="flex items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#1E1916]">{current.name}</h2>
                  <p className="text-xs text-[#66584E] line-clamp-2 mt-0.5">{current.description}</p>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-sans tabular-nums text-xl font-bold text-[#B81D24]">₹{current.price}</span>
                </div>
              </div>

              <div className="mt-2 -mb-2">{controls}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile & Tablet Showcase */}
      <div className="block lg:hidden relative w-full overflow-hidden bg-gradient-to-b from-[#FAF8F4] via-white to-[#F4F0E7] py-7 px-4 sm:px-8 border-b border-[#E8E1D3]">
        <div className="relative z-10 max-w-xl mx-auto flex flex-col items-center text-center gap-4 hero-seq">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF2F2] border border-[#B81D24]/20 text-[#B81D24] text-[10px] font-accent uppercase">
            <Sparkles className="w-3 h-3" />
            <span>Daily Eco Essentials</span>
          </div>

          <p aria-hidden="true" className="font-serif text-3xl sm:text-4xl font-bold text-[#1E1916] tracking-tight leading-tight">
            Pure Neem &amp; <span className="text-[#B81D24]">Bamboo Care</span>
          </p>

          <div
            role="region"
            aria-roledescription="carousel"
            aria-label="Introductory offers"
            {...containerProps}
            className="w-full flex flex-col items-center touch-pan-y"
            onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
            onTouchEnd={(e) => {
              if (touchStartX === null) return;
              const diff = touchStartX - e.changedTouches[0].clientX;
              if (diff > 40) next();
              else if (diff < -40) prev();
              setTouchStartX(null);
            }}
          >
            <div aria-live={running ? "off" : "polite"} className="flex flex-col items-center">
              <span className="px-3 py-1 rounded-full bg-[#FBF7EA] border border-[#C59B27]/40 text-[#9E7B1B] text-[10px] font-bold uppercase tracking-wider mb-3">
                {current.badge} • {current.offerText}
              </span>

              <Link
                href={current.link}
                aria-label={`${current.name}, ₹${current.price}`}
                className="relative w-72 sm:w-80 aspect-[4/3] rounded-2xl overflow-hidden bg-[#F4F0E7] border border-[#E8E1D3] shadow-card"
              >
                {renderSlideImages("(min-width: 1024px) 1px, (min-width: 640px) 320px, 288px", false)}
              </Link>

              <h2 className="font-serif text-lg font-bold text-[#1E1916] mt-3">{current.name}</h2>
              <p className="text-xs text-[#66584E] max-w-sm mt-1">{current.description}</p>
            </div>

            <div className="flex items-center gap-3 mt-4">
              <button
                type="button"
                onClick={prev}
                className="w-11 h-11 rounded-full bg-white border border-[#E8E1D3] text-[#1E1916] flex items-center justify-center cursor-pointer"
                aria-label="Previous product"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <Link
                href={current.link}
                className="inline-flex items-center gap-2 px-7 py-2.5 min-h-[44px] rounded-full bg-[#B81D24] text-white text-xs font-semibold shadow-sm"
              >
                <span>Shop Now — ₹{current.price}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={next}
                className="w-11 h-11 rounded-full bg-white border border-[#E8E1D3] text-[#1E1916] flex items-center justify-center cursor-pointer"
                aria-label="Next product"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-1">{controls}</div>
          </div>
        </div>
      </div>
    </section>
  );
};
