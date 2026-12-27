"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { checkUserIsAdmin } from "@/lib/supabase/profile";

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const isAdmin =
    (await checkUserIsAdmin(user.id, user.email)) ||
    user.user_metadata?.role === "admin";

  if (!isAdmin) return { error: "Not authorized" };
  return { admin: createAdminClient() };
}

export async function revalidateCourseCaches(slug?: string) {
  try {
    revalidateTag("courses");
    revalidatePath("/admin/courses");
    revalidatePath("/admin/upcoming-courses");
    revalidatePath("/courses");
    revalidatePath("/courses/[slug]", "page");
    if (slug) revalidatePath(`/courses/${slug}`);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidatePath("/dashboard/certificates");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to revalidate caches" };
  }
}

export async function toggleCourseVisibility(courseId: string, published: boolean) {
  try {
    const check = await requireAdmin();
    if ("error" in check) return { error: check.error };
    const { admin } = check;

    const { data: updated, error } = await admin
      .from("lms_courses")
      .update({ published, updated_at: new Date().toISOString() })
      .eq("id", courseId)
      .select("slug")
      .maybeSingle();

    if (error) return { error: error.message };

    await revalidateCourseCaches(updated?.slug);
    return { success: true };
  } catch (err: any) {
    return { error: err.message || "Failed to update course visibility" };
  }
}

export async function bulkUpdateCourseVisibility(courseIds: string[], published: boolean) {
  try {
    const check = await requireAdmin();
    if ("error" in check) return { error: check.error };
    const { admin } = check;

    if (courseIds.length === 0) return { success: true };

    const { error } = await admin
      .from("lms_courses")
      .update({ published, updated_at: new Date().toISOString() })
      .in("id", courseIds);

    if (error) return { error: error.message };

    revalidateTag("courses");
    revalidatePath("/admin/courses");
    revalidatePath("/courses");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidatePath("/dashboard/certificates");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    return { error: err.message || "Failed to bulk update courses" };
  }
}

export async function deleteCourse(courseId: string) {
  try {
    const check = await requireAdmin();
    if ("error" in check) return { error: check.error };
    const { admin } = check;

    const { error } = await admin
      .from("lms_courses")
      .delete()
      .eq("id", courseId);

    if (error) return { error: error.message };

    revalidateTag("courses");
    revalidatePath("/admin/courses");
    revalidatePath("/courses");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidatePath("/dashboard/certificates");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    return { error: err.message || "Failed to delete course" };
  }
}

export async function bulkDeleteCourses(courseIds: string[]) {
  try {
    const check = await requireAdmin();
    if ("error" in check) return { error: check.error };
    const { admin } = check;

    if (courseIds.length === 0) return { success: true };

    const { error } = await admin
      .from("lms_courses")
      .delete()
      .in("id", courseIds);

    if (error) return { error: error.message };

    revalidateTag("courses");
    revalidatePath("/admin/courses");
    revalidatePath("/courses");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidatePath("/dashboard/certificates");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    return { error: err.message || "Failed to bulk delete courses" };
  }
}

/**
 * Auto-shifts course display positions if the target order is already occupied by another course.
 * Shifts conflicting and subsequent courses by +1 to guarantee no collision.
 */
export async function shiftCourseOrderConflict(
  targetOrder: number,
  isFree: boolean = false,
  excludeCourseId?: string
) {
  try {
    if (!targetOrder || targetOrder < 1) return { success: true };
    const admin = createAdminClient();

    // Check conflicts strictly within the same course tier (Premium vs Free)
    // Free class orders never collide with or reorder premium courses
    let checkQuery = admin
      .from("lms_courses")
      .select("id, sort_order, is_free")
      .eq("sort_order", targetOrder);

    if (isFree) {
      checkQuery = checkQuery.eq("is_free", true);
    } else {
      checkQuery = checkQuery.or("is_free.is.null,is_free.eq.false");
    }

    if (excludeCourseId) {
      checkQuery = checkQuery.neq("id", excludeCourseId);
    }

    const { data: conflicts } = await checkQuery;
    if (!conflicts || conflicts.length === 0) {
      return { success: true };
    }

    // Shift courses within the same tier with sort_order >= targetOrder from highest to lowest
    let fetchQuery = admin
      .from("lms_courses")
      .select("id, sort_order, is_free")
      .gte("sort_order", targetOrder)
      .order("sort_order", { ascending: false });

    if (isFree) {
      fetchQuery = fetchQuery.eq("is_free", true);
    } else {
      fetchQuery = fetchQuery.or("is_free.is.null,is_free.eq.false");
    }

    if (excludeCourseId) {
      fetchQuery = fetchQuery.neq("id", excludeCourseId);
    }

    const { data: toShift } = await fetchQuery;
    if (toShift && toShift.length > 0) {
      for (const item of toShift) {
        await admin
          .from("lms_courses")
          .update({ sort_order: (item.sort_order ?? 0) + 1 })
          .eq("id", item.id);
      }
    }

    revalidateTag("courses");
    revalidatePath("/admin/courses");
    revalidatePath("/courses");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    console.warn("[shiftCourseOrderConflict] warning:", err);
    return { error: err?.message };
  }
}
