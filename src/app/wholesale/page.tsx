import React from "react";
import type { Metadata } from "next";
import { getCategoriesFromDb } from "@/lib/catalog-cache";
import { SITE_CONFIG } from "@/lib/site-config";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { WholesaleClient, type TradeCategory } from "./WholesaleClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Wholesale & Export",
  description:
    "Bulk orders and export partnerships for Dr Beppy's natural essentials. Share your requirement and our trade desk replies with commercial terms.",
  alternates: { canonical: `${SITE_CONFIG.url}/wholesale` },
};

export default async function WholesalePage() {
  const all = await getCategoriesFromDb().catch(() => []);
  // Only published top-level categories, as shoppers see them in the menu
  const categories: TradeCategory[] = all
    .filter((c) => !c.parentId && c.status !== "Unpublished" && c.status !== "Archived")
    .map((c) => ({ id: String(c.id), slug: c.slug, name: c.name }));

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
      <Header />
      <main className="flex-1">
        <WholesaleClient categories={categories} />
      </main>
      <Footer />
    </div>
  );
}
