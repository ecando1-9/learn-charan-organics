import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminUpcomingCoursesClient, type UpcomingCourseItem } from "@/components/admin/admin-upcoming-courses-client";
import { AddCourseModal } from "@/components/admin/course-create-form";
import { getCourseWhatsappLinkFallback } from "@/lib/course-whatsapp";
import { isUnpaidCashfreePendingRequest } from "@/lib/enrollment-amounts";

export const dynamic = "force-dynamic";

export default async function AdminUpcomingCoursesPage() {
  const admin = createAdminClient();

  // Fetch upcoming courses
  const { data: rawCourses } = await admin
    .from("lms_courses")
    .select(`
      *,
      lms_modules (
        lms_lessons (
          lms_videos (
            bunny_video_id
          )
        )
      )
    `)
    .eq("availability_status", "upcoming")
    .order("sort_order", { ascending: true });

  const courseIds = (rawCourses ?? []).map((c: any) => c.id);

  let enrollmentsMap = new Map<string, { count: number; totalAmount: number }>();
  let pendingRequestsMap = new Map<string, number>();

  if (courseIds.length > 0) {
    const [{ data: enrollments }, { data: pendingRequests }] = await Promise.all([
      admin
        .from("lms_enrollments")
        .select("course_id, amount_paid_inr")
        .in("course_id", courseIds)
        .eq("status", "active"),
      admin
        .from("lms_enrollment_requests")
        .select("course_ids, course_id, status, upi_id, payment_gateway, gateway_payment_id")
        .eq("status", "pending"),
    ]);

    (enrollments ?? []).forEach((e: any) => {
      const cur = enrollmentsMap.get(e.course_id) || { count: 0, totalAmount: 0 };
      cur.count += 1;
      cur.totalAmount += Number(e.amount_paid_inr || 0);
      enrollmentsMap.set(e.course_id, cur);
    });

    (pendingRequests ?? [])
      .filter((r: any) => !isUnpaidCashfreePendingRequest(r))
      .forEach((r: any) => {
      const ids: string[] = Array.isArray(r.course_ids)
        ? r.course_ids
        : r.course_id
        ? [r.course_id]
        : [];
      ids.forEach((id) => {
        if (courseIds.includes(id)) {
          pendingRequestsMap.set(id, (pendingRequestsMap.get(id) || 0) + 1);
        }
      });
    });
  }

  const upcomingCourses: UpcomingCourseItem[] = (rawCourses ?? []).map((row: any) => {
    const stats = enrollmentsMap.get(row.id) || { count: 0, totalAmount: 0 };
    const pending = pendingRequestsMap.get(row.id) || 0;
    const bunnyId = row.lms_modules?.[0]?.lms_lessons?.[0]?.lms_videos?.[0]?.bunny_video_id ?? null;

    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description || "",
      thumbnail_url: row.thumbnail_url || null,
      youtube_url: row.youtube_url || null,
      bunny_video_id: bunnyId,
      pdf_url: row.pdf_url || null,
      pdf_resources: row.pdf_resources,
      price_inr: Number(row.price_inr) || 0,
      price_1year_inr: row.price_1year_inr ? Number(row.price_1year_inr) : null,
      duration_variants: row.duration_variants,
      published: row.published ?? true,
      sort_order: Number(row.sort_order) || 1,
      created_at: row.created_at,
      availability_status: row.availability_status || "upcoming",
      launch_date: row.launch_date || null,
      whatsapp_group_link: getCourseWhatsappLinkFallback(row.id, row.whatsapp_group_link ?? null),
      preBookCount: stats.count,
      totalRevenueInr: stats.totalAmount,
      pendingRequestsCount: pending,
    };
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-black text-forest dark:text-cream">
            Upcoming Courses &amp; Pre-Booking
          </h1>
          <p className="mt-1 text-sm text-ink/60 dark:text-cream/60">
            Monitor registrations, collect pre-booking payments, manage launch dates, and publish video classes.
          </p>
        </div>
        <AddCourseModal defaultUpcoming />
      </div>

      <AdminUpcomingCoursesClient courses={upcomingCourses} />
    </div>
  );
}
