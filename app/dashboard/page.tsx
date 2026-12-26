import Link from "next/link";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  PlayCircle,
  Sparkles,
  TrendingUp,
  Users2,
  ArrowRight,
  ShieldCheck,
  MessageCircle,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getUserEnrolledCoursesWithProgress } from "@/app/actions/progress";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { claimPreEnrollments } from "@/lib/pre-enrollments";
import { getCourseWhatsappLinkFallback } from "@/lib/course-whatsapp";
import { isUnpaidCashfreePendingRequest } from "@/lib/enrollment-amounts";
import { formatCurrency, formatISTDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let pendingRequests: any[] = [];
  let rejectedRequests: any[] = [];
  let recentApprovedRequests: any[] = [];

  if (user) {
    await claimPreEnrollments(user);
    try {
      const admin = createAdminClient();
      const { data: reqs } = await admin
        .from("lms_enrollment_requests")
        .select("id, status, course_title, amount_inr, requested_at, reviewed_at, utr_number, admin_note, upi_id, payment_gateway, gateway_payment_id")
        .eq("user_id", user.id)
        .order("requested_at", { ascending: false })
        .limit(15);

      const allReqs = reqs || [];
      pendingRequests = allReqs.filter(
        (r: any) => r.status === "pending" && !isUnpaidCashfreePendingRequest(r)
      );
      rejectedRequests = allReqs.filter((r: any) => r.status === "rejected");
      recentApprovedRequests = allReqs.filter(
        (r: any) =>
          r.status === "approved" &&
          r.reviewed_at &&
          Date.now() - new Date(r.reviewed_at).getTime() < 7 * 86400 * 1000
      );
    } catch {
      // ignore
    }
  }

  const { data: allEnrolledRows, userName } = await getUserEnrolledCoursesWithProgress();

  const enrolledCourses = allEnrolledRows.filter((c) => !c.isExpired);
  const expiredCourses = allEnrolledRows.filter((c) => c.isExpired);

  // Strictly fetch WhatsApp group links ONLY for active enrolled courses
  const activeWhatsappLinks = new Map<string, string>();
  if (enrolledCourses.length > 0) {
    try {
      const admin = createAdminClient();
      const { data: rows } = await admin
        .from("lms_courses")
        .select("*")
        .in("id", enrolledCourses.map((c) => c.courseId));
      (rows ?? []).forEach((row: any) => {
        const link = getCourseWhatsappLinkFallback(row.id, row.whatsapp_group_link ?? null);
        if (link) activeWhatsappLinks.set(row.id, link);
      });
    } catch {
      // ignore
    }
  }

  const totalCourses = enrolledCourses.length;
  const completedCourses = enrolledCourses.filter((c) => c.eligibleForCertificate).length;

  // Compute total completed lessons and average progress
  const totalLessonsCount = enrolledCourses.reduce((sum, c) => sum + c.totalLessons, 0);
  const completedLessonsCount = enrolledCourses.reduce((sum, c) => sum + c.completedLessons, 0);
  const avgProgress =
    totalCourses > 0
      ? Math.round(enrolledCourses.reduce((sum, c) => sum + c.completionPercentage, 0) / totalCourses)
      : 0;

  // Active / Most recent course for "Continue Learning"
  const activeCourse = enrolledCourses.find((c) => !c.eligibleForCertificate) || enrolledCourses[0];

  return (
    <div className="w-full max-w-full min-w-0 space-y-6 sm:space-y-7">
      {/* ── COURSE ACCESS REQUEST STATUS (Pending, Approved & Rejected) ── */}
      {pendingRequests.length > 0 && (
        <section
          id="access-requests"
          className="rounded-2xl sm:rounded-3xl bg-amber-500/[0.08] p-4 sm:p-6 border border-amber-500/30 shadow-xs space-y-4 min-w-0"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-500 text-white shadow-xs">
                <Clock size={18} />
              </div>
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 bg-amber-500/15 px-2.5 py-0.5 rounded-full">
                  Under Verification
                </span>
                <h2 className="text-base sm:text-lg font-black text-forest dark:text-cream mt-0.5">
                  Course Access Requests ({pendingRequests.length})
                </h2>
              </div>
            </div>
            <a
              href="https://wa.me/918247838125?text=Hi%20Charan%20Organics,%20I%20have%20submitted%20my%20course%20enrollment%20payment.%20Please%20verify%20and%20unlock%20access."
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold transition shadow-xs w-full sm:w-auto"
            >
              <MessageCircle size={14} /> Verify via WhatsApp
            </a>
          </div>

          <div className="grid gap-2.5">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-xl bg-white dark:bg-white/5 border border-amber-500/25 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
              >
                <div className="min-w-0">
                  <p className="font-bold text-sm text-forest dark:text-cream break-words">
                    {req.course_title}
                  </p>
                  <p className="text-xs text-ink/60 dark:text-cream/60 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>
                      Amount: <strong className="text-leaf">{formatCurrency(req.amount_inr)}</strong>
                    </span>
                    <span>&middot;</span>
                    <span className="truncate max-w-full">UTR: {req.utr_number || "Submitted"}</span>
                    <span>&middot;</span>
                    <span>
                      {new Date(req.requested_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                  </p>
                </div>
                <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5 bg-amber-500/10 px-3 py-1.5 rounded-lg border border-amber-500/20 shrink-0 w-fit">
                  <Clock size={12} /> Unlocking within 24–48 hrs
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {rejectedRequests.length > 0 && (
        <section className="rounded-2xl sm:rounded-3xl bg-rose-500/[0.07] p-4 sm:p-6 border border-rose-500/30 shadow-xs space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-rose-600 text-white shadow-xs">
                <AlertCircle size={18} />
              </div>
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 bg-rose-500/15 px-2.5 py-0.5 rounded-full">
                  Verification Update
                </span>
                <h2 className="text-base sm:text-lg font-black text-forest dark:text-cream mt-0.5">
                  Course Access Not Approved ({rejectedRequests.length})
                </h2>
              </div>
            </div>
            <a
              href="https://wa.me/918247838125?text=Hi%20Charan%20Organics,%20my%20course%20enrollment%20request%20was%20rejected.%20Please%20help%20me%20resolve%20this."
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest hover:bg-leaf text-white px-4 py-2 text-xs font-bold transition shadow-xs w-full sm:w-auto"
            >
              <MessageCircle size={14} /> Help on WhatsApp
            </a>
          </div>

          <div className="grid gap-2.5">
            {rejectedRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-xl bg-white dark:bg-white/5 border border-rose-500/25 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
              >
                <div className="min-w-0">
                  <p className="font-bold text-sm text-forest dark:text-cream break-words">
                    {req.course_title}
                  </p>
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1 font-medium break-words">
                    Reason: <strong>{req.admin_note || "Transaction details could not be matched."}</strong>
                  </p>
                  <p className="text-[11px] text-ink/50 dark:text-cream/50 mt-0.5">
                    UTR: {req.utr_number || "Payment proof"} &middot;{" "}
                    {new Date(req.requested_at).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                    })}
                  </p>
                </div>
                <Link
                  href="/courses"
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-forest hover:bg-leaf px-4 py-2 rounded-xl transition shadow-xs w-full sm:w-auto shrink-0"
                >
                  Re-submit Enrollment <ArrowRight size={13} />
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {recentApprovedRequests.length > 0 && (
        <section className="rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs min-w-0">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="grid size-9 place-items-center rounded-xl bg-emerald-600 text-white shrink-0">
              <CheckCircle2 size={17} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide">
                Enrollment Verified
              </p>
              <p className="text-xs text-ink/75 dark:text-cream/75 mt-0.5 break-words">
                Access approved for{" "}
                <strong>
                  {recentApprovedRequests
                    .map((r) => `${r.course_title} (Paid ${formatCurrency(Number(r.amount_inr) || 0)})`)
                    .join(", ")}
                </strong>
                . Lessons and formulation guides are unlocked.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/courses"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold shadow-xs transition w-full sm:w-auto shrink-0"
          >
            Start Learning <ArrowRight size={13} />
          </Link>
        </section>
      )}

      {/* ── EXECUTIVE WELCOME HEADER ── */}
      <section className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#0d261d] via-[#113528] to-[#081912] p-5 sm:p-7 text-cream shadow-soft border border-white/10 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 min-w-0">
          <div className="min-w-0 space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-300 border border-emerald-400/25">
              <ShieldCheck size={13} /> Student Portal
            </div>
            <h1 className="text-xl sm:text-3xl font-black text-white tracking-tight break-words">
              Welcome back, {userName || "Learner"}
            </h1>
            <p className="text-xs sm:text-sm text-cream/75 max-w-xl leading-relaxed">
              {totalCourses > 0
                ? `You are actively enrolled in ${totalCourses} formulation ${totalCourses === 1 ? "course" : "courses"}. Resume your training or download course handbooks below.`
                : "Welcome to Charan Organics Academy. Explore our professional formulation courses to begin."}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 shrink-0 w-full lg:w-auto">
            <Link href="/dashboard/courses" className="w-full sm:w-auto">
              <Button className="w-full sm:w-auto rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm min-h-10 h-10">
                <BookOpen size={14} /> My Courses
              </Button>
            </Link>
            <Link href="/pdfs" className="w-full sm:w-auto">
              <Button
                variant="secondary"
                className="w-full sm:w-auto rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2.5 text-xs font-bold text-white border border-white/15 min-h-10 h-10"
              >
                <FileText size={14} /> Course PDFs
              </Button>
            </Link>
            <Link href="/community" className="col-span-2 sm:col-span-1 w-full sm:w-auto">
              <Button
                variant="secondary"
                className="w-full sm:w-auto rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2.5 text-xs font-bold text-white border border-white/15 min-h-10 h-10"
              >
                <Users2 size={14} /> Batch Community
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* ── CORPORATE 4-KPI BAR (Neat 2x2 on Mobile, 4 Columns on Desktop) ── */}
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        <div className="rounded-2xl bg-white dark:bg-white/[0.04] p-4 sm:p-5 border border-forest/10 dark:border-white/10 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="grid size-8 sm:size-9 place-items-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 shrink-0">
              <BookOpen size={17} />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-md truncate">
              Enrolled
            </span>
          </div>
          <p className="mt-3 text-[11px] font-bold text-ink/55 dark:text-cream/55 uppercase tracking-wider truncate">
            Active Courses
          </p>
          <p className="mt-0.5 text-2xl sm:text-3xl font-black text-forest dark:text-cream">
            {totalCourses}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-white/[0.04] p-4 sm:p-5 border border-forest/10 dark:border-white/10 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="grid size-8 sm:size-9 place-items-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
              <Award size={17} />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md truncate">
              70%+ Goal
            </span>
          </div>
          <p className="mt-3 text-[11px] font-bold text-ink/55 dark:text-cream/55 uppercase tracking-wider truncate">
            Certificates
          </p>
          <p className="mt-0.5 text-2xl sm:text-3xl font-black text-forest dark:text-cream">
            {completedCourses}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-white/[0.04] p-4 sm:p-5 border border-forest/10 dark:border-white/10 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="grid size-8 sm:size-9 place-items-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
              <TrendingUp size={17} />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 bg-sky-500/10 px-2 py-0.5 rounded-md truncate">
              Overall
            </span>
          </div>
          <p className="mt-3 text-[11px] font-bold text-ink/55 dark:text-cream/55 uppercase tracking-wider truncate">
            Avg. Progress
          </p>
          <p className="mt-0.5 text-2xl sm:text-3xl font-black text-forest dark:text-cream">
            {avgProgress}%
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-white/[0.04] p-4 sm:p-5 border border-forest/10 dark:border-white/10 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="grid size-8 sm:size-9 place-items-center rounded-xl bg-forest/10 dark:bg-white/10 text-forest dark:text-cream shrink-0">
              <Clock size={17} />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink/60 dark:text-cream/65 bg-forest/5 dark:bg-white/10 px-2 py-0.5 rounded-md truncate">
              Lessons
            </span>
          </div>
          <p className="mt-3 text-[11px] font-bold text-ink/55 dark:text-cream/55 uppercase tracking-wider truncate">
            Completed
          </p>
          <p className="mt-0.5 text-2xl sm:text-3xl font-black text-forest dark:text-cream">
            {completedLessonsCount}
            <span className="text-xs sm:text-sm text-ink/45 dark:text-cream/45 font-semibold ml-1">
              / {totalLessonsCount}
            </span>
          </p>
        </div>
      </section>

      {/* ── CONTINUE LEARNING SPOTLIGHT ── */}
      {activeCourse ? (
        <section className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#0c1f17] p-5 sm:p-6 border border-forest/12 dark:border-emerald-500/25 shadow-soft min-w-0">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 min-w-0">
            <div className="space-y-2.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                  <PlayCircle size={12} /> Continue Learning
                </span>
                <span className="text-xs font-bold text-ink/55 dark:text-cream/55">
                  {activeCourse.completionPercentage}% Complete
                </span>
              </div>

              <h2 className="text-lg sm:text-2xl font-black text-forest dark:text-white leading-snug break-words">
                {activeCourse.courseTitle}
              </h2>

              <div className="w-full max-w-md space-y-1.5">
                <div className="h-2 w-full rounded-full bg-forest/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-600 to-leaf rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(4, activeCourse.completionPercentage)}%` }}
                  />
                </div>
                <p className="text-xs text-ink/60 dark:text-cream/60 font-medium">
                  {activeCourse.completedLessons} of {activeCourse.totalLessons} lessons completed
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 shrink-0 w-full md:w-auto">
              <Link href={`/learn/${activeCourse.courseSlug}/main-video`} className="w-full sm:w-auto">
                <Button className="w-full sm:w-auto rounded-xl bg-forest hover:bg-leaf dark:bg-emerald-600 dark:hover:bg-emerald-500 px-5 py-2.5 text-xs font-bold text-white shadow-sm min-h-10 h-10">
                  <PlayCircle size={15} /> Resume Lesson
                </Button>
              </Link>
              {activeCourse.eligibleForCertificate && (
                <Link href="/dashboard/certificates" className="w-full sm:w-auto">
                  <Button
                    variant="secondary"
                    className="w-full sm:w-auto rounded-xl px-4 py-2.5 text-xs font-bold min-h-10 h-10"
                  >
                    <Award size={15} /> Certificate
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl sm:rounded-3xl bg-gradient-to-r from-forest to-[#12382a] p-6 sm:p-8 text-cream shadow-soft min-w-0">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-cream">
              <Sparkles size={13} /> Get Started
            </span>
            <h2 className="text-xl sm:text-3xl font-black text-white">Start Your Learning Today</h2>
            <p className="text-xs sm:text-sm leading-relaxed text-cream/80">
              Browse professional formulation courses designed for certified organic and herbal cosmetics with video lessons, formulation guides, and certificates.
            </p>
            <div className="pt-1">
              <Link href="/courses" className="inline-block w-full sm:w-auto">
                <Button className="w-full sm:w-auto rounded-xl bg-white px-5 py-2.5 text-xs font-bold text-forest hover:bg-cream shadow-md min-h-10 h-10">
                  Browse Course Catalog <ArrowRight size={15} />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ── EXPIRED COURSE ACCESS ALERT ── */}
      {expiredCourses.length > 0 && (
        <section className="rounded-2xl sm:rounded-3xl bg-rose-500/[0.06] p-4 sm:p-6 border border-rose-500/30 shadow-xs space-y-4 min-w-0">
          <div className="flex items-center gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-rose-600 text-white shadow-xs">
              <AlertCircle size={17} />
            </div>
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 bg-rose-500/15 px-2 py-0.5 rounded-md">
                Access Expired
              </span>
              <h2 className="text-base sm:text-lg font-black text-forest dark:text-cream mt-0.5">
                Expired Courses ({expiredCourses.length})
              </h2>
            </div>
          </div>

          <div className="grid gap-2.5">
            {expiredCourses.map((course) => (
              <div
                key={course.courseId}
                className="rounded-xl bg-white dark:bg-white/5 border border-rose-500/25 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
              >
                <div className="min-w-0">
                  <p className="font-bold text-sm text-forest dark:text-cream break-words">
                    {course.courseTitle}
                  </p>
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-0.5 font-medium break-words">
                    {course.expiresAt
                      ? `Access expired on ${formatISTDate(course.expiresAt, true)}.`
                      : "Course access duration ended."}{" "}
                    Re-enroll anytime to restore lessons & PDFs.
                  </p>
                </div>
                <Link href={`/enroll?course=${course.courseSlug}`} className="w-full sm:w-auto shrink-0">
                  <Button className="w-full sm:w-auto rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2 min-h-9 h-9 shadow-xs">
                    Re-Enroll Now <ArrowRight size={13} />
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── MAIN WORKSPACE GRID (Min-w-0 on every grid column prevents mobile overflow) ── */}
      <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr] min-w-0">
        {/* Left: My Active Courses */}
        <section className="rounded-2xl sm:rounded-3xl bg-white p-4 sm:p-6 shadow-soft dark:bg-white/[0.04] border border-forest/10 dark:border-white/10 space-y-4 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-forest/10 dark:border-white/10 pb-3.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-leaf">
                Active Enrollments
              </p>
              <h2 className="text-lg sm:text-xl font-black text-forest dark:text-cream">
                My Active Courses
              </h2>
            </div>
            <Link
              href="/dashboard/courses"
              className="text-xs font-bold text-leaf hover:underline inline-flex items-center gap-1 shrink-0"
            >
              View all <ArrowRight size={13} />
            </Link>
          </div>

          {enrolledCourses.length === 0 ? (
            <div className="rounded-2xl bg-linen dark:bg-white/5 p-8 text-center space-y-3 border border-forest/10 dark:border-white/10">
              <p className="text-sm font-semibold text-ink/70 dark:text-cream/70">
                You haven&apos;t enrolled in any courses yet.
              </p>
              <Link href="/courses" className="inline-block">
                <Button className="rounded-xl bg-forest text-white hover:bg-leaf text-xs font-bold px-5 py-2 min-h-9 h-9">
                  Explore Courses
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-3 min-w-0">
              {enrolledCourses.slice(0, 4).map((course) => (
                <div
                  key={course.courseId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 rounded-2xl border border-forest/10 dark:border-white/10 bg-linen/40 dark:bg-white/[0.02] p-3.5 sm:p-4 transition hover:border-forest/25 dark:hover:border-white/20 min-w-0 overflow-hidden"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    {course.thumbnailUrl ? (
                      <img
                        src={course.thumbnailUrl}
                        alt={course.courseTitle}
                        className="size-12 sm:size-14 rounded-xl object-cover shrink-0 border border-forest/10 dark:border-white/10"
                      />
                    ) : (
                      <div className="grid size-12 sm:size-14 place-items-center rounded-xl bg-forest/10 text-leaf shrink-0">
                        <BookOpen size={20} />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-forest dark:text-cream leading-snug line-clamp-2 break-words">
                        {course.courseTitle}
                      </h3>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink/60 dark:text-cream/60 font-medium">
                        <span>
                          {course.completedLessons}/{course.totalLessons} lessons
                        </span>
                        <span>&bull;</span>
                        <span
                          className={
                            course.eligibleForCertificate
                              ? "text-emerald-600 dark:text-emerald-400 font-bold"
                              : ""
                          }
                        >
                          {course.completionPercentage}% complete
                        </span>
                        {course.expiresAt && (
                          <>
                            <span>&bull;</span>
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              Valid till {formatISTDate(course.expiresAt, false)}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="mt-2 h-1.5 w-full max-w-[220px] rounded-full bg-forest/10 dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600 transition-all"
                          style={{ width: `${Math.max(4, course.completionPercentage)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    {activeWhatsappLinks.get(course.courseId) && (
                      <a
                        href={activeWhatsappLinks.get(course.courseId)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#008069] hover:bg-[#016B57] text-white text-xs font-semibold tracking-[0.01em] px-3.5 py-2 min-h-9 h-9 shadow-xs transition"
                      >
                        <MessageCircle size={14} /> WhatsApp
                      </a>
                    )}
                    <Link
                      href={`/learn/${course.courseSlug}/main-video`}
                      className="w-full sm:w-auto shrink-0"
                    >
                      <Button className="w-full sm:w-auto rounded-xl bg-forest text-white hover:bg-leaf dark:bg-emerald-600 dark:hover:bg-emerald-500 text-xs font-bold px-4 py-2 min-h-9 h-9 shadow-xs">
                        <PlayCircle size={14} /> Open Lesson
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Learning Shortcuts & Support */}
        <section className="space-y-4 min-w-0">
          <div className="rounded-2xl sm:rounded-3xl bg-white p-4 sm:p-6 shadow-soft dark:bg-white/[0.04] border border-forest/10 dark:border-white/10 space-y-3.5 min-w-0">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-leaf">
                Quick Access
              </p>
              <h3 className="text-lg font-black text-forest dark:text-cream">
                Learning Shortcuts
              </h3>
            </div>

            <div className="space-y-2">
              <Link
                href="/pdfs"
                className="flex items-center justify-between gap-3 rounded-xl bg-linen/70 dark:bg-white/5 p-3 hover:bg-forest/10 dark:hover:bg-white/10 transition border border-forest/5 dark:border-white/5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-400">
                    <FileText size={17} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-forest dark:text-cream truncate">
                      Course PDFs &amp; Guides
                    </p>
                    <p className="text-[11px] text-ink/55 dark:text-cream/55 truncate">
                      View, save, or download formulas
                    </p>
                  </div>
                </div>
                <ArrowRight size={14} className="text-ink/40 shrink-0" />
              </Link>

              <Link
                href="/dashboard/certificates"
                className="flex items-center justify-between gap-3 rounded-xl bg-linen/70 dark:bg-white/5 p-3 hover:bg-forest/10 dark:hover:bg-white/10 transition border border-forest/5 dark:border-white/5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400">
                    <Award size={17} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-forest dark:text-cream truncate">
                      Certificates
                    </p>
                    <p className="text-[11px] text-ink/55 dark:text-cream/55 truncate">
                      {completedCourses} eligible for download
                    </p>
                  </div>
                </div>
                <ArrowRight size={14} className="text-ink/40 shrink-0" />
              </Link>

              <Link
                href="/community"
                className="flex items-center justify-between gap-3 rounded-xl bg-linen/70 dark:bg-white/5 p-3 hover:bg-forest/10 dark:hover:bg-white/10 transition border border-forest/5 dark:border-white/5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-leaf/12 text-leaf">
                    <Users2 size={17} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-forest dark:text-cream truncate">
                      Batch Chat Groups
                    </p>
                    <p className="text-[11px] text-ink/55 dark:text-cream/55 truncate">
                      Connect with formulator peers
                    </p>
                  </div>
                </div>
                <ArrowRight size={14} className="text-ink/40 shrink-0" />
              </Link>

              <Link
                href="/dashboard/settings"
                className="flex items-center justify-between gap-3 rounded-xl bg-linen/70 dark:bg-white/5 p-3 hover:bg-forest/10 dark:hover:bg-white/10 transition border border-forest/5 dark:border-white/5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-sky-500/12 text-sky-600 dark:text-sky-400">
                    <ShieldCheck size={17} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-forest dark:text-cream truncate">
                      Payment Receipts
                    </p>
                    <p className="text-[11px] text-ink/55 dark:text-cream/55 truncate">
                      Check transaction verification
                    </p>
                  </div>
                </div>
                <ArrowRight size={14} className="text-ink/40 shrink-0" />
              </Link>
            </div>
          </div>

          {/* Direct Mentorship Card */}
          <div className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-emerald-500/[0.08] to-forest/[0.04] dark:bg-white/[0.04] p-5 border border-emerald-500/20 text-center space-y-2 min-w-0">
            <p className="text-[10px] font-bold uppercase text-leaf tracking-[0.16em]">
              Direct Mentorship
            </p>
            <p className="text-sm font-black text-forest dark:text-cream">
              Need formulation assistance?
            </p>
            <p className="text-xs text-ink/65 dark:text-cream/65 leading-relaxed">
              Our faculty responds directly in the batch chat and WhatsApp support helpline.
            </p>
            <div className="pt-2">
              <Link href="/contact" className="inline-block w-full sm:w-auto">
                <Button
                  variant="secondary"
                  className="w-full sm:w-auto rounded-xl text-xs font-bold px-4 py-2 min-h-9 h-9"
                >
                  Contact Academy Support
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
