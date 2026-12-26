"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2, List, MessageCircle, PlayCircle, Lock, X, Loader2,
  Award, Sparkles, ExternalLink, PartyPopper
} from "lucide-react";
import type { Course, Lesson } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { AntiTheft } from "@/components/course/anti-theft";
import { toggleLessonCompletion } from "@/app/actions/progress";
import { LessonDiscussion } from "@/components/course/lesson-discussion";
import { CoursePdfActions } from "@/components/course/protected-pdf-viewer";
import { getUserSavedPdfKeysAction } from "@/app/actions/saved-pdfs";

export function VideoPlayer({
  course,
  lesson,
  isEnrolled = false,
}: {
  course: Course;
  lesson: Lesson;
  isEnrolled?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [watermark, setWatermark] = useState({ x: 18, y: 18 });
  const [student, setStudent] = useState({ name: "Student", email: "student" });
  const [showPlaylist, setShowPlaylist] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [togglingCompletion, setTogglingCompletion] = useState(false);
  const [certificateCelebration, setCertificateCelebration] = useState<{
    show: boolean;
    courseTitle: string;
  } | null>(null);
  const [savedPdfKeys, setSavedPdfKeys] = useState<string[]>([]);

  const pdfResources = (course.pdfResources && course.pdfResources.length > 0)
    ? course.pdfResources
    : (course.pdfUrl ? [{ id: "pdf_primary", title: `${course.title} Formulation Handbook`, url: course.pdfUrl }] : []);

  const [videoSource, setVideoSource] = useState<{
    type: "cloudinary" | "youtube" | "bunny";
    videoUrl?: string;
    youtubeVideoId?: string;
    bunnyVideoId?: string;
    bunnyLibraryId?: string;
  } | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(true);
  const [videoError, setVideoError] = useState<string | null>(null);

  useEffect(() => {
    getUserSavedPdfKeysAction(course.slug).then((keys) => {
      setSavedPdfKeys(keys);
    }).catch(() => {});
  }, [course.slug]);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      const user = data.user;
      if (!user) return;
      setStudent({
        name: user.user_metadata?.full_name ?? user.user_metadata?.name ?? "Student",
        email: user.email ?? "student"
      });

      // Check initial lesson completion state
      if (course.id) {
        supabase
          .from("lms_progress")
          .select("completed")
          .eq("user_id", user.id)
          .eq("course_id", course.id)
          .maybeSingle()
          .then(({ data: prog }) => {
            if (prog?.completed) setIsCompleted(true);
          });
      }
    });

    const interval = window.setInterval(() => {
      setWatermark({ x: 8 + Math.random() * 68, y: 10 + Math.random() * 66 });
    }, 4200);
    return () => window.clearInterval(interval);
  }, [course.id]);

  async function handleToggleCompletion() {
    const courseId = course.id || course.slug;
    const lessonId = lesson.id || lesson.slug || "main-video";
    setTogglingCompletion(true);
    const nextState = !isCompleted;
    setIsCompleted(nextState);

    const res = await toggleLessonCompletion(courseId, lessonId, nextState);
    setTogglingCompletion(false);

    if (res && "eligibleForCertificate" in res && res.eligibleForCertificate) {
      setCertificateCelebration({
        show: true,
        courseTitle: res.courseTitle || course.title,
      });
    }
  }

  // Active watch heartbeat tracking
  useEffect(() => {
    if (!videoSource) return;

    // Send watch heartbeat every 20 seconds
    const interval = window.setInterval(() => {
      fetch("/api/log/watch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseSlug: course.slug,
          lessonSlug: lesson.slug,
          videoType: videoSource.type,
          watchDurationSeconds: 20,
          completed: false,
        }),
      }).catch(() => {});
    }, 20000);

    // Listen for ended message from Bunny iframe or player embed
    function handleMessage(event: MessageEvent) {
      if (
        event.data === "ended" ||
        event.data?.type === "ended" ||
        event.data?.event === "ended"
      ) {
        if (!isCompleted) {
          handleToggleCompletion();
        }
      }
    }

    window.addEventListener("message", handleMessage);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("message", handleMessage);
    };
  }, [videoSource, course.slug, lesson.slug, isCompleted]);

  useEffect(() => {
    let active = true;
    setLoadingVideo(true);
    setVideoError(null);
    setVideoSource(null);

    const isFree = course.price === 0 || lesson.is_preview === true;

    if (isFree) {
      const getYtId = (url?: string) => {
        if (!url) return "";
        return (
          url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/)?.[1] ??
          url.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1] ??
          url.match(/embed\/([a-zA-Z0-9_-]+)/)?.[1] ??
          url
        );
      };

      const ytId = lesson.videoId || getYtId(course.youtubeUrl);
      if (lesson.bunnyVideoId) {
        setVideoSource({
          type: "bunny",
          bunnyVideoId: lesson.bunnyVideoId,
          bunnyLibraryId: lesson.bunnyLibraryId,
        });
      } else if (ytId) {
        setVideoSource({
          type: "youtube",
          youtubeVideoId: ytId,
        });
      } else {
        setVideoError("No video linked yet for this class.");
      }
      setLoadingVideo(false);
      return;
    }

    fetch(`/api/video/stream?courseSlug=${encodeURIComponent(course.slug)}&lessonSlug=${encodeURIComponent(lesson.slug)}`)
      .then((res) => {
        if (!res.ok) {
          if (res.status === 401) {
            window.location.href = `/login?redirectTo=${encodeURIComponent(window.location.pathname)}`;
            return null;
          }
          return res.json().then((d) => {
            throw new Error(d.error || "Unable to play video for this course.");
          });
        }
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        setVideoSource(data);
        setLoadingVideo(false);
      })
      .catch((err) => {
        if (!active) return;
        setVideoError(err.message);
        setLoadingVideo(false);
      });

    return () => {
      active = false;
    };
  }, [course.slug, lesson.slug]);

  const PlaylistPanel = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/10 p-4">
        <h2 className="text-lg font-black">Lesson playlist</h2>
        <button
          onClick={() => setShowPlaylist(false)}
          className="grid size-8 place-items-center rounded-full bg-white/10 text-cream lg:hidden"
        >
          <X size={16} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {course.modules.map((module, idx) => (
          <div key={`${module.title}-${idx}`}>
            <h3 className="mb-2 text-sm font-bold text-moss">{module.title}</h3>
            {module.lessons.map((item) => (
              <a
                key={item.slug}
                href={`/learn/${course.slug}/${item.slug}`}
                className={`mb-2 flex items-center justify-between rounded-2xl p-3 text-sm font-semibold ${
                  item.slug === lesson.slug
                    ? "bg-leaf text-white"
                    : "bg-white/8 text-cream/75 hover:bg-white/15"
                }`}
              >
                <span className="flex items-center gap-2">
                  {item.is_preview ? <PlayCircle size={16} /> : <Lock size={16} />}
                  <span className="line-clamp-1">{item.title}</span>
                </span>
                <span className="shrink-0 text-xs">{item.duration}</span>
              </a>
            ))}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col bg-[#07140f] text-cream lg:grid lg:grid-cols-[1fr_360px] min-h-[calc(100vh-4rem)]">
      {/* Main video area */}
      <main className="flex flex-col">
        {/* Certificate Unlocked Celebration Modal / Banner */}
        {certificateCelebration && certificateCelebration.show && (
          <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl animate-in slide-in-from-top duration-500">
            <div className="flex items-center gap-3">
              <div className="grid size-11 place-items-center rounded-2xl bg-white/20 text-white shadow-inner shrink-0">
                <Award size={24} />
              </div>
              <div>
                <p className="font-black text-sm sm:text-base flex items-center gap-1.5">
                  <span>🎉 Certificate Unlocked!</span>
                  <span className="rounded-full bg-white/25 text-[10px] font-black px-2 py-0.5">Verified</span>
                </p>
                <p className="text-xs text-white/90 mt-0.5 leading-snug">
                  Congratulations! You have completed over 70% of <strong>{certificateCelebration.courseTitle}</strong>. Your verifiable certificate is ready.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
              <Link
                href="/dashboard/certificates"
                className="inline-flex items-center gap-1.5 rounded-full bg-white text-forest hover:bg-cream px-4 py-2 text-xs font-black shadow-md transition active:scale-95"
              >
                <Sparkles size={14} className="text-leaf" /> View Certificate →
              </Link>
              <button
                onClick={() => setCertificateCelebration(null)}
                className="grid size-8 place-items-center rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                title="Dismiss"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        {/* Video Container */}
        <div
          className="relative w-full bg-black flex items-center justify-center"
          style={{ aspectRatio: "16/9" }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {loadingVideo ? (
            <div className="text-center space-y-3">
              <Loader2 className="mx-auto animate-spin text-leaf" size={32} />
              <p className="text-sm font-bold text-cream/70">Securing stream...</p>
            </div>
          ) : videoError ? (
            <div className="text-center p-6 max-w-md space-y-3">
              <div className="text-clay text-3xl">⚠️</div>
              <p className="text-sm font-bold text-red-400">{videoError}</p>
              {videoError.toLowerCase().includes("expired") && (
                <Link
                  href={`/enroll?course=${course.slug}`}
                  className="inline-flex items-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2 text-xs font-black transition"
                >
                  Re-Enroll Now →
                </Link>
              )}
            </div>
          ) : videoSource?.type === "cloudinary" ? (
            <video
              ref={videoRef}
              className="h-full w-full object-contain"
              src={videoSource.videoUrl}
              controls
              controlsList="nodownload"
              playsInline
              disablePictureInPicture
              onEnded={() => {
                if (!isCompleted) handleToggleCompletion();
              }}
            />
          ) : videoSource?.type === "bunny" ? (
            <iframe
              className="h-full w-full border-0"
              src={`https://iframe.mediadelivery.net/embed/${videoSource.bunnyLibraryId}/${videoSource.bunnyVideoId}?autoplay=true&responsive=true`}
              title={lesson.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : videoSource?.type === "youtube" ? (
            <iframe
              className="h-full w-full"
              src={`https://www.youtube-nocookie.com/embed/${videoSource.youtubeVideoId}?rel=0&modestbranding=1&playsinline=1&disablekb=1`}
              title={lesson.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : (
            <div className="text-center text-sm text-cream/60">No video source available.</div>
          )}

          <div
            className="pointer-events-none absolute rounded-full bg-white/12 px-4 py-2 text-xs font-bold text-white/70 backdrop-blur transition-all duration-1000"
            style={{ left: `${watermark.x}%`, top: `${watermark.y}%` }}
          >
            {student.name} - {student.email}
          </div>
        </div>

        {/* Mobile: playlist toggle button */}
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3 lg:hidden">
          <p className="flex-1 text-sm font-bold text-moss truncate">{course.title}</p>
          <button
            onClick={() => setShowPlaylist(true)}
            className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-cream hover:bg-white/15 transition cursor-pointer"
          >
            <List size={15} /> Lessons
          </button>
        </div>

        {/* Info below video */}
        <div className="p-4 sm:p-6">
          <p className="hidden text-sm font-bold uppercase tracking-[0.18em] text-moss lg:block">{course.title}</p>
          <h1 className="mt-1 text-xl font-black sm:text-2xl">{lesson.title}</h1>
          <div className="mt-4 flex flex-col sm:flex-row flex-wrap gap-2.5 sm:gap-3">
            <Button
              onClick={handleToggleCompletion}
              disabled={togglingCompletion}
              className={`w-full sm:w-auto py-2.5 sm:py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                isCompleted
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-leaf hover:bg-moss text-white"
              }`}
            >
              {togglingCompletion ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              {isCompleted ? "Completed ✅" : "Mark complete"}
            </Button>
            {pdfResources.length > 0 && (
              <CoursePdfActions
                courseId={course.id}
                courseSlug={course.slug}
                courseTitle={course.title}
                pdfs={pdfResources}
                hasAccess={isEnrolled || course.price === 0}
                initialSavedKeys={savedPdfKeys}
                viewerEmail={student.email !== "student" ? student.email : null}
                variant="player"
              />
            )}
            {isEnrolled && course.whatsappGroupLink && (
              <a
                href={course.whatsappGroupLink}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#008069] hover:bg-[#016B57] px-5 py-2.5 sm:py-2 text-xs sm:text-sm font-semibold tracking-[0.01em] text-white shadow-sm transition active:scale-[0.98]"
              >
                <MessageCircle size={16} />
                Join Batch WhatsApp Group
              </a>
            )}
          </div>

          {/* Discussion */}
          <LessonDiscussion
            courseSlug={course.slug}
            lessonSlug={lesson.slug}
            isEnrolled={isEnrolled}
          />

          {/* Bottom padding for mobile nav */}
          <div className="h-20 lg:hidden" />
        </div>
      </main>

      {/* Desktop sidebar — always visible */}
      <aside className="hidden border-l border-white/10 bg-white/[0.04] lg:flex lg:flex-col">
        <PlaylistPanel />
      </aside>

      {/* Mobile playlist drawer */}
      {showPlaylist && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setShowPlaylist(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div
            className="absolute bottom-0 left-0 right-0 max-h-[80vh] flex flex-col overflow-hidden rounded-t-3xl bg-[#0e1f18] pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <PlaylistPanel />
          </div>
        </div>
      )}

      {/* Global Anti-Theft Wrapper */}
      <AntiTheft />
    </div>
  );
}
