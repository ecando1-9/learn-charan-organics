"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, AlertTriangle, X, UploadCloud } from "lucide-react";
import { uploadVideoToBunnyTus, type BunnyTusSession } from "@/lib/bunny-tus-client";

export type BunnyAutoPublishMode = "after_encoding" | "on_upload";

export type BunnyUploadJob = {
  courseId: string;
  courseTitle: string;
  videoId: string;
  libraryId: string;
  stage: "uploading" | "encoding" | "publishing" | "published" | "error";
  progress: number; // 0..100
  loadedBytes: number;
  totalBytes: number;
  error?: string;
  desiredPublished: boolean;
  autoPublishMode: BunnyAutoPublishMode;
  isNewCourse: boolean;
  startedAt: number;
};

type StartBunnyUploadParams = {
  courseId: string;
  courseTitle: string;
  file: File;
  session: BunnyTusSession;
  desiredPublished: boolean;
  autoPublishMode: BunnyAutoPublishMode;
  isNewCourse: boolean;
};

type BunnyUploadContextValue = {
  jobs: Record<string, BunnyUploadJob>;
  startUpload: (params: StartBunnyUploadParams) => void;
  cancelUpload: (courseId: string) => void;
  dismissJob: (courseId: string) => void;
};

const BunnyUploadContext = createContext<BunnyUploadContextValue | null>(null);

export function formatBytesCompact(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function BunnyUploadProvider({ children }: { children: React.ReactNode }) {
  const [jobs, setJobs] = useState<Record<string, BunnyUploadJob>>({});
  const abortControllersRef = useRef<Record<string, AbortController>>({});
  const pollTimersRef = useRef<Record<string, ReturnType<typeof setInterval>>>({});
  const router = useRouter();

  const updateJob = useCallback((courseId: string, patch: Partial<BunnyUploadJob>) => {
    setJobs((prev) => {
      const existing = prev[courseId];
      if (!existing) return prev;
      return { ...prev, [courseId]: { ...existing, ...patch } };
    });
  }, []);

  const stopPolling = useCallback((courseId: string) => {
    const timer = pollTimersRef.current[courseId];
    if (timer) {
      clearInterval(timer);
      delete pollTimersRef.current[courseId];
    }
  }, []);

  // Warn admin if they try to close/refresh the browser tab while actively uploading bytes
  useEffect(() => {
    const hasActiveUpload = Object.values(jobs).some((j) => j.stage === "uploading");
    if (!hasActiveUpload) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue =
        "A course video is still uploading to Bunny Stream. Closing this tab will stop the upload.";
      return e.returnValue;
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [jobs]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      Object.values(pollTimersRef.current).forEach((t) => clearInterval(t));
      Object.values(abortControllersRef.current).forEach((c) => c.abort());
    };
  }, []);

  const finalizeAndPublish = useCallback(
    async (params: {
      courseId: string;
      videoId: string;
      desiredPublished: boolean;
      isNewCourse: boolean;
    }) => {
      updateJob(params.courseId, { stage: "publishing", progress: 100 });
      try {
        const res = await fetch("/api/admin/bunny/complete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseId: params.courseId,
            videoId: params.videoId,
            action: "publish",
            desiredPublished: params.desiredPublished,
            isNewCourse: params.isNewCourse,
          }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || "Failed to publish course after video upload.");
        }

        updateJob(params.courseId, { stage: "published", progress: 100 });
        router.refresh();
      } catch (err: any) {
        updateJob(params.courseId, {
          stage: "error",
          error: err?.message || "Video uploaded, but auto-publish failed.",
        });
      }
    },
    [router, updateJob]
  );

  const pollBunnyEncoding = useCallback(
    (params: {
      courseId: string;
      videoId: string;
      desiredPublished: boolean;
      isNewCourse: boolean;
    }) => {
      stopPolling(params.courseId);
      updateJob(params.courseId, { stage: "encoding", progress: 0 });

      let attempts = 0;
      const MAX_POLLS = 180; // up to 15 minutes at 5s intervals

      const runCheck = async () => {
        attempts += 1;
        if (attempts > MAX_POLLS) {
          stopPolling(params.courseId);
          // Safe fallback: leave as draft with video linked so admin can publish once ready
          updateJob(params.courseId, {
            stage: "error",
            error:
              "Video uploaded to Bunny Stream and is still processing. Refresh later and click Unhide once ready.",
          });
          return;
        }

        try {
          const res = await fetch("/api/admin/bunny/complete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              courseId: params.courseId,
              videoId: params.videoId,
              action: "status",
              desiredPublished: params.desiredPublished,
              isNewCourse: params.isNewCourse,
            }),
          });

          if (!res.ok) return;
          const json = (await res.json()) as {
            status?: number;
            encodeProgress?: number;
          };

          const st = Number(json.status ?? 0);
          const enc = Math.max(0, Math.min(100, Number(json.encodeProgress ?? 0)));

          if (st === 4) {
            stopPolling(params.courseId);
            await finalizeAndPublish(params);
          } else if (st === 5 || st === 6) {
            stopPolling(params.courseId);
            updateJob(params.courseId, {
              stage: "error",
              error: "Bunny Stream reported a processing error for this video.",
            });
          } else {
            updateJob(params.courseId, { stage: "encoding", progress: enc });
          }
        } catch {
          // Transient polling error — keep polling
        }
      };

      runCheck();
      pollTimersRef.current[params.courseId] = setInterval(runCheck, 5000);
    },
    [finalizeAndPublish, stopPolling, updateJob]
  );

  const startUpload = useCallback(
    ({
      courseId,
      courseTitle,
      file,
      session,
      desiredPublished,
      autoPublishMode,
      isNewCourse,
    }: StartBunnyUploadParams) => {
      // Abort any prior upload for this same course
      abortControllersRef.current[courseId]?.abort();
      stopPolling(courseId);

      const controller = new AbortController();
      abortControllersRef.current[courseId] = controller;

      setJobs((prev) => ({
        ...prev,
        [courseId]: {
          courseId,
          courseTitle,
          videoId: session.videoId,
          libraryId: session.libraryId,
          stage: "uploading",
          progress: 0,
          loadedBytes: 0,
          totalBytes: file.size,
          desiredPublished,
          autoPublishMode,
          isNewCourse,
          startedAt: Date.now(),
        },
      }));

      uploadVideoToBunnyTus({
        file,
        title: courseTitle,
        session,
        signal: controller.signal,
        onProgress: ({ loadedBytes, totalBytes, percent }) => {
          updateJob(courseId, {
            stage: "uploading",
            loadedBytes,
            totalBytes,
            progress: percent,
          });
        },
      })
        .then(async () => {
          delete abortControllersRef.current[courseId];
          if (autoPublishMode === "on_upload") {
            await finalizeAndPublish({
              courseId,
              videoId: session.videoId,
              desiredPublished,
              isNewCourse,
            });
          } else {
            pollBunnyEncoding({
              courseId,
              videoId: session.videoId,
              desiredPublished,
              isNewCourse,
            });
          }
        })
        .catch((err: any) => {
          delete abortControllersRef.current[courseId];
          if (err?.name === "AbortError") {
            updateJob(courseId, {
              stage: "error",
              error: "Upload cancelled. Course remains saved as draft.",
            });
            return;
          }
          updateJob(courseId, {
            stage: "error",
            error: err?.message || "Video upload failed. Please retry from Edit Course.",
          });
        });
    },
    [finalizeAndPublish, pollBunnyEncoding, stopPolling, updateJob]
  );

  const cancelUpload = useCallback(
    (courseId: string) => {
      abortControllersRef.current[courseId]?.abort();
      delete abortControllersRef.current[courseId];
      stopPolling(courseId);
    },
    [stopPolling]
  );

  const dismissJob = useCallback(
    (courseId: string) => {
      stopPolling(courseId);
      setJobs((prev) => {
        if (!prev[courseId]) return prev;
        const next = { ...prev };
        delete next[courseId];
        return next;
      });
    },
    [stopPolling]
  );

  const activeJobsList = Object.values(jobs);

  return (
    <BunnyUploadContext.Provider value={{ jobs, startUpload, cancelUpload, dismissJob }}>
      {children}

      {/* Floating global upload status tray (stays visible across all Admin tabs) */}
      {activeJobsList.length > 0 && (
        <div className="fixed bottom-20 xl:bottom-5 right-4 z-[90] w-[min(22rem,calc(100vw-2rem))] space-y-2">
          {activeJobsList.map((job) => (
            <div
              key={job.courseId}
              className="rounded-2xl border border-forest/15 dark:border-white/15 bg-white/95 dark:bg-[#0e2219]/95 backdrop-blur-xl shadow-2xl p-3.5 text-forest dark:text-cream space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {job.stage === "published" ? (
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  ) : job.stage === "error" ? (
                    <AlertTriangle size={16} className="text-rose-500 shrink-0" />
                  ) : (
                    <UploadCloud size={16} className="text-leaf animate-pulse shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-black truncate">{job.courseTitle}</p>
                    <p className="text-[10px] text-ink/60 dark:text-cream/60 truncate">
                      Bunny Library #{job.libraryId} ·{" "}
                      {job.stage === "uploading"
                        ? `Uploading ${job.progress}% (${formatBytesCompact(job.loadedBytes)} / ${formatBytesCompact(job.totalBytes)})`
                        : job.stage === "encoding"
                        ? `Processing video ${job.progress}%…`
                        : job.stage === "publishing"
                        ? "Auto-publishing course…"
                        : job.stage === "published"
                        ? job.desiredPublished
                          ? "Live & visible to students!"
                          : "Video connected (kept as draft)"
                        : job.error || "Upload failed"}
                    </p>
                  </div>
                </div>

                {(job.stage === "published" || job.stage === "error") ? (
                  <button
                    type="button"
                    onClick={() => dismissJob(job.courseId)}
                    className="p-1 text-ink/40 hover:text-forest dark:hover:text-white cursor-pointer"
                    aria-label="Dismiss upload notice"
                  >
                    <X size={14} />
                  </button>
                ) : job.stage === "uploading" ? (
                  <button
                    type="button"
                    onClick={() => cancelUpload(job.courseId)}
                    className="text-[10px] font-bold text-rose-600 hover:underline shrink-0 cursor-pointer"
                  >
                    Cancel
                  </button>
                ) : (
                  <Loader2 size={14} className="animate-spin text-leaf shrink-0" />
                )}
              </div>

              {(job.stage === "uploading" || job.stage === "encoding" || job.stage === "publishing") && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-forest/10 dark:bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      job.stage === "encoding" ? "bg-amber-500" : "bg-emerald-600"
                    }`}
                    style={{ width: `${Math.max(3, job.progress)}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </BunnyUploadContext.Provider>
  );
}

export function useBunnyUploads() {
  const ctx = useContext(BunnyUploadContext);
  if (!ctx) {
    return {
      jobs: {} as Record<string, BunnyUploadJob>,
      startUpload: () => {},
      cancelUpload: () => {},
      dismissJob: () => {},
    };
  }
  return ctx;
}

export function useBunnyUploadJob(courseId?: string) {
  const { jobs } = useBunnyUploads();
  return courseId ? jobs[courseId] : undefined;
}
