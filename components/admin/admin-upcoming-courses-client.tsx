"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Calendar, CheckCircle2, Clock, Edit3, Eye, EyeOff, IndianRupee,
  Loader2, MessageCircle, Pencil, PlayCircle, Plus, Sparkles, Upload, Users, Video
} from "lucide-react";
import { formatCurrency, formatISTDate, isLaunchDateInFutureIST } from "@/lib/utils";
import { EditCourseModal } from "@/components/admin/course-create-form";
import { AddCourseModal } from "@/components/admin/course-create-form";
import { CourseUploadOverlay } from "@/components/admin/course-upload-overlay";
import { useBunnyUploads } from "@/components/admin/bunny-upload-context";
import { toggleCourseVisibility } from "@/app/actions/courses";

export type UpcomingCourseItem = {
  id: string;
  slug: string;
  title: string;
  description: string;
  thumbnail_url: string | null;
  youtube_url: string | null;
  bunny_video_id: string | null;
  pdf_url: string | null;
  pdf_resources?: any;
  price_inr: number;
  price_1year_inr?: number | null;
  duration_variants?: any;
  published: boolean;
  sort_order: number;
  created_at: string;
  availability_status: string;
  launch_date: string | null;
  whatsapp_group_link?: string | null;
  preBookCount: number;
  totalRevenueInr: number;
  pendingRequestsCount: number;
};

export function AdminUpcomingCoursesClient({
  courses,
}: {
  courses: UpcomingCourseItem[];
}) {
  const { jobs: bunnyJobs } = useBunnyUploads();
  const [editingCourse, setEditingCourse] = useState<UpcomingCourseItem | null>(null);

  const totalPreBookings = courses.reduce((sum, c) => sum + c.preBookCount, 0);
  const totalPreBookingRevenue = courses.reduce((sum, c) => sum + c.totalRevenueInr, 0);
  const totalPending = courses.reduce((sum, c) => sum + c.pendingRequestsCount, 0);

  return (
    <div className="space-y-6">
      {/* Overview Metric Stats */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-2xl bg-white dark:bg-white/5 border border-forest/10 dark:border-white/10 p-5 shadow-soft">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
            <Sparkles size={13} /> Upcoming Courses
          </p>
          <p className="mt-1 text-2xl font-black text-forest dark:text-cream">{courses.length}</p>
          <p className="text-[11px] text-ink/50 dark:text-cream/50 mt-0.5">Open for pre-booking</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-white/5 border border-forest/10 dark:border-white/10 p-5 shadow-soft">
          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <Users size={13} /> Paid Pre-Bookings
          </p>
          <p className="mt-1 text-2xl font-black text-forest dark:text-cream">{totalPreBookings}</p>
          <p className="text-[11px] text-ink/50 dark:text-cream/50 mt-0.5">Students enrolled</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-white/5 border border-forest/10 dark:border-white/10 p-5 shadow-soft">
          <p className="text-[10px] font-bold uppercase tracking-wider text-leaf dark:text-leaf flex items-center gap-1.5">
            <IndianRupee size={13} /> Pre-Booking Revenue
          </p>
          <p className="mt-1 text-2xl font-black text-forest dark:text-cream">{formatCurrency(totalPreBookingRevenue)}</p>
          <p className="text-[11px] text-ink/50 dark:text-cream/50 mt-0.5">Collected from early registrations</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-white/5 border border-forest/10 dark:border-white/10 p-5 shadow-soft">
          <p className="text-[10px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400 flex items-center gap-1.5">
            <Clock size={13} /> Pending Verifications
          </p>
          <p className="mt-1 text-2xl font-black text-forest dark:text-cream">{totalPending}</p>
          <p className="text-[11px] text-ink/50 dark:text-cream/50 mt-0.5">Awaiting review in Enrollments</p>
        </div>
      </div>

      {/* Main List */}
      {courses.length === 0 ? (
        <div className="rounded-[2.5rem] bg-white dark:bg-white/5 border border-forest/10 dark:border-white/10 p-12 text-center space-y-4 shadow-soft">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-amber-500/10 text-amber-500">
            <Clock size={28} />
          </div>
          <div>
            <h3 className="text-lg font-black text-forest dark:text-cream">No Upcoming Courses Created Yet</h3>
            <p className="text-xs text-ink/60 dark:text-cream/60 max-w-md mx-auto mt-1 leading-relaxed">
              Create an upcoming course with a future launch date to start accepting pre-bookings before uploading video files.
            </p>
          </div>
          <div className="pt-2">
            <AddCourseModal defaultUpcoming />
          </div>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => {
            const uploadJob = bunnyJobs[course.id];
            const isUploadingActive = Boolean(uploadJob && uploadJob.stage !== "published");
            const hasVideo = Boolean(course.youtube_url || course.bunny_video_id || uploadJob?.videoId);
            const isFuture = isLaunchDateInFutureIST(course.launch_date);

            return (
              <div
                key={course.id}
                className="group relative flex flex-col overflow-hidden rounded-[2rem] border border-forest/10 dark:border-white/10 bg-white dark:bg-white/5 shadow-soft hover:shadow-glass transition"
              >
                {/* Edge-to-Edge Uniform Thumbnail */}
                <div className="relative aspect-square w-full bg-linen/50 dark:bg-black/30 overflow-hidden">
                  {course.thumbnail_url ? (
                    <img
                      src={course.thumbnail_url}
                      alt={course.title}
                      className={`block h-full w-full object-cover object-center transition-all duration-500 ${
                        isUploadingActive ? "grayscale opacity-45" : "group-hover:scale-[1.03]"
                      }`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-ink/30 dark:text-cream/30">
                      <Sparkles size={32} />
                    </div>
                  )}

                  <CourseUploadOverlay courseId={course.id} />
                </div>

                {/* Card Content */}
                <div className="flex flex-col flex-1 p-5 space-y-3">
                  {/* Status Badges — cleanly below thumbnail */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="rounded-full bg-amber-500 text-white text-[10px] font-black px-2.5 py-0.5 flex items-center gap-1">
                      <Sparkles size={10} /> Pre-Booking Open
                    </span>
                    <span className={`rounded-full text-white text-[10px] font-black px-2.5 py-0.5 flex items-center gap-1 ${
                      hasVideo ? "bg-emerald-600" : "bg-amber-600"
                    }`}>
                      <Video size={10} /> {hasVideo ? "Videos Linked" : "Videos Pending"}
                    </span>
                    {!course.published && (
                      <span className="rounded-full bg-red-600 text-white text-[10px] font-black px-2.5 py-0.5 flex items-center gap-1">
                        <EyeOff size={10} /> Draft
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="font-black text-forest dark:text-cream text-base leading-snug line-clamp-2">
                      {course.title}
                    </h3>

                    {/* Launch Date Tag */}
                    <div className="mt-2 flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 dark:bg-amber-400/10 px-3 py-1.5 rounded-xl border border-amber-500/20 w-fit">
                      <Calendar size={13} className="text-amber-500 shrink-0" />
                      <span>
                        {course.launch_date ? `Launches ${formatISTDate(course.launch_date, true)}` : "Launch date not configured"}
                      </span>
                    </div>

                    {/* WhatsApp Group Link Status */}
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-bold">
                      {course.whatsapp_group_link ? (
                        <a
                          href={course.whatsapp_group_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 px-2.5 py-1 hover:bg-emerald-500/25 transition"
                        >
                          <MessageCircle size={12} className="text-[#25D366]" />
                          <span>WhatsApp Group Linked</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingCourse(course)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/40 px-2.5 py-1 hover:bg-red-500/20 transition cursor-pointer"
                        >
                          <MessageCircle size={12} />
                          <span>Required: Add WhatsApp Group Link *</span>
                        </button>
                      )}
                    </div>

                    {course.description && (
                      <p className="mt-2 text-xs text-ink/60 dark:text-cream/60 line-clamp-2">
                        {course.description}
                      </p>
                    )}
                  </div>

                  {/* Pre-Booking Performance Stats */}
                  <div className="grid grid-cols-3 gap-2 py-3 px-3.5 rounded-2xl bg-linen dark:bg-white/5 border border-forest/10 dark:border-white/10 text-center">
                    <div>
                      <p className="text-[10px] font-bold text-ink/50 dark:text-cream/50 uppercase">Enrolled</p>
                      <p className="text-base font-black text-forest dark:text-cream">{course.preBookCount}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-ink/50 dark:text-cream/50 uppercase">Fee</p>
                      <p className="text-base font-black text-forest dark:text-cream">{formatCurrency(course.price_inr)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-ink/50 dark:text-cream/50 uppercase">Revenue</p>
                      <p className="text-base font-black text-emerald-600 dark:text-emerald-400">{formatCurrency(course.totalRevenueInr)}</p>
                    </div>
                  </div>

                  {/* Quick Action Buttons */}
                  <div className="flex items-center gap-2 pt-1 mt-auto">
                    <button
                      type="button"
                      onClick={() => setEditingCourse(course)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-forest hover:bg-leaf text-white px-4 py-2.5 text-xs font-black shadow-sm transition active:scale-95 cursor-pointer"
                    >
                      <Pencil size={13} /> Edit / Upload Videos
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await toggleCourseVisibility(course.id, !course.published);
                        if (res.error) alert("Failed to update visibility: " + res.error);
                        else window.location.reload();
                      }}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-2 text-xs font-bold border transition cursor-pointer ${
                        course.published
                          ? "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                          : "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                      }`}
                      title={course.published ? "Hide from public catalog" : "Show in public catalog"}
                    >
                      {course.published ? <EyeOff size={13} /> : <Eye size={13} />}
                      <span>{course.published ? "Hide" : "Show"}</span>
                    </button>

                    <Link
                      href={`/courses/${course.slug}`}
                      target="_blank"
                      className="grid size-9 place-items-center rounded-full bg-forest/5 hover:bg-forest/10 dark:bg-white/10 text-forest dark:text-cream transition cursor-pointer"
                      title="Preview public course details page"
                    >
                      <Eye size={15} />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Course Modal */}
      {editingCourse && (
        <EditCourseModal
          course={{
            id: editingCourse.id,
            slug: editingCourse.slug,
            title: editingCourse.title,
            youtubeUrl: editingCourse.youtube_url ?? "",
            bunnyVideoId: editingCourse.bunny_video_id ?? "",
            pdfUrl: editingCourse.pdf_url ?? "",
            pdfResources: editingCourse.pdf_resources,
            price: editingCourse.price_inr,
            price1Year: editingCourse.price_1year_inr ? Number(editingCourse.price_1year_inr) : undefined,
            durationVariants: editingCourse.duration_variants,
            published: editingCourse.published ?? true,
            thumbnailUrl: editingCourse.thumbnail_url ?? "",
            description: editingCourse.description ?? "",
            sortOrder: editingCourse.sort_order ?? 1,
            availabilityStatus: "upcoming",
            launchDate: editingCourse.launch_date,
            whatsappGroupLink: editingCourse.whatsapp_group_link || "",
          }}
          onDone={() => setEditingCourse(null)}
        />
      )}
    </div>
  );
}
