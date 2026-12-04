import { MetadataRoute } from "next";
import { getProductsFromDb } from "@/lib/products-store";
import { getCategoriesFromDb } from "@/lib/categories-store";
import { getBlogPostsFromDb } from "@/lib/blog-store";
import { SITE_CONFIG } from "@/lib/site-config";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Canonical domain comes from NEXT_PUBLIC_SITE_URL (domain pending client confirmation)
  const baseUrl = SITE_CONFIG.url.replace(/\/$/, "");

  const staticRoutes = [
    "",
    "/shop",
    "/category",
    "/blog",
    "/about",
    "/wholesale",
    "/faq",
    "/contact",
    "/terms",
    "/privacy",
    "/shipping",
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
  }));

  // Categories and products come from the managed catalogue only (no static fallback lists)
  let categories: { slug: string }[] = [];
  try {
    categories = (await getCategoriesFromDb("published")).map((c) => ({ slug: c.slug }));
  } catch {}

  let products: { slug: string }[] = [];
  try {
    products = (await getProductsFromDb("published")).map((p) => ({ slug: p.slug }));
  } catch {}

  let blogPosts: { slug: string }[] = [];
  try {
    const posts = await getBlogPostsFromDb("published");
    blogPosts = posts.map((b) => ({ slug: b.slug }));
  } catch {}

  return [
    ...staticRoutes,
    ...categories.map((cat) => ({ url: `${baseUrl}/category/${cat.slug}`, lastModified: new Date() })),
    ...products.map((prod) => ({ url: `${baseUrl}/product/${prod.slug}`, lastModified: new Date() })),
    ...blogPosts.map((post) => ({ url: `${baseUrl}/blog/${post.slug}`, lastModified: new Date() })),
  ];
}
