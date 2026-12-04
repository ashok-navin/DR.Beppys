import { NextRequest, NextResponse } from "next/server";
import { invalidateCatalog } from "@/lib/catalog-cache";
import {
  getBlogCategoriesFromDb,
  addBlogCategoryToDb,
  deleteBlogCategoryFromDb,
} from "@/lib/blog-store";
import { getAdminSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const categories = await getBlogCategoriesFromDb();
  return NextResponse.json({ success: true, categories });
}

export async function POST(req: NextRequest) {
  if (!getAdminSession(req)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json();
  if (!body.name || !String(body.name).trim()) {
    return NextResponse.json({ success: false, error: "Category name required" }, { status: 400 });
  }
  const category = await addBlogCategoryToDb(body.name);
  invalidateCatalog();
  return NextResponse.json({ success: true, category }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  if (!getAdminSession(req)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const id = new URL(req.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ success: false, error: "ID required" }, { status: 400 });
  }
  const deleted = await deleteBlogCategoryFromDb(id);
  invalidateCatalog();
  return NextResponse.json({ success: true, deleted });
}

