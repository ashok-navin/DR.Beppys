"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { NotificationPreferences } from "@/components/account/NotificationPreferences";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  User,
  Package,
  ShoppingBag,
  Heart,
  LogOut,
  Clock,
  Truck,
  CheckCircle2,
  ArrowRight,
  Minus,
  Plus,
  Trash2,
  Loader2,
  Mail,
  Phone,
  Calendar,
  Sparkles,
  MapPin,
  ShieldCheck,
  Printer,
  X,
  IndianRupee,
  Store,
  Save,
  Receipt,
  RotateCcw,
  Home,
  Pencil,
  Star,
} from "lucide-react";
import { m, AnimatePresence } from "motion/react";
import { useCart } from "@/context/CartContext";
import { Order, Product } from "@/types";
import { useWishlist, readWishlist } from "@/hooks/useWishlist";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, Skeleton, StatusRow } from "@/components/ui/Feedback";
import {
  EmptyCartIllustration,
  EmptyOrdersIllustration,
  EmptyWishlistIllustration,
} from "@/components/illustrations";
import { DURATION, EASE, SPRING } from "@/lib/motion";
import { OrderStatusBadge, OrderTracker } from "@/components/orders/OrderTracker";
import { PAYMENT_STATUS_LABEL, normalizePaymentStatus } from "@/lib/order-lifecycle";

/** Customer orders from GET /api/orders?mine=1 carry a signed token for /order/<id>?t=... */
type AccountOrder = Order & { accessToken?: string };

function trackHref(order: AccountOrder): string {
  return `/order/${encodeURIComponent(order.id)}${order.accessToken ? `?t=${encodeURIComponent(order.accessToken)}` : ""}`;
}

export const AccountClient: React.FC = () => {
  const router = useRouter();
  const { cart, updateQuantity, removeWithUndo, subtotal, addToCart, calculateDelivery, freeShippingThreshold, showToast } = useCart();

  // Active Tab: 'history' | 'cart' | 'wishlist' | 'addresses' | 'profile'
  const [activeTab, setActiveTab] = useState<"history" | "cart" | "wishlist" | "addresses" | "profile">("history");

  // User state
  const [user, setUser] = useState<{
    id?: string;
    name: string;
    email: string;
    phone?: string;
    joined?: string;
    address?: string;
  } | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);

  // Orders history
  const [orders, setOrders] = useState<AccountOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const [ordersError, setOrdersError] = useState(false);
  const [ordersReloadKey, setOrdersReloadKey] = useState(0);

  // Catalogue (one fetch) for the wishlist tab and recommendations
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  // Wishlist: ids come from the shared hook so every heart and badge stays in sync
  const { ids: wishlistIds, remove: removeFromWishlist, toggle: toggleWishlist } = useWishlist();
  const wishlistProducts = useMemo(() => {
    const byId = new Map(allProducts.map((p) => [p.id, p]));
    return wishlistIds.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
  }, [allProducts, wishlistIds]);
  const loadingWishlist = loadingProducts && wishlistIds.length > 0;

  // Recommended products (to show when empty or to browse)
  const recommendedProducts = useMemo(
    () => allProducts.filter((p) => p.status !== "Draft").slice(0, 4),
    [allProducts]
  );

  // Selected Order for Invoice Modal
  const [viewingOrder, setViewingOrder] = useState<Order | null>(null);

  // Profile Edit State
  const [profileForm, setProfileForm] = useState({
    name: "",
    phone: "",
    address: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState("");
  const [profileErrorMsg, setProfileErrorMsg] = useState("");

  /* ── 1. Load User Session ── */
  useEffect(() => {
    try {
      const savedUser = localStorage.getItem("drbeepys_user");
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        setUser(parsed);
        setProfileForm({
          name: parsed.name || "",
          phone: parsed.phone || "",
          address: parsed.address || "",
        });
      } else {
        router.push("/login");
      }
    } catch {
      router.push("/login");
    } finally {
      setLoadingUser(false);
    }
  }, [router]);

  /* ── 2. Load User Orders History ── */
  useEffect(() => {
    if (!user?.email && !user?.phone) return;

    setLoadingOrders(true);
    setOrdersError(false);
    // Server returns only the signed-in customer's own orders
    fetch("/api/orders?mine=1")
      .then((res) => {
        if (res.status === 401) {
          // Session expired: forget the stale browser-side login
          try {
            localStorage.removeItem("drbeepys_user");
          } catch {}
          router.push("/login");
          return null;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (data === null) return;
        if (data?.success && Array.isArray(data.orders)) {
          setOrders(data.orders);
        } else {
          throw new Error("Unexpected response");
        }
      })
      .catch((err) => {
        console.error("Failed to load orders history:", err);
        setOrdersError(true);
      })
      .finally(() => setLoadingOrders(false));
  }, [user, router, ordersReloadKey]);

  /* ── 3. Load the catalogue once (wishlist tab + recommendations) ── */
  useEffect(() => {
    fetch("/api/products")
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.products)) {
          setAllProducts(data.products);
        }
      })
      .catch((err) => console.error("Failed to load products:", err))
      .finally(() => setLoadingProducts(false));
  }, []);

  const handleRemoveWishlist = (p: Product) => {
    removeFromWishlist(p.id);
    showToast("Removed from wishlist", p.displayName || p.name, p.image, {
      type: "info",
      actions: [
        {
          label: "Undo",
          onClick: () => {
            if (!readWishlist().includes(p.id)) toggleWishlist(p.id);
          },
        },
      ],
    });
  };

  const isOutOfStock = (p: Product) => (typeof p.stock === "number" && p.stock <= 0) || p.inStock === false;

  const handleMoveAllWishlistToCart = () => {
    // addToCart confirms (or warns) for each product; out-of-stock items stay saved
    wishlistProducts.forEach((p) => {
      addToCart(p);
      if (!isOutOfStock(p)) removeFromWishlist(p.id);
    });
    setActiveTab("cart");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    if (profileForm.phone && profileForm.phone.replace(/\D/g, "").length !== 10) {
      setProfileErrorMsg("Mobile number must be exactly 10 digits.");
      setSavingProfile(false);
      return;
    }

    setSavingProfile(true);
    setProfileSuccessMsg("");
    setProfileErrorMsg("");

    try {
      const updatedUser = {
        ...user,
        name: profileForm.name.trim() || user.name,
        phone: profileForm.phone.trim(),
        address: profileForm.address.trim(),
      };

      // 1. Update localStorage
      localStorage.setItem("drbeepys_user", JSON.stringify(updatedUser));
      setUser(updatedUser);

      // 2. Sync to Backend CRM if ID exists
      if (user.id) {
        await fetch("/api/customers", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: user.id,
            name: updatedUser.name,
            phone: updatedUser.phone,
            address: updatedUser.address,
          }),
        });
      }

      setProfileSuccessMsg("Profile and delivery address updated successfully!");
      setTimeout(() => setProfileSuccessMsg(""), 4000);
    } catch (err) {
      console.error("Failed to update profile:", err);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = () => {
    fetch("/api/customers/logout", { method: "POST" }).catch(() => {});
    try {
      localStorage.removeItem("drbeepys_user");
    } catch {}
    router.push("/login");
  };

  if (loadingUser) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-9 h-9 animate-spin text-[#B81D24]" />
        <span className="text-sm font-medium text-stone-500">Loading your account...</span>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  // Cart calculations
  const deliveryCharge = cart.length > 0 ? calculateDelivery(subtotal) : 0;
  const discount = cart.length > 0 ? 50 : 0;
  const grandTotal = Math.max(0, subtotal + (deliveryCharge ?? 0) - discount);
  // 0 = no free-delivery offer set; the bar is hidden then
  const freeShippingAway = Math.max(0, freeShippingThreshold - subtotal);
  const totalSpent = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

  return (
    <div className="w-full bg-[#fcfaf7] min-h-screen py-8 sm:py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">

        {/* ═══════════════════════════════════════════
            1. USER HERO PROFILE HEADER
           ═══════════════════════════════════════════ */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0a2e0c] via-[#B81D24] to-[#0d4f13] text-white p-6 sm:p-10 shadow-[0_12px_40px_rgba(184,29,36,0.18)]">
          {/* Subtle Organic Background Glow Elements */}
          <div className="absolute top-0 right-0 -mt-16 -mr-16 w-80 h-80 rounded-full bg-brand-gold/10 blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 left-1/3 -mb-20 w-72 h-72 rounded-full bg-lime-400/10 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            {/* Avatar & User Details */}
            <div className="flex items-center gap-4 sm:gap-6">
              <div className="relative">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white/10 backdrop-blur-md border-2 border-white/30 flex items-center justify-center font-serif text-3xl sm:text-4xl font-extrabold text-white shadow-xl shadow-black/20">
                  {user.name ? user.name[0].toUpperCase() : "U"}
                </div>
                <div className="absolute -bottom-1 -right-1 bg-amber-400 text-stone-900 rounded-full p-1 shadow-md border-2 border-[#B81D24]" title="Customer">
                  <Sparkles className="w-3.5 h-3.5 fill-stone-900" />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider bg-emerald-950/60 text-brand-cream200 border border-brand-gold/30 px-3 py-0.5 rounded-full backdrop-blur-xs flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand-gold" />
                    Member
                  </span>
                  <span className="text-[11px] font-medium bg-white/10 text-white/90 px-2.5 py-0.5 rounded-full">
                    Customer Account
                  </span>
                </div>

                <h1 className="font-serif text-2xl sm:text-4xl font-bold tracking-tight mt-1.5 text-white">
                  Welcome back, {user.name}!
                </h1>

                <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs sm:text-sm text-brand-primaryLight/80 mt-2">
                  <span className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-brand-gold" /> {user.email}
                  </span>
                  {user.phone && (
                    <span className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-brand-gold" /> +91 {user.phone}
                    </span>
                  )}
                  {user.joined && (
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-brand-gold" /> Member since {user.joined}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto pt-2 lg:pt-0">
              <Link
                href="/shop"
                className="flex-1 lg:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-[#B81D24] font-bold text-xs sm:text-sm hover:bg-brand-primaryLight transition shadow-lg shadow-black/10 hover:scale-[1.02] active:scale-[0.98]"
              >
                <Store className="w-4 h-4" /> Browse Store
              </Link>
              <button
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-red-500/80 hover:text-white text-white/90 border border-white/20 text-xs sm:text-sm font-semibold transition backdrop-blur-sm cursor-pointer"
                title="Sign out of account"
              >
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </div>
          </div>

          {/* ═══════════════════════════════════════════
              Quick Metrics Bar Inside Header
             ═══════════════════════════════════════════ */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mt-8 pt-6 border-t border-white/15">
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3.5 sm:p-4 border border-white/10 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/20 text-brand-cream200 flex items-center justify-center shrink-0">
                <Package className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] text-brand-cream200 uppercase tracking-wider font-medium">Past Orders</p>
                <p className="text-xl sm:text-2xl font-bold font-serif text-white">{orders.length}</p>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3.5 sm:p-4 border border-white/10 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/20 text-brand-cream200 flex items-center justify-center shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] text-brand-cream200 uppercase tracking-wider font-medium">Total Spent</p>
                <p className="text-xl sm:text-2xl font-bold tabular-nums text-white">₹{totalSpent.toLocaleString("en-IN")}</p>
              </div>
            </div>

            <div
              onClick={() => setActiveTab("cart")}
              className="bg-white/10 backdrop-blur-md rounded-2xl p-3.5 sm:p-4 border border-white/10 flex items-center gap-3 cursor-pointer hover:bg-white/20 transition"
            >
              <div className="w-10 h-10 rounded-xl bg-white/20 text-brand-cream200 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] text-brand-cream200 uppercase tracking-wider font-medium">In Cart</p>
                <p className="text-xl sm:text-2xl font-bold font-serif text-white">{cart.length} item{cart.length !== 1 ? "s" : ""}</p>
              </div>
            </div>

            <div
              onClick={() => {
                setActiveTab("wishlist");
              }}
              className="bg-white/10 backdrop-blur-md rounded-2xl p-3.5 sm:p-4 border border-white/10 flex items-center gap-3 cursor-pointer hover:bg-white/20 transition"
            >
              <div className="w-10 h-10 rounded-xl bg-white/20 text-brand-cream200 flex items-center justify-center shrink-0">
                <Heart className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] text-brand-cream200 uppercase tracking-wider font-medium">Wishlist</p>
                <p className="text-xl sm:text-2xl font-bold font-serif text-white">{wishlistProducts.length} saved</p>
              </div>
            </div>
          </div>
        </div>

        {/* ═══════════════════════════════════════════
            2. MODERN SEGMENTED TABS
           ═══════════════════════════════════════════ */}
        <div className="bg-white p-1.5 sm:p-2 rounded-2xl border border-stone-200/90 shadow-xs flex flex-wrap sm:flex-nowrap gap-1">
          <button
            onClick={() => setActiveTab("history")}
            className={`flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "history"
                ? "bg-[#B81D24] text-white shadow-md shadow-[#B81D24]/20 scale-[1.01]"
                : "text-stone-600 hover:text-[#B81D24] hover:bg-brand-primaryLight/50"
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Order History</span>
            <span
              className={`text-[11px] px-2 py-0.5 rounded-full font-mono font-bold ${
                activeTab === "history" ? "bg-white/20 text-white" : "bg-stone-100 text-stone-600"
              }`}
            >
              {orders.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("cart")}
            className={`flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "cart"
                ? "bg-[#B81D24] text-white shadow-md shadow-[#B81D24]/20 scale-[1.01]"
                : "text-stone-600 hover:text-[#B81D24] hover:bg-brand-primaryLight/50"
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>My Cart</span>
            <span
              className={`text-[11px] px-2 py-0.5 rounded-full font-mono font-bold ${
                activeTab === "cart" ? "bg-white/20 text-white" : "bg-stone-100 text-stone-600"
              }`}
            >
              {cart.length}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab("wishlist");
            }}
            className={`flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "wishlist"
                ? "bg-[#B81D24] text-white shadow-md shadow-[#B81D24]/20 scale-[1.01]"
                : "text-stone-600 hover:text-[#B81D24] hover:bg-brand-primaryLight/50"
            }`}
          >
            <Heart className="w-4 h-4" />
            <span>Wishlist</span>
            <span
              className={`text-[11px] px-2 py-0.5 rounded-full font-mono font-bold ${
                activeTab === "wishlist" ? "bg-white/20 text-white" : "bg-stone-100 text-stone-600"
              }`}
            >
              {wishlistProducts.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("addresses")}
            aria-pressed={activeTab === "addresses"}
            className={`flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "addresses"
                ? "bg-[#B81D24] text-white shadow-md shadow-[#B81D24]/20 scale-[1.01]"
                : "text-stone-600 hover:text-[#B81D24] hover:bg-brand-primaryLight/50"
            }`}
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            <span>Addresses</span>
          </button>

          <button
            onClick={() => setActiveTab("profile")}
            className={`flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "profile"
                ? "bg-[#B81D24] text-white shadow-md shadow-[#B81D24]/20 scale-[1.01]"
                : "text-stone-600 hover:text-[#B81D24] hover:bg-brand-primaryLight/50"
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Profile & Delivery Address</span>
          </button>
        </div>

        {/* ═══════════════════════════════════════════
            3. TAB 1: ORDER HISTORY
           ═══════════════════════════════════════════ */}
        {activeTab === "history" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-[#1E1916] font-serif">Past Orders & Invoices</h2>
                <p className="text-xs sm:text-sm text-stone-500">
                  See each order&apos;s status, view receipts and shop your favourites again.
                </p>
              </div>
              {orders.length > 0 && (
                <span className="text-xs bg-brand-primaryLight border border-brand-cream200 text-[#B81D24] font-semibold px-3 py-1 rounded-full self-start sm:self-auto">
                  {orders.length} order{orders.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>

            {loadingOrders ? (
              <div className="space-y-5" aria-busy="true">
                <span className="sr-only" role="status">
                  Loading your order history…
                </span>
                {[0, 1].map((i) => (
                  <div key={i} className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden shadow-xs">
                    <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between gap-4">
                      <Skeleton className="h-5 w-40" />
                      <Skeleton className="h-6 w-24" />
                    </div>
                    <div className="px-6 py-5 flex items-center gap-6">
                      <Skeleton className="w-24 h-24 shrink-0 hidden sm:block" />
                      <Skeleton className="h-8 flex-1" />
                    </div>
                    <div className="px-6 pb-6 space-y-3">
                      <Skeleton className="h-14 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : ordersError ? (
              <StatusRow
                tone="error"
                title={"We couldn't load your orders"}
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setOrdersReloadKey((k) => k + 1)}
                    icon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
                  >
                    Retry
                  </Button>
                }
              >
                Check your connection and try again.
              </StatusRow>
            ) : orders.length === 0 ? (
              <div className="space-y-8">
                <div className="bg-white rounded-3xl p-8 sm:p-14 border border-stone-200/90 shadow-xs">
                  <EmptyState
                    illustration={<EmptyOrdersIllustration size="md" />}
                    title="No orders yet"
                    actions={
                      <ButtonLink href="/shop" variant="primary" icon={<ShoppingBag className="w-4 h-4" aria-hidden="true" />}>
                        Start Shopping
                      </ButtonLink>
                    }
                  >
                    You haven&apos;t placed any orders yet. Your orders will appear here.
                  </EmptyState>
                </div>

                {/* Recommended Products for New Users */}
                {recommendedProducts.length > 0 && (
                  <div className="bg-white rounded-3xl p-6 sm:p-8 border border-stone-200/80 shadow-xs space-y-5">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#B81D24] bg-brand-primaryLight px-2.5 py-0.5 rounded-full">
                          Handpicked For You
                        </span>
                        <h4 className="font-serif text-lg sm:text-xl font-bold text-[#1E1916] mt-1">
                          Popular Products
                        </h4>
                      </div>
                      <Link
                        href="/shop"
                        className="text-xs font-bold text-[#B81D24] hover:underline flex items-center gap-1"
                      >
                        View All <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                      {recommendedProducts.map((p) => (
                        <div
                          key={p.id}
                          className="bg-stone-50/70 rounded-2xl border border-stone-200/80 overflow-hidden hover:border-[#B81D24] hover:shadow-md transition flex flex-col group"
                        >
                          <div className="relative aspect-square w-full bg-white overflow-hidden">
                            <img
                              src={p.image}
                              alt={p.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                            {p.originalPrice && p.originalPrice > p.price && (
                              <span className="absolute top-2 left-2 bg-brand-primary text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow-xs">
                                {Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)}% OFF
                              </span>
                            )}
                          </div>
                          <div className="p-4 flex-1 flex flex-col justify-between">
                            <div>
                              <p className="text-[10px] text-stone-400 uppercase font-bold tracking-wider">{p.category}</p>
                              <h5 className="font-bold text-sm text-[#1E1916] mt-0.5 line-clamp-1">{p.name}</h5>
                              <p className="text-xs text-stone-500 mt-0.5">{p.weight}</p>
                            </div>
                            <div className="mt-3 pt-2.5 border-t border-stone-200/60 flex items-center justify-between">
                              <span className="font-bold text-base text-[#B81D24]">₹{p.price}</span>
                              <button
                                onClick={() => addToCart(p)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#B81D24] hover:bg-[#96141A] text-white text-xs font-bold transition shadow-xs cursor-pointer active:scale-95"
                              >
                                <Plus className="w-3.5 h-3.5" /> Add
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                {orders.map((order) => {
                  return (
                    <div
                      key={order.id}
                      className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden shadow-xs [@media(hover:hover)]:hover:border-[#B81D24]/40 [@media(hover:hover)]:hover:shadow-md transition-[border-color,box-shadow] duration-base"
                    >
                      {/* Order Header */}
                      <div className="bg-stone-50/80 px-6 py-4 border-b border-stone-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-extrabold text-base text-[#1E1916]">
                              {order.id}
                            </span>
                            <OrderStatusBadge status={order.status} />
                          </div>
                          <span className="text-stone-300 hidden sm:inline">•</span>
                          <span className="text-xs text-stone-500 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-stone-400" /> Placed on {order.date}
                          </span>
                        </div>

                        <div className="flex items-center gap-4">
                          <span className="text-xs font-medium text-stone-600 bg-white px-3 py-1 rounded-lg border border-stone-200/80 flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-brand-primary" aria-hidden="true" /> {order.paymentMethod}
                            <span className="text-stone-400" aria-hidden="true">·</span>
                            <span>{PAYMENT_STATUS_LABEL[normalizePaymentStatus(order.paymentStatus)]}</span>
                          </span>
                          <div className="text-right">
                            <span className="text-xs text-stone-400 block sm:inline mr-1">Total:</span>
                            <span className="font-extrabold text-lg text-[#B81D24] font-serif">
                              ₹{order.totalAmount.toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Order status tracker: stages backed by the stored status only (no ETAs, no invented timestamps) */}
                      <div className="px-6 py-5 bg-brand-primaryLight/30 border-b border-stone-100">
                        <OrderTracker order={order} />
                      </div>

                      {/* Ordered Items List */}
                      <div className="p-6 divide-y divide-stone-100">
                        {order.items.map((item, idx) => (
                          <div key={idx} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                            <div className="flex items-center gap-3.5 min-w-0">
                              {item.image ? (
                                <img
                                  src={item.image}
                                  alt={item.name}
                                  className="w-14 h-14 rounded-xl object-cover border border-stone-200 bg-stone-50 shrink-0"
                                />
                              ) : (
                                <div className="w-14 h-14 rounded-xl bg-stone-100 flex items-center justify-center text-stone-400 shrink-0">
                                  <Package className="w-6 h-6" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <h4 className="font-bold text-sm text-[#1E1916] truncate">{item.name}</h4>
                                <p className="text-xs text-stone-400 mt-0.5">
                                  {item.weight ? `${item.weight} • ` : ""}Qty: {item.quantity} × ₹{item.price}
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-bold text-sm text-[#1E1916]">
                                ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Order Footer Actions */}
                      <div className="bg-stone-50/60 px-6 py-3.5 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="text-stone-500">
                          {order.customer?.address && (
                            <span className="flex items-center gap-1.5 truncate max-w-md">
                              <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                              <span className="truncate">Delivering to: {order.customer.address}</span>
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={trackHref(order)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-white border border-[#B81D24] text-[#B81D24] hover:bg-[#FDF2F2] font-semibold transition"
                          >
                            <Truck className="w-3.5 h-3.5" aria-hidden="true" /> Track order
                          </Link>
                          <button
                            type="button"
                            onClick={() => setViewingOrder(order)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-white border border-stone-200 text-stone-700 hover:text-[#B81D24] hover:border-[#B81D24] font-semibold transition cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" /> View Receipt
                          </button>
                          <Link
                            href="/shop"
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-[#B81D24] hover:bg-[#96141A] text-white font-semibold transition cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Reorder Items
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════
            4. TAB 2: MY CART
           ═══════════════════════════════════════════ */}
        {activeTab === "cart" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#1E1916] font-serif">Shopping Cart</h2>
                <p className="text-xs sm:text-sm text-stone-500">
                  Review your items and complete your order.
                </p>
              </div>
              {cart.length > 0 && (
                <span className="text-xs font-bold text-[#B81D24] bg-brand-primaryLight border border-brand-cream200 px-3 py-1 rounded-full">
                  {cart.length} Item{cart.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="bg-white rounded-3xl p-10 sm:p-14 border border-stone-200/90 shadow-xs">
                <EmptyState
                  illustration={<EmptyCartIllustration size="md" />}
                  title="Your cart is empty"
                  actions={
                    <ButtonLink href="/shop" variant="primary" icon={<ShoppingBag className="w-4 h-4" aria-hidden="true" />}>
                      Explore Shop
                    </ButtonLink>
                  }
                >
                  Browse the store to add products.
                </EmptyState>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Cart Items List */}
                <div className="lg:col-span-8 bg-white rounded-3xl border border-stone-200/90 p-5 sm:p-6 shadow-xs divide-y divide-stone-100">
                  {cart.map((item) => (
                    <div key={`${item.product.id}-${item.selectedWeight || ""}`} className="py-4.5 first:pt-0 last:pb-0 flex items-center gap-4">
                      <div className="relative w-18 h-18 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-stone-50 border border-stone-200/80 shrink-0">
                        <img
                          src={item.product.image}
                          alt={item.product.name}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <span className="text-[10px] text-stone-400 font-bold uppercase tracking-wider">
                          {item.product.category}
                        </span>
                        <h4 className="font-bold text-sm sm:text-base text-[#1E1916] truncate mt-0.5">
                          {item.product.name}
                        </h4>
                        <p className="text-xs text-stone-500">{item.selectedWeight || item.product.weight}</p>
                        <p className="text-sm font-extrabold text-[#B81D24] mt-1">₹{item.product.price}</p>
                      </div>

                      {/* Quantity Controls */}
                      <div className="flex items-center gap-3">
                        <div className="inline-flex items-center border border-stone-200 rounded-xl overflow-hidden bg-stone-50/60 shadow-xs">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.product.id, item.quantity - 1, item.selectedWeight)}
                            className="w-11 h-11 flex items-center justify-center text-stone-600 hover:bg-stone-200/70 hover:text-[#B81D24] transition-colors cursor-pointer"
                            aria-label={`Decrease quantity of ${item.product.name}`}
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <span className="px-1 font-bold text-xs sm:text-sm text-[#1E1916] min-w-[28px] text-center tabular-nums" aria-live="polite">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.product.id, item.quantity + 1, item.selectedWeight)}
                            className="w-11 h-11 flex items-center justify-center text-stone-600 hover:bg-stone-200/70 hover:text-[#B81D24] transition-colors cursor-pointer"
                            aria-label={`Increase quantity of ${item.product.name}`}
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeWithUndo(item.product.id, item.selectedWeight)}
                          className="w-11 h-11 flex items-center justify-center text-stone-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                          aria-label={`Remove ${item.product.name} from cart`}
                          title="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Cart Order Summary */}
                <div className="lg:col-span-4 bg-white rounded-3xl border border-stone-200/90 p-6 shadow-xs space-y-5 sticky top-24">
                  <div>
                    <h3 className="font-serif text-lg font-bold text-[#1E1916]">Order Summary</h3>
                    <p className="text-xs text-stone-400">Taxes calculated at checkout</p>
                  </div>

                  {/* Free Delivery Bar (only when the store has a free-delivery threshold) */}
                  {freeShippingThreshold > 0 && (
                  <div className="bg-brand-primaryLight/70 border border-brand-cream200/80 rounded-2xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#B81D24] flex items-center gap-1.5">
                        <Truck className="w-4 h-4" /> Free Shipping
                      </span>
                      <span className="font-mono text-stone-600">
                        {subtotal >= freeShippingThreshold
                          ? "Unlocked! 🎉"
                          : `Add ₹${freeShippingAway} more`}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-brand-cream200/60 rounded-full overflow-hidden">
                      <div
                        className="h-full w-full bg-[#B81D24] rounded-full origin-left transition-transform duration-slow ease-standard"
                        style={{
                          transform: `scaleX(${Math.min(1, subtotal / freeShippingThreshold)})`,
                        }}
                      />
                    </div>
                  </div>
                  )}

                  {/* Pricing Breakdown */}
                  <div className="space-y-2.5 text-xs text-stone-600 border-b border-stone-100 pb-4">
                    <div className="flex justify-between">
                      <span>Item Subtotal ({cart.length} items)</span>
                      <span className="font-semibold text-stone-900">₹{subtotal}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Standard Delivery</span>
                      <span className="font-semibold text-stone-900">
                        {deliveryCharge === null ? (
                          <span className="text-stone-500 font-medium">Not set up yet</span>
                        ) : deliveryCharge === 0 ? (
                          <span className="text-[#B81D24] font-bold">FREE</span>
                        ) : (
                          `₹${deliveryCharge}`
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#B81D24]">
                      <span>First Order / Welcome Discount</span>
                      <span className="font-semibold">− ₹{discount}</span>
                    </div>
                  </div>

                  {/* Grand Total */}
                  <div className="flex justify-between items-baseline pt-1">
                    <div>
                      <span className="text-xs text-stone-400 uppercase tracking-wider font-bold block">
                        Grand Total
                      </span>
                      <span className="text-2xl font-extrabold text-[#B81D24] font-serif">
                        ₹{grandTotal}
                      </span>
                    </div>
                    <span className="text-[11px] text-stone-400 font-medium">Incl. all taxes</span>
                  </div>

                  <Link
                    href="/checkout"
                    className="w-full py-3.5 rounded-2xl bg-[#B81D24] hover:bg-[#96141A] text-white text-sm font-bold transition flex items-center justify-center gap-2 shadow-lg shadow-[#B81D24]/25 hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <span>Proceed to Checkout</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>

                  <div className="flex items-center justify-center gap-2 text-[11px] text-stone-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-brand-primary" />
                    <span>Safe & Secure 256-Bit SSL Checkout</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════
            5. TAB 3: WISHLIST
           ═══════════════════════════════════════════ */}
        {activeTab === "wishlist" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-[#1E1916] font-serif">My Saved Wishlist</h2>
                <p className="text-xs sm:text-sm text-stone-500">
                  Products you saved for later.
                </p>
              </div>

              {wishlistProducts.length > 0 && (
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleMoveAllWishlistToCart}
                  icon={<ShoppingBag className="w-4 h-4" aria-hidden="true" />}
                  className="self-start sm:self-auto"
                >
                  Move All to Cart
                </Button>
              )}
            </div>

            {loadingWishlist ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5" aria-busy="true">
                <span className="sr-only" role="status">
                  Loading your wishlist…
                </span>
                {Array.from({ length: Math.min(wishlistIds.length, 4) }).map((_, i) => (
                  <div key={i} className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden">
                    <Skeleton className="aspect-square w-full !rounded-none" />
                    <div className="p-5 space-y-2">
                      <Skeleton className="h-3 w-1/3" />
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-9 w-full mt-4" />
                    </div>
                  </div>
                ))}
              </div>
            ) : wishlistProducts.length === 0 ? (
              <div className="bg-white rounded-3xl p-10 sm:p-14 border border-stone-200/90 shadow-xs">
                <EmptyState
                  illustration={<EmptyWishlistIllustration size="md" />}
                  title="Your wishlist is empty"
                  actions={
                    <ButtonLink href="/shop" variant="primary" icon={<ShoppingBag className="w-4 h-4" aria-hidden="true" />}>
                      Discover Products
                    </ButtonLink>
                  }
                >
                  Tap the heart icon on any product in our store to save it here for later.
                </EmptyState>
              </div>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                <AnimatePresence mode="popLayout" initial={false}>
                {wishlistProducts.map((p) => (
                  <m.li
                    key={p.id}
                    layout
                    exit={{ opacity: 0, scale: 0.96, transition: { duration: DURATION.fast, ease: EASE.exit } }}
                    transition={{ layout: SPRING.gentle }}
                    className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden shadow-xs [@media(hover:hover)]:hover:border-[#B81D24] [@media(hover:hover)]:hover:shadow-lg transition-[border-color,box-shadow] duration-base flex flex-col group"
                  >
                    <div className="relative aspect-square w-full bg-stone-50 overflow-hidden">
                      <img
                        src={p.image}
                        alt={p.name}
                        className="w-full h-full object-cover transition-transform duration-slow ease-standard [@media(hover:hover)]:group-hover:scale-105"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveWishlist(p)}
                        aria-label={`Remove ${p.displayName || p.name} from wishlist`}
                        title="Remove from wishlist"
                        className="absolute top-2 right-2 w-11 h-11 flex items-center justify-center rounded-full bg-white/90 text-[#B81D24] shadow-sm transition-transform duration-fast ease-standard active:scale-90 cursor-pointer"
                      >
                        <Heart className="w-5 h-5 fill-[#B81D24]" aria-hidden="true" />
                      </button>

                      {p.originalPrice && p.originalPrice > p.price && (
                        <span className="absolute top-3 left-3 bg-brand-primary text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow-xs">
                          {Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)}% OFF
                        </span>
                      )}
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <span className="text-[10px] text-stone-400 uppercase font-bold tracking-wider">
                          {p.category}
                        </span>
                        <h4 className="font-bold text-sm sm:text-base text-[#1E1916] mt-0.5 truncate">
                          {p.name}
                        </h4>
                        <p className="text-xs text-stone-500 mt-0.5">{p.weight}</p>
                      </div>

                      <div className="pt-3 border-t border-stone-100 flex items-center justify-between">
                        <div>
                          <span className="font-extrabold text-base sm:text-lg text-[#B81D24] font-serif">
                            ₹{p.price}
                          </span>
                          {p.originalPrice && p.originalPrice > p.price && (
                            <span className="text-xs text-stone-400 line-through ml-1.5">
                              ₹{p.originalPrice}
                            </span>
                          )}
                        </div>

                        {isOutOfStock(p) ? (
                          <span className="text-xs font-semibold text-stone-500">Out of stock</span>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            className="min-h-[44px]"
                            onClick={() => {
                              // addToCart shows its own confirmation toast
                              addToCart(p);
                              removeFromWishlist(p.id);
                            }}
                            icon={<ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />}
                          >
                            Add to Cart
                          </Button>
                        )}
                      </div>
                    </div>
                  </m.li>
                ))}
                </AnimatePresence>
              </ul>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════
            6. TAB: SAVED ADDRESSES
           ═══════════════════════════════════════════ */}
        {activeTab === "addresses" && <AddressesTab showToast={showToast} />}

        {/* ═══════════════════════════════════════════
            7. TAB 4: PROFILE & DELIVERY ADDRESS
           ═══════════════════════════════════════════ */}
        {activeTab === "profile" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-bold text-[#1E1916] font-serif">Profile & Delivery Address</h2>
              <p className="text-xs sm:text-sm text-stone-500">
                Update your contact details and default shipping address for faster checkout.
              </p>
            </div>

            {profileSuccessMsg && (
              <div className="p-4 rounded-2xl bg-brand-primaryLight border border-brand-cream200 text-brand-primaryDark text-xs sm:text-sm font-semibold flex items-center gap-2.5 animate-enter">
                <CheckCircle2 className="w-5 h-5 text-brand-primary shrink-0" />
                <span>{profileSuccessMsg}</span>
              </div>
            )}

            {profileErrorMsg && <StatusRow tone="error" title={profileErrorMsg} />}

            <form onSubmit={handleSaveProfile} className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Card 1: Personal Details */}
              <div className="bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-8 shadow-xs space-y-5">
                <div className="flex items-center gap-3 pb-3 border-b border-stone-100">
                  <div className="w-10 h-10 rounded-xl bg-brand-primaryLight text-[#B81D24] flex items-center justify-center">
                    <User className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-serif text-base font-bold text-[#1E1916]">Personal Information</h3>
                    <p className="text-xs text-stone-400">Used for account identification & invoices</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">Full Name</label>
                    <input
                      type="text"
                      value={profileForm.name}
                      onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                      required
                      placeholder="Your full name"
                      className="w-full px-4 py-2.5 text-sm rounded-xl border border-stone-200 focus:outline-none focus:border-[#B81D24] focus:ring-2 focus:ring-[#B81D24]/10 bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">
                      Email Address <span className="text-stone-400 font-normal">(Registered)</span>
                    </label>
                    <input
                      type="email"
                      value={user.email}
                      disabled
                      className="w-full px-4 py-2.5 text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-500 cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">Mobile Number</label>
                    <input
                      type="tel"
                      value={profileForm.phone}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "").slice(0, 10);
                        setProfileForm({ ...profileForm, phone: val });
                      }}
                      maxLength={10}
                      placeholder="10-digit mobile number"
                      className="w-full px-4 py-2.5 text-sm rounded-xl border border-stone-200 focus:outline-none focus:border-[#B81D24] focus:ring-2 focus:ring-[#B81D24]/10 bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Card 2: Delivery Address */}
              <div className="bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-8 shadow-xs space-y-5">
                <div className="flex items-center gap-3 pb-3 border-b border-stone-100">
                  <div className="w-10 h-10 rounded-xl bg-brand-primaryLight text-[#B81D24] flex items-center justify-center">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-serif text-base font-bold text-[#1E1916]">Default Shipping Address</h3>
                    <p className="text-xs text-stone-400">Auto-filled at checkout for convenience</p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Delivery Address Details
                  </label>
                  <textarea
                    rows={5}
                    value={profileForm.address}
                    onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                    placeholder="Door No, Street Name, Area / Landmark, City, State, PIN Code"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-stone-200 focus:outline-none focus:border-[#B81D24] focus:ring-2 focus:ring-[#B81D24]/10 bg-white"
                  />
                  <p className="text-[11px] text-stone-400 mt-1">
                    Providing accurate address helps our delivery partners reach you without delay.
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full py-3 rounded-xl bg-[#B81D24] hover:bg-[#96141A] text-white text-xs sm:text-sm font-bold transition flex items-center justify-center gap-2 shadow-md shadow-[#B81D24]/20 cursor-pointer disabled:opacity-60"
                  >
                    {savingProfile ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving Changes...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>Save Address & Details</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            <NotificationPreferences />
          </div>
        )}

      </div>

      {/* ═══════════════════════════════════════════
          INVOICE / RECEIPT MODAL
         ═══════════════════════════════════════════ */}
      {viewingOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xl rounded-3xl overflow-hidden shadow-2xl border border-stone-200 animate-enter-scale">
            {/* Modal Header */}
            <div className="bg-[#B81D24] text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Receipt className="w-5 h-5 text-brand-cream200" />
                <h3 className="font-serif font-bold text-base">Tax Invoice & Receipt</h3>
              </div>
              <button
                onClick={() => setViewingOrder(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-white/80 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Printable Content */}
            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              {/* Company & Order Info */}
              <div className="flex justify-between items-start border-b border-stone-100 pb-4">
                <div>
                  <h4 className="font-serif font-extrabold text-lg text-[#B81D24]">Dr Beppy&apos;s</h4>
                </div>
                <div className="text-right">
                  <p className="text-xs font-mono font-bold text-stone-800">{viewingOrder.id}</p>
                  <p className="text-[11px] text-stone-500">{viewingOrder.date}</p>
                  <span className="text-[10px] bg-brand-primaryLight text-brand-primaryDark font-bold px-2 py-0.5 rounded-full inline-block mt-1">
                    {PAYMENT_STATUS_LABEL[normalizePaymentStatus(viewingOrder.paymentStatus)]}
                  </span>
                </div>
              </div>

              {/* Billed To */}
              <div className="bg-stone-50 rounded-2xl p-3.5 text-xs text-stone-600 space-y-1">
                <p className="font-bold text-[#1E1916]">Billed To:</p>
                <p className="font-semibold text-stone-800">{viewingOrder.customer?.fullName || user.name}</p>
                <p>{viewingOrder.customer?.email || user.email}</p>
                {viewingOrder.customer?.phone && <p>+91 {viewingOrder.customer.phone}</p>}
                {viewingOrder.customer?.address && (
                  <p className="text-stone-500 whitespace-pre-line mt-1">{viewingOrder.customer.address}</p>
                )}
              </div>

              {/* Items Table */}
              <div className="border border-stone-200 rounded-2xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-stone-100/70 text-stone-600 font-bold border-b border-stone-200">
                    <tr>
                      <th className="py-2.5 px-3 text-left">Item</th>
                      <th className="py-2.5 px-2 text-center">Qty</th>
                      <th className="py-2.5 px-2 text-right">Price</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {viewingOrder.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-stone-50/50">
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-stone-800">{it.name}</p>
                          {it.weight && <p className="text-[10px] text-stone-400">{it.weight}</p>}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono">{it.quantity}</td>
                        <td className="py-2.5 px-2 text-right font-mono">₹{it.price}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-stone-800">
                          ₹{it.price * it.quantity}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Price Breakdown */}
              <div className="space-y-1.5 text-xs text-stone-600 pt-2 border-t border-stone-100">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-semibold">₹{viewingOrder.subtotal}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivery Charges</span>
                  <span className="font-semibold">₹{viewingOrder.deliveryCharge || 0}</span>
                </div>
                {viewingOrder.discount > 0 && (
                  <div className="flex justify-between text-[#B81D24]">
                    <span>Discount</span>
                    <span className="font-semibold">− ₹{viewingOrder.discount}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-2 border-t border-stone-200 text-sm font-bold text-[#1E1916]">
                  <span>{normalizePaymentStatus(viewingOrder.paymentStatus) === "paid" ? "Total paid" : "Total"}</span>
                  <span className="text-base text-[#B81D24] tabular-nums">₹{viewingOrder.totalAmount}</span>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="bg-stone-50 px-6 py-3.5 border-t border-stone-100 flex items-center justify-between">
              <span className="text-[11px] text-stone-400">Payment: {viewingOrder.paymentMethod}</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-stone-200 text-stone-700 hover:text-[#B81D24] text-xs font-bold transition shadow-xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button
                  onClick={() => setViewingOrder(null)}
                  className="px-4 py-2 rounded-xl bg-[#B81D24] text-white text-xs font-bold hover:bg-[#96141A] transition cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ═══════════════════════════════════════════
   SAVED ADDRESSES (GET/POST/PUT/DELETE /api/customers/addresses)
   ═══════════════════════════════════════════ */

interface SavedAddress {
  id: string;
  label?: string;
  fullName: string;
  phone: string;
  address: string;
  isDefault: boolean;
}

interface AddressForm {
  label: string;
  fullName: string;
  phone: string;
  address: string;
  isDefault: boolean;
}

const EMPTY_ADDRESS_FORM: AddressForm = { label: "", fullName: "", phone: "", address: "", isDefault: false };

/** Same rules as the server (src/lib/addresses-store.ts) so problems show before saving. */
function validateAddressForm(f: AddressForm): Partial<Record<keyof AddressForm, string>> {
  const errors: Partial<Record<keyof AddressForm, string>> = {};
  if (!f.fullName.trim()) errors.fullName = "Please enter the recipient's full name.";
  if (f.phone.replace(/\D/g, "").length !== 10) errors.phone = "Please enter a valid 10-digit mobile number.";
  if (f.address.trim().length < 10) errors.address = "Please enter the full address (house, street, city, PIN code).";
  if (f.label.trim().length > 50) errors.label = "Keep the label under 50 characters.";
  return errors;
}

type ShowToast = ReturnType<typeof useCart>["showToast"];

function AddressesTab({ showToast }: { showToast: ShowToast }) {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [max, setMax] = useState(10);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  /** null = closed, "new" = adding, otherwise the id being edited */
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<AddressForm>(EMPTY_ADDRESS_FORM);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  const [confirmDelete, setConfirmDelete] = useState<SavedAddress | null>(null);
  const [deleting, setDeleting] = useState(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const formHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const res = await fetch("/api/customers/addresses", { cache: "no-store" });
      if (res.status === 401) {
        setLoadError("Your session has expired. Please sign in again to manage your addresses.");
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !Array.isArray(data.addresses)) throw new Error("load failed");
      setAddresses(data.addresses);
      if (typeof data.max === "number") setMax(data.max);
    } catch {
      setLoadError("We couldn't load your saved addresses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  // Delete dialog: focus the safe choice, close on Escape, return focus to the trigger afterwards
  useEffect(() => {
    if (!confirmDelete) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting) setConfirmDelete(null);
      // Keep keyboard focus inside the dialog while it is open
      if (e.key === "Tab" && dialogRef.current) {
        const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>("button:not([disabled])"));
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmDelete, deleting]);

  useEffect(() => {
    if (confirmDelete === null && returnFocusRef.current) {
      returnFocusRef.current.focus();
      returnFocusRef.current = null;
    }
  }, [confirmDelete]);

  useEffect(() => {
    if (editing) formHeadingRef.current?.focus();
  }, [editing]);

  const errors = validateAddressForm(form);
  const shown = (k: keyof AddressForm) => (touched ? errors[k] : undefined);
  const atLimit = addresses.length >= max;

  const openNew = () => {
    setForm({ ...EMPTY_ADDRESS_FORM, isDefault: addresses.length === 0 });
    setTouched(false);
    setFormError("");
    setEditing("new");
  };

  const openEdit = (a: SavedAddress) => {
    setForm({ label: a.label || "", fullName: a.fullName, phone: a.phone, address: a.address, isDefault: a.isDefault });
    setTouched(false);
    setFormError("");
    setEditing(a.id);
  };

  const closeForm = () => {
    setEditing(null);
    setFormError("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setFormError("");
    if (Object.keys(errors).length > 0) return;
    setSaving(true);
    try {
      const payload = {
        label: form.label.trim(),
        fullName: form.fullName.trim(),
        phone: form.phone.replace(/\D/g, ""),
        address: form.address.trim(),
        isDefault: form.isDefault,
      };
      const res = await fetch("/api/customers/addresses", {
        method: editing === "new" ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing === "new" ? payload : { id: editing, ...payload }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setFormError(data?.error || "Could not save the address. Please try again.");
        return;
      }
      showToast(editing === "new" ? "Address saved" : "Address updated", payload.fullName, undefined, { type: "success" });
      setEditing(null);
      await load();
    } catch {
      setFormError("Could not save the address. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const makeDefault = async (a: SavedAddress) => {
    setBusyId(a.id);
    setActionError("");
    try {
      const res = await fetch("/api/customers/addresses", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: a.id, setDefault: true }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setActionError(data?.error || "Could not change the default address.");
        return;
      }
      showToast("Default address updated", a.label || a.fullName, undefined, { type: "success" });
      await load();
    } catch {
      setActionError("Could not change the default address. Check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setDeleting(true);
    setActionError("");
    try {
      const res = await fetch(`/api/customers/addresses?id=${encodeURIComponent(target.id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setActionError(data?.error || "Could not delete the address.");
        return;
      }
      showToast("Address deleted", target.label || target.fullName, undefined, { type: "info" });
      if (editing === target.id) setEditing(null);
      // The trigger button is gone: send focus to the list heading instead
      returnFocusRef.current = document.getElementById("addresses-heading");
      await load();
    } catch {
      setActionError("Could not delete the address. Check your connection and try again.");
    } finally {
      setDeleting(false);
      setConfirmDelete(null);
    }
  };

  const inputClass = (err?: string) =>
    `w-full px-4 py-2.5 min-h-[44px] text-sm rounded-xl border bg-white focus:outline-none focus:border-[#B81D24] focus:ring-2 focus:ring-[#B81D24]/10 ${
      err ? "border-status-error" : "border-stone-200"
    }`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 id="addresses-heading" tabIndex={-1} className="text-xl font-bold text-[#1E1916] font-serif focus:outline-none">
            Saved Addresses
          </h2>
          <p className="text-xs sm:text-sm text-stone-500">
            Pick one of these at checkout. You can save up to {max} addresses.
          </p>
        </div>
        {!loading && !loadError && editing === null && (
          <div className="self-start sm:self-auto sm:text-right">
            <Button onClick={openNew} disabled={atLimit} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
              Add address
            </Button>
            {atLimit && <p className="text-xs text-stone-500 mt-1">Delete an address to add another.</p>}
          </div>
        )}
      </div>

      {actionError && <StatusRow tone="error" title={actionError} />}

      {editing !== null && (
        <form
          onSubmit={submit}
          noValidate
          className="bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-8 shadow-xs space-y-4 animate-enter"
        >
          <h3 ref={formHeadingRef} tabIndex={-1} className="font-serif text-base font-bold text-[#1E1916] focus:outline-none">
            {editing === "new" ? "Add a new address" : "Edit address"}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="addr-name" className="block text-xs font-bold text-stone-700 mb-1.5">
                Full name <span className="text-red-400" aria-hidden="true">*</span>
              </label>
              <input
                id="addr-name"
                type="text"
                autoComplete="name"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                aria-invalid={Boolean(shown("fullName"))}
                aria-describedby={shown("fullName") ? "addr-name-err" : undefined}
                className={inputClass(shown("fullName"))}
              />
              {shown("fullName") && (
                <p id="addr-name-err" className="text-[11px] text-status-error font-medium mt-1">
                  {shown("fullName")}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="addr-phone" className="block text-xs font-bold text-stone-700 mb-1.5">
                Mobile number <span className="text-red-400" aria-hidden="true">*</span>
              </label>
              <input
                id="addr-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                aria-invalid={Boolean(shown("phone"))}
                aria-describedby={shown("phone") ? "addr-phone-err" : undefined}
                placeholder="10-digit mobile number"
                className={inputClass(shown("phone"))}
              />
              {shown("phone") && (
                <p id="addr-phone-err" className="text-[11px] text-status-error font-medium mt-1">
                  {shown("phone")}
                </p>
              )}
            </div>
          </div>
          <div>
            <label htmlFor="addr-address" className="block text-xs font-bold text-stone-700 mb-1.5">
              Address <span className="text-red-400" aria-hidden="true">*</span>
            </label>
            <textarea
              id="addr-address"
              rows={4}
              autoComplete="street-address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              aria-invalid={Boolean(shown("address"))}
              aria-describedby={shown("address") ? "addr-address-err" : undefined}
              placeholder="House / Flat no, Street, Landmark, City, State, PIN code"
              className={`${inputClass(shown("address"))} resize-none`}
            />
            {shown("address") && (
              <p id="addr-address-err" className="text-[11px] text-status-error font-medium mt-1">
                {shown("address")}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="addr-label" className="block text-xs font-bold text-stone-700 mb-1.5">
              Label <span className="text-stone-400 font-normal">(optional, e.g. Home, Office)</span>
            </label>
            <input
              id="addr-label"
              type="text"
              maxLength={50}
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              aria-invalid={Boolean(shown("label"))}
              className={inputClass(shown("label"))}
            />
          </div>
          <label className="flex items-center gap-2.5 min-h-[44px] cursor-pointer">
            <input
              type="checkbox"
              checked={form.isDefault}
              disabled={editing !== "new" && Boolean(addresses.find((a) => a.id === editing)?.isDefault)}
              onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
              className="w-4 h-4 accent-[#B81D24]"
            />
            <span className="text-sm text-stone-600">Use as my default address</span>
          </label>
          {formError && <StatusRow tone="error" title={formError} />}
          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
            <Button variant="secondary" onClick={closeForm} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              state={saving ? "loading" : "idle"}
              loadingLabel="Saving…"
              icon={<Save className="w-4 h-4" aria-hidden="true" />}
            >
              Save address
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-busy="true">
          <span className="sr-only" role="status">
            Loading your saved addresses…
          </span>
          {[0, 1].map((i) => (
            <div key={i} className="bg-white rounded-3xl border border-stone-200/90 p-6 space-y-3">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-11 w-full" />
            </div>
          ))}
        </div>
      ) : loadError ? (
        <StatusRow
          tone="error"
          title={loadError}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoading(true);
                setReloadKey((k) => k + 1);
              }}
              icon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Retry
            </Button>
          }
        />
      ) : addresses.length === 0 ? (
        editing === null && (
          <div className="bg-white rounded-3xl p-8 sm:p-14 border border-stone-200/90 shadow-xs">
            <EmptyState
              illustration={<MapPin className="w-12 h-12 text-[#B81D24]" aria-hidden="true" />}
              title="No saved addresses yet"
              actions={
                <Button onClick={openNew} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                  Add an address
                </Button>
              }
            >
              Save the addresses you deliver to most often and choose one in a tap at checkout.
            </EmptyState>
          </div>
        )
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((a) => (
            <li
              key={a.id}
              className={`bg-white rounded-3xl border p-5 sm:p-6 shadow-xs flex flex-col gap-3 ${
                a.isDefault ? "border-[#B81D24]/50" : "border-stone-200/90"
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-[#1E1916]">{a.label || a.fullName}</span>
                  {a.isDefault && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#B81D24] bg-[#FDF2F2] px-2 py-0.5 rounded-full">
                      Default
                    </span>
                  )}
                </div>
                {a.label && <p className="text-xs font-semibold text-stone-700 mt-1">{a.fullName}</p>}
                <p className="text-xs text-stone-600 whitespace-pre-line mt-1">{a.address}</p>
                <p className="text-xs text-stone-500 mt-1">+91 {a.phone}</p>
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-100">
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px]"
                  onClick={() => openEdit(a)}
                  icon={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                  aria-label={`Edit address ${a.label || a.fullName}`}
                >
                  Edit
                </Button>
                {!a.isDefault && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-[44px]"
                    onClick={() => makeDefault(a)}
                    state={busyId === a.id ? "loading" : "idle"}
                    loadingLabel="Saving…"
                    icon={<Star className="w-3.5 h-3.5" aria-hidden="true" />}
                    aria-label={`Set ${a.label || a.fullName} as default address`}
                  >
                    Set as default
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-[44px] !text-red-700"
                  onClick={(e) => {
                    returnFocusRef.current = e.currentTarget;
                    setConfirmDelete(a);
                  }}
                  icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                  aria-label={`Delete address ${a.label || a.fullName}`}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* In-page delete confirmation */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => !deleting && setConfirmDelete(null)}
        >
          <div
            ref={dialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="addr-del-title"
            aria-describedby="addr-del-desc"
            className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl animate-enter-scale"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="addr-del-title" className="font-serif text-lg font-bold text-[#1E1916]">
              Delete this address?
            </h3>
            <p id="addr-del-desc" className="text-sm text-stone-600 mt-2 whitespace-pre-line">
              {confirmDelete.label ? `${confirmDelete.label}: ` : ""}
              {confirmDelete.address}
            </p>
            {confirmDelete.isDefault && addresses.length > 1 && (
              <p className="text-xs text-stone-500 mt-2">Another saved address will become your default.</p>
            )}
            <div className="mt-6 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
              <Button ref={cancelRef} variant="secondary" onClick={() => setConfirmDelete(null)} disabled={deleting}>
                Keep address
              </Button>
              <Button
                variant="primary"
                onClick={doDelete}
                state={deleting ? "loading" : "idle"}
                loadingLabel="Deleting…"
                icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
