import { unstable_cache } from "next/cache";
import type { Course, CourseLevel, Lesson, Module } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { parsePdfResources } from "@/lib/course-pdfs";
import { getBunnyThumbnailUrl } from "@/lib/bunny";
import { parseDurationVariants } from "@/lib/course-variants";
import { isEnrollmentExpired, resolveEnrollmentsWithRequestFallback } from "@/lib/enrollment-expiry";

export type DbCourse = {
  id: string;
  category_id: string | null;
  title: string;
  slug: string;
  description: string;
  thumbnail_url: string | null;
  youtube_url: string | null;
  pdf_url: string | null;
  pdf_resources?: any;
  price_inr: number;
  price_1year_inr?: number | null;
  duration_variants?: any;
  is_free: boolean;
  level: "beginner" | "intermediate" | "advanced";
  language: string;
  duration_minutes: number;
  featured: boolean;
  published?: boolean;
  created_at?: string;
  availability_status?: "available" | "upcoming" | string | null;
  launch_date?: string | null;
  sort_order?: number;
};

type DbCategory = {
  id: string;
  name: string;
};

type DbModule = {
  id: string;
  title: string;
  sort_order: number;
};

type DbLesson = {
  id: string;
  module_id: string;
  title: string;
  slug: string;
  description: string | null;
  sort_order: number;
  is_preview: boolean;
};

function toLevel(level: DbCourse["level"]): CourseLevel {
  if (level === "advanced") return "Advanced";
  if (level === "intermediate") return "Intermediate";
  return "Beginner";
}

function youtubeIdFromUrl(url: string | null | undefined): string {
  if (!url) return "";
  return (
    url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/)?.[1] ??
    url.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1] ??
    url.match(/embed\/([a-zA-Z0-9_-]+)/)?.[1] ??
    url
  );
}

function defaultThumbnail(course: DbCourse & { bunny_video_id?: string | null }) {
  if (course.bunny_video_id) {
    const bunnyThumb = getBunnyThumbnailUrl(course.bunny_video_id);
    if (bunnyThumb) return bunnyThumb;
  }
  const videoId = youtubeIdFromUrl(course.youtube_url);
  if (videoId) return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  return "/globe.svg";
}

export { formatISTDate, isLaunchDateInFutureIST } from "@/lib/utils";

function buildCourse(course: DbCourse, categoryName: string, modules: Module[] = []): Course {
  const isFree = course.is_free === true || Number(course.price_inr ?? 0) === 0;
  const basePrice = isFree ? 0 : Number(course.price_inr);
  const variants = isFree ? [] : parseDurationVariants(course.duration_variants, basePrice, course.price_1year_inr);
  const pdfResources = parsePdfResources(course.pdf_resources, course.pdf_url, course.title);
  const primaryPdfUrl = pdfResources[0]?.url || course.pdf_url || undefined;
  const isUpcoming = course.availability_status === "upcoming";

  return {
    id: course.id,
    slug: course.slug,
    title: course.title,
    category: categoryName || course.title,
    instructor: "Charan Organics Academy",
    rating: 0,
    students: 0,
    duration: course.duration_minutes > 0 ? `${course.duration_minutes} min` : "Video lesson",
    level: toLevel(course.level),
    language: !course.language || course.language.trim().toLowerCase() === "english" ? "Telugu" : course.language,
    price: basePrice,
    isFree,
    price1Year: course.price_1year_inr ? Number(course.price_1year_inr) : undefined,
    durationVariants: variants,
    thumbnail: course.thumbnail_url || defaultThumbnail(course),
    youtubeUrl: course.youtube_url || undefined,
    pdfUrl: primaryPdfUrl,
    pdfResources: pdfResources.length > 0 ? pdfResources : undefined,
    description: course.description,
    outcomes: [
      `Understand the complete ${course.title.toLowerCase()} making process`,
      "Learn ingredient purpose, measurements and safety handling",
      "Follow a practical manufacturing workflow",
      "Prepare notes for future batch production",
    ],
    materials: [
      "Ingredients as explained in video",
      "Digital weighing scale",
      "Mixing tools",
      "Clean containers",
      "Notebook for formulation notes",
    ],
    modules,
    featured: course.featured,
    trending: false,
    createdAt: course.created_at || new Date().toISOString(),
    availabilityStatus: (course.availability_status as any) || "available",
    launchDate: course.launch_date || null,
    isUpcoming,
  };
}

export async function getUserEnrolledCourseIds(): Promise<string[]> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return [];

    const admin = createAdminClient();
    const { data } = await admin
      .from("lms_enrollments")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "active");

    const resolved = await resolveEnrollmentsWithRequestFallback(admin, user.id, data ?? []);

    const activeIds = resolved
      .filter((e: any) => !isEnrollmentExpired(e))
      .map((e: any) => e.course_id)
      .filter(Boolean);

    if (activeIds.length === 0) return [];

    // Never treat free YouTube classes as paid/enrolled courses
    const { data: paidCourses } = await admin
      .from("lms_courses")
      .select("id, is_free, price_inr")
      .in("id", activeIds);

    const paidIdSet = new Set(
      (paidCourses ?? [])
        .filter((c: any) => c.is_free !== true && Number(c.price_inr ?? 0) > 0)
        .map((c: any) => c.id)
    );

    return activeIds.filter((id: string) => paidIdSet.has(id));
  } catch {
    return [];
  }
}

import {
  getActiveCashfreeExpiryIso,
  isUnpaidCashfreePendingRequest,
} from "@/lib/enrollment-amounts";

export async function getUserPendingCourseData(): Promise<{
  pendingCourseIds: string[];
  pendingRequests: any[];
  allCoursesPending: boolean;
  activePaymentByCourseId: Record<string, string>;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        pendingCourseIds: [],
        pendingRequests: [],
        allCoursesPending: false,
        activePaymentByCourseId: {},
      };
    }

    const admin = createAdminClient();
    const [{ data: reqs }, { data: activeEnrollments }] = await Promise.all([
      admin
        .from("lms_enrollment_requests")
        .select("id, course_ids, course_title, selected_all, utr_number, amount_inr, requested_at, status, upi_id, payment_gateway, gateway_payment_id")
        .eq("user_id", user.id)
        .eq("status", "pending")
        .order("requested_at", { ascending: false }),
      admin
        .from("lms_enrollments")
        .select("*")
        .eq("user_id", user.id)
        .eq("status", "active"),
    ]);

    const activeSet = new Set(
      (activeEnrollments ?? [])
        .filter((e: any) => !isEnrollmentExpired(e))
        .map((e: any) => e.course_id)
    );
    const activePaymentByCourseId: Record<string, string> = {};

    (reqs ?? []).forEach((r: any) => {
      const expiresIso = getActiveCashfreeExpiryIso(r);
      if (!expiresIso) return;
      if (Array.isArray(r.course_ids)) {
        r.course_ids.forEach((id: string) => {
          if (id && !activeSet.has(id) && !activePaymentByCourseId[id]) {
            activePaymentByCourseId[id] = expiresIso;
          }
        });
      }
    });

    const filteredReqs = (reqs ?? []).filter((r: any) => !isUnpaidCashfreePendingRequest(r));

    if (filteredReqs.length === 0) {
      return {
        pendingCourseIds: [],
        pendingRequests: [],
        allCoursesPending: false,
        activePaymentByCourseId,
      };
    }

    const pendingIds = new Set<string>();
    let allPending = false;

    filteredReqs.forEach((r: any) => {
      if (r.selected_all) allPending = true;
      if (Array.isArray(r.course_ids)) {
        r.course_ids.forEach((id: string) => {
          if (!activeSet.has(id)) {
            pendingIds.add(id);
          }
        });
      }
    });

    return {
      pendingCourseIds: Array.from(pendingIds),
      pendingRequests: filteredReqs,
      allCoursesPending: allPending && activeSet.size === 0,
      activePaymentByCourseId,
    };
  } catch (err) {
    console.warn("[getUserPendingCourseData] Error:", err);
    return {
      pendingCourseIds: [],
      pendingRequests: [],
      allCoursesPending: false,
      activePaymentByCourseId: {},
    };
  }
}

function getPublicSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key";
  return createSupabaseClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function getCategoryMap(categoryIds: string[]) {
  if (categoryIds.length === 0) return new Map<string, string>();

  const supabase = getPublicSupabase();
  const { data } = await supabase
    .from("lms_course_categories")
    .select("id,name")
    .in("id", categoryIds);

  return new Map((data as DbCategory[] | null)?.map((category) => [category.id, category.name]) ?? []);
}

export const getPublishedCourses = unstable_cache(
  async () => {
    const supabase = getPublicSupabase();
    const { data, error } = await supabase
      .from("lms_courses")
      .select("*")
      .order("sort_order", { ascending: true });

    if (error || !data) return [];

    const dbCourses = (data as DbCourse[]).filter((c) => c.published !== false);

    // Revenue Priority: Always sort premium courses first, then free classes.
    // Within each tier, preserve the admin-configured sort_order.
    const sortedDbCourses = [...dbCourses].sort((a, b) => {
      const aIsFree = a.is_free === true || Number(a.price_inr ?? 0) === 0;
      const bIsFree = b.is_free === true || Number(b.price_inr ?? 0) === 0;
      if (aIsFree !== bIsFree) {
        return aIsFree ? 1 : -1; // Premium courses first
      }
      return (a.sort_order ?? 999) - (b.sort_order ?? 999);
    });

    const categoryMap = await getCategoryMap(sortedDbCourses.map((course) => course.category_id).filter(Boolean) as string[]);
    return sortedDbCourses.map((course) => buildCourse(course, course.category_id ? categoryMap.get(course.category_id) ?? course.title : course.title));
  },
  ["published_courses_cache"],
  {
    revalidate: 60,
    tags: ["courses"],
  }
);

/**
 * Returns only upcoming courses that are open for pre-booking
 */
export async function getUpcomingCourses(): Promise<Course[]> {
  const courses = await getPublishedCourses();
  return courses.filter((c) => c.availabilityStatus === "upcoming" || c.isUpcoming);
}

/**
 * Returns available courses sorted for the Trending Courses section
 * Premium courses always prioritized over free classes
 */
export async function getTrendingCourses(): Promise<Course[]> {
  const courses = await getPublishedCourses();
  // Filter out upcoming courses
  const available = courses.filter((c) => !c.isUpcoming);
  return [...available].sort((a, b) => {
    const aIsFree = a.price === 0;
    const bIsFree = b.price === 0;
    if (aIsFree !== bIsFree) {
      return aIsFree ? 1 : -1; // Premium first
    }
    if (a.featured && !b.featured) return -1;
    if (!a.featured && b.featured) return 1;
    return b.price - a.price;
  });
}

/**
 * Returns available courses sorted for Recently Added Courses section
 * Premium courses always prioritized over free classes
 */
export async function getRecentlyAddedCourses(): Promise<Course[]> {
  const courses = await getPublishedCourses();
  const available = courses.filter((c) => !c.isUpcoming);
  return [...available].sort((a, b) => {
    const aIsFree = a.price === 0;
    const bIsFree = b.price === 0;
    if (aIsFree !== bIsFree) {
      return aIsFree ? 1 : -1; // Premium first
    }
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
}

async function fetchCourseBySlugInternal(slug: string, includeProtectedVideo = false) {
  const supabase = includeProtectedVideo ? await createClient() : getPublicSupabase();
  const { data: courseData, error } = await supabase
    .from("lms_courses")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (error || !courseData) return null;

  const course = courseData as DbCourse;
  const categoryMap = await getCategoryMap(course.category_id ? [course.category_id] : []);
  const { data: moduleData } = await supabase
    .from("lms_modules")
    .select("id,title,sort_order")
    .eq("course_id", course.id)
    .order("sort_order", { ascending: true });

  const dbModules = (moduleData ?? []) as DbModule[];
  const moduleIds = dbModules.map((module) => module.id);
  const { data: lessonData } = moduleIds.length
    ? await supabase
      .from("lms_lessons")
      .select("id,module_id,title,slug,description,sort_order,is_preview")
      .in("module_id", moduleIds)
      .order("sort_order", { ascending: true })
    : { data: [] };

  const dbLessons = (lessonData ?? []) as DbLesson[];
  const lessonIds = dbLessons.map((lesson) => lesson.id);
  const videoMap = new Map<string, { youtube_video_id: string; bunny_video_id?: string | null; bunny_library_id?: string | null }>();

  if (includeProtectedVideo && lessonIds.length) {
    const { data: videoData } = await supabase
      .from("lms_videos")
      .select("lesson_id,youtube_video_id,bunny_video_id,bunny_library_id")
      .in("lesson_id", lessonIds);

    (videoData ?? []).forEach((video: { lesson_id: string; youtube_video_id: string; bunny_video_id?: string | null; bunny_library_id?: string | null }) => {
      videoMap.set(video.lesson_id, video);
    });
  }

  const defaultVideoId = youtubeIdFromUrl(course.youtube_url);

  let modules = dbModules.map<Module>((module) => ({
    title: module.title,
    lessons: dbLessons
      .filter((lesson) => lesson.module_id === module.id)
      .map<Lesson>((lesson) => {
        const v = includeProtectedVideo ? videoMap.get(lesson.id) : null;
        return {
          id: lesson.id,
          slug: lesson.slug,
          title: lesson.title,
          duration: "Video lesson",
          is_preview: lesson.is_preview ?? false,
          videoId: v?.youtube_video_id || defaultVideoId,
          bunnyVideoId: v?.bunny_video_id ?? undefined,
          bunnyLibraryId: v?.bunny_library_id ?? undefined,
          resources: course.pdf_url ? ["PDF notes available"] : ["PDF notes can be attached by admin"],
        };
      }),
  }));

  // Fallback: If no modules/lessons exist in DB for this course, create a default "main-video" lesson using course.youtube_url
  if (modules.length === 0 || modules.every((m) => m.lessons.length === 0)) {
    modules = [
      {
        title: "Course Video",
        lessons: [
          {
            slug: "main-video",
            title: course.title,
            duration: course.duration_minutes > 0 ? `${course.duration_minutes} min` : "Video lesson",
            is_preview: true,
            videoId: defaultVideoId,
            bunnyVideoId: undefined,
            bunnyLibraryId: undefined,
            resources: course.pdf_url ? ["PDF notes available"] : ["PDF notes can be attached by admin"],
          },
        ],
      },
    ];
  }

  // Query lms_pdf_resources for any PDFs associated with this course
  const { data: dbPdfData } = await supabase
    .from("lms_pdf_resources")
    .select("id, title, storage_path")
    .eq("course_id", course.id);

  let mergedCourse = course;
  if (dbPdfData && dbPdfData.length > 0) {
    const existingPdfs = parsePdfResources(course.pdf_resources, course.pdf_url, course.title);
    const seen = new Set(existingPdfs.map((x) => x.url));
    dbPdfData.forEach((p: any, idx: number) => {
      if (p.storage_path && !seen.has(p.storage_path)) {
        existingPdfs.push({
          id: String(p.id || `pdf_res_${idx + 1}`),
          title: p.title || `Formulation Note ${idx + 1}`,
          url: p.storage_path,
        });
        seen.add(p.storage_path);
      }
    });
    mergedCourse = { ...course, pdf_resources: existingPdfs };
  }

  return buildCourse(mergedCourse, course.category_id ? categoryMap.get(course.category_id) ?? course.title : course.title, modules);
}

const getCachedCourseBySlug = unstable_cache(
  async (slug: string) => {
    return fetchCourseBySlugInternal(slug, false);
  },
  ["course_by_slug_cache"],
  {
    revalidate: 60,
    tags: ["courses"],
  }
);

export async function getCourseBySlug(slug: string, includeProtectedVideo = false) {
  if (includeProtectedVideo) {
    return fetchCourseBySlugInternal(slug, true);
  }
  return getCachedCourseBySlug(slug);
}
