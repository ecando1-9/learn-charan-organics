"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUserNotification } from "@/app/actions/notifications";
import {
  getEffectiveEnrollmentExpiry,
  isEnrollmentExpired,
  resolveEnrollmentsWithRequestFallback,
} from "@/lib/enrollment-expiry";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UserCourseProgress = {
  courseId: string;
  courseTitle: string;
  courseSlug: string;
  thumbnailUrl: string | null;
  totalLessons: number;
  completedLessons: number;
  completionPercentage: number;
  eligibleForCertificate: boolean;
  enrolledAt: string;
  expiresAt?: string | null;
  isExpired?: boolean;
  isPremium?: boolean;
  isFree?: boolean;
};

export async function toggleLessonCompletion(
  courseIdOrSlug: string,
  lessonIdOrSlug: string,
  completed: boolean
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Not authenticated" };

    const admin = createAdminClient();

    // 1. Resolve Course UUID
    let resolvedCourseId = courseIdOrSlug;
    let courseTitle = "Course";
    let isFreeCourse = false;

    if (!UUID_REGEX.test(courseIdOrSlug)) {
      const { data: courseRow } = await admin
        .from("lms_courses")
        .select("id, title, is_free")
        .eq("slug", courseIdOrSlug)
        .maybeSingle();

      if (courseRow) {
        resolvedCourseId = courseRow.id;
        courseTitle = courseRow.title;
        isFreeCourse = Boolean(courseRow.is_free);
      }
    } else {
      const { data: courseRow } = await admin
        .from("lms_courses")
        .select("id, title, is_free")
        .eq("id", courseIdOrSlug)
        .maybeSingle();
      if (courseRow) {
        courseTitle = courseRow.title;
        isFreeCourse = Boolean(courseRow.is_free);
      }
    }

    // 2. Resolve Lesson UUID
    let resolvedLessonId = lessonIdOrSlug;

    if (!UUID_REGEX.test(lessonIdOrSlug)) {
      // Find module belonging to this course
      const { data: modules } = await admin
        .from("lms_modules")
        .select("id")
        .eq("course_id", resolvedCourseId);

      const moduleIds = (modules ?? []).map((m: any) => m.id);

      if (moduleIds.length > 0) {
        const { data: lessonRow } = await admin
          .from("lms_lessons")
          .select("id")
          .in("module_id", moduleIds)
          .eq("slug", lessonIdOrSlug)
          .maybeSingle();

        if (lessonRow) {
          resolvedLessonId = lessonRow.id;
        }
      }

      // If still not a UUID (e.g. no lesson row exists yet in db), auto-create module & lesson
      if (!UUID_REGEX.test(resolvedLessonId)) {
        let moduleId = moduleIds[0];
        if (!moduleId) {
          const { data: newMod } = await admin
            .from("lms_modules")
            .insert({ course_id: resolvedCourseId, title: "Course Lessons", sort_order: 1 })
            .select("id")
            .single();
          moduleId = newMod?.id;
        }

        if (moduleId) {
          const { data: newLesson } = await admin
            .from("lms_lessons")
            .insert({
              module_id: moduleId,
              title: courseTitle,
              slug: lessonIdOrSlug || "main-video",
              sort_order: 1,
              published: true,
            })
            .select("id")
            .single();

          if (newLesson?.id) {
            resolvedLessonId = newLesson.id;
          }
        }
      }
    }

    if (!UUID_REGEX.test(resolvedLessonId)) {
      return { error: "Unable to resolve valid lesson identifier." };
    }

    // 3. Upsert or Delete in lms_progress
    if (completed) {
      const { error } = await admin.from("lms_progress").upsert(
        {
          user_id: user.id,
          course_id: resolvedCourseId,
          lesson_id: resolvedLessonId,
          video_watched_percent: 100,
          completed: true,
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,lesson_id" }
      );

      if (error) {
        console.error("[toggleLessonCompletion] Upsert error:", error.message);
        return { error: error.message };
      }
    } else {
      const { error } = await admin
        .from("lms_progress")
        .delete()
        .eq("user_id", user.id)
        .eq("lesson_id", resolvedLessonId);

      if (error) return { error: error.message };
    }

    // 4. Calculate total course progress
    const { data: mods } = await admin
      .from("lms_modules")
      .select("id")
      .eq("course_id", resolvedCourseId);

    const modIds = (mods || []).map((m: any) => m.id);

    const { data: allCourseLessons } = modIds.length > 0
      ? await admin.from("lms_lessons").select("id").in("module_id", modIds)
      : { data: [] };

    const totalLessons = allCourseLessons && allCourseLessons.length > 0 ? allCourseLessons.length : 1;

    const { count: completedCount } = await admin
      .from("lms_progress")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("course_id", resolvedCourseId)
      .eq("completed", true);

    const pct = Math.min(100, Math.round(((completedCount || 0) / totalLessons) * 100));
    const eligibleForCertificate = !isFreeCourse && pct >= 70;

    // 5. Notify user if eligible for certificate on this completion
    if (completed && eligibleForCertificate) {
      try {
        await createUserNotification(
          user.id,
          "Certificate Unlocked! 🎓",
          `Congratulations! You have completed formulation lessons for "${courseTitle}". Your verified certificate is ready in your portal.`,
          "/dashboard/certificates"
        );
      } catch (notifErr) {
        console.warn("[toggleLessonCompletion] notification warning:", notifErr);
      }
    }

    revalidatePath("/dashboard/certificates");
    revalidatePath("/dashboard");
    revalidatePath(`/learn/${courseIdOrSlug}`);
    revalidatePath("/");

    return {
      success: true,
      completed,
      completionPercentage: pct,
      eligibleForCertificate,
      courseTitle,
    };
  } catch (err: any) {
    return { error: err.message || "Failed to update progress" };
  }
}

export async function getUserEnrolledCoursesWithProgress(): Promise<{
  data: UserCourseProgress[];
  userName: string;
  userEmail: string;
  error?: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { data: [], userName: "", userEmail: "", error: "Not authenticated" };
    }

    const userName =
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      user.email?.split("@")[0] ||
      "Student";
    const userEmail = user.email || "";

    // 1. Fetch active and expired enrollments so expired users see expiry notice & re-enroll CTA
    const admin = createAdminClient();
    const { data: rawEnrollments } = await admin
      .from("lms_enrollments")
      .select("*")
      .eq("user_id", user.id)
      .in("status", ["active", "expired"]);

    const enrollments = await resolveEnrollmentsWithRequestFallback(
      admin,
      user.id,
      rawEnrollments ?? []
    );

    if (!enrollments || enrollments.length === 0) {
      return { data: [], userName, userEmail };
    }

    const courseIds = enrollments.map((e) => e.course_id);

    // 2. Fetch course info (only published paid courses)
    const { data: courses } = await supabase
      .from("lms_courses")
      .select("id, title, slug, thumbnail_url, youtube_url, published, is_free, price_inr")
      .in("id", courseIds);

    if (!courses || courses.length === 0) {
      return { data: [], userName, userEmail };
    }

    // Filter out hidden / unpublished courses and free YouTube classes
    const publishedCourses = courses.filter(
      (c: any) => c.published !== false && c.is_free !== true && Number(c.price_inr ?? 0) > 0
    );

    if (publishedCourses.length === 0) {
      return { data: [], userName, userEmail };
    }

    const publishedCourseIds = publishedCourses.map((c) => c.id);

    // 3. Fetch modules and lessons
    const { data: modules } = await supabase
      .from("lms_modules")
      .select("id, course_id")
      .in("course_id", publishedCourseIds);

    const moduleIds = (modules ?? []).map((m) => m.id);

    const { data: lessons } =
      moduleIds.length > 0
        ? await supabase.from("lms_lessons").select("id, module_id").in("module_id", moduleIds)
        : { data: [] };

    // Group lessons count by courseId
    const lessonsByCourse = new Map<string, string[]>();
    (modules ?? []).forEach((mod) => {
      const modLessons = (lessons ?? []).filter((l) => l.module_id === mod.id).map((l) => l.id);
      const existing = lessonsByCourse.get(mod.course_id) ?? [];
      lessonsByCourse.set(mod.course_id, [...existing, ...modLessons]);
    });

    // 4. Fetch user's completed lessons in lms_progress
    const { data: progressRows } = await supabase
      .from("lms_progress")
      .select("course_id, lesson_id, completed")
      .eq("user_id", user.id)
      .eq("completed", true);

    const completedByCourse = new Map<string, Set<string>>();
    (progressRows ?? []).forEach((row) => {
      if (row.course_id && row.lesson_id) {
        const set = completedByCourse.get(row.course_id) ?? new Set();
        set.add(row.lesson_id);
        completedByCourse.set(row.course_id, set);
      }
    });

    const result: UserCourseProgress[] = publishedCourses.map((c) => {
      const enrollment = enrollments.find((e) => e.course_id === c.id);
      const courseLessonIds = lessonsByCourse.get(c.id) ?? [];
      const totalLessons = courseLessonIds.length > 0 ? courseLessonIds.length : 1;
      const completedSet = completedByCourse.get(c.id) ?? new Set();
      const completedCount = completedSet.size;

      let pct = Math.round((completedCount / totalLessons) * 100);
      if (pct > 100) pct = 100;

      const thumb =
        c.thumbnail_url ||
        (c.youtube_url ? `https://img.youtube.com/vi/${extractYtId(c.youtube_url)}/hqdefault.jpg` : null);

      const expired = Boolean(
        enrollment &&
          (enrollment.status === "expired" ||
            (enrollment.status === "active" && isEnrollmentExpired(enrollment)))
      );
      const expiresAt = getEffectiveEnrollmentExpiry(enrollment);

      return {
        courseId: c.id,
        courseTitle: c.title,
        courseSlug: c.slug,
        thumbnailUrl: thumb,
        totalLessons,
        completedLessons: completedCount,
        completionPercentage: pct,
        eligibleForCertificate: !c.is_free && !expired && pct >= 70,
        enrolledAt: enrollment?.enrolled_at || new Date().toISOString(),
        expiresAt,
        isExpired: expired,
        isPremium: !c.is_free,
        isFree: Boolean(c.is_free),
      };
    });

    return { data: result, userName, userEmail };
  } catch (err: any) {
    return { data: [], userName: "", userEmail: "", error: err.message };
  }
}

function extractYtId(url: string) {
  return url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/)?.[1]
    ?? url.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1]
    ?? url;
}
