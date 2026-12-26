import { createClient } from "@/lib/supabase/server";
import { AdminCoursesTable } from "@/components/admin/admin-table";
import { AddCourseModal } from "@/components/admin/course-create-form";
import { getCourseWhatsappLinkFallback } from "@/lib/course-whatsapp";

export const dynamic = "force-dynamic";

export type AdminCourse = {
  id: string;
  slug: string;
  title: string;
  description: string;
  thumbnail_url: string | null;
  youtube_url: string | null;
  pdf_url: string | null;
  pdf_resources?: any;
  price_inr: number;
  price_1year_inr?: number | null;
  duration_variants?: any;
  published: boolean;
  created_at: string;
  sort_order: number;
  bunny_video_id?: string | null;
  availability_status?: "available" | "upcoming" | string | null;
  launch_date?: string | null;
  whatsapp_group_link?: string | null;
};

export default async function AdminCoursesPage() {
  const supabase = await createClient();
  const { data } = await supabase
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
    .order("sort_order", { ascending: true });

  const courses = (data ?? []).map((row: any) => ({
    ...row,
    bunny_video_id: row.lms_modules?.[0]?.lms_lessons?.[0]?.lms_videos?.[0]?.bunny_video_id ?? null,
    whatsapp_group_link: getCourseWhatsappLinkFallback(row.id, row.whatsapp_group_link ?? null),
  })) as AdminCourse[];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-black text-forest dark:text-cream">Course Management</h1>
          <p className="mt-1 text-sm text-ink/60 dark:text-cream/60">
            Create, edit, publish and manage available and upcoming pre-booking courses.
          </p>
        </div>
        <AddCourseModal />
      </div>
      <AdminCoursesTable courses={courses} />
    </div>
  );
}
