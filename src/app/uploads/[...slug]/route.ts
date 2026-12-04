import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { UPLOAD_MIME_TYPES, UPLOAD_SECURITY_HEADERS, resolveInside } from "@/lib/image-upload";

export const dynamic = "force-dynamic";

const notFound = () =>
  new NextResponse("File Not Found", { status: 404, headers: { ...UPLOAD_SECURITY_HEADERS, "Content-Type": "text/plain" } });

// GET /uploads/<path> -> serves uploaded raster images only (no SVG/HTML), with nosniff + a sandboxing CSP
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  try {
    const { slug } = await context.params;
    const uploadsDir = path.join(process.cwd(), "public", "uploads");

    // Containment check on the resolved path (no regex stripping)
    const filePath = resolveInside(uploadsDir, slug.join("/"));
    if (!filePath) return notFound();

    const contentType = UPLOAD_MIME_TYPES[path.extname(filePath).toLowerCase()];
    if (!contentType) return notFound();

    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return notFound();
    }
    if (!stat.isFile()) return notFound();

    const fileBuffer = fs.readFileSync(filePath);
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        ...UPLOAD_SECURITY_HEADERS,
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (err: unknown) {
    console.error("Error serving uploaded file:", err);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
