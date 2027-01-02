import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { uploadFileToR2 } from "@/lib/r2";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    // Strict allowlist to prevent stored XSS (blocks HTML, SVG, JS, EXE, etc.)
    const ALLOWED_MIME_TYPES = new Set([
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/avif",
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "application/zip",
    ]);
    const BLOCKED_EXTENSIONS = /\.(html?|svg|js|mjs|cjs|jsx|ts|tsx|php|exe|bat|cmd|sh|ps1|dll|vbs)$/i;
    const mimeType = (file.type || "").toLowerCase();

    if (!ALLOWED_MIME_TYPES.has(mimeType) || BLOCKED_EXTENSIONS.test(file.name)) {
      return NextResponse.json(
        { error: "File type not allowed. Supported: images, PDF, DOC/DOCX, TXT, ZIP." },
        { status: 400 }
      );
    }

    // Limit size to 15MB
    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json({ error: "File size exceeds 15MB limit." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Upload directly to Cloudflare R2 (images auto-optimized to WebP; PDFs/docs stored as-is)
    const r2Result = await uploadFileToR2(
      buffer,
      file.name,
      file.type || "application/octet-stream"
    );

    const savedBytes = Math.max(0, r2Result.originalSizeBytes - r2Result.sizeBytes);
    const savedPercent =
      r2Result.originalSizeBytes > 0
        ? Math.round((savedBytes / r2Result.originalSizeBytes) * 100)
        : 0;

    return NextResponse.json({
      url: r2Result.url,
      fileUrl: r2Result.url,
      fileName: file.name,
      fileType: file.type,
      fileSize: r2Result.sizeBytes,
      sizeBytes: r2Result.sizeBytes,
      originalSizeBytes: r2Result.originalSizeBytes,
      savedBytes,
      savedPercent,
    });
  } catch (err: any) {
    console.error("R2 upload error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to upload file to Cloudflare R2." },
      { status: 500 }
    );
  }
}
