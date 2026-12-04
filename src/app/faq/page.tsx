import React from "react";
import type { Metadata } from "next";
import { getStaticPageBySlugFromDb } from "@/lib/catalog-cache";
import { SITE_CONFIG } from "@/lib/site-config";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { FaqClient } from "./FaqClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Answers on Dr Beppy's products, ordering, delivery and wholesale enquiries.",
  alternates: { canonical: `${SITE_CONFIG.url}/faq` },
};

export default async function FaqPage() {
  const page = await getStaticPageBySlugFromDb("faq").catch(() => null);
  const faqs = (page?.faqs || [])
    .filter((f) => f && f.question?.trim() && f.answer?.trim())
    .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }));

  // Rich results for search engines (only real questions from the admin)
  const jsonLd =
    faqs.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
        }
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
      <Header />
      <main className="flex-1">
        {jsonLd && (
          <script
            type="application/ld+json"
            // JSON.stringify output with "<" escaped cannot break out of the script tag
            dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
          />
        )}
        <FaqClient title={page?.title || "Frequently asked questions"} intro={page?.content || ""} faqs={faqs} />
      </main>
      <Footer />
    </div>
  );
}
