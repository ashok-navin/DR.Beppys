import { SITE_CONFIG } from "@/lib/site-config";
import React, { Suspense } from "react";
import type { Metadata } from "next";
import { AnnouncementBar } from "@/components/home/AnnouncementBar";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { getSiteImagesFromDb } from "@/lib/site-images-store";
import { LoginClient } from "./LoginClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Login to Your Account",
  description:
    "Sign in to your Dr Beppy's account to track orders and check out faster.",
  alternates: {
    canonical: `${SITE_CONFIG.url}/login`,
  },
  openGraph: {
    title: "Login to Your Account | Dr Beppy's",
    description:
      "Access your orders and check out faster.",
    url: `${SITE_CONFIG.url}/login`,
    siteName: "Dr Beppy's",
    locale: "en_IN",
    type: "website",
  },
};

export default async function LoginPage() {
  const siteImages = await getSiteImagesFromDb();
  return (
    <div className="min-h-screen flex flex-col bg-[#faf8f3]">
      {/* Section 1: Announcement Bar */}
      <AnnouncementBar />

      {/* Section 2: Header Navigation */}
      <Header />

      {/* Main Login Experience */}
      <main className="flex-1">
        <Suspense
          fallback={
            <div className="min-h-[500px] flex items-center justify-center">
              <div className="w-8 h-8 rounded-full border-2 border-[#B81D24] border-t-transparent animate-spin" />
            </div>
          }
        >
          <LoginClient siteImages={siteImages} />
        </Suspense>
      </main>

      {/* Section 3: Footer */}
      <Footer />
    </div>
  );
}
