"use client";

import { AlertTriangle, CheckCircle2, Loader2, UploadCloud } from "lucide-react";
import {
  formatBytesCompact,
  useBunnyUploadJob,
  useBunnyUploads,
} from "@/components/admin/bunny-upload-context";

/**
 * Renders a sleek grayed-out progress overlay over an Admin course card thumbnail
 * while its video uploads directly to Bunny Stream Library #768113 and processes.
 */
export function CourseUploadOverlay({ courseId }: { courseId: string }) {
  const job = useBunnyUploadJob(courseId);
  const { cancelUpload, dismissJob } = useBunnyUploads();

  if (!job) return null;

  if (job.stage === "published") {
    return (
      <div className="pointer-events-none absolute inset-0 z-[15] flex items-end justify-center p-3">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/95 px-3 py-1 text-[11px] font-black text-white shadow-lg backdrop-blur">
          <CheckCircle2 size={13} />
          <span>{job.desiredPublished ? "Video Ready · Live!" : "Video Connected"}</span>
        </div>
      </div>
    );
  }

  const isError = job.stage === "error";
  const isEncoding = job.stage === "encoding";
  const isPublishing = job.stage === "publishing";

  return (
    <div className="absolute inset-0 z-[15] flex flex-col items-center justify-center bg-slate-900/72 backdrop-blur-[2px] p-4 text-center text-white">
      <div className="w-full max-w-[220px] space-y-2.5">
        {isError ? (
          <AlertTriangle size={28} className="mx-auto text-rose-400" />
        ) : isEncoding || isPublishing ? (
          <Loader2 size={28} className="mx-auto animate-spin text-amber-300" />
        ) : (
          <UploadCloud size={28} className="mx-auto text-emerald-300 animate-pulse" />
        )}

        <div className="space-y-0.5">
          <p className="text-2xl font-black leading-none tracking-tight">
            {isError ? "Paused" : isPublishing ? "100%" : `${job.progress}%`}
          </p>
          <p className="text-[11px] font-bold text-white/90">
            {isError
              ? "Upload Needs Attention"
              : isEncoding
              ? "Processing on Bunny…"
              : isPublishing
              ? "Publishing Course…"
              : "Uploading Video…"}
          </p>
          <p className="text-[10px] font-medium text-white/70">
            {isError
              ? job.error || "Please retry in Edit Details."
              : isEncoding
              ? `Bunny Library #${job.libraryId}`
              : isPublishing
              ? "Connecting ID & going live"
              : `${formatBytesCompact(job.loadedBytes)} / ${formatBytesCompact(job.totalBytes)} · Lib #${job.libraryId}`}
          </p>
        </div>

        {!isError && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isEncoding ? "bg-amber-400" : "bg-emerald-400"
              }`}
              style={{ width: `${Math.max(4, isPublishing ? 100 : job.progress)}%` }}
            />
          </div>
        )}

        <div className="pt-0.5">
          {isError ? (
            <button
              type="button"
              onClick={() => dismissJob(courseId)}
              className="rounded-full bg-white/20 hover:bg-white/30 px-3 py-1 text-[10px] font-bold text-white transition cursor-pointer"
            >
              Dismiss
            </button>
          ) : job.stage === "uploading" ? (
            <button
              type="button"
              onClick={() => cancelUpload(courseId)}
              className="rounded-full bg-rose-500/80 hover:bg-rose-500 px-3 py-1 text-[10px] font-bold text-white transition cursor-pointer"
            >
              Cancel Upload
            </button>
          ) : (
            <span className="inline-block text-[10px] font-semibold text-amber-200">
              Safe to close tab — auto-publishes
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
