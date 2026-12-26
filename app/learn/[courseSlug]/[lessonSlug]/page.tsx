import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Calendar, CheckCircle2, Clock, Lock, ArrowLeft, ShieldCheck, Sparkles, AlertCircle, RotateCcw, MessageCircle } from "lucide-react";
import { VideoPlayer } from "@/components/course/video-player";
import { getCourseBySlug, formatISTDate, isLaunchDateInFutureIST } from "@/lib/course-data";
import { getCourseWhatsappLinkFallback } from "@/lib/course-whatsapp";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import {
  getEffectiveEnrollmentExpiry,
  isEnrollmentExpired,
  resolveEnrollmentWithRequestFallback,
} from "@/lib/enrollment-expiry";

export const dynamic = "force-dynamic";

export default async function LearnPage({
  params,
}: {
  params: Promise<{ courseSlug: string; lessonSlug: string }>;
}) {
  const { courseSlug, lessonSlug } = await params;
  const supabase = await createClient();

  const course = await getCourseBySlug(courseSlug, true);
  if (!course) notFound();

  let lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.slug === lessonSlug);
  if (!lesson) {
    lesson = course.modules[0]?.lessons[0];
  }
  if (!lesson) notFound();

  const { data: { user } } = await supabase.auth.getUser();

  // Check admin role (recognizes both ADMIN_EMAILS and database role)
  let isAdmin = false;
  if (user) {
    isAdmin = await checkUserIsAdmin(user.id, user.email);
  }

  // 1. Check for Upcoming Course Launch Date Lock
  const isUpcomingLocked =
    course.isUpcoming &&
    isLaunchDateInFutureIST(course.launchDate) &&
    !isAdmin;

  if (isUpcomingLocked) {
    let isEnrolled = false;
    let whatsappGroupLink: string | null = null;
    if (user && course.id) {
      const admin = createAdminClient();
      const { data: enrollment } = await admin
        .from("lms_enrollments")
        .select("id")
        .eq("user_id", user.id)
        .eq("course_id", course.id)
        .eq("status", "active")
        .maybeSingle();
      isEnrolled = Boolean(enrollment);

      if (isEnrolled) {
        const { data: courseRow } = await admin
          .from("lms_courses")
          .select("*")
          .eq("id", course.id)
          .maybeSingle();
        whatsappGroupLink = getCourseWhatsappLinkFallback(
          course.id,
          (courseRow as any)?.whatsapp_group_link ?? null
        );
      }
    }

    const formattedLaunch = formatISTDate(course.launchDate, true);

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07140f] text-cream p-4 sm:p-6">
        <div className="w-full max-w-lg rounded-[2.5rem] bg-[#0c1f17] border border-white/10 p-6 sm:p-8 text-center space-y-6 shadow-2xl animate-in fade-in">
          {/* Header Badge */}
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/15 px-4 py-1.5 text-xs font-black text-amber-400 border border-amber-500/30">
            <Clock size={14} /> Course Launches Soon
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-black text-white">{course.title}</h1>
            <p className="text-xs sm:text-sm text-cream/70">
              Formulation masterclass by Charan Organics Academy
            </p>
          </div>

          {/* Launch Date Information Card */}
          <div className="rounded-2xl bg-white/5 border border-white/10 p-5 space-y-2 text-left">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
              <Calendar size={15} /> Official Launch Date (IST)
            </div>
            <p className="text-lg font-black text-white">
              {formattedLaunch || "To be announced shortly"}
            </p>
            <p className="text-xs text-cream/60 leading-relaxed">
              Video lessons, formulation guides, and batch scaling materials remain locked until the launch date.
            </p>
          </div>

          {/* Status for Pre-booked vs Unenrolled User */}
          {isEnrolled ? (
            <div className="space-y-3">
              <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 p-4 text-left flex items-start gap-3">
                <CheckCircle2 size={20} className="text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-black text-emerald-300">
                    Pre-Booking Confirmed & Active
                  </p>
                  <p className="text-xs text-cream/80 mt-0.5">
                    Your seat is reserved! On the launch date, your video access will unlock automatically with zero additional steps.
                  </p>
                </div>
              </div>

              {whatsappGroupLink && (
                <a
                  href={whatsappGroupLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full min-h-11 items-center justify-center gap-2 rounded-full bg-[#008069] hover:bg-[#016B57] text-white px-6 py-3 text-sm font-semibold tracking-[0.01em] shadow-md transition active:scale-[0.98]"
                >
                  <MessageCircle size={18} /> Join Batch WhatsApp Group
                </a>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-amber-200/90 font-medium">
                Reserve your spot early at the pre-booking rate before regular pricing applies!
              </p>
              <Link
                href={`/courses/${courseSlug}`}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-3.5 text-sm font-bold shadow-lg transition"
              >
                <Sparkles size={16} /> Pre-Book Course Now
              </Link>
            </div>
          )}

          <div className="pt-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-cream/60 hover:text-white transition"
            >
              <ArrowLeft size={14} /> Back to Homepage
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // A class is FREE if course price is 0 OR if the lesson is marked as a free preview
  const isFree = course.price === 0 || lesson.is_preview === true;

  // Paid, non-preview lessons require login + active non-expired enrollment (or admin status)
  if (!isFree && !isAdmin) {
    if (!user) {
      redirect(`/login?redirectTo=/learn/${courseSlug}/${lessonSlug}`);
    }

    if (course.id) {
      const admin = createAdminClient();
      const { data: rawEnrollment } = await admin
        .from("lms_enrollments")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", course.id)
        .maybeSingle();

      const enrollment = await resolveEnrollmentWithRequestFallback(admin, rawEnrollment);

      const expired = Boolean(
        enrollment &&
          (enrollment.status === "expired" ||
            (enrollment.status === "active" && isEnrollmentExpired(enrollment)))
      );

      if (expired) {
        const expiredAt = getEffectiveEnrollmentExpiry(enrollment);
        const formattedExpiry = expiredAt ? formatISTDate(expiredAt, true) : null;

        return (
          <div className="flex min-h-screen items-center justify-center bg-[#07140f] text-cream p-4 sm:p-6">
            <div className="w-full max-w-lg rounded-[2.5rem] bg-[#0c1f17] border border-rose-500/30 p-6 sm:p-8 text-center space-y-6 shadow-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-rose-500/15 px-4 py-1.5 text-xs font-black text-rose-400 border border-rose-500/30">
                <AlertCircle size={14} /> Course Access Expired
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl sm:text-3xl font-black text-white">{course.title}</h1>
                <p className="text-xs sm:text-sm text-cream/70">
                  Your access duration for this course has ended.
                </p>
              </div>

              <div className="rounded-2xl bg-white/5 border border-white/10 p-5 space-y-2 text-left">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
                  <Clock size={15} /> Access Expired
                </div>
                <p className="text-base font-black text-white">
                  {formattedExpiry ? `Expired on ${formattedExpiry}` : "Access Duration Ended"}
                </p>
                <p className="text-xs text-cream/65 leading-relaxed">
                  Video lessons and formulation PDF downloads are no longer active for your account. If you would like to continue learning, you can enroll in this course again below.
                </p>
              </div>

              <div className="space-y-3">
                <Link
                  href={`/enroll?course=${courseSlug}`}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-3.5 text-sm font-black shadow-lg transition"
                >
                  <RotateCcw size={16} /> Enroll Again to Restore Access
                </Link>
                <Link
                  href={`/courses/${courseSlug}`}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white/10 hover:bg-white/15 text-cream px-6 py-3 text-xs font-bold transition"
                >
                  View Course Details
                </Link>
              </div>

              <div className="pt-1">
                <Link
                  href="/dashboard/courses"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-cream/60 hover:text-white transition"
                >
                  <ArrowLeft size={14} /> Back to My Courses
                </Link>
              </div>
            </div>
          </div>
        );
      }

      if (!enrollment) {
        const { data: req } = await admin
          .from("lms_enrollment_requests")
          .select("id, status, course_ids, selected_all")
          .eq("user_id", user.id)
          .in("status", ["approved", "active"])
          .maybeSingle();

        const hasApprovedRequest =
          req &&
          (req.selected_all ||
            (Array.isArray(req.course_ids) && req.course_ids.includes(course.id)));

        if (!hasApprovedRequest) {
          redirect(`/courses/${courseSlug}?restricted=true`);
        }
      } else if (enrollment.status !== "active") {
        redirect(`/courses/${courseSlug}?restricted=true`);
      }
    }
  }

  // If video not linked yet — show a friendly message
  if (!lesson.videoId && !lesson.bunnyVideoId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07140f] text-cream">
        <div className="text-center px-6">
          <div className="text-6xl mb-6">🎬</div>
          <h1 className="text-2xl font-black">Video Coming Soon</h1>
          <p className="mt-3 text-cream/60 text-sm">
            The instructor is uploading this lesson. Check back shortly.
          </p>
          <a
            href={`/courses/${courseSlug}`}
            className="mt-6 inline-block rounded-full bg-leaf px-6 py-3 text-sm font-bold text-white hover:bg-moss transition"
          >
            Back to course
          </a>
        </div>
      </div>
    );
  }

  let isEnrolled = isAdmin || isFree;
  if (!isEnrolled && user && course.id) {
    const admin = createAdminClient();
    const { data: rawEnrollment } = await admin
      .from("lms_enrollments")
      .select("*")
      .eq("user_id", user.id)
      .eq("course_id", course.id)
      .maybeSingle();

    const enrollment = await resolveEnrollmentWithRequestFallback(admin, rawEnrollment);
    if (enrollment) {
      isEnrolled = enrollment.status === "active" && !isEnrollmentExpired(enrollment);
    } else {
      const { data: reqs } = await admin
        .from("lms_enrollment_requests")
        .select("id, status, course_ids, selected_all")
        .eq("user_id", user.id)
        .in("status", ["approved", "active"]);

      isEnrolled = Boolean(
        (reqs ?? []).some(
          (req: any) =>
            req.selected_all ||
            (Array.isArray(req.course_ids) && req.course_ids.includes(course.id))
        )
      );
    }
  }

  let courseWithWhatsapp = course;
  if (isEnrolled && course.id) {
    const admin = createAdminClient();
    const { data: courseRow } = await admin
      .from("lms_courses")
      .select("*")
      .eq("id", course.id)
      .maybeSingle();
    const waLink = getCourseWhatsappLinkFallback(
      course.id,
      (courseRow as any)?.whatsapp_group_link ?? null
    );
    if (waLink) {
      courseWithWhatsapp = { ...course, whatsappGroupLink: waLink };
    }
  }

  return <VideoPlayer course={courseWithWhatsapp} lesson={lesson} isEnrolled={isEnrolled} />;
}
