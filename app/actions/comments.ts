"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import { createUserNotification } from "@/app/actions/notifications";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LessonCommentItem = {
  id: string;
  lesson_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  pinned: boolean;
  created_at: string;
  author_name: string;
  author_email: string;
  author_avatar?: string | null;
  author_role: "admin" | "student";
  is_author: boolean;
  can_delete: boolean;
  can_reply: boolean;
  replies?: LessonCommentItem[];
};

export type AdminCommentThread = {
  id: string;
  lesson_id: string;
  course_title: string;
  course_slug: string;
  lesson_title: string;
  lesson_slug: string;
  user_id: string;
  body: string;
  pinned: boolean;
  created_at: string;
  author_name: string;
  author_email: string;
  author_role: "admin" | "student";
  replies: {
    id: string;
    user_id: string;
    body: string;
    created_at: string;
    author_name: string;
    author_role: "admin" | "student";
  }[];
};

function resolveDisplayName(profile: any, fallback = "Academy Student"): string {
  const full = profile?.full_name?.trim();
  if (full) return full;
  if (profile?.email && typeof profile.email === "string" && profile.email.includes("@")) {
    const handle = profile.email.split("@")[0];
    return handle.charAt(0).toUpperCase() + handle.slice(1);
  }
  return fallback;
}

/**
 * Fetches all comments & nested admin replies for a given course lesson.
 */
export async function getLessonComments(
  courseSlug: string,
  lessonSlug: string
): Promise<LessonCommentItem[]> {
  try {
    const admin = createAdminClient();
    const supabase = await createClient();
    const {
      data: { user: currentUser },
    } = await supabase.auth.getUser();

    const isCurrentUserAdmin = currentUser
      ? await checkUserIsAdmin(currentUser.id, currentUser.email)
      : false;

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

    // 2. Fetch comments & replies for this lesson
    const { data: rawComments, error } = await admin
      .from("lms_comments")
      .select("id, lesson_id, user_id, parent_id, body, pinned, created_at")
      .eq("lesson_id", lesson.id)
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: true });

    if (error || !rawComments || rawComments.length === 0) {
      return [];
    }

    // 3. Fetch author profiles
    const userIds = Array.from(new Set(rawComments.map((c: any) => c.user_id).filter(Boolean)));
    const { data: profiles } = await admin
      .from("lms_profiles")
      .select("id, full_name, email, role, avatar_url")
      .in("id", userIds);

    const profileMap = new Map<string, any>((profiles ?? []).map((p: any) => [p.id, p]));

    const mapped: LessonCommentItem[] = rawComments.map((c: any) => {
      const p = profileMap.get(c.user_id);
      const isAuthor = currentUser ? currentUser.id === c.user_id : false;
      const canDelete = isAuthor || isCurrentUserAdmin;
      const role = p?.role === "admin" ? "admin" : "student";

      return {
        id: c.id,
        lesson_id: c.lesson_id,
        user_id: c.user_id,
        parent_id: c.parent_id ?? null,
        body: c.body,
        pinned: Boolean(c.pinned),
        created_at: c.created_at || new Date().toISOString(),
        author_name: resolveDisplayName(p),
        author_email: p?.email || "",
        author_avatar: p?.avatar_url || null,
        author_role: role,
        is_author: isAuthor,
        can_delete: canDelete,
        can_reply: isCurrentUserAdmin && !c.parent_id,
        replies: [],
      };
    });

    // Nest replies under their parent question
    const byId = new Map<string, LessonCommentItem>();
    mapped.forEach((item) => byId.set(item.id, item));

    const roots: LessonCommentItem[] = [];
    for (const item of mapped) {
      if (item.parent_id && byId.has(item.parent_id)) {
        const parent = byId.get(item.parent_id)!;
        parent.replies = parent.replies || [];
        parent.replies.push(item);
      } else {
        roots.push(item);
      }
    }

    return roots;
  } catch (err) {
    console.warn("[getLessonComments] Error:", err);
    return [];
  }
}

/**
 * Posts a new comment (or an admin reply when `parentId` is provided) to a course lesson.
 */
export async function postLessonComment({
  courseSlug,
  lessonSlug,
  body,
  parentId,
}: {
  courseSlug: string;
  lessonSlug: string;
  body: string;
  parentId?: string | null;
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
    const isAdmin = await checkUserIsAdmin(user.id, user.email);

    // 1. Resolve lesson ID
    const { data: course } = await admin
      .from("lms_courses")
      .select("id, title")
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
      .select("id, title")
      .eq("slug", lessonSlug)
      .in("module_id", moduleIds)
      .maybeSingle();

    if (!lesson) {
      return { error: "Lesson not found." };
    }

    // 2. If replying to a student question, strictly require Admin & validate same lesson
    let resolvedParentId: string | null = null;
    let parentAuthorId: string | null = null;

    if (parentId) {
      if (!isAdmin) {
        return { error: "Only instructors/admins can reply to questions." };
      }
      if (!UUID_REGEX.test(parentId)) {
        return { error: "Invalid question reference." };
      }
      const { data: parentRow } = await admin
        .from("lms_comments")
        .select("id, lesson_id, user_id, parent_id")
        .eq("id", parentId)
        .maybeSingle();

      if (!parentRow || parentRow.lesson_id !== lesson.id) {
        return { error: "Parent question not found for this lesson." };
      }
      resolvedParentId = parentRow.parent_id || parentRow.id;
      parentAuthorId = parentRow.user_id;
    }

    // 3. Insert comment or reply into lms_comments
    const { data: inserted, error: insertError } = await admin
      .from("lms_comments")
      .insert({
        lesson_id: lesson.id,
        user_id: user.id,
        parent_id: resolvedParentId,
        body: cleanBody,
        pinned: isAdmin && !resolvedParentId,
        created_at: new Date().toISOString(),
      })
      .select("id, lesson_id, user_id, parent_id, body, pinned, created_at")
      .single();

    if (insertError || !inserted) {
      return { error: insertError?.message || "Failed to post comment." };
    }

    // Best-effort in-app notification to the student when an admin replies
    if (resolvedParentId && parentAuthorId && parentAuthorId !== user.id) {
      createUserNotification(
        parentAuthorId,
        "Instructor Replied to Your Question",
        `An instructor replied on "${course.title}": ${cleanBody.slice(0, 120)}${
          cleanBody.length > 120 ? "..." : ""
        }`,
        `/learn/${courseSlug}/${lessonSlug}`
      ).catch(() => {});
    }

    revalidatePath(`/learn/${courseSlug}/${lessonSlug}`);
    revalidatePath("/admin/comments");

    return {
      success: true,
      comment: {
        id: inserted.id,
        lesson_id: inserted.lesson_id,
        user_id: inserted.user_id,
        parent_id: inserted.parent_id ?? null,
        body: inserted.body,
        pinned: Boolean(inserted.pinned),
        created_at: inserted.created_at,
        author_name: user.user_metadata?.full_name || user.email?.split("@")[0] || "Instructor",
        author_email: user.email || "",
        author_avatar: user.user_metadata?.avatar_url || null,
        author_role: isAdmin ? "admin" : "student",
        is_author: true,
        can_delete: true,
        can_reply: isAdmin && !inserted.parent_id,
        replies: [],
      } as LessonCommentItem,
    };
  } catch (err: any) {
    console.error("[postLessonComment] Error:", err);
    return { error: err?.message || "An unexpected error occurred while posting comment." };
  }
}

/**
 * Admin-only: fetches all real student questions & replies across ALL courses and lessons.
 */
export async function getAllAdminComments(): Promise<AdminCommentThread[]> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return [];
    const isAdmin = await checkUserIsAdmin(user.id, user.email);
    if (!isAdmin) return [];

    const admin = createAdminClient();

    const { data: rawComments, error } = await admin
      .from("lms_comments")
      .select("id, lesson_id, user_id, parent_id, body, pinned, created_at")
      .order("created_at", { ascending: false })
      .limit(300);

    if (error || !rawComments || rawComments.length === 0) return [];

    const lessonIds = Array.from(new Set(rawComments.map((c: any) => c.lesson_id).filter(Boolean)));
    const userIds = Array.from(new Set(rawComments.map((c: any) => c.user_id).filter(Boolean)));

    const [{ data: lessons }, { data: profiles }] = await Promise.all([
      admin
        .from("lms_lessons")
        .select("id, title, slug, module_id")
        .in("id", lessonIds),
      admin
        .from("lms_profiles")
        .select("id, full_name, email, role")
        .in("id", userIds),
    ]);

    const moduleIds = Array.from(
      new Set((lessons ?? []).map((l: any) => l.module_id).filter(Boolean))
    );
    const { data: modules } =
      moduleIds.length > 0
        ? await admin.from("lms_modules").select("id, course_id").in("id", moduleIds)
        : { data: [] as any[] };

    const courseIds = Array.from(
      new Set((modules ?? []).map((m: any) => m.course_id).filter(Boolean))
    );
    const { data: courses } =
      courseIds.length > 0
        ? await admin.from("lms_courses").select("id, title, slug").in("id", courseIds)
        : { data: [] as any[] };

    const lessonMap = new Map<string, any>((lessons ?? []).map((l: any) => [l.id, l]));
    const moduleMap = new Map<string, any>((modules ?? []).map((m: any) => [m.id, m]));
    const courseMap = new Map<string, any>((courses ?? []).map((c: any) => [c.id, c]));
    const profileMap = new Map<string, any>((profiles ?? []).map((p: any) => [p.id, p]));

    const repliesByParent = new Map<string, any[]>();
    const roots: any[] = [];

    for (const c of rawComments) {
      if (c.parent_id) {
        const list = repliesByParent.get(c.parent_id) ?? [];
        list.push(c);
        repliesByParent.set(c.parent_id, list);
      } else {
        roots.push(c);
      }
    }

    return roots.map((c: any) => {
      const lesson = lessonMap.get(c.lesson_id);
      const mod = lesson ? moduleMap.get(lesson.module_id) : null;
      const course = mod ? courseMap.get(mod.course_id) : null;
      const profile = profileMap.get(c.user_id);
      const rawReplies = (repliesByParent.get(c.id) ?? []).sort(
        (a: any, b: any) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      return {
        id: c.id,
        lesson_id: c.lesson_id,
        course_title: course?.title || "Unknown Course",
        course_slug: course?.slug || "",
        lesson_title: lesson?.title || "Course Video",
        lesson_slug: lesson?.slug || "main-video",
        user_id: c.user_id,
        body: c.body,
        pinned: Boolean(c.pinned),
        created_at: c.created_at,
        author_name: resolveDisplayName(profile),
        author_email: profile?.email || "",
        author_role: profile?.role === "admin" ? "admin" : "student",
        replies: rawReplies.map((r: any) => {
          const rp = profileMap.get(r.user_id);
          return {
            id: r.id,
            user_id: r.user_id,
            body: r.body,
            created_at: r.created_at,
            author_name: resolveDisplayName(rp, "Instructor"),
            author_role: rp?.role === "admin" ? "admin" : "student",
          };
        }),
      };
    });
  } catch (err) {
    console.warn("[getAllAdminComments] Error:", err);
    return [];
  }
}

/**
 * Admin-only: reply directly to any student question across any course from /admin/comments.
 */
export async function replyToCommentAsAdmin({
  parentCommentId,
  body,
}: {
  parentCommentId: string;
  body: string;
}) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Unauthorized: Please log in." };

    const isAdmin = await checkUserIsAdmin(user.id, user.email);
    if (!isAdmin) return { error: "Admin privileges required." };

    const cleanBody = body.trim();
    if (!cleanBody) return { error: "Reply cannot be empty." };
    if (cleanBody.length > 2000) return { error: "Reply is too long (maximum 2,000 characters)." };
    if (!UUID_REGEX.test(parentCommentId)) return { error: "Invalid question ID." };

    const admin = createAdminClient();
    const { data: parentRow } = await admin
      .from("lms_comments")
      .select("id, lesson_id, user_id, parent_id")
      .eq("id", parentCommentId)
      .maybeSingle();

    if (!parentRow) return { error: "Question not found." };

    const targetParentId = parentRow.parent_id || parentRow.id;
    const { data: inserted, error: insertErr } = await admin
      .from("lms_comments")
      .insert({
        lesson_id: parentRow.lesson_id,
        user_id: user.id,
        parent_id: targetParentId,
        body: cleanBody,
        pinned: false,
        created_at: new Date().toISOString(),
      })
      .select("id, user_id, body, created_at")
      .single();

    if (insertErr || !inserted) {
      return { error: insertErr?.message || "Failed to save reply." };
    }

    // Resolve course & lesson slug for revalidation & notification link
    let courseTitle = "your course";
    let link = "/dashboard/courses";
    try {
      const { data: lesson } = await admin
        .from("lms_lessons")
        .select("slug, module_id")
        .eq("id", parentRow.lesson_id)
        .maybeSingle();
      if (lesson?.module_id) {
        const { data: mod } = await admin
          .from("lms_modules")
          .select("course_id")
          .eq("id", lesson.module_id)
          .maybeSingle();
        if (mod?.course_id) {
          const { data: course } = await admin
            .from("lms_courses")
            .select("slug, title")
            .eq("id", mod.course_id)
            .maybeSingle();
          if (course?.slug) {
            courseTitle = course.title || courseTitle;
            link = `/learn/${course.slug}/${lesson.slug}`;
            revalidatePath(link);
          }
        }
      }
    } catch {
      // ignore path resolve error
    }

    if (parentRow.user_id && parentRow.user_id !== user.id) {
      createUserNotification(
        parentRow.user_id,
        "Instructor Replied to Your Question",
        `An instructor replied on "${courseTitle}": ${cleanBody.slice(0, 120)}${
          cleanBody.length > 120 ? "..." : ""
        }`,
        link
      ).catch(() => {});
    }

    revalidatePath("/admin/comments");

    return {
      success: true,
      reply: {
        id: inserted.id,
        user_id: inserted.user_id,
        body: inserted.body,
        created_at: inserted.created_at,
        author_name: user.user_metadata?.full_name || user.email?.split("@")[0] || "Instructor",
        author_role: "admin" as const,
      },
    };
  } catch (err: any) {
    return { error: err?.message || "Failed to post reply." };
  }
}

/**
 * Deletes a comment (or reply). Only permitted by author or admin.
 * Deleting a parent question cascades to its replies.
 */
export async function deleteLessonComment(
  commentId: string,
  courseSlug?: string,
  lessonSlug?: string
) {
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
    revalidatePath("/admin/comments");

    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to delete comment." };
  }
}
