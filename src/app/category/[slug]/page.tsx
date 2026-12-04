import React from "react";
import { getCategoriesFromDb, getCategoryBySlugFromDb, getProductsFromDb } from "@/lib/catalog-cache";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Header } from "@/components/home/Header";
import { AnnouncementBar } from "@/components/home/AnnouncementBar";
import { Footer } from "@/components/home/Footer";
import { ProductCard } from "@/components/shop/ProductCard";
import { CategoryVisual } from "@/components/common/CategoryVisual";
import { isAtelierImage } from "@/lib/category-image";
import { SITE_CONFIG, pageTitle } from "@/lib/site-config";

export const dynamic = "force-dynamic";

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategoryBySlugFromDb(slug);

  // notFound() here (metadata is resolved before streaming starts) gives a real 404 status
  if (!category || category.status === "Unpublished") notFound();

  return {
    title: pageTitle(category.seoTitle || category.name),
    description: category.seoDescription || category.description,
    alternates: {
      canonical: `${SITE_CONFIG.url}/category/${category.slug}`,
    },
      openGraph: {
      title: category.seoTitle || `${category.name} | ${SITE_CONFIG.name}`,
      description: category.seoDescription || category.description,
      images: !isAtelierImage(category.bannerImage || category.image)
        ? [category.bannerImage || category.image]
        : ["/images/drbeepys/hero-desktop.jpg"],
    },
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;
  const [category, allCategories, allProducts] = await Promise.all([
    getCategoryBySlugFromDb(slug),
    getCategoriesFromDb("published"),
    getProductsFromDb("published"),
  ]);

  if (!category || category.status === "Unpublished") {
    notFound();
  }

  const clean = decodeURIComponent(slug).toLowerCase().trim();
  const childCategories = allCategories.filter((c) => c.parentId === category.id);
  const childSlugs = childCategories.map((c) => c.slug.toLowerCase());

  const products = allProducts.filter((p) => {
    const slugMatch = p.categorySlug?.toLowerCase().trim() === clean;
    const childMatch = childSlugs.includes((p.categorySlug || "").toLowerCase().trim());
    const nameMatch =
      category.name &&
      p.category?.toLowerCase().trim() === category.name.toLowerCase().trim();
    const collectionMatch =
      Array.isArray(p.collectionTags) &&
      p.collectionTags.some((t) => t.toLowerCase().trim() === clean);
    return slugMatch || childMatch || nameMatch || collectionMatch;
  });

  const parentCategory = category.parentId
    ? allCategories.find((c) => c.id === category.parentId)
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
      <AnnouncementBar />
      <Header />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label="Breadcrumb" className="text-xs text-[#66584E] mb-6 flex items-center gap-2 flex-wrap">
            <Link href="/" className="hover:text-[#B81D24] transition-colors">Home</Link>
            <span>/</span>
            <Link href="/category" className="hover:text-[#B81D24] transition-colors">Categories</Link>
            {parentCategory && (
              <>
                <span>/</span>
                <Link href={`/category/${parentCategory.slug}`} className="hover:text-[#B81D24] transition-colors">
                  {parentCategory.name}
                </Link>
              </>
            )}
            <span>/</span>
            <span className="text-[#1E1916] font-semibold">{category.name}</span>
          </nav>

          {/* Category Banner */}
          <div className="bg-white rounded-3xl p-6 sm:p-10 border border-[#E8E1D3] shadow-card mb-10 flex flex-col md:flex-row items-center gap-8 justify-between">
            <div className="max-w-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-[#9E7B1B] bg-[#FBF7EA] border border-[#C59B27]/35 px-3 py-1 rounded-full">
                {parentCategory ? `${parentCategory.name} Collection` : "Category"}
              </span>
              <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#1E1916] tracking-tight mt-3 mb-2">
                {category.name}
              </h1>
              <p className="text-sm sm:text-base text-[#66584E] leading-relaxed">
                {category.description}
              </p>

              {childCategories.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#66584E]">
                    Subcollections:
                  </span>
                  {childCategories.map((sub) => (
                    <Link
                      key={sub.id}
                      href={`/category/${sub.slug}`}
                      className="px-3 py-1 rounded-full bg-[#FDF2F2] border border-[#B81D24]/25 text-[#B81D24] text-xs font-bold hover:bg-[#B81D24] hover:text-white transition-colors"
                    >
                      {sub.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="relative w-44 aspect-[4/3] sm:w-52 rounded-2xl overflow-hidden shrink-0 shadow-md border border-[#E8E1D3]">
              <CategoryVisual
                src={category.bannerImage || category.image}
                alt={category.name}
                slug={category.slug}
                priority
                sizes="208px"
              />
            </div>
          </div>

          <div className="mb-6 flex items-center justify-between">
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#1E1916]">
              Products ({products.length})
            </h2>
          </div>

          {products.length === 0 ? (
            <div className="bg-white rounded-2xl p-12 text-center text-[#66584E] border border-[#E8E1D3]">
              <p className="font-serif text-lg text-[#1E1916]">
                Products in {category.name} are coming soon
              </p>
              <p className="text-xs text-[#66584E] mt-1">
                New items can be published anytime from the Admin Dashboard.
              </p>
              <Link
                href="/shop"
                className="inline-block mt-4 px-6 py-2.5 rounded-full bg-[#B81D24] text-white text-xs font-semibold"
              >
                Explore Available Products
              </Link>
            </div>
          ) : (
            <div data-reveal-stagger className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
