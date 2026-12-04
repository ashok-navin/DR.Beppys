import { SITE_CONFIG } from "@/lib/site-config";
import { getSiteImagesFromDb } from "@/lib/catalog-cache";
import React from "react";
import type { Metadata } from "next";
import { AnnouncementBar } from "@/components/home/AnnouncementBar";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { OurStoryClient } from "./OurStoryClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About Us",
  description:
    "Learn about Dr Beppy's — curated natural essentials across Daily Eco Essentials, herbal care, oudh & perfumes, wooden crafts, divine needs, home incense, and bamboo crafts.",
  alternates: {
    canonical: `${SITE_CONFIG.url}/about`,
  },
};

export default async function AboutPage() {
  const siteImages = await getSiteImagesFromDb();
  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
      <AnnouncementBar />
      <Header />
      <main className="flex-1">
        <OurStoryClient siteImages={siteImages} />
      </main>
      <Footer />
    </div>
  );
}
