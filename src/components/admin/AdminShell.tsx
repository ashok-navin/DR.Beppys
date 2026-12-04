"use client";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  Tag,
  ShoppingCart,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  MessageSquare,
  Sparkles,
  Star,
  Mail,
  Image as ImageIcon,
  GalleryHorizontal,
  BookOpen,
  FileText,
  Globe,
  Bell,
  ChevronDown,
  Ticket,
  Boxes,
  UserCog,
  ScrollText,
  ShieldAlert,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { ADMIN_PAGE_PERMISSIONS, type Permission } from "@/lib/permissions";

const NOTIFICATION_SUBNAV = [
  { label: "1. Non-Purchased Notification", href: "/admin/notifications/non-purchased" },
  { label: "2. Browser Notifications", href: "/admin/notifications/browser" },
  { label: "3. Cart Products Notifications", href: "/admin/notifications/cart" },
  { label: "4. Resale Notifications", href: "/admin/notifications/resale" },
];

const NAV = [
  { label: "Dashboard", icon: LayoutDashboard, href: "/admin/dashboard" },
  { label: "Orders", icon: ShoppingCart, href: "/admin/orders" },
  { label: "Customers", icon: Users, href: "/admin/customers" },
  { label: "Categories", icon: Tag, href: "/admin/categories" },
  { label: "Products & AI Studio", icon: Package, href: "/admin/products" },
  { label: "Inventory", icon: Boxes, href: "/admin/inventory" },
  { label: "Coupons", icon: Ticket, href: "/admin/coupons" },
  { label: "Signature Spotlight", icon: Sparkles, href: "/admin/spotlight" },
  { label: "Notifications", icon: Bell, href: "/admin/notifications", hasChildren: true },
  { label: "Blog & Marketing", icon: BookOpen, href: "/admin/blog" },
  { label: "Pages & Policies", icon: FileText, href: "/admin/pages" },
  { label: "Home Hero Slides", icon: GalleryHorizontal, href: "/admin/hero-slides" },
  { label: "Banners & Images", icon: ImageIcon, href: "/admin/banners" },
  { label: "Wholesale Enquiries", icon: Globe, href: "/admin/wholesale" },
  { label: "Reviews", icon: Star, href: "/admin/reviews" },
  { label: "Subscribers", icon: Mail, href: "/admin/subscribers" },
  { label: "Inquiries", icon: MessageSquare, href: "/admin/messages" },
  { label: "Settings", icon: Settings, href: "/admin/settings" },
  { label: "Admin users", icon: UserCog, href: "/admin/users" },
  { label: "Audit log", icon: ScrollText, href: "/admin/audit" },
];

/** Same lookup the middleware uses (src/lib/permissions.ts); the dashboard needs dashboard.view. */
function pagePermission(href: string): Permission {
  const hit = ADMIN_PAGE_PERMISSIONS.find((r) => href === r.prefix || href.startsWith(r.prefix + "/"));
  return hit ? hit.permission : "dashboard.view";
}

interface AdminShellProps {
  children: React.ReactNode;
  title?: string;
}

export const AdminShell: React.FC<AdminShellProps> = ({ children }) => {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, loading, can } = useAdminAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(() =>
    pathname.startsWith("/admin/notifications")
  );
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (pathname.startsWith("/admin/notifications")) {
      setNotificationsOpen(true);
    }
  }, [pathname]);

  // Middleware redirects to /admin/dashboard?denied=1 when the role cannot open a page
  useEffect(() => {
    if (pathname !== "/admin/dashboard") return;
    if (new URLSearchParams(window.location.search).get("denied") === "1") setDenied(true);
  }, [pathname]);

  useEffect(() => {
    if (!loading && !user) router.push("/admin/login");
  }, [user, loading, router]);

  const dismissDenied = () => {
    setDenied(false);
    router.replace("/admin/dashboard");
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[#1E1916] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#C59B27] border-t-transparent rounded-full animate-spin" role="status" aria-label="Loading" />
      </div>
    );
  }

  const nav = NAV.filter((item) => can(pagePermission(item.href)));

  return (
    <div className="h-screen bg-[#FAF8F4] flex overflow-hidden">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 h-screen bg-[#1E1916] flex flex-col justify-between shrink-0 transition-transform duration-300 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } lg:translate-x-0 lg:static lg:h-screen lg:z-auto no-scrollbar`}
      >
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10 shrink-0">
          <a href="/admin/dashboard" className="min-w-0 flex flex-col gap-1.5" aria-label="Dr Beppy's admin dashboard">
            {/* Approved logo: red wordmark, shown on the charcoal sidebar as supplied (red on black) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/dr-beppys-wordmark.png" alt="Dr Beppy's" width={943} height={148} className="h-[18px] w-auto" />
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#C59B27]">Admin console</span>
          </a>
          <button
            className="lg:hidden ml-auto text-[#CFC6B8] w-10 h-10 flex items-center justify-center"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto no-scrollbar" aria-label="Admin">
          {nav.map(({ label, icon: Icon, href, hasChildren }) => {
            const active =
              pathname === href ||
              (href !== "/admin/dashboard" && pathname.startsWith(href));
            return (
              <div key={href}>
                <div className="flex items-center gap-1">
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      setSidebarOpen(false);
                      if (hasChildren) setNotificationsOpen(true);
                    }}
                    className={`flex-1 flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-150 group ${
                      active
                        ? "bg-[#B81D24] text-white shadow-[0_2px_10px_rgba(184,29,36,0.4)]"
                        : "text-[#CFC6B8] hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? "text-[#E8D399]" : "text-[#9E7B1B] group-hover:text-[#E8D399]"
                      }`}
                    />
                    <span className="truncate">{label}</span>
                  </Link>
                  {hasChildren && (
                    <button
                      type="button"
                      aria-label="Toggle Notifications Menu"
                      aria-expanded={notificationsOpen}
                      onClick={() => setNotificationsOpen((prev) => !prev)}
                      className="p-2 rounded-lg text-[#CFC6B8] hover:text-white hover:bg-white/5 cursor-pointer"
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          notificationsOpen ? "rotate-180 text-[#E8D399]" : ""
                        }`}
                      />
                    </button>
                  )}
                </div>

                {hasChildren && notificationsOpen && (
                  <div className="mt-1 ml-4 pl-3 border-l border-[#C59B27]/30 space-y-0.5">
                    {NOTIFICATION_SUBNAV.map((sub) => {
                      const subActive = pathname === sub.href;
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          aria-current={subActive ? "page" : undefined}
                          onClick={() => setSidebarOpen(false)}
                          className={`block px-2.5 py-2 rounded-lg text-[11.5px] leading-snug transition-colors ${
                            subActive
                              ? "bg-[#C59B27]/20 text-[#E8D399] font-semibold"
                              : "text-[#CFC6B8]/85 hover:text-white hover:bg-white/5"
                          }`}
                        >
                          {sub.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 shrink-0 bg-[#1E1916]">
          <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10">
            <div className="w-8 h-8 rounded-lg bg-[#B81D24] flex items-center justify-center text-white text-xs font-bold shrink-0" aria-hidden="true">
              {user.name ? user.name[0].toUpperCase() : "A"}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-white text-xs font-bold truncate leading-tight">
                {user.name}
              </p>
              <p className="text-[#CFC6B8] text-[10px] truncate leading-tight mt-0.5" title={user.email}>
                {user.email}
              </p>
              <span className="inline-block mt-1 px-1.5 py-px rounded bg-[#C59B27]/20 text-[#E8D399] text-[9.5px] font-bold uppercase tracking-wide">
                {user.roleLabel}
              </span>
            </div>
            <button
              onClick={logout}
              title="Sign Out"
              aria-label="Sign Out"
              className="w-9 h-9 rounded-full bg-red-500/15 hover:bg-red-500/25 text-red-400 hover:text-red-300 flex items-center justify-center transition-all shrink-0 cursor-pointer border border-red-500/25"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-hidden">
        <div className="lg:hidden bg-white border-b border-[#E8E1D3] px-4 py-2.5 flex items-center justify-between shrink-0 z-20">
          <button
            className="w-10 h-10 flex items-center justify-center rounded-lg text-[#66584E] hover:bg-[#F4F0E7] cursor-pointer"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-xs font-bold text-[#1E1916]">Dr Beppy&apos;s Admin</span>
        </div>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {denied && pathname === "/admin/dashboard" && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900"
            >
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 text-sm">
                <p className="font-semibold">You don&apos;t have access to that page</p>
                <p className="text-xs mt-0.5 text-amber-800">
                  Your role ({user.roleLabel}) does not include it. Ask an Owner if you need access.
                </p>
              </div>
              <button
                type="button"
                onClick={dismissDenied}
                aria-label="Dismiss warning"
                className="w-10 h-10 -my-1 -mr-2 shrink-0 rounded-full flex items-center justify-center hover:bg-amber-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
};
