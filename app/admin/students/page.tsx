import { AdminConfigNotice } from "@/components/admin/admin-config-notice";
import { createAdminClient, getAdminClientConfigError } from "@/lib/supabase/admin";
import { StudentsClient } from "@/components/admin/students-client";
import { syncAuthUsersToLmsProfiles } from "@/lib/supabase/profile";
import { getPreEnrollmentDurationFallback } from "@/lib/enrollment-expiry";

export const dynamic = "force-dynamic";

type Profile = {
  id: string;
  full_name: string | null;
  email: string;
  phone?: string | null;
  role: string;
  suspended: boolean;
  created_at: string;
  enrollment_count: number;
};

export default async function AdminStudentsPage() {
  const adminConfigError = getAdminClientConfigError();
  if (adminConfigError) {
    return <AdminConfigNotice message={adminConfigError} />;
  }

  // Ensure all registered auth users are synced into lms_profiles
  try {
    await syncAuthUsersToLmsProfiles();
  } catch (err) {
    console.warn("[AdminStudentsPage] Auto-sync auth users error:", err);
  }

  const admin = createAdminClient();

  const [profilesRes, enrollmentsRes, coursesRes, preEnrollmentsRes, authUsersRes] = await Promise.all([
    admin
      .from("lms_profiles")
      .select("id, full_name, email, role, suspended, created_at")
      .order("created_at", { ascending: false }),
    admin.from("lms_enrollments").select("user_id, status"),
    admin
      .from("lms_courses")
      .select("id, title, price_inr, slug, is_free")
      .order("sort_order", { ascending: true }),
    admin
      .from("lms_pre_enrollments")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }).catch(() => ({ data: { users: [] as any[] } })),
  ]);

  const rawProfiles = profilesRes.data ?? [];
  const rawEnrollments = enrollmentsRes.data ?? [];

  const phoneMap = new Map<string, string>();
  (authUsersRes?.data?.users ?? []).forEach((u: any) => {
    const rawPhone =
      u?.user_metadata?.phone ||
      u?.user_metadata?.mobile ||
      u?.user_metadata?.whatsapp ||
      u?.phone ||
      "";
    const clean = String(rawPhone).trim();
    if (clean) phoneMap.set(u.id, clean);
  });

  const enrollCountMap = new Map<string, number>();
  rawEnrollments.forEach((e: { user_id: string; status?: string }) => {
    if (e.status === "active") {
      enrollCountMap.set(e.user_id, (enrollCountMap.get(e.user_id) ?? 0) + 1);
    }
  });

  const students: Profile[] = rawProfiles.map((p: any) => {
    let name = p.full_name?.trim();
    if (!name || name.toLowerCase() === "student") {
      if (p.email && p.email.includes("@")) {
        const handle = p.email.split("@")[0];
        name = handle.charAt(0).toUpperCase() + handle.slice(1);
      } else {
        name = `Student ${p.id.slice(0, 4)}`;
      }
    }
    return {
      ...p,
      full_name: name,
      phone: phoneMap.get(p.id) || null,
      enrollment_count: enrollCountMap.get(p.id) ?? 0,
    };
  });

  const courses = (coursesRes.data ?? []).map((c: any) => ({
    id: c.id,
    title: c.title,
    price_inr: Number(c.price_inr) || 0,
    slug: c.slug,
    is_free: Boolean(c.is_free),
  }));

  const pendingPreEnrollments = (preEnrollmentsRes.data ?? []).map((pe: any) => ({
    id: pe.id,
    email: pe.email,
    course_ids: (pe.course_ids ?? []) as string[],
    granted_by: pe.granted_by ?? null,
    note: pe.note ?? null,
    duration_days: getPreEnrollmentDurationFallback(pe.email, pe.duration_days),
    status: pe.status ?? "pending",
    created_at: pe.created_at ?? new Date().toISOString(),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-black text-forest dark:text-cream">Student Management</h1>
        <p className="mt-1 text-sm text-ink/60 dark:text-cream/60">
          Monitor student signups, check active enrollments, and manage access settings.
        </p>
      </div>
      <StudentsClient
        initialStudents={students}
        courses={courses}
        pendingPreEnrollments={pendingPreEnrollments}
      />
    </div>
  );
}
