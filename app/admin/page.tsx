import { Activity, BookOpen, Clock, IndianRupee, TrendingUp, Users, ShieldAlert, Sparkles, Youtube } from "lucide-react";
import { EnrollmentChart, RevenueChart, type ChartDataPoint } from "@/components/admin/admin-charts";
import { AdminConfigNotice } from "@/components/admin/admin-config-notice";
import { createAdminClient, getAdminClientConfigError } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function toIstMonthKey(dateOrIso: Date | string): string {
  try {
    const d = typeof dateOrIso === "string" ? new Date(dateOrIso) : dateOrIso;
    return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
  } catch {
    return "";
  }
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-IN", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
}

export default async function AdminPage() {
  const adminConfigError = getAdminClientConfigError();
  if (adminConfigError) {
    return <AdminConfigNotice message={adminConfigError} />;
  }

  const admin = createAdminClient();

  const [
    { data: requestRows },
    { count: courseCount },
    { data: enrollmentRows },
    { data: watchLogs },
    { data: recentLogs }
  ] = await Promise.all([
    admin.from("lms_enrollment_requests").select("user_id, status, amount_inr, requested_at, reviewed_at"),
    admin.from("lms_courses").select("id", { count: "exact", head: true }),
    admin.from("lms_enrollments").select("user_id, status"),
    admin.from("lms_video_watch_logs").select("watch_duration_seconds, video_type"),
    admin.from("lms_audit_logs").select("*").order("created_at", { ascending: false }).limit(6)
  ]);

  const lmsStudentIds = new Set([
    ...(requestRows ?? []).map((r: any) => r.user_id),
    ...(enrollmentRows ?? []).map((e: any) => e.user_id),
  ].filter(Boolean));
  const activeLearnerIds = new Set(
    (enrollmentRows ?? [])
      .filter((e: any) => e.status === "active")
      .map((e: any) => e.user_id)
      .filter(Boolean)
  );

  // Build real chronological monthly Revenue & Enrollment analytics (IST)
  const now = new Date();
  const monthlyBucket = new Map<string, { revenue: number; enrollments: number }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 15));
    monthlyBucket.set(toIstMonthKey(d), { revenue: 0, enrollments: 0 });
  }
  (requestRows ?? [])
    .filter((r: any) => r.status === "approved" || r.status === "active")
    .forEach((r: any) => {
      const iso = r.reviewed_at || r.requested_at;
      if (!iso) return;
      const key = toIstMonthKey(iso);
      if (!key) return;
      const cur = monthlyBucket.get(key) || { revenue: 0, enrollments: 0 };
      cur.revenue += Number(r.amount_inr) || 0;
      cur.enrollments += 1;
      monthlyBucket.set(key, cur);
    });
  const chartData: ChartDataPoint[] = Array.from(monthlyBucket.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => ({
      month: formatMonthLabel(key),
      revenue: Math.round(val.revenue),
      enrollments: val.enrollments,
    }));

  let totalWatchSeconds = 0;
  let bunnySeconds = 0;
  let youtubeSeconds = 0;

  (watchLogs ?? []).forEach((w: any) => {
    const sec = w.watch_duration_seconds ?? 0;
    totalWatchSeconds += sec;
    if (w.video_type === "bunny") bunnySeconds += sec;
    else youtubeSeconds += sec;
  });

  const totalWatchHours = (totalWatchSeconds / 3600).toFixed(1);
  const bunnyHours = (bunnySeconds / 3600).toFixed(1);
  const youtubeHours = (youtubeSeconds / 3600).toFixed(1);

  const cards = [
    ["LMS Students", String(lmsStudentIds.size), Users],
    ["Total Courses", String(courseCount ?? 0), BookOpen],
    ["Active Learners", String(activeLearnerIds.size), Activity],
    ["Total Watch Hours", `${totalWatchHours} hrs`, Clock],
    ["Bunny Stream Hours", `${bunnyHours} hrs`, Sparkles],
    ["YouTube Free Hours", `${youtubeHours} hrs`, Youtube]
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {cards.map(([label, value, Icon]) => (
          <div key={label as string} className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5">
            <Icon className="text-leaf" size={20} />
            <p className="mt-4 text-xs font-bold text-ink/55 dark:text-cream/55 uppercase">{label as string}</p>
            <p className="text-2xl font-black text-forest dark:text-cream">{value as string}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-black text-forest dark:text-cream">Revenue analytics</h2>
            <a href="/admin/revenue" className="text-xs font-bold text-leaf hover:underline">
              Full Report →
            </a>
          </div>
          <RevenueChart data={chartData} />
        </section>
        <section className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-black text-forest dark:text-cream">Enrollment analytics</h2>
            <a href="/admin/enrollments" className="text-xs font-bold text-leaf hover:underline">
              View All →
            </a>
          </div>
          <EnrollmentChart data={chartData} />
        </section>
      </div>

      {/* Live System Activity Feed */}
      <section className="rounded-[2rem] bg-white p-6 shadow-soft dark:bg-white/5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black text-forest dark:text-cream flex items-center gap-2">
            <Activity className="text-leaf" size={20} /> Recent System & Student Activity
          </h2>
          <a href="/admin/logs" className="text-xs font-bold text-leaf hover:underline">
            View All Logs →
          </a>
        </div>

        <div className="space-y-2">
          {(!recentLogs || recentLogs.length === 0) ? (
            <div className="rounded-2xl bg-linen p-4 text-sm font-semibold text-ink/60 dark:bg-white/5 dark:text-cream/60">
              No activity logged yet. Live audit logs will record student playback, course edits, and admin actions automatically.
            </div>
          ) : (
            recentLogs.map((log: any) => (
              <div key={log.id} className="flex items-center justify-between rounded-2xl bg-linen px-4 py-3 text-sm dark:bg-white/5">
                <div className="flex items-center gap-3">
                  <span className="font-bold text-forest dark:text-cream">{log.user_email || "System"}</span>
                  <span className="rounded-full bg-leaf/10 px-2.5 py-0.5 text-xs font-black text-leaf">
                    {log.action}
                  </span>
                </div>
                <span className="text-xs text-ink/50 dark:text-cream/50">
                  {new Date(log.created_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
