"use server";

import { uploadImageToR2, deleteFromR2 } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

/**
 * Server action to securely upload promotional, banner, announcement or review images to Cloudflare R2.
 * Automatically optimizes images to WebP before uploading.
 */
export async function uploadImageAction(
  formData: FormData
): Promise<{
  success: boolean;
  url?: string;
  publicId?: string;
  sizeBytes?: number;
  originalSizeBytes?: number;
  savedBytes?: number;
  savedPercent?: number;
  error?: string;
}> {
  try {
    // Require authenticated user before allowing any R2 upload
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: "Authentication required to upload images." };
    }

    const file = formData.get("file") as File | null;
    const folder = (formData.get("folder") as string) || "promotions";

    if (!file || file.size === 0) {
      return { success: false, error: "No image file provided." };
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return {
        success: false,
        error: `Image size exceeds 5MB limit. Your file is ${(file.size / (1024 * 1024)).toFixed(1)}MB.`,
      };
    }

    if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
      return {
        success: false,
        error: "Invalid image format. Supported formats: JPG, PNG, WEBP, GIF, AVIF.",
      };
    }

    const sanitizedFolder = `charan_${folder.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await uploadImageToR2(buffer, sanitizedFolder, {
      mimeType: file.type,
      fileName: file.name,
    });

    const savedBytes = Math.max(0, result.originalSizeBytes - result.sizeBytes);
    const savedPercent =
      result.originalSizeBytes > 0
        ? Math.round((savedBytes / result.originalSizeBytes) * 100)
        : 0;

    return {
      success: true,
      url: result.url,
      publicId: result.publicId,
      sizeBytes: result.sizeBytes,
      originalSizeBytes: result.originalSizeBytes,
      savedBytes,
      savedPercent,
    };
  } catch (err: any) {
    console.error("[uploadImageAction] Upload failed:", err);
    return {
      success: false,
      error: err?.message || "Failed to upload image. Please try again.",
    };
  }
}

/**
 * Server action to remove replaced or deleted images from Cloudflare R2.
 */
export async function deleteImageAction(
  publicId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!publicId) return { success: true };

    // Prevent path traversal attacks
    if (publicId.includes("..") || publicId.includes("\\")) {
      return { success: false, error: "Invalid asset identifier." };
    }

    // Check that user is authenticated
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: "Authentication required to delete image." };
    }

    const res = await deleteFromR2(publicId);
    return { success: res.success, error: res.error };
  } catch (err: any) {
    console.error("[deleteImageAction] Delete error:", err);
    return { success: false, error: err?.message || "Failed to delete image asset." };
  }
}
