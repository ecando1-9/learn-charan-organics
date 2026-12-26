import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseDurationVariants } from "@/lib/course-variants";
import { CourseCheckout, type CheckoutCourse } from "@/components/course/course-checkout";

export const metadata: Metadata = {
  title: "Enroll in Courses | Charan Organics Academy",
  description:
    "Enroll in certified organic cosmetic formulation masterclasses. Secure instant online payment via Cashfree Payment Gateway with automatic course unlock.",
};

export const dynamic = "force-dynamic";

export default async function EnrollPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; plan?: string }>;
}) {
  const { course, plan } = await searchParams;
  const supabase = await createClient();

  // 1. Check user auth status on the server
  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data?.user ?? null;
  } catch (err) {
    console.warn("[EnrollPage] Could not fetch user session:", err);
  }

  // If not logged in, ask for login first
  if (!user) {
    const enrollTarget = `/enroll${course ? `?course=${encodeURIComponent(course)}${plan ? `&plan=${encodeURIComponent(plan)}` : ""}` : ""}`;
    redirect(`/login?redirectTo=${encodeURIComponent(enrollTarget)}`);
  }

  const admin = createAdminClient();

  // 2. Fetch courses on the server (select "*" avoids 42703 if optional columns vary)
  let rawCourses: any[] = [];
  try {
    const { data, error } = await admin
      .from("lms_courses")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) console.warn("[EnrollPage] Course fetch error:", error.message);
    rawCourses = data ?? [];
  } catch (err) {
    console.warn("[EnrollPage] Could not fetch courses:", err);
  }

  const allCourses = (rawCourses ?? []).map((c: any) => {
    const basePrice = Number(c.price_inr) || 0;
    const variants = parseDurationVariants(
      c.duration_variants,
      basePrice,
      c.price_1year_inr
    );
    return {
      id: c.id,
      title: c.title,
      slug: c.slug,
      description: c.description,
      thumbnail_url: c.thumbnail_url,
      youtube_url: c.youtube_url,
      price_inr: basePrice,
      duration_variants: c.duration_variants,
      is_free: Boolean(c.is_free),
      level: c.level,
      duration_minutes: c.duration_minutes,
      published: c.published,
      isUpcoming: c.availability_status === "upcoming",
      launchDate: c.launch_date || null,
      variants,
    };
  });

  // Fail-safe: if specific course slug was passed but wasn't in bulk query, fetch directly
  if (course && !allCourses.some((c) => c.slug === course)) {
    const { data: directCourse } = await admin
      .from("lms_courses")
      .select("*")
      .eq("slug", course)
      .maybeSingle();

    if (directCourse) {
      const basePrice = Number(directCourse.price_inr) || 0;
      allCourses.push({
        id: directCourse.id,
        title: directCourse.title,
        slug: directCourse.slug,
        description: directCourse.description,
        thumbnail_url: directCourse.thumbnail_url,
        youtube_url: directCourse.youtube_url,
        price_inr: basePrice,
        duration_variants: directCourse.duration_variants,
        is_free: Boolean(directCourse.is_free),
        level: directCourse.level,
        duration_minutes: directCourse.duration_minutes,
        published: directCourse.published,
        isUpcoming: directCourse.availability_status === "upcoming",
        launchDate: directCourse.launch_date || null,
        variants: parseDurationVariants(
          directCourse.duration_variants,
          basePrice,
          directCourse.price_1year_inr
        ),
      });
    }
  }

  // If a specific course was requested, check if free or already actively enrolled
  if (course) {
    const matched = allCourses.find((c) => c.slug === course);
    if (matched) {
      if (matched.is_free || matched.price_inr === 0) {
        redirect(`/learn/${matched.slug}/main-video`);
      }

      const { data: alreadyEnrolled } = await admin
        .from("lms_enrollments")
        .select("id")
        .eq("user_id", user.id)
        .eq("course_id", matched.id)
        .eq("status", "active")
        .maybeSingle();

      if (alreadyEnrolled) {
        redirect(
          matched.isUpcoming
            ? `/courses/${matched.slug}`
            : `/learn/${matched.slug}/main-video`
        );
      }
    }
  }

  // Filter to paid courses for enrollment
  const paidCourses: CheckoutCourse[] = allCourses
    .filter((c) => {
      if (course && c.slug === course) return true;
      return c.published !== false && !c.is_free && c.price_inr > 0;
    })
    .map((c) => ({
      id: c.id,
      title: c.title,
      slug: c.slug,
      description: c.description,
      thumbnail_url: c.thumbnail_url,
      youtube_url: c.youtube_url,
      price_inr: c.price_inr,
      duration_variants: c.duration_variants,
      is_free: c.is_free,
      level: c.level,
      duration_minutes: c.duration_minutes,
      isUpcoming: c.isUpcoming,
      launchDate: c.launchDate,
      variants: c.variants,
    }));

  const userFullName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    "";
  const userPhone =
    user.user_metadata?.phone ||
    user.phone ||
    "";

  return (
    <CourseCheckout
      initialCourses={paidCourses}
      initialPreselectSlug={course}
      initialPlanId={plan}
      userEmail={user?.email || null}
      userFullName={userFullName}
      userPhone={userPhone}
      isAuthenticated={Boolean(user)}
    />
  );
}
