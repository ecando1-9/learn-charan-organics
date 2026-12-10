"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin, ensureLmsProfile } from "@/lib/supabase/profile";
import { deleteFromCloudinary } from "@/lib/cloudinary";
import type { StudentReview, ReviewImage } from "@/lib/types";

export type { StudentReview, ReviewImage };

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

export async function getTestimonialReviews(courseFilter?: string): Promise<StudentReview[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("lms_student_reviews")
      .select("*")
      .eq("published", true)
      .order("created_at", { ascending: false })
      .limit(60);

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
      .order("created_at", { ascending: false });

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
    if (!name?.trim()) {
      return { error: "Please enter your name." };
    }
    if (!quote?.trim()) {
      return { error: "Please write your review feedback." };
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let validUserId: string | null = null;

    if (user?.id) {
      // Ensure the profile exists in lms_profiles without overwriting existing role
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
      .eq("name", name.trim())
      .eq("quote", quote.trim())
      .gte("created_at", tenMinutesAgo)
      .limit(1);

    if (existingDup && existingDup.length > 0) {
      return {
        success: true,
        message: "Your review was already received! Thank you.",
        duplicate: true,
      };
    }

    const initials = name
      .trim()
      .split(" ")
      .map((n) => n[0])
      .filter(Boolean)
      .join("")
      .substring(0, 2)
      .toUpperCase();

    const formattedRole =
      courseTitle && courseTitle.trim()
        ? `${role.trim() || "Student"} • ${courseTitle.trim()}`
        : role.trim() || "Student Maker";

    // Clean and validate images
    const sanitizedImages = (images || [])
      .filter((img) => img && typeof img.url === "string" && img.url.startsWith("http"))
      .slice(0, 5); // Limit max 5 images per review

    const payload: any = {
      user_id: validUserId,
      name: name.trim(),
      role: formattedRole,
      quote: quote.trim(),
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
    revalidatePath("/testimonials");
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

    // Clean up Cloudinary images if present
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
    revalidatePath("/testimonials");
    revalidatePath("/admin/reviews");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to delete review" };
  }
}
