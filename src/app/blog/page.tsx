import React from "react";
import { getBlogCategoriesFromDb, getBlogPostsFromDb } from "@/lib/catalog-cache";
import type { Metadata } from "next";
import Link from "next/link";
import { JournalIcon } from "@/components/icons/BrandIcons";
import Image from "next/image";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { ArrowRight, BookOpen, Calendar, Tag } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Blog & Journal",
  description: "Read editorial guides on neem wood care, bamboo living, and natural craft from Dr Beppy's.",
};

export default async function BlogListingPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>;
}) {
  const { category, q } = await searchParams;
  const [posts, categories] = await Promise.all([
    getBlogPostsFromDb("published"),
    getBlogCategoriesFromDb(),
  ]);

  const filtered = posts.filter((post) => {
    const matchesCat =
      !category ||
      post.categoryId === category ||
      (post.categoryName || "").toLowerCase().replace(/[^a-z0-9]+/g, "-") === category.toLowerCase();
    const term = (q || "").toLowerCase().trim();
    const matchesSearch =
      !term ||
      post.title.toLowerCase().includes(term) ||
      (post.excerpt || "").toLowerCase().includes(term) ||
      post.tags.some((t) => t.toLowerCase().includes(term));
    return matchesCat && matchesSearch;
  });

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
      <Header />

      <main className="flex-1 py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF2F2] border border-[#B81D24]/20 text-[#B81D24] text-xs font-bold uppercase tracking-wider mb-3">
              <BookOpen className="w-3.5 h-3.5" />
              <span>The Journal</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-5xl font-bold text-[#1E1916] tracking-tight">
              Dr Beppy&apos;s Journal
            </h1>
            <p className="text-sm sm:text-base text-[#66584E] mt-2 leading-relaxed">
              Practical care guides, material stories and brand updates.
            </p>
          </div>

          {/* Category Filter Pills */}
          <div className="flex flex-wrap items-center gap-2 mb-10">
            <Link
              href="/blog"
              className={`px-4 py-2 rounded-full text-xs font-semibold border transition-colors ${
                !category
                  ? "bg-[#B81D24] text-white border-[#B81D24]"
                  : "bg-white text-[#66584E] border-[#E8E1D3] hover:border-[#C59B27]"
              }`}
            >
              All Stories
            </Link>
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/blog?category=${cat.slug}`}
                className={`px-4 py-2 rounded-full text-xs font-semibold border transition-colors ${
                  category === cat.slug || category === cat.id
                    ? "bg-[#B81D24] text-white border-[#B81D24]"
                    : "bg-white text-[#66584E] border-[#E8E1D3] hover:border-[#C59B27]"
                }`}
              >
                {cat.name}
              </Link>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="group bg-white rounded-3xl border border-[#E8E1D3] p-12 text-center">
              <span className="mx-auto w-14 h-14 rounded-2xl bg-[#FBF7EA] text-[#7A5F14] flex items-center justify-center">
                <JournalIcon className="w-7 h-7" />
              </span>
              <p className="mt-4 font-serif text-xl font-bold text-[#1E1916]">The first stories are being written</p>
              <p className="text-sm text-[#66584E] mt-1">Care guides and material stories will appear here soon.</p>
              <Link href="/shop" className="mt-5 inline-flex items-center min-h-[44px] px-5 rounded-full bg-[#1E1916] text-white text-xs font-semibold">
                Explore the shop
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
              {filtered.map((post) => (
                <article
                  key={post.id}
                  className="group bg-white rounded-3xl border border-[#E8E1D3] hover:border-[#C59B27] shadow-subtle hover:shadow-card-hover overflow-hidden transition-all duration-300 flex flex-col"
                >
                  <Link href={`/blog/${post.slug}`} className="relative aspect-[16/10] w-full bg-[#F4F0E7] block overflow-hidden">
                    <Image
                      src={post.featuredImage || "/images/drbeepys/brand-story-banner.jpg"}
                      alt={post.title}
                      fill
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                      sizes="(max-width: 768px) 100vw, 33vw"
                    />
                  </Link>

                  <div className="p-6 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-3 text-[11px] text-[#9E7B1B] font-semibold mb-2">
                        {post.categoryName && (
                          <span className="inline-flex items-center gap-1">
                            <Tag className="w-3 h-3" />
                            {post.categoryName}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[#66584E]">
                          <Calendar className="w-3 h-3" />
                          {new Date(post.publishedAt || post.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>

                      <Link href={`/blog/${post.slug}`}>
                        <h2 className="font-serif text-xl font-bold text-[#1E1916] group-hover:text-[#B81D24] transition-colors leading-snug mb-2">
                          {post.title}
                        </h2>
                      </Link>
                      <p className="text-xs sm:text-sm text-[#66584E] line-clamp-3 leading-relaxed">
                        {post.excerpt}
                      </p>
                    </div>

                    <div className="pt-4 mt-4 border-t border-[#F4F0E7] flex items-center justify-between">
                      <span className="text-[11px] text-[#66584E]">{post.author}</span>
                      <Link
                        href={`/blog/${post.slug}`}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#B81D24] group-hover:translate-x-0.5 transition-transform"
                      >
                        <span>Read Article</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}

