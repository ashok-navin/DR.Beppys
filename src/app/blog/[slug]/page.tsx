import { pageTitle } from "@/lib/site-config";
import { getBlogPostBySlugFromDb, getProductsFromDb } from "@/lib/catalog-cache";
import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { ProductCard } from "@/components/shop/ProductCard";
import { ArrowLeft, Calendar, User } from "lucide-react";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getBlogPostBySlugFromDb(slug);
  if (!post || post.status !== "published") return { title: "Article Not Found" };
  return {
    title: pageTitle(post.metaTitle || post.title),
    description: post.metaDescription || post.excerpt,
  };
}

export default async function BlogDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = await getBlogPostBySlugFromDb(slug);
  if (!post || post.status !== "published") notFound();

  const allProducts = await getProductsFromDb("published");
  const relatedProducts =
    post.relatedProductIds.length > 0
      ? allProducts.filter((p) => post.relatedProductIds.includes(p.id))
      : allProducts.slice(0, 4);

  const paragraphs = (post.content || "").split(/\n\n+/).filter(Boolean);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
      <Header />

      <main className="flex-1 py-10 sm:py-16">
        <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <Link
            href="/blog"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B81D24] hover:underline mb-6"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Journal</span>
          </Link>

          <div className="bg-white rounded-3xl border border-[#E8E1D3] p-6 sm:p-10 shadow-card">
            {post.categoryName && (
              <span className="inline-block px-3 py-1 rounded-full bg-[#FBF7EA] border border-[#C59B27]/35 text-[#9E7B1B] text-[11px] font-bold uppercase tracking-wider mb-4">
                {post.categoryName}
              </span>
            )}

            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#1E1916] tracking-tight leading-tight mb-4">
              {post.title}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#66584E] pb-6 mb-6 border-b border-[#F4F0E7]">
              <span className="inline-flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#9E7B1B]" />
                {post.author}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#9E7B1B]" />
                {new Date(post.publishedAt || post.createdAt).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </span>
            </div>

            {post.featuredImage && (
              <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-[#F4F0E7] mb-8 border border-[#E8E1D3]">
                <Image
                  src={post.featuredImage}
                  alt={post.title}
                  fill
                  className="object-cover"
                  sizes="800px"
                />
              </div>
            )}

            <div className="space-y-4 text-sm sm:text-base text-[#3B312B] leading-relaxed">
              {paragraphs.map((para, idx) => (
                <p key={idx} className="whitespace-pre-line">
                  {para}
                </p>
              ))}
            </div>

            {post.tags.length > 0 && (
              <div className="mt-8 pt-6 border-t border-[#F4F0E7] flex flex-wrap gap-2">
                {post.tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-3 py-1 rounded-full bg-[#FAF8F4] border border-[#E8E1D3] text-[11px] font-medium text-[#66584E]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </article>

        {relatedProducts.length > 0 && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-14">
            <h2 className="font-serif text-2xl font-bold text-[#1E1916] mb-6">
              Featured in This Guide
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {relatedProducts.slice(0, 4).map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}

