import type { Metadata } from "next";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { ButtonLink } from "@/components/ui/Button";
import { NoResultsIllustration } from "@/components/illustrations";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col bg-[#faf8f3]">
      <Header />
      <main className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full text-center bg-white rounded-3xl border border-stone-100 shadow-card p-8 sm:p-10">
          <div className="flex justify-center mb-4">
            <NoResultsIllustration size="md" />
          </div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#B81D24]">Error 404</p>
          <h1 className="font-serif text-3xl font-bold text-[#1E1916] mt-2">We couldn&apos;t find that page</h1>
          <p className="text-sm text-stone-500 mt-3">
            The link may be broken or the page may have moved. Try the shop or browse our collections.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
            <ButtonLink href="/shop" variant="primary" size="md" className="px-6">
              Go to Shop
            </ButtonLink>
            <ButtonLink href="/category" variant="secondary" size="md" className="px-6">
              Browse Collections
            </ButtonLink>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
