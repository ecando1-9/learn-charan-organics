"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin } from "@/lib/supabase/profile";

export type LessonCommentItem = {
  id: string;
  lesson_id: string;
  user_id: string;
  body: string;
  pinned: boolean;
  created_at: string;
  author_name: string;
  author_email: string;
  author_avatar?: string | null;
  author_role: "admin" | "student";
  is_author: boolean;
  can_delete: boolean;
};

/**
 * Fetches all comments for a given course lesson.
 */
export async function getLessonComments(courseSlug: string, lessonSlug: string): Promise<LessonCommentItem[]> {
  try {
    const admin = createAdminClient();
    const supabase = await createClient();
    const {
      data: { user: currentUser },
    } = await supabase.auth.getUser();

    const isCurrentUserAdmin = currentUser ? await checkUserIsAdmin(currentUser.id, currentUser.email) : false;

    // 1. Resolve lesson ID
    const { data: course } = await admin
      .from("lms_courses")
      .select("id")
      .eq("slug", courseSlug)
      .maybeSingle();

    if (!course) return [];

    const { data: modules } = await admin
      .from("lms_modules")
      .select("id")
      .eq("course_id", course.id);

    const moduleIds = (modules ?? []).map((m: any) => m.id);
    if (moduleIds.length === 0) return [];

    const { data: lesson } = await admin
      .from("lms_lessons")
      .select("id")
      .eq("slug", lessonSlug)
      .in("module_id", moduleIds)
      .maybeSingle();

    if (!lesson) return [];

    // 2. Fetch comments for this lesson
    const { data: rawComments, error } = await admin
      .from("lms_comments")
      .select("id, lesson_id, user_id, body, pinned, created_at")
      .eq("lesson_id", lesson.id)
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: true });

    if (error || !rawComments || rawComments.length === 0) {
      return [];
    }

    // 3. Fetch author profiles
    const userIds = Array.from(new Set(rawComments.map((c) => c.user_id)));
    const { data: profiles } = await admin
      .from("lms_profiles")
      .select("id, full_name, email, role, avatar_url")
      .in("id", userIds);

    const profileMap = new Map<string, any>((profiles ?? []).map((p: any) => [p.id, p]));

    return rawComments.map((c: any) => {
      const p = profileMap.get(c.user_id);
      const isAuthor = currentUser ? currentUser.id === c.user_id : false;
      const canDelete = isAuthor || isCurrentUserAdmin;
      const role = p?.role === "admin" ? "admin" : "student";

      let displayName = p?.full_name?.trim();
      if (!displayName) {
        if (p?.email && p.email.includes("@")) {
          const handle = p.email.split("@")[0];
          displayName = handle.charAt(0).toUpperCase() + handle.slice(1);
        } else {
          displayName = "Academy Student";
        }
      }

      return {
        id: c.id,
        lesson_id: c.lesson_id,
        user_id: c.user_id,
        body: c.body,
        pinned: Boolean(c.pinned),
        created_at: c.created_at || new Date().toISOString(),
        author_name: displayName,
        author_email: p?.email || "",
        author_avatar: p?.avatar_url || null,
        author_role: role,
        is_author: isAuthor,
        can_delete: canDelete,
      };
    });
  } catch (err) {
    console.warn("[getLessonComments] Error:", err);
    return [];
  }
}

/**
 * Posts a new comment to a course lesson.
 */
export async function postLessonComment({
  courseSlug,
  lessonSlug,
  body,
}: {
  courseSlug: string;
  lessonSlug: string;
  body: string;
}) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { error: "Please log in to post a question." };
    }

    const cleanBody = body.trim();
    if (!cleanBody) {
      return { error: "Comment text cannot be empty." };
    }

    if (cleanBody.length > 2000) {
      return { error: "Comment is too long (maximum 2,000 characters)." };
    }

    const admin = createAdminClient();

    // 1. Resolve lesson ID
    const { data: course } = await admin
      .from("lms_courses")
      .select("id")
      .eq("slug", courseSlug)
      .maybeSingle();

    if (!course) {
      return { error: "Course not found." };
    }

    const { data: modules } = await admin
      .from("lms_modules")
      .select("id")
      .eq("course_id", course.id);

    const moduleIds = (modules ?? []).map((m: any) => m.id);
    if (moduleIds.length === 0) {
      return { error: "Lesson not found." };
    }

    const { data: lesson } = await admin
      .from("lms_lessons")
      .select("id")
      .eq("slug", lessonSlug)
      .in("module_id", moduleIds)
      .maybeSingle();

    if (!lesson) {
      return { error: "Lesson not found." };
    }

    // 2. Insert comment into lms_comments
    const isAdmin = await checkUserIsAdmin(user.id, user.email);

    const { data: inserted, error: insertError } = await admin
      .from("lms_comments")
      .insert({
        lesson_id: lesson.id,
        user_id: user.id,
        body: cleanBody,
        pinned: isAdmin, // Auto-pin instructor/admin questions or announcements
        created_at: new Date().toISOString(),
      })
      .select("id, lesson_id, user_id, body, pinned, created_at")
      .single();

    if (insertError || !inserted) {
      return { error: insertError?.message || "Failed to post comment." };
    }

    revalidatePath(`/learn/${courseSlug}/${lessonSlug}`);

    return {
      success: true,
      comment: {
        id: inserted.id,
        lesson_id: inserted.lesson_id,
        user_id: inserted.user_id,
        body: inserted.body,
        pinned: inserted.pinned,
        created_at: inserted.created_at,
        author_name: user.user_metadata?.full_name || user.email?.split("@")[0] || "Student",
        author_email: user.email || "",
        author_avatar: user.user_metadata?.avatar_url || null,
        author_role: isAdmin ? "admin" : "student",
        is_author: true,
        can_delete: true,
      } as LessonCommentItem,
    };
  } catch (err: any) {
    console.error("[postLessonComment] Error:", err);
    return { error: err?.message || "An unexpected error occurred while posting comment." };
  }
}

/**
 * Deletes a comment. Only permitted by comment author or admin.
 */
export async function deleteLessonComment(commentId: string, courseSlug?: string, lessonSlug?: string) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { error: "Unauthorized: Please log in." };
    }

    const admin = createAdminClient();
    const isAdmin = await checkUserIsAdmin(user.id, user.email);

    // Check ownership
    const { data: existing } = await admin
      .from("lms_comments")
      .select("id, user_id")
      .eq("id", commentId)
      .maybeSingle();

    if (!existing) {
      return { error: "Comment not found." };
    }

    if (existing.user_id !== user.id && !isAdmin) {
      return { error: "Permission denied: You can only delete your own comments." };
    }

    const { error: deleteError } = await admin
      .from("lms_comments")
      .delete()
      .eq("id", commentId);

    if (deleteError) {
      return { error: deleteError.message };
    }

    if (courseSlug && lessonSlug) {
      revalidatePath(`/learn/${courseSlug}/${lessonSlug}`);
    }

    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to delete comment." };
  }
}
