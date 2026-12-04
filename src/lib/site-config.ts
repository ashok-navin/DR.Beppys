import { BRAND } from "./brand-tokens";

export const SITE_CONFIG = {
  name: BRAND.name,
  shortName: BRAND.name,
  tagline: BRAND.tagline,
  description:
    "Discover handcrafted pure neem wood combs, bamboo hair care, herbal formulations, oudh, and divine incense essentials.",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://drbeepys.com",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || BRAND.supportEmail,
  logoPath: process.env.NEXT_PUBLIC_BRAND_LOGO || BRAND.logoPath,
  faviconPath: "/favicon.png",
  currencySymbol: "₹",
  currencyCode: "INR",
  locale: "en_IN",
  country: "India",
  storageKeys: {
    cart: "drbeepys_cart",
    wishlist: "drbeepys_wishlist",
    user: "drbeepys_user",
  },
};


/**
 * Page <title> helper. The root layout appends " | <brand>" to every title, so a title that already
 * contains the brand name (common in admin-entered SEO titles) is used as-is to avoid "| Dr Beppy's | Dr Beppy's".
 */
export function pageTitle(title: string): string | { absolute: string } {
  return title.toLowerCase().includes(SITE_CONFIG.name.toLowerCase()) ? { absolute: title } : title;
}
