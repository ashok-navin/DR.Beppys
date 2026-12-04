import React from "react";
import type { Metadata } from "next";
import { AnnouncementBar } from "@/components/home/AnnouncementBar";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { WishlistClient } from "./WishlistClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Wishlist",
  description: "View and manage the products you saved at Dr Beppy's.",
};

export default function WishlistPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f5]">
      <AnnouncementBar />
      <Header />
      <main className="flex-1">
        <WishlistClient />
      </main>
      <Footer />
    </div>
  );
}
