"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, ChevronRight, ChevronDown, ArrowRight, Leaf, Heart, User } from "lucide-react";
import {
  CategoryIcon,
  ContactIcon,
  HelpIcon,
  JournalIcon,
  ParcelIcon,
  StoryIcon,
  WholesaleIcon,
} from "@/components/icons/BrandIcons";
import { Logo } from "@/components/common/Logo";
import { useCart } from "@/context/CartContext";
import { CartCountBadge } from "@/components/ui/CartCountBadge";
import { useWishlist } from "@/hooks/useWishlist";
import { fetchPublicSettings } from "@/lib/public-settings";
import { Category } from "@/types";
import { BRAND } from "@/lib/brand-tokens";

/** Help menu: support pages customers look for */
const HELP_ITEMS = [
  { name: "FAQ", description: "Quick answers on products, orders and delivery", href: "/faq", icon: HelpIcon },
  { name: "Shipping & delivery", description: "How and when your order reaches you", href: "/shipping", icon: ParcelIcon },
  { name: "Contact us", description: "Talk to our team", href: "/contact", icon: ContactIcon },
];

/** Top-level nav item: soft pill on hover, red with a dot when it is the current section */
const navItemCls = (active: boolean) =>
  `relative inline-flex items-center px-3 py-2 rounded-full text-[14px] tracking-wide font-medium transition-colors after:absolute after:left-1/2 after:-translate-x-1/2 after:bottom-0 after:w-1 after:h-1 after:rounded-full after:transition-opacity ${
    active ? "text-[#B81D24] font-semibold after:bg-[#B81D24] after:opacity-100" : "text-[#3B312B] hover:text-[#B81D24] hover:bg-[#F4F0E7] after:opacity-0"
  }`;

const SearchIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
    <circle cx="11" cy="11" r="7" />
    <line x1="16.5" y1="16.5" x2="22" y2="22" />
  </svg>
);

const UserIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
  </svg>
);

const HeartIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
  </svg>
);

const BagIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
    <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
    <line x1="3" y1="6" x2="21" y2="6" />
    <path d="M16 10a4 4 0 0 1-8 0" />
  </svg>
);

export const Header: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const { totalItems, openCart, openSearch, freeShippingThreshold } = useCart();

  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<"shop" | "help" | null>(null);
  const { count: wishlistCount } = useWishlist();
  // The header heart beats when something new is saved (system status: "it worked")
  const [wishBeat, setWishBeat] = useState(0);
  const prevWish = useRef(wishlistCount);
  useEffect(() => {
    if (wishlistCount > prevWish.current) setWishBeat((b) => b + 1);
    prevWish.current = wishlistCount;
  }, [wishlistCount]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [storeName, setStoreName] = useState<string>(BRAND.name);
  const [storeEmail, setStoreEmail] = useState<string>(BRAND.supportEmail);
  const [shopTimings, setShopTimings] = useState<string>("");

  const headerRef = useRef<HTMLDivElement>(null);
  const dropdownTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [headerHeight, setHeaderHeight] = useState<number | null>(null);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    fetch("/api/categories?published=true")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.categories)) {
          setCategories(
            data.categories.filter(
              (c: Category) => c.status !== "Unpublished" && c.menuVisible !== false
            )
          );
        }
      })
      .catch(() => {});

    fetchPublicSettings().then((s) => {
      if (s?.storeName) setStoreName(s.storeName);
      if (s?.storeEmail) setStoreEmail(s.storeEmail);
      if (s?.shopTimings) setShopTimings(s.shopTimings);
    });
  }, []);

  useEffect(() => {
    if (!headerRef.current) return;
    const updateHeight = () => {
      if (headerRef.current) setHeaderHeight(headerRef.current.offsetHeight);
    };
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(headerRef.current);
    window.addEventListener("resize", updateHeight);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateHeight);
    };
  }, []);

  const openMenu = (menu: "shop" | "help") => {
    if (dropdownTimerRef.current) clearTimeout(dropdownTimerRef.current);
    setOpenDropdown(menu);
  };

  const scheduleCloseMenu = () => {
    if (dropdownTimerRef.current) clearTimeout(dropdownTimerRef.current);
    dropdownTimerRef.current = setTimeout(() => setOpenDropdown(null), 150);
  };

  const goToAccount = () => {
    try {
      const saved = typeof window !== "undefined" ? localStorage.getItem("drbeepys_user") : null;
      router.push(saved ? "/account" : "/login");
    } catch {
      router.push("/login");
    }
  };

  const parentCategories = categories.filter((c) => !c.parentId);
  const subCategories = categories.filter((c) => Boolean(c.parentId));

  return (
    <>
      <div ref={headerRef} className="fixed top-0 left-0 right-0 z-40 w-full">
        {/* Top Announcement Strip */}
        <div className="bg-[#1E1916] text-[#FAF8F4] text-xs py-1.5 sm:py-2 px-4 border-b border-[#C59B27]/25 overflow-hidden">
          <div className="max-w-7xl mx-auto flex items-center justify-center">
            <div className="flex items-center gap-2.5 text-[11px] sm:text-xs font-medium tracking-wide">
              <Leaf className="w-3.5 h-3.5 text-[#C59B27] shrink-0" />
              {freeShippingThreshold ? <span>Free Shipping on Orders Above ₹{freeShippingThreshold}</span> : <span>Daily Eco Essentials</span>}
              <span className="text-[#C59B27]/50 hidden sm:inline">•</span>
              <span className="hidden sm:inline text-[#E8D399]">Daily Eco Essentials Introductory Offers</span>
            </div>
          </div>
        </div>

        {/* Main Navbar */}
        <header
          className={`transition-all duration-300 ${
            isScrolled
              ? "bg-[#FAF8F4]/95 backdrop-blur-xl shadow-[0_6px_32px_-8px_rgba(30,25,22,0.12)] border-b border-[#E8E1D3] py-2 sm:py-2.5"
              : "bg-[#FAF8F4] border-b border-[#E8E1D3] py-2.5 sm:py-3.5"
          }`}
        >
          <div className="max-w-[1320px] mx-auto px-3 sm:px-8 lg:px-12">
            <div className="flex items-center justify-between gap-2 sm:gap-4 relative">
              {/* Left: Mobile hamburger & Logo */}
              <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0 z-10">
                <button
                  onClick={() => setMobileMenuOpen(true)}
                  className="w-11 h-11 p-2 rounded-xl text-[#1E1916] hover:bg-[#F4F0E7] transition-colors lg:hidden flex items-center justify-center cursor-pointer shrink-0"
                  aria-label="Open navigation menu"
                >
                  <Menu className="w-6 h-6" />
                </button>
                <Logo variant="dark" size="md" brandName={storeName} />
              </div>

              {/* Center: Desktop Navigation */}
              <nav className="hidden lg:flex items-center gap-1 xl:gap-2 z-10" aria-label="Primary Navigation">
                {/* Shop mega-menu */}
                <div className="relative" onMouseEnter={() => openMenu("shop")} onMouseLeave={scheduleCloseMenu}>
                  <Link
                    href="/shop"
                    aria-expanded={openDropdown === "shop"}
                    onFocus={() => openMenu("shop")}
                    className={`${navItemCls(pathname.startsWith("/shop") || pathname.startsWith("/category"))} gap-1`}
                  >
                    <span>Shop</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openDropdown === "shop" ? "rotate-180" : ""}`} aria-hidden="true" />
                  </Link>

                  <div
                    className={`absolute left-1/2 -translate-x-1/2 top-full pt-3 transition-all duration-200 ${
                      openDropdown === "shop" ? "opacity-100 translate-y-0 pointer-events-auto" : "opacity-0 -translate-y-2 pointer-events-none"
                    }`}
                  >
                    <div className="w-[640px] bg-white rounded-3xl border border-[#E8E1D3] shadow-[0_28px_60px_-18px_rgba(30,25,22,0.28)] overflow-hidden">
                      <div className="flex items-end justify-between px-6 pt-5 pb-4">
                        <div>
                          <p className="text-[10px] font-accent uppercase text-[#9E7B1B]">The collections</p>
                          <p className="font-serif text-lg font-bold text-[#1E1916]">Shop by category</p>
                        </div>
                        <Link href="/shop" onClick={() => setOpenDropdown(null)} className="group inline-flex items-center gap-1.5 text-xs font-semibold text-[#B81D24]">
                          All products <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                        </Link>
                      </div>
                      <div className="grid grid-cols-2 gap-1 px-3 pb-3">
                        {parentCategories.map((cat) => {
                          const children = subCategories.filter((s) => s.parentId === cat.id);
                          return (
                            <div key={cat.id} className="rounded-2xl p-1 hover:bg-[#FAF8F4] transition-colors">
                              <Link
                                href={`/category/${cat.slug}`}
                                onClick={() => setOpenDropdown(null)}
                                className="group flex items-center gap-3 rounded-xl p-2 outline-none focus-visible:ring-2 focus-visible:ring-[#B81D24]/40"
                              >
                                <span className="w-11 h-11 rounded-2xl bg-[#FBF7EA] border border-[#C59B27]/25 text-[#7A5F14] flex items-center justify-center shrink-0 transition-all duration-300 group-hover:bg-[#1E1916] group-hover:text-[#E8D399] group-hover:border-[#1E1916] group-hover:-rotate-3">
                                  <CategoryIcon slug={cat.slug} name={cat.name} className="w-6 h-6" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[13px] font-semibold text-[#1E1916] group-hover:text-[#B81D24] transition-colors truncate">{cat.name}</span>
                                  {cat.itemCount > 0 && (
                                    <span className="block text-[11px] text-[#8A7B6E] tabular-nums">
                                      {cat.itemCount} {cat.itemCount === 1 ? "product" : "products"}
                                    </span>
                                  )}
                                </span>
                              </Link>
                              {children.length > 0 && (
                                <div className="flex flex-wrap gap-1 pl-16 pr-2 pb-1.5 -mt-0.5">
                                  {children.map((sub) => (
                                    <Link
                                      key={sub.id}
                                      href={`/category/${sub.slug}`}
                                      onClick={() => setOpenDropdown(null)}
                                      className="text-[11px] font-medium text-[#7A5F14] px-2 py-0.5 rounded-full bg-[#FBF7EA] hover:bg-[#B81D24] hover:text-white transition-colors"
                                    >
                                      {sub.name}
                                    </Link>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <Link
                        href="/wholesale"
                        onClick={() => setOpenDropdown(null)}
                        className="group flex items-center gap-3 px-6 py-3.5 bg-[#1E1916] text-[#FAF8F4] hover:bg-[#2A221D] transition-colors"
                      >
                        <WholesaleIcon className="w-6 h-6 text-[#E8D399]" />
                        <span className="text-xs">
                          <span className="font-semibold">Buying in bulk?</span>{" "}
                          <span className="text-[#E6DDCF]/80">Get wholesale &amp; export terms for your business.</span>
                        </span>
                        <ArrowRight className="ml-auto w-4 h-4 text-[#E8D399] transition-transform group-hover:translate-x-1" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </div>

                {/* Wholesale & Export: its own destination, marked with the trade icon */}
                <Link
                  href="/wholesale"
                  className={`group ${navItemCls(pathname.startsWith("/wholesale"))} gap-1.5`}
                >
                  <WholesaleIcon className="w-[18px] h-[18px]" />
                  <span>Wholesale &amp; Export</span>
                </Link>

                <Link href="/about" className={navItemCls(pathname.startsWith("/about"))}>
                  Our Story
                </Link>

                <Link href="/blog" className={navItemCls(pathname.startsWith("/blog"))}>
                  Journal
                </Link>

                {/* Help dropdown */}
                <div className="relative" onMouseEnter={() => openMenu("help")} onMouseLeave={scheduleCloseMenu}>
                  <button
                    type="button"
                    aria-expanded={openDropdown === "help"}
                    aria-haspopup="true"
                    onClick={() => setOpenDropdown(openDropdown === "help" ? null : "help")}
                    className={`${navItemCls(HELP_ITEMS.some((i) => pathname.startsWith(i.href)))} gap-1 cursor-pointer`}
                  >
                    <span>Help</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openDropdown === "help" ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                  <div
                    className={`absolute right-0 top-full pt-3 transition-all duration-200 ${
                      openDropdown === "help" ? "opacity-100 translate-y-0 pointer-events-auto" : "opacity-0 -translate-y-2 pointer-events-none"
                    }`}
                  >
                    <div className="w-[320px] bg-white rounded-3xl border border-[#E8E1D3] shadow-[0_28px_60px_-18px_rgba(30,25,22,0.28)] p-2.5">
                      {HELP_ITEMS.map((item) => {
                        const Icon = item.icon;
                        const active = pathname.startsWith(item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setOpenDropdown(null)}
                            className={`group flex items-center gap-3 p-2.5 rounded-2xl transition-colors ${active ? "bg-[#FDF2F2]" : "hover:bg-[#FAF8F4]"}`}
                          >
                            <span className="w-10 h-10 rounded-xl bg-[#FDF2F2] text-[#B81D24] flex items-center justify-center shrink-0 transition-colors group-hover:bg-[#B81D24] group-hover:text-white">
                              <Icon className="w-5 h-5" />
                            </span>
                            <span>
                              <span className="block text-[13px] font-semibold text-[#1E1916]">{item.name}</span>
                              <span className="block text-[11px] text-[#66584E] leading-snug">{item.description}</span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </nav>

              {/* Right: Action Icons */}
              <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0 z-10">
                <button
                  id="header-search-btn"
                  onClick={openSearch}
                  aria-label="Search products"
                  className="group relative flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full border border-[#E8E1D3] bg-white hover:border-[#B81D24] hover:bg-[#FDF2F2] text-[#66584E] hover:text-[#B81D24] transition-all duration-200 cursor-pointer shrink-0 shadow-2xs before:absolute before:-inset-0.5 before:content-['']"
                >
                  <SearchIcon />
                </button>

                <Link
                  id="header-wishlist-btn"
                  href="/wishlist"
                  prefetch={true}
                  aria-label={`Wishlist (${wishlistCount})`}
                  className={`group relative hidden sm:flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full border transition-all duration-200 cursor-pointer shrink-0 shadow-2xs ${
                    pathname === "/wishlist"
                      ? "border-[#B81D24] bg-[#FDF2F2] text-[#B81D24]"
                      : "border-[#E8E1D3] bg-white hover:border-[#B81D24] hover:bg-[#FDF2F2] text-[#66584E] hover:text-[#B81D24]"
                  }`}
                >
                  <span key={wishBeat} className={`flex ${wishBeat ? "wish-beat" : ""}`}>
                    <HeartIcon />
                  </span>
                  {wishlistCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[18px] h-[18px] bg-[#B81D24] text-white rounded-full text-[10px] font-bold px-1 shadow-sm">
                      {wishlistCount}
                    </span>
                  )}
                </Link>

                <button
                  id="header-account-btn"
                  onClick={goToAccount}
                  aria-label="Login or My Account"
                  className="group hidden sm:flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full border border-[#E8E1D3] bg-white hover:border-[#B81D24] hover:bg-[#FDF2F2] text-[#66584E] hover:text-[#B81D24] transition-all duration-200 cursor-pointer shrink-0 shadow-2xs"
                >
                  <UserIcon />
                </button>

                <button
                  id="header-cart-btn"
                  onClick={openCart}
                  aria-label={totalItems > 0 ? `Open shopping cart, ${totalItems} item${totalItems === 1 ? "" : "s"}` : "Open shopping cart"}
                  className="group relative flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 h-11 rounded-full bg-[#B81D24] hover:bg-[#96141A] text-white transition-all duration-200 shadow-[0_4px_14px_rgba(184,29,36,0.3)] hover:shadow-[0_6px_20px_rgba(184,29,36,0.4)] cursor-pointer shrink-0"
                >
                  <BagIcon />
                  <span className="text-[13px] font-semibold leading-none hidden sm:inline">Cart</span>
                  <CartCountBadge variant="inline" />
                </button>
              </div>
            </div>
          </div>
        </header>
      </div>

      {/* Fixed Header Spacer */}
      <div
        style={{ height: headerHeight ? `${headerHeight}px` : undefined }}
        className="w-full shrink-0 h-[88px] sm:h-[104px]"
        aria-hidden="true"
      />

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-sm drawer-scrim"
            onClick={() => setMobileMenuOpen(false)}
          />

          <div className="drawer-panel fixed inset-y-0 left-0 max-w-[340px] w-[88vw] bg-[#FAF8F4] shadow-2xl z-[60] flex flex-col p-5 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#E8E1D3]">
              <Logo variant="dark" size="sm" brandName={storeName} />
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="w-10 h-10 rounded-xl text-[#66584E] hover:text-[#1E1916] hover:bg-[#F4F0E7] flex items-center justify-center cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="mt-4 flex-1 flex flex-col gap-5" aria-label="Mobile navigation">
              {/* Quick actions */}
              <div className="grid grid-cols-2 gap-2 drawer-item" style={{ animationDelay: "40ms" }}>
                <Link
                  href="/wishlist"
                  onClick={() => setMobileMenuOpen(false)}
                  className="group flex items-center gap-2.5 px-3 py-3 rounded-2xl bg-white border border-[#E8E1D3] text-sm font-medium text-[#1E1916]"
                >
                  <Heart className="w-[18px] h-[18px] text-[#B81D24]" aria-hidden="true" />
                  <span>Wishlist</span>
                  {wishlistCount > 0 && (
                    <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-[#B81D24] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                      {wishlistCount}
                    </span>
                  )}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    goToAccount();
                  }}
                  className="flex items-center gap-2.5 px-3 py-3 rounded-2xl bg-white border border-[#E8E1D3] text-sm font-medium text-[#1E1916] cursor-pointer"
                >
                  <User className="w-[18px] h-[18px] text-[#B81D24]" aria-hidden="true" />
                  <span>Account</span>
                </button>
              </div>

              {/* Categories */}
              <section className="drawer-item" style={{ animationDelay: "90ms" }} aria-labelledby="drawer-shop">
                <div className="flex items-center justify-between mb-2 px-1">
                  <p id="drawer-shop" className="text-[10px] font-accent uppercase text-[#9E7B1B]">Shop by category</p>
                  <Link href="/shop" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-[#B81D24]">
                    All products
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {parentCategories.map((c) => (
                    <Link
                      key={c.id}
                      href={`/category/${c.slug}`}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`group flex flex-col gap-2 p-3 rounded-2xl border transition-colors ${
                        pathname === `/category/${c.slug}` ? "bg-[#FDF2F2] border-[#B81D24]/40" : "bg-white border-[#E8E1D3] active:bg-[#FBF7EA]"
                      }`}
                    >
                      <span className="w-9 h-9 rounded-xl bg-[#FBF7EA] text-[#7A5F14] flex items-center justify-center">
                        <CategoryIcon slug={c.slug} name={c.name} className="w-5 h-5" />
                      </span>
                      <span className="text-[13px] font-semibold text-[#1E1916] leading-tight line-clamp-2">{c.name}</span>
                    </Link>
                  ))}
                </div>
              </section>

              {/* Wholesale & Export */}
              <Link
                href="/wholesale"
                onClick={() => setMobileMenuOpen(false)}
                className="group drawer-item relative overflow-hidden flex items-center gap-3 p-4 rounded-2xl bg-[#1E1916] text-[#FAF8F4]"
                style={{ animationDelay: "140ms" }}
              >
                <span className="w-11 h-11 rounded-xl bg-white/10 text-[#E8D399] flex items-center justify-center shrink-0">
                  <WholesaleIcon className="w-6 h-6" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">Wholesale &amp; Export</span>
                  <span className="block text-[11px] text-[#E6DDCF]/75">Bulk orders and trade enquiries</span>
                </span>
                <ArrowRight className="ml-auto w-4 h-4 text-[#E8D399]" aria-hidden="true" />
              </Link>

              {/* Brand and help */}
              <div className="drawer-item flex flex-col" style={{ animationDelay: "190ms" }}>
                {[
                  { name: "Our Story", href: "/about", icon: StoryIcon },
                  { name: "Journal", href: "/blog", icon: JournalIcon },
                  ...HELP_ITEMS,
                ].map((item) => {
                  const Icon = item.icon;
                  const active = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`group flex items-center gap-3 px-2 py-2.5 rounded-xl text-sm font-medium ${active ? "text-[#B81D24]" : "text-[#1E1916]"}`}
                    >
                      <Icon className={`w-5 h-5 ${active ? "text-[#B81D24]" : "text-[#7A5F14]"}`} />
                      <span>{item.name}</span>
                      <ChevronRight className="ml-auto w-4 h-4 text-[#B5A898]" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </nav>

            <div className="pt-4 border-t border-[#E8E1D3] text-xs text-[#66584E]">
              <p className="font-semibold text-[#1E1916] mb-1">Customer Support</p>
              {shopTimings && <p>{shopTimings}</p>}
              {storeEmail && <p className="mt-1">{storeEmail}</p>}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
