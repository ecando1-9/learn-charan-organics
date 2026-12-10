import { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAllAnnouncements } from "@/app/actions/announcements";
import { AnnouncementsClient } from "@/components/admin/announcements-client";

export const metadata: Metadata = {
  title: "Announcements & Promotions | Admin Dashboard",
  description: "Manage academy announcements, discount offers, and notifications.",
};

export const dynamic = "force-dynamic";

export default async function AdminAnnouncementsPage() {
  const admin = createAdminClient();

  // Fetch announcements & available courses in parallel
  const [announcements, { data: coursesData }] = await Promise.all([
    getAllAnnouncements(),
    admin
      .from("lms_courses")
      .select("id, title, slug")
      .order("sort_order", { ascending: true })
      .order("title", { ascending: true }),
  ]);

  const availableCourses = (coursesData || []).map((c: any) => ({
    id: c.id,
    title: c.title,
    slug: c.slug,
  }));

  return (
    <div className="space-y-6">
      <AnnouncementsClient
        initialAnnouncements={announcements}
        availableCourses={availableCourses}
      />
    </div>
  );
}
