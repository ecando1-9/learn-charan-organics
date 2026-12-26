import { AdminConfigNotice } from "@/components/admin/admin-config-notice";
import { createAdminClient, getAdminClientConfigError } from "@/lib/supabase/admin";
import { EnrollmentChart, RevenueChart, type ChartDataPoint } from "@/components/admin/admin-charts";
import { RevenueRefreshBar } from "@/components/admin/revenue-refresh-bar";
import { formatCurrency } from "@/lib/utils";
import { isUnpaidCashfreePendingRequest } from "@/lib/enrollment-amounts";
import {
  IndianRupee,
  TrendingUp,
  CheckCircle2,
  Clock,
  BookOpen,
  Calendar,
  CreditCard,
  BarChart3,
} from "lucide-react";

export const dynamic = "force-dynamic";

function toIstDateKey(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD
  } catch {
    return "";
  }
}

function toIstMonthKey(dateOrIso: Date | string): string {
  try {
    const d = typeof dateOrIso === "string" ? new Date(dateOrIso) : dateOrIso;
    const ymd = d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return ymd.slice(0, 7); // YYYY-MM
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

function isCashfreeRow(r: any): boolean {
  return (
    r.payment_gateway === "cashfree" ||
    (typeof r.upi_id === "string" && r.upi_id.toLowerCase().includes("cashfree"))
  );
}

export default async function AdminRevenuePage() {
  const adminConfigError = getAdminClientConfigError();
  if (adminConfigError) {
    return <AdminConfigNotice message={adminConfigError} />;
  }

  const admin = createAdminClient();

  // Fetch all real enrollment requests via admin client (bypasses RLS)
  const { data: rawRequests } = await admin
    .from("lms_enrollment_requests")
    .select(
      "id, user_id, status, amount_inr, course_title, requested_at, reviewed_at, upi_id, payment_gateway, gateway_payment_id, gateway_order_id, utr_number"
    )
    .order("requested_at", { ascending: false });

  const allRequests = rawRequests ?? [];
  // Exclude abandoned unpaid Cashfree attempts from pending counts/revenue
  const requests = allRequests.filter((r: any) => !isUnpaidCashfreePendingRequest(r));

  const approvedRequests = requests.filter(
    (r: any) => r.status === "approved" || r.status === "active"
  );
  const pendingRequests = requests.filter((r: any) => r.status === "pending");

  const totalConfirmedRevenue = approvedRequests.reduce(
    (sum: number, r: any) => sum + (Number(r.amount_inr) || 0),
    0
  );
  const totalPendingRevenue = pendingRequests.reduce(
    (sum: number, r: any) => sum + (Number(r.amount_inr) || 0),
    0
  );
  const avgOrderValue =
    approvedRequests.length > 0
      ? Math.round(totalConfirmedRevenue / approvedRequests.length)
      : 0;

  // Today & This Month (IST)
  const now = new Date();
  const todayIst = toIstDateKey(now.toISOString());
  const thisMonthIst = toIstMonthKey(now);

  let todayRevenue = 0;
  let todayOrders = 0;
  let monthRevenue = 0;
  let monthOrders = 0;
  let cashfreeRevenue = 0;
  let cashfreeOrders = 0;
  let manualRevenue = 0;
  let manualOrders = 0;

  approvedRequests.forEach((r: any) => {
    const amt = Number(r.amount_inr) || 0;
    const effectiveIso = r.reviewed_at || r.requested_at || "";
    if (effectiveIso) {
      if (toIstDateKey(effectiveIso) === todayIst) {
        todayRevenue += amt;
        todayOrders += 1;
      }
      if (toIstMonthKey(effectiveIso) === thisMonthIst) {
        monthRevenue += amt;
        monthOrders += 1;
      }
    }
    if (isCashfreeRow(r)) {
      cashfreeRevenue += amt;
      cashfreeOrders += 1;
    } else {
      manualRevenue += amt;
      manualOrders += 1;
    }
  });

  // Group confirmed revenue by course title
  const courseRevenueMap = new Map<string, { count: number; total: number }>();
  approvedRequests.forEach((r: any) => {
    const title = (r.course_title || "General Enrollment").trim();
    const existing = courseRevenueMap.get(title) || { count: 0, total: 0 };
    courseRevenueMap.set(title, {
      count: existing.count + 1,
      total: existing.total + (Number(r.amount_inr) || 0),
    });
  });

  const courseBreakdown = Array.from(courseRevenueMap.entries()).sort(
    (a, b) => b[1].total - a[1].total
  );

  // Build chronological monthly chart data (last 6 months + any older active months)
  const monthlyBucket = new Map<string, { revenue: number; enrollments: number }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 15));
    monthlyBucket.set(toIstMonthKey(d), { revenue: 0, enrollments: 0 });
  }

  approvedRequests.forEach((r: any) => {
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

  // Fetch names for latest 10 approved orders
  const recentApproved = approvedRequests.slice(0, 10);
  const recentUserIds = Array.from(
    new Set(recentApproved.map((r: any) => r.user_id).filter(Boolean))
  );
  const profileMap = new Map<string, { full_name: string | null; email: string }>();
  if (recentUserIds.length > 0) {
    const { data: profiles } = await admin
      .from("lms_profiles")
      .select("id, full_name, email")
      .in("id", recentUserIds);
    (profiles ?? []).forEach((p: any) => {
      profileMap.set(p.id, { full_name: p.full_name, email: p.email });
    });
  }

  const updatedAtIso = new Date().toISOString();

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-forest dark:text-cream">
            Revenue Management
          </h1>
          <p className="mt-1 text-sm text-ink/60 dark:text-cream/60">
            Real-time payment analytics, sales metrics, and course revenue breakdowns.
          </p>
        </div>
        <RevenueRefreshBar updatedAtIso={updatedAtIso} />
      </div>

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5">
          <div className="flex items-center gap-2 text-leaf font-bold text-xs uppercase">
            <CheckCircle2 size={16} /> Confirmed Revenue
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-black text-forest dark:text-cream">
            {formatCurrency(totalConfirmedRevenue)}
          </p>
          <p className="mt-1 text-xs text-ink/50 dark:text-cream/50">
            {approvedRequests.length} approved payments
          </p>
        </div>

        <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-xs uppercase">
            <Calendar size={16} /> This Month
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-black text-emerald-700 dark:text-emerald-400">
            {formatCurrency(monthRevenue)}
          </p>
          <p className="mt-1 text-xs text-ink/50 dark:text-cream/50">
            {monthOrders} sales &middot; Today: {formatCurrency(todayRevenue)} ({todayOrders})
          </p>
        </div>

        <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs uppercase">
            <Clock size={16} /> Pending Revenue
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400">
            {formatCurrency(totalPendingRevenue)}
          </p>
          <p className="mt-1 text-xs text-ink/50 dark:text-cream/50">
            {pendingRequests.length} pending verification
          </p>
        </div>

        <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5">
          <div className="flex items-center gap-2 text-forest dark:text-cream font-bold text-xs uppercase">
            <TrendingUp size={16} /> Avg Order Value
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-black text-forest dark:text-cream">
            {formatCurrency(avgOrderValue)}
          </p>
          <p className="mt-1 text-xs text-ink/50 dark:text-cream/50">
            per approved order
          </p>
        </div>
      </div>

      {/* Payment Channel Split */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-emerald-500/20 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
              <CreditCard size={14} /> Cashfree Payment Gateway
            </p>
            <p className="text-2xl font-black text-forest dark:text-cream">
              {formatCurrency(cashfreeRevenue)}
            </p>
            <p className="text-xs text-ink/55 dark:text-cream/55">
              {cashfreeOrders} auto-verified online payments
            </p>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            Auto-Unlock
          </span>
        </div>

        <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-ink/60 dark:text-cream/60">
              <IndianRupee size={14} /> Direct / Legacy UPI &amp; Admin
            </p>
            <p className="text-2xl font-black text-forest dark:text-cream">
              {formatCurrency(manualRevenue)}
            </p>
            <p className="text-xs text-ink/55 dark:text-cream/55">
              {manualOrders} historical / manual approvals
            </p>
          </div>
          <span className="rounded-full bg-forest/10 dark:bg-white/10 px-3 py-1 text-xs font-bold text-forest dark:text-cream">
            Historical
          </span>
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[2rem] bg-white p-6 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5 space-y-4">
          <h2 className="text-xl font-black text-forest dark:text-cream flex items-center gap-2">
            <TrendingUp size={20} className="text-leaf" /> Live Revenue Trajectory
          </h2>
          <RevenueChart data={chartData} />
        </section>

        <section className="rounded-[2rem] bg-white p-6 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5 space-y-4">
          <h2 className="text-xl font-black text-forest dark:text-cream flex items-center gap-2">
            <BarChart3 size={20} className="text-terracotta" /> Monthly Approved Sales
          </h2>
          <EnrollmentChart data={chartData} />
        </section>
      </div>

      {/* Course Revenue Breakdown Table */}
      <section className="rounded-[2rem] bg-white p-6 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5 space-y-4">
        <h2 className="text-xl font-black text-forest dark:text-cream flex items-center gap-2">
          <BookOpen size={20} className="text-leaf" /> Revenue per Course
        </h2>

        {courseBreakdown.length === 0 ? (
          <p className="text-sm font-semibold text-ink/50 dark:text-cream/50 py-4 text-center">
            No approved course payments recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-forest/10 dark:border-white/10 text-xs font-black uppercase text-ink/50 dark:text-cream/50">
                  <th className="pb-3 px-3">Course / Plan</th>
                  <th className="pb-3 px-3">Approved Sales</th>
                  <th className="pb-3 px-3 text-right">Total Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-forest/5 dark:divide-white/5">
                {courseBreakdown.map(([courseTitle, data]) => (
                  <tr
                    key={courseTitle}
                    className="hover:bg-linen/50 dark:hover:bg-white/5 transition"
                  >
                    <td className="py-3.5 px-3 font-bold text-forest dark:text-cream">
                      {courseTitle}
                    </td>
                    <td className="py-3.5 px-3 font-semibold text-ink/70 dark:text-cream/70">
                      {data.count} {data.count === 1 ? "order" : "orders"}
                    </td>
                    <td className="py-3.5 px-3 text-right font-black text-leaf">
                      {formatCurrency(data.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Confirmed Payments */}
      <section className="rounded-[2rem] bg-white p-6 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5 space-y-4">
        <h2 className="text-xl font-black text-forest dark:text-cream flex items-center gap-2">
          <CheckCircle2 size={20} className="text-leaf" /> Recent Confirmed Payments
        </h2>

        {recentApproved.length === 0 ? (
          <p className="text-sm text-ink/50 dark:text-cream/50 py-4 text-center">
            No confirmed payments yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-forest/10 dark:border-white/10 text-xs font-black uppercase text-ink/50 dark:text-cream/50">
                  <th className="pb-3 px-3">Student</th>
                  <th className="pb-3 px-3">Course / Plan</th>
                  <th className="pb-3 px-3">Method</th>
                  <th className="pb-3 px-3">Date</th>
                  <th className="pb-3 px-3 text-right">Amount Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-forest/5 dark:divide-white/5">
                {recentApproved.map((r: any) => {
                  const prof = r.user_id ? profileMap.get(r.user_id) : null;
                  const studentLabel =
                    prof?.full_name?.trim() ||
                    prof?.email?.split("@")[0] ||
                    "Student";
                  const dateIso = r.reviewed_at || r.requested_at;
                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-linen/50 dark:hover:bg-white/5 transition"
                    >
                      <td className="py-3 px-3">
                        <p className="font-bold text-forest dark:text-cream text-xs sm:text-sm">
                          {studentLabel}
                        </p>
                        {prof?.email && (
                          <p className="text-[11px] text-ink/50 dark:text-cream/50">
                            {prof.email}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs sm:text-sm font-medium text-ink/80 dark:text-cream/80">
                        {r.course_title || "Course Enrollment"}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            isCashfreeRow(r)
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-forest/10 dark:bg-white/10 text-forest dark:text-cream"
                          }`}
                        >
                          {isCashfreeRow(r) ? "Cashfree PG" : r.upi_id || "Manual"}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs text-ink/60 dark:text-cream/60 whitespace-nowrap">
                        {dateIso
                          ? new Date(dateIso).toLocaleDateString("en-IN", {
                              timeZone: "Asia/Kolkata",
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })
                          : "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-black text-leaf whitespace-nowrap">
                        {formatCurrency(Number(r.amount_inr) || 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
