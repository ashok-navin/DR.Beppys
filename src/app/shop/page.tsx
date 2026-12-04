import { SITE_CONFIG } from "@/lib/site-config";
import { getCategoriesFromDb, getCombosFromDb, getProductsFromDb, getSiteImagesFromDb } from "@/lib/catalog-cache";
import React from "react";
import type { Metadata } from "next";
import { AnnouncementBar } from "@/components/home/AnnouncementBar";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { ShopClient } from "./ShopClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shop All Products",
  description:
    "Shop Dr Beppy's neem wood combs, bamboo hair comb, wooden scalp massager and daily eco essentials.",
  alternates: { canonical: `${SITE_CONFIG.url}/shop` },
  openGraph: {
    title: "Shop | Dr Beppy's",
    description: "Neem wood combs, bamboo crafts and daily eco essentials.",
    url: `${SITE_CONFIG.url}/shop`,
    siteName: "Dr Beppy's",
    locale: "en_IN",
    type: "website",
  },
};

export default async function ShopPage() {
  // Only published products, categories, and combos should appear in the frontend Shop
  const storeProducts = await getProductsFromDb("published");
  const publishedCategories = await getCategoriesFromDb("published");
  const activeCombos = await getCombosFromDb(true);
  const siteImages = await getSiteImagesFromDb();

  const liveProducts = storeProducts;

  return (
    <div className="min-h-screen flex flex-col bg-[#faf8f3]">
      <AnnouncementBar />
      <Header />
      <main className="flex-1">
        <ShopClient
          initialProducts={liveProducts}
          initialCategories={publishedCategories}
          initialCombos={activeCombos}
          siteImages={siteImages}
        />
      </main>
      <Footer />
    </div>
  );
}
