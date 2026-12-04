import { NextRequest, NextResponse } from "next/server";
import { invalidateCatalog } from "@/lib/catalog-cache";
import {
  getBlogPostsFromDb,
  getBlogPostBySlugFromDb,
  addBlogPostToDb,
  updateBlogPostInDb,
  deleteBlogPostFromDb,
} from "@/lib/blog-store";
import { getAdminSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const isAdmin = !!getAdminSession(req);
    const { searchParams } = new URL(req.url);
    const slug = searchParams.get("slug");

    if (slug) {
      const post = await getBlogPostBySlugFromDb(slug);
      if (!post || (!isAdmin && post.status !== "published")) {
        return NextResponse.json({ success: false, error: "Blog post not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, post });
    }

    const status = isAdmin ? searchParams.get("status") || undefined : "published";
    const posts = await getBlogPostsFromDb(status);
    return NextResponse.json({ success: true, posts });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load blog posts";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!getAdminSession(req)) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    if (!body.title || !String(body.title).trim()) {
      return NextResponse.json({ success: false, error: "Post title is required" }, { status: 400 });
    }
    const post = await addBlogPostToDb(body);
    invalidateCatalog();
    return NextResponse.json({ success: true, post }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create post";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    if (!getAdminSession(req)) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ success: false, error: "Post ID is required" }, { status: 400 });
    }
    const post = await updateBlogPostInDb(body.id, body);
    if (!post) {
      return NextResponse.json({ success: false, error: "Blog post not found" }, { status: 404 });
    }
    invalidateCatalog();
    return NextResponse.json({ success: true, post });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update post";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!getAdminSession(req)) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "Post ID is required" }, { status: 400 });
    }
    const deleted = await deleteBlogPostFromDb(id);
    invalidateCatalog();
    return NextResponse.json({ success: true, deleted });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete post";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

