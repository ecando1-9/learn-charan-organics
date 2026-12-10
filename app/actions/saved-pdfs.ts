"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import { isLaunchDateInFutureIST } from "@/lib/course-data";
import {
  isEnrollmentExpired,
  resolveEnrollmentWithRequestFallback,
} from "@/lib/enrollment-expiry";
import {
  getUserSavedPdfEntries,
  makeSavedPdfKey,
  toggleUserSavedPdf,
} from "@/lib/saved-pdfs";

export async function toggleSaveCoursePdfAction(params: {
  courseId?: string;
  courseSlug: string;
  courseTitle: string;
  pdfId: string;
  pdfTitle: string;
  forceSave?: boolean;
}): Promise<{ saved: boolean; error?: string }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { saved: false, error: "Please log in to save course PDFs." };
    }

    const admin = createAdminClient();
    const { data: course } = await admin
      .from("lms_courses")
      .select("*")
      .eq("slug", params.courseSlug)
      .maybeSingle();

    if (!course) {
      return { saved: false, error: "Course not found." };
    }

    const isAdmin = await checkUserIsAdmin(user.id, user.email);
    const isFree = Boolean(course.is_free) || Number(course.price_inr) === 0;
    const isUpcomingCourse =
      course.availability_status === "upcoming" || Boolean(course.is_upcoming);
    const isUpcomingLocked =
      isUpcomingCourse && isLaunchDateInFutureIST(course.launch_date) && !isAdmin;

    if (isUpcomingLocked) {
      return { saved: false, error: "This course has not launched yet." };
    }

    if (!isAdmin && !isFree) {
      const { data: rawEnrollment } = await admin
        .from("lms_enrollments")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", course.id)
        .maybeSingle();

      const enrollment = await resolveEnrollmentWithRequestFallback(admin, rawEnrollment);

      let hasApprovedRequest = false;
      if (!enrollment) {
        const { data: reqs } = await admin
          .from("lms_enrollment_requests")
          .select("id, status, course_ids, selected_all")
          .eq("user_id", user.id)
          .in("status", ["approved", "active"]);

        hasApprovedRequest = Boolean(
          (reqs ?? []).some(
            (r: any) =>
              r.selected_all ||
              (Array.isArray(r.course_ids) && r.course_ids.includes(course.id))
          )
        );
      }

      if (
        !hasApprovedRequest &&
        (!enrollment || enrollment.status !== "active" || isEnrollmentExpired(enrollment))
      ) {
        return { saved: false, error: "Active course enrollment is required to save this PDF." };
      }
    }

    const res = await toggleUserSavedPdf(
      user.id,
      {
        courseId: String(course.id || params.courseId || ""),
        courseSlug: String(course.slug),
        courseTitle: String(course.title || params.courseTitle),
        pdfId: params.pdfId,
        pdfTitle: params.pdfTitle,
      },
      params.forceSave
    );

    if (!res.error) {
      revalidatePath("/pdfs");
      revalidatePath(`/courses/${course.slug}`);
      revalidatePath(`/learn/${course.slug}/main-video`);
    }

    return res;
  } catch (err: any) {
    return { saved: false, error: err?.message || "Failed to update saved PDF." };
  }
}

export async function getUserSavedPdfKeysAction(courseSlug?: string): Promise<string[]> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return [];

    const entries = await getUserSavedPdfEntries(user.id);
    const filtered = courseSlug
      ? entries.filter((e) => e.courseSlug === courseSlug)
      : entries;

    return filtered.map((e) => makeSavedPdfKey(e.courseSlug, e.pdfId));
  } catch {
    return [];
  }
}
