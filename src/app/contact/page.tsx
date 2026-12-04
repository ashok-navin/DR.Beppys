import { SITE_CONFIG } from "@/lib/site-config";
import { getSiteImagesFromDb } from "@/lib/catalog-cache";
import React from "react";
import type { Metadata } from "next";
import { AnnouncementBar } from "@/components/home/AnnouncementBar";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { ContactClient } from "./ContactClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contact Us",
  description:
    "Reach out to Dr Beppy's for customer support, order assistance, or wholesale and export enquiries.",
  alternates: {
    canonical: `${SITE_CONFIG.url}/contact`,
  },
};

export default async function ContactPage() {
  const siteImages = await getSiteImagesFromDb();
  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
      <AnnouncementBar />
      <Header />
      <main className="flex-1">
        <ContactClient siteImages={siteImages} />
      </main>
      <Footer />
    </div>
  );
}
