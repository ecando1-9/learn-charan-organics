"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin, ensureLmsProfile } from "@/lib/supabase/profile";
import { deleteFromCloudinary } from "@/lib/cloudinary";
import type { StudentReview, ReviewImage } from "@/lib/types";

export type { StudentReview, ReviewImage };

export type ReviewStats = {
  count: number;
  avg: number | null;
  photoCount: number;
  distribution: Array<{ stars: number; count: number; pct: number }>;
};

export type ReviewFilterMode = "all" | "photos" | "5" | "4" | "3";
export type ReviewSortBy = "newest" | "highest" | "photos";

export type PaginatedReviewsQuery = {
  offset?: number;
  limit?: number;
  filterMode?: ReviewFilterMode;
  courseTitle?: string;
  searchQuery?: string;
  sortBy?: ReviewSortBy;
};

export type PaginatedReviewsResult = {
  items: StudentReview[];
  total: number;
  hasMore: boolean;
};

async function verifyAdmin() {
  const supabase = await createClient();
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) throw new Error("Unauthorized");

  const isAdmin =
    (await checkUserIsAdmin(user.id, user.email)) ||
    user.user_metadata?.role === "admin";

  if (!isAdmin) {
    throw new Error("Admin privileges required");
  }

  return { supabase: createAdminClient(), user };
}

function mapRowToReview(row: any): StudentReview {
  let images: ReviewImage[] = [];
  if (Array.isArray(row.images)) {
    images = row.images.filter((img: any) => img && typeof img.url === "string");
  }

  return {
    id: row.id,
    user_id: row.user_id || null,
    name: row.name || "Anonymous Maker",
    role: row.role || "Student Maker",
    quote: row.quote || "",
    avatar: row.avatar || (row.name ? row.name.substring(0, 2).toUpperCase() : "ST"),
    rating: typeof row.rating === "number" ? row.rating : 5,
    images,
    published: row.published !== undefined ? Boolean(row.published) : true,
    created_at: row.created_at,
  };
}

function sanitizeSearchTerm(raw?: string): string {
  if (!raw) return "";
  // Strip PostgREST .or() delimiters and wildcards so user queries never break filters
  return raw
    .trim()
    .slice(0, 80)
    .replace(/[,()%*\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function emptyStats(): ReviewStats {
  return {
    count: 0,
    avg: null,
    photoCount: 0,
    distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0, pct: 0 })),
  };
}

/**
 * Computes exact published review stats across any table size (10s to 100,000s+)
 * using lightweight HEAD count queries instead of loading every row into memory.
 */
export async function getReviewStats(): Promise<ReviewStats> {
  try {
    const supabase = await createClient();

    const [totalRes, r5Res, r4Res, r3Res, r2Res, r1Res, photoRes] = await Promise.all([
      supabase
        .from("lms_student_reviews")
        .select("id", { count: "exact", head: true })
        .eq("published", true),
      supabase
        .from("lms_student_reviews")
        .select("id", { count: "exact", head: true })
        .eq("published", true)
        .eq("rating", 5),
      supabase
        .from("lms_student_reviews")
        .select("id", { count: "exact", head: true })
        .eq("published", true)
        .eq("rating", 4),
      supabase
        .from("lms_student_reviews")
        .select("id", { count: "exact", head: true })
        .eq("published", true)
        .eq("rating", 3),
      supabase
        .from("lms_student_reviews")
        .select("id", { count: "exact", head: true })
        .eq("published", true)
        .eq("rating", 2),
      supabase
        .from("lms_student_reviews")
        .select("id", { count: "exact", head: true })
        .eq("published", true)
        .eq("rating", 1),
      supabase
        .from("lms_student_reviews")
        .select("id", { count: "exact", head: true })
        .eq("published", true)
        .not("images", "is", null)
        .neq("images", "[]"),
    ]);

    const total = totalRes.count ?? 0;
    if (totalRes.error || total === 0) {
      return emptyStats();
    }

    const starCounts: Record<number, number> = {
      5: r5Res.count ?? 0,
      4: r4Res.count ?? 0,
      3: r3Res.count ?? 0,
      2: r2Res.count ?? 0,
      1: r1Res.count ?? 0,
    };

    const weightedSum =
      starCounts[5] * 5 +
      starCounts[4] * 4 +
      starCounts[3] * 3 +
      starCounts[2] * 2 +
      starCounts[1] * 1;
    const countedSum =
      starCounts[5] + starCounts[4] + starCounts[3] + starCounts[2] + starCounts[1];

    const avg = countedSum > 0 ? Number((weightedSum / countedSum).toFixed(1)) : 5.0;

    return {
      count: total,
      avg,
      photoCount: photoRes.error ? 0 : photoRes.count ?? 0,
      distribution: [5, 4, 3, 2, 1].map((stars) => ({
        stars,
        count: starCounts[stars],
        pct: total > 0 ? Math.round((starCounts[stars] / total) * 100) : 0,
      })),
    };
  } catch (err) {
    console.warn("[getReviewStats] Warning:", err);
    return emptyStats();
  }
}

/**
 * Server-backed paginated loader that scales cleanly to 1,000+ / 100,000+ reviews.
 * Supports rating, photo-only, course, search, and sort filters directly in Supabase.
 */
export async function getPaginatedReviewsAction({
  offset = 0,
  limit = 12,
  filterMode = "all",
  courseTitle,
  searchQuery,
  sortBy = "newest",
}: PaginatedReviewsQuery = {}): Promise<PaginatedReviewsResult> {
  try {
    const supabase = await createClient();
    const safeOffset = Math.max(0, Math.floor(offset) || 0);
    const safeLimit = Math.max(1, Math.min(60, Math.floor(limit) || 12));

    let query = supabase
      .from("lms_student_reviews")
      .select("*", { count: "exact" })
      .eq("published", true);

    if (filterMode === "photos") {
      query = query.not("images", "is", null).neq("images", "[]");
    } else if (filterMode === "5") {
      query = query.eq("rating", 5);
    } else if (filterMode === "4") {
      query = query.eq("rating", 4);
    } else if (filterMode === "3") {
      query = query.eq("rating", 3);
    }

    const cleanCourse = sanitizeSearchTerm(courseTitle);
    if (cleanCourse) {
      query = query.or(`role.ilike.%${cleanCourse}%,quote.ilike.%${cleanCourse}%`);
    }

    const cleanSearch = sanitizeSearchTerm(searchQuery);
    if (cleanSearch) {
      query = query.or(
        `name.ilike.%${cleanSearch}%,quote.ilike.%${cleanSearch}%,role.ilike.%${cleanSearch}%`
      );
    }

    if (sortBy === "highest") {
      query = query
        .order("rating", { ascending: false })
        .order("created_at", { ascending: false });
    } else if (sortBy === "photos") {
      query = query
        .not("images", "is", null)
        .neq("images", "[]")
        .order("created_at", { ascending: false });
    } else {
      query = query.order("created_at", { ascending: false });
    }

    const { data, count, error } = await query.range(
      safeOffset,
      safeOffset + safeLimit - 1
    );

    if (error || !data) {
      return { items: [], total: 0, hasMore: false };
    }

    const items = data.map(mapRowToReview);
    const total = count ?? safeOffset + items.length;
    return {
      items,
      total,
      hasMore: safeOffset + items.length < total,
    };
  } catch (err) {
    console.warn("[getPaginatedReviewsAction] Warning:", err);
    return { items: [], total: 0, hasMore: false };
  }
}

export async function getPublishedReviewById(id?: string): Promise<StudentReview | null> {
  if (!id || !id.trim()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("lms_student_reviews")
      .select("*")
      .eq("id", id.trim())
      .eq("published", true)
      .maybeSingle();

    if (error || !data) return null;
    return mapRowToReview(data);
  } catch {
    return null;
  }
}

export async function getTestimonialReviews(
  courseFilter?: string,
  limit = 200
): Promise<StudentReview[]> {
  try {
    const supabase = await createClient();
    const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit) || 200));
    const { data, error } = await supabase
      .from("lms_student_reviews")
      .select("*")
      .eq("published", true)
      .order("created_at", { ascending: false })
      .limit(safeLimit);

    if (error || !data || data.length === 0) {
      return [];
    }

    const reviews = data.map(mapRowToReview);

    if (courseFilter && courseFilter.trim()) {
      const q = courseFilter.toLowerCase().trim();
      return reviews.filter(
        (r) => r.role?.toLowerCase().includes(q) || r.quote?.toLowerCase().includes(q)
      );
    }

    return reviews;
  } catch (err) {
    console.warn("[getTestimonialReviews] Warning:", err);
    return [];
  }
}

export async function getAllReviewsForAdmin(): Promise<StudentReview[]> {
  try {
    const { supabase } = await verifyAdmin();
    const { data, error } = await supabase
      .from("lms_student_reviews")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(2000);

    if (error || !data) return [];
    return data.map(mapRowToReview);
  } catch (err) {
    console.error("[getAllReviewsForAdmin] Error:", err);
    return [];
  }
}

export async function submitTestimonialReview(
  name: string,
  role: string,
  quote: string,
  rating = 5,
  courseTitle?: string,
  courseSlug?: string,
  images: ReviewImage[] = []
) {
  try {
    const cleanName = name.trim().slice(0, 80);
    const cleanRole = role.trim().slice(0, 120);
    const cleanQuote = quote.trim().slice(0, 1200);

    if (!cleanName) {
      return { error: "Please enter your name." };
    }
    if (cleanQuote.length < 5) {
      return { error: "Please write a short review (at least 5 characters)." };
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let validUserId: string | null = null;

    if (user?.id) {
      try {
        await ensureLmsProfile(user);
        const admin = createAdminClient();
        const { data: existingProfile } = await admin
          .from("lms_profiles")
          .select("id")
          .eq("id", user.id)
          .maybeSingle();

        validUserId = existingProfile ? user.id : null;
      } catch (profileCatch) {
        console.warn("[submitTestimonialReview] Profile exception:", profileCatch);
        validUserId = null;
      }
    }

    // Duplicate check: prevent accidental double-click / resubmissions with same quote in last 10 minutes
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: existingDup } = await supabase
      .from("lms_student_reviews")
      .select("id")
      .eq("name", cleanName)
      .eq("quote", cleanQuote)
      .gte("created_at", tenMinutesAgo)
      .limit(1);

    if (existingDup && existingDup.length > 0) {
      return {
        success: true,
        message: "Your review was already received! Thank you.",
        duplicate: true,
      };
    }

    const initials = cleanName
      .split(" ")
      .map((n) => n[0])
      .filter(Boolean)
      .join("")
      .substring(0, 2)
      .toUpperCase();

    const formattedRole =
      courseTitle && courseTitle.trim()
        ? `${cleanRole || "Student"} • ${courseTitle.trim().slice(0, 100)}`
        : cleanRole || "Student Maker";

    // Clean and validate images (strictly https URLs)
    const sanitizedImages = (images || [])
      .filter((img) => img && typeof img.url === "string" && img.url.startsWith("https://"))
      .slice(0, 5);

    const payload: any = {
      user_id: validUserId,
      name: cleanName,
      role: formattedRole,
      quote: cleanQuote,
      rating: Math.max(1, Math.min(5, Number(rating) || 5)),
      avatar: initials || "ST",
      published: true,
      images: sanitizedImages,
      created_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("lms_student_reviews")
      .insert([payload])
      .select()
      .single();

    if (error) {
      console.error("[submitTestimonialReview] Insert error:", error);
      return { error: error.message || "Failed to submit review" };
    }

    revalidatePath("/");
    revalidatePath("/reviews");
    revalidatePath("/testimonials");
    revalidatePath("/admin/reviews");
    if (courseSlug) {
      revalidatePath(`/courses/${courseSlug}`);
    }

    return { success: true, review: mapRowToReview(data) };
  } catch (err: any) {
    console.error("[submitTestimonialReview] Catch error:", err);
    return { error: err?.message || "Failed to submit review" };
  }
}

export async function toggleReviewPublishedAction(id: string, published: boolean) {
  try {
    const { supabase } = await verifyAdmin();

    const { error } = await supabase
      .from("lms_student_reviews")
      .update({ published })
      .eq("id", id);

    if (error) return { success: false, error: error.message };

    revalidatePath("/");
    revalidatePath("/reviews");
    revalidatePath("/testimonials");
    revalidatePath("/admin/reviews");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to toggle review" };
  }
}

export async function deleteReviewAction(id: string, images?: ReviewImage[]) {
  try {
    const { supabase } = await verifyAdmin();

    if (Array.isArray(images)) {
      for (const img of images) {
        if (img?.publicId) {
          try {
            await deleteFromCloudinary(img.publicId);
          } catch (err) {
            console.warn("[deleteReviewAction] Cloudinary cleanup warning:", err);
          }
        }
      }
    }

    const { error } = await supabase
      .from("lms_student_reviews")
      .delete()
      .eq("id", id);

    if (error) return { success: false, error: error.message };

    revalidatePath("/");
    revalidatePath("/reviews");
    revalidatePath("/testimonials");
    revalidatePath("/admin/reviews");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to delete review" };
  }
}
