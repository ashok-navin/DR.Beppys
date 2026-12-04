import React from "react";
import { getCategoriesFromDb, getEverydayNeedsFromDb, getSiteImagesFromDb } from "@/lib/catalog-cache";
import type { Metadata } from "next";
import { AnnouncementBar } from "@/components/home/AnnouncementBar";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { CategoriesClient } from "./CategoriesClient";
import { SITE_CONFIG } from "@/lib/site-config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Categories – Daily Eco Essentials, Herbs, Oudh & Crafts",
  description:
    "Explore Dr Beppy's curated collections — Daily Eco Essentials in pure neem wood and bamboo, 8 Herbs Thailam, Oudh & Perfumes, Wooden Crafts, Divine Needs, and Home Incense.",
  alternates: {
    canonical: `${SITE_CONFIG.url}/category`,
  },
  openGraph: {
    title: "Shop by Category | Dr Beppy's",
    description:
      "Handcrafted neem wood combs, bamboo essentials, herbal care, oudh, and natural home crafts.",
    url: `${SITE_CONFIG.url}/category`,
    siteName: SITE_CONFIG.name,
    locale: "en_IN",
    type: "website",
  },
};

export default async function CategoriesPage() {
  const publishedCategories = await getCategoriesFromDb("published");
  const everydayNeeds = await getEverydayNeedsFromDb();
  const siteImages = await getSiteImagesFromDb();

  return (
    <div className="min-h-screen flex flex-col bg-[#faf8f3]">
      <AnnouncementBar />
      <Header />
      <main className="flex-1">
        <CategoriesClient
          initialCategories={publishedCategories}
          initialEverydayNeeds={everydayNeeds}
          siteImages={siteImages}
        />
      </main>
      <Footer />
    </div>
  );
}
