"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  BookmarkCheck,
  Download,
  Eye,
  FileText,
  Loader2,
  Lock,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
  AlertCircle,
  RotateCcw,
} from "lucide-react";
import { loadPdfJs, warmupPdfJs } from "@/lib/pdfjs-loader";
import {
  getUserSavedPdfKeysAction,
  toggleSaveCoursePdfAction,
} from "@/app/actions/saved-pdfs";
import { makeSavedPdfKey } from "@/lib/saved-pdfs-keys";
import {
  broadcastSavedPdfChange,
  subscribeSavedPdfChanges,
} from "@/lib/saved-pdfs-sync";

const clientPdfBytesCache = new Map<string, { bytes: Uint8Array; expiresAt: number }>();

function getPdfDownloadHref(courseSlug: string, pdfId: string) {
  return `/api/courses/${encodeURIComponent(courseSlug)}/pdf?id=${encodeURIComponent(pdfId)}&download=true`;
}

function getPdfDownloadFilename(title?: string, fallback = "formulation-notes") {
  const base = (title || fallback).trim() || fallback;
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

export interface ProtectedPdfViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  courseId?: string;
  courseSlug: string;
  courseTitle: string;
  pdfId: string;
  pdfTitle: string;
  initialSaved?: boolean;
  onSavedChange?: (saved: boolean) => void;
  viewerEmail?: string | null;
}

export function ProtectedPdfViewerModal({
  isOpen,
  onClose,
  courseId,
  courseSlug,
  courseTitle,
  pdfId,
  pdfTitle,
  initialSaved = false,
  onSavedChange,
  viewerEmail,
}: ProtectedPdfViewerModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.25);
  const [isSaved, setIsSaved] = useState(initialSaved);
  const [savingBookmark, setSavingBookmark] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [blobFallbackUrl, setBlobFallbackUrl] = useState<string | null>(null);
  const router = useRouter();

  const pagesContainerRef = useRef<HTMLDivElement>(null);
  const pdfDocRef = useRef<any>(null);
  const blobFallbackUrlRef = useRef<string | null>(null);
  const loadedBytesRef = useRef<Uint8Array | null>(null);

  useEffect(() => {
    setIsSaved(initialSaved);
  }, [initialSaved, isOpen, pdfId, courseSlug]);

  useEffect(() => {
    if (!isOpen) return;
    return subscribeSavedPdfChanges((detail) => {
      if (detail.courseSlug === courseSlug && detail.pdfId === pdfId) {
        setIsSaved(detail.saved);
      }
    });
  }, [isOpen, courseSlug, pdfId]);

  // Responsive initial zoom based on screen width
  useEffect(() => {
    if (isOpen && typeof window !== "undefined") {
      setScale(window.innerWidth < 640 ? 1.0 : 1.3);
    }
  }, [isOpen]);

  // Lock body scroll and keyboard save/print shortcuts while open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "s" || e.key.toLowerCase() === "p")) {
        e.preventDefault();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  // Load PDF document from protected API (inline bytes)
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    async function loadPdf() {
      setLoading(true);
      setErrorMsg(null);
      setErrorStatus(null);
      setNumPages(0);
      if (blobFallbackUrlRef.current) {
        URL.revokeObjectURL(blobFallbackUrlRef.current);
        blobFallbackUrlRef.current = null;
      }
      loadedBytesRef.current = null;
      setBlobFallbackUrl(null);
      if (pagesContainerRef.current) {
        pagesContainerRef.current.innerHTML = "";
      }

      let loadedBytes: Uint8Array | null = null;

      try {
        const cacheKey = `${courseSlug}::${pdfId}`;
        const cached = clientPdfBytesCache.get(cacheKey);
        let pdfBytes: Uint8Array;

        if (cached && Date.now() < cached.expiresAt) {
          // Copy because pdfjs transfers the buffer to its worker
          pdfBytes = cached.bytes.slice();
        } else {
          const res = await fetch(
            `/api/courses/${encodeURIComponent(courseSlug)}/pdf?id=${encodeURIComponent(pdfId)}`,
            { credentials: "include" }
          );

          if (!res.ok) {
            let errText = "Could not load this formulation PDF.";
            try {
              const json = await res.json();
              if (json?.error) errText = json.error;
            } catch {
              // ignore non-json
            }
            if (!cancelled) {
              setErrorStatus(res.status);
              setErrorMsg(errText);
              setLoading(false);
            }
            return;
          }

          const buffer = await res.arrayBuffer();
          if (cancelled) return;
          const rawBytes = new Uint8Array(buffer);
          if (rawBytes.byteLength <= 15 * 1024 * 1024) {
            clientPdfBytesCache.set(cacheKey, {
              bytes: rawBytes,
              expiresAt: Date.now() + 5 * 60 * 1000,
            });
          }
          pdfBytes = rawBytes.slice();
        }

        // Keep an untouched copy in case we need the native browser PDF fallback
        loadedBytes = pdfBytes.slice();
        loadedBytesRef.current = loadedBytes;

        const pdfjsLib = await loadPdfJs();

        const loadingTask = pdfjsLib.getDocument({
          data: pdfBytes,
        });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) {
          await (pdfDoc as any).destroy?.().catch(() => {});
          return;
        }

        pdfDocRef.current = pdfDoc;
        setNumPages(pdfDoc.numPages);
      } catch (err: any) {
        if (!cancelled) {
          if (loadedBytes && loadedBytes.byteLength > 0 && typeof URL !== "undefined") {
            const pdfBlob = new Blob([loadedBytes.buffer as ArrayBuffer], { type: "application/pdf" });
            const url = URL.createObjectURL(pdfBlob);
            blobFallbackUrlRef.current = url;
            setBlobFallbackUrl(url);
            setErrorMsg(null);
          } else {
            setErrorMsg(err?.message || "Unable to open PDF viewer right now.");
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPdf();

    return () => {
      cancelled = true;
      if (pdfDocRef.current) {
        pdfDocRef.current.destroy?.().catch(() => {});
        pdfDocRef.current = null;
      }
      if (blobFallbackUrlRef.current) {
        URL.revokeObjectURL(blobFallbackUrlRef.current);
        blobFallbackUrlRef.current = null;
      }
    };
  }, [isOpen, courseSlug, pdfId, retryKey]);

  // Render pages to canvases whenever doc loads or zoom scale changes
  useEffect(() => {
    if (!isOpen || !pdfDocRef.current || numPages === 0) return;
    let cancelled = false;

    async function renderPages() {
      const container = pagesContainerRef.current;
      const pdfDoc = pdfDocRef.current;
      if (!container || !pdfDoc) return;

      try {
        container.innerHTML = "";
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const maxFitWidth = Math.max(260, container.clientWidth - 16);

        for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
          if (cancelled) return;
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const responsiveScale =
            typeof window !== "undefined" && window.innerWidth < 768
              ? (maxFitWidth / baseViewport.width) * (scale / 1.0)
              : scale;

          const viewport = page.getViewport({ scale: Math.max(0.5, responsiveScale) });

          const wrapper = document.createElement("div");
          wrapper.className =
            "relative mx-auto mb-5 overflow-hidden rounded-xl bg-white shadow-2xl border border-white/10";
          wrapper.style.width = `${Math.floor(viewport.width)}px`;
          wrapper.style.maxWidth = "100%";

          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = "100%";
          canvas.style.height = "auto";
          canvas.style.display = "block";
          canvas.oncontextmenu = (e) => e.preventDefault();

          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          }

          const badge = document.createElement("div");
          badge.className =
            "pointer-events-none absolute bottom-2 right-2.5 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] font-bold text-white/90";
          badge.textContent = `Page ${pageNumber} / ${pdfDoc.numPages}`;

          wrapper.appendChild(canvas);
          wrapper.appendChild(badge);
          container.appendChild(wrapper);
        }
      } catch (renderErr: any) {
        if (!cancelled) {
          container.innerHTML = "";
          const fallbackBytes = loadedBytesRef.current;
          if (fallbackBytes && fallbackBytes.byteLength > 0 && typeof URL !== "undefined") {
            const pdfBlob = new Blob([fallbackBytes.buffer as ArrayBuffer], { type: "application/pdf" });
            const url = URL.createObjectURL(pdfBlob);
            blobFallbackUrlRef.current = url;
            setBlobFallbackUrl(url);
          } else {
            setErrorMsg(renderErr?.message || "Unable to render PDF pages on this device.");
          }
        }
      }
    }

    renderPages();
    return () => {
      cancelled = true;
    };
  }, [isOpen, numPages, scale]);

  async function handleToggleSave() {
    if (savingBookmark) return;
    setSavingBookmark(true);
    setSaveNotice(null);
    const res = await toggleSaveCoursePdfAction({
      courseId,
      courseSlug,
      courseTitle,
      pdfId,
      pdfTitle,
    });
    setSavingBookmark(false);
    if (res.error) {
      setSaveNotice(res.error);
      return;
    }
    setIsSaved(res.saved);
    onSavedChange?.(res.saved);
    broadcastSavedPdfChange({ courseSlug, pdfId, saved: res.saved });
    router.refresh();
    setSaveNotice(res.saved ? "Saved to your PDFs library!" : "Removed from Saved PDFs.");
    setTimeout(() => setSaveNotice(null), 2500);
  }

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-[#06130d]/95 backdrop-blur-md select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top Reader Toolbar — Responsive for PC & Mobile */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 bg-[#0b2319] px-3 sm:px-5 py-2.5 sm:py-3 text-white shadow-lg">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex items-center gap-2.5 sm:gap-3">
            <div className="grid size-8 sm:size-9 shrink-0 place-items-center rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              <FileText size={17} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[10px] font-black text-emerald-300 truncate max-w-[200px] sm:max-w-xs">
                  🌿 {courseTitle}
                </span>
                <span className="hidden md:inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-cream/80">
                  <ShieldCheck size={11} className="text-emerald-400" /> Protected PDF
                </span>
              </div>
              <h3 className="text-xs sm:text-sm font-black text-white truncate mt-0.5">{pdfTitle}</h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="sm:hidden grid size-8 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-rose-500/80 text-white transition cursor-pointer"
            aria-label="Close PDF viewer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
          {numPages > 0 && (
            <div className="flex items-center gap-1 rounded-full bg-white/10 px-1.5 py-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.7, Number((s - 0.15).toFixed(2))))}
                className="grid size-7 place-items-center rounded-full hover:bg-white/15 transition cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut size={14} />
              </button>
              <span className="px-1.5 text-[11px] font-mono">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
                className="grid size-7 place-items-center rounded-full hover:bg-white/15 transition cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn size={14} />
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 ml-auto sm:ml-0">
            <button
              type="button"
              onClick={handleToggleSave}
              disabled={savingBookmark}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs font-black transition cursor-pointer ${
                isSaved
                  ? "bg-emerald-500 text-white shadow-sm"
                  : "bg-white/10 hover:bg-white/20 text-cream border border-white/15"
              }`}
            >
              {savingBookmark ? (
                <Loader2 size={13} className="animate-spin" />
              ) : isSaved ? (
                <BookmarkCheck size={14} />
              ) : (
                <Bookmark size={14} />
              )}
              <span>{isSaved ? "Saved" : "Save"}</span>
            </button>

            <a
              href={getPdfDownloadHref(courseSlug, pdfId)}
              download={getPdfDownloadFilename(pdfTitle, courseTitle)}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs font-black text-white shadow-sm transition"
              title={`Download ${pdfTitle}`}
            >
              <Download size={13} />
              <span>Download</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              className="hidden sm:grid size-9 place-items-center rounded-full bg-white/10 hover:bg-rose-500/80 text-white transition cursor-pointer"
              aria-label="Close PDF viewer"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      </div>

      {saveNotice && (
        <div className="bg-emerald-600/90 text-white text-center text-xs font-bold py-1.5 px-4">
          {saveNotice}
        </div>
      )}

      {/* Reader Content */}
      <div className="relative flex-1 overflow-y-auto px-3 sm:px-6 py-5">
        {viewerEmail && (
          <div className="pointer-events-none fixed bottom-3 left-4 z-10 rounded-full bg-black/50 px-3 py-1 text-[10px] font-bold text-white/60">
            Protected View • {viewerEmail}
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center justify-center py-24 text-cream/80 gap-3">
            <Loader2 size={32} className="animate-spin text-emerald-400" />
            <p className="text-sm font-bold">Loading protected formulation PDF…</p>
          </div>
        )}

        {errorMsg && (() => {
          const isChunkError =
            errorMsg.includes("Loading chunk") ||
            errorMsg.includes("ChunkLoadError") ||
            errorMsg.includes("dynamically imported module");
          return (
            <div className="mx-auto max-w-md my-16 rounded-3xl border border-rose-500/30 bg-[#0d241a] p-6 text-center space-y-4 text-cream">
              <AlertCircle size={32} className="mx-auto text-rose-400" />
              <div className="space-y-1.5">
                <p className="font-black text-base text-white">Cannot View PDF</p>
                <p className="text-xs text-cream/75 leading-relaxed">
                  {isChunkError
                    ? "This page was opened before a recent update. Refresh the page once or download the PDF directly below."
                    : errorMsg}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {errorStatus === 401 ? (
                  <Link
                    href={`/login?redirectTo=/courses/${courseSlug}`}
                    onClick={onClose}
                    className="rounded-full bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-black text-white transition"
                  >
                    Sign In to View PDF
                  </Link>
                ) : errorStatus === 403 ? (
                  <Link
                    href={`/enroll?course=${courseSlug}`}
                    onClick={onClose}
                    className="rounded-full bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-black text-white transition"
                  >
                    Enroll / Renew Access
                  </Link>
                ) : (
                  <>
                    {isChunkError ? (
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-black text-white transition cursor-pointer"
                      >
                        <RotateCcw size={13} /> Refresh Page
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRetryKey((k) => k + 1)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-black text-white transition cursor-pointer"
                      >
                        <RotateCcw size={13} /> Retry
                      </button>
                    )}
                    <a
                      href={getPdfDownloadHref(courseSlug, pdfId)}
                      download={getPdfDownloadFilename(pdfTitle, courseTitle)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 px-5 py-2 text-xs font-black text-white transition"
                    >
                      <Download size={13} /> Download PDF
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full bg-white/10 hover:bg-white/20 px-5 py-2 text-xs font-bold text-cream transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          );
        })()}

        {blobFallbackUrl && !errorMsg && (
          <div className="mx-auto max-w-4xl h-full flex flex-col gap-3">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <span>Compatible PDF view active. If scrolling is limited on mobile, tap Download above.</span>
              <a
                href={getPdfDownloadHref(courseSlug, pdfId)}
                download={getPdfDownloadFilename(pdfTitle, courseTitle)}
                className="underline font-bold text-white"
              >
                Download PDF
              </a>
            </div>
            <iframe
              src={`${blobFallbackUrl}#toolbar=0`}
              title={pdfTitle}
              className="w-full flex-1 min-h-[70vh] rounded-xl bg-white border border-white/10 shadow-2xl"
            />
          </div>
        )}

        <div ref={pagesContainerRef} className="mx-auto max-w-4xl" />
      </div>
    </div>
  );
}

export type CoursePdfItemInput = {
  id: string;
  title: string;
  description?: string;
};

/**
 * Reusable View PDF + Save PDF action bar for Course Lessons, Course Details, and Home Cards.
 */
export function CoursePdfActions({
  courseId,
  courseSlug,
  courseTitle,
  pdfs,
  hasAccess,
  initialSavedKeys,
  viewerEmail,
  variant = "player",
}: {
  courseId?: string;
  courseSlug: string;
  courseTitle: string;
  pdfs: CoursePdfItemInput[];
  hasAccess: boolean;
  initialSavedKeys?: string[];
  viewerEmail?: string | null;
  variant?: "player" | "detail-grid" | "compact-icon";
}) {
  const [savedSet, setSavedSet] = useState<Set<string>>(() => new Set(initialSavedKeys ?? []));
  const [activeViewerPdf, setActiveViewerPdf] = useState<CoursePdfItemInput | null>(null);
  const [busyPdfId, setBusyPdfId] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const router = useRouter();

  const savedKeySignature = initialSavedKeys ? initialSavedKeys.join("|") : null;

  useEffect(() => {
    if (savedKeySignature !== null) {
      setSavedSet(new Set(initialSavedKeys ?? []));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKeySignature]);

  useEffect(() => {
    if (!hasAccess || !courseSlug) return;

    const syncFromServer = () => {
      getUserSavedPdfKeysAction(courseSlug)
        .then((keys) => {
          setSavedSet(new Set(keys));
        })
        .catch(() => {});
    };

    // Always pull live saved keys on mount and whenever user switches back to this tab
    syncFromServer();
    // Warm up static PDF.js ESM module in background so View PDF opens instantly
    warmupPdfJs();

    const unsubBroadcast = subscribeSavedPdfChanges((detail) => {
      if (detail.courseSlug !== courseSlug) return;
      const key = makeSavedPdfKey(detail.courseSlug, detail.pdfId);
      setSavedSet((prev) => {
        const next = new Set(prev);
        if (detail.saved) next.add(key);
        else next.delete(key);
        return next;
      });
    });

    const onFocus = () => syncFromServer();
    window.addEventListener("focus", onFocus);

    return () => {
      unsubBroadcast();
      window.removeEventListener("focus", onFocus);
    };
  }, [hasAccess, courseSlug]);

  if (!pdfs || pdfs.length === 0) return null;

  async function handleSaveToggle(pdf: CoursePdfItemInput) {
    if (busyPdfId) return;
    setBusyPdfId(pdf.id);
    setSaveFeedback(null);
    try {
      const res = await toggleSaveCoursePdfAction({
        courseId,
        courseSlug,
        courseTitle,
        pdfId: pdf.id,
        pdfTitle: pdf.title,
      });
      setBusyPdfId(null);

      if (res.error) {
        setSaveFeedback({ type: "error", text: res.error });
        setTimeout(() => setSaveFeedback(null), 3500);
        return;
      }

      const key = makeSavedPdfKey(courseSlug, pdf.id);
      setSavedSet((prev) => {
        const next = new Set(prev);
        if (res.saved) next.add(key);
        else next.delete(key);
        return next;
      });
      broadcastSavedPdfChange({ courseSlug, pdfId: pdf.id, saved: res.saved });
      router.refresh();
      setSaveFeedback({
        type: "success",
        text: res.saved ? "Saved to My PDFs!" : "Removed from Saved PDFs.",
      });
      setTimeout(() => setSaveFeedback(null), 2500);
    } catch (err: any) {
      setBusyPdfId(null);
      setSaveFeedback({
        type: "error",
        text: err?.message || "Could not update Saved PDFs.",
      });
      setTimeout(() => setSaveFeedback(null), 3500);
    }
  }

  if (!hasAccess) {
    if (variant === "compact-icon") return null;
    return (
      <Link
        href={`/enroll?course=${courseSlug}`}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl sm:rounded-full bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-4 py-2.5 sm:py-2 text-xs sm:text-sm font-bold text-amber-600 dark:text-amber-300 transition shadow-sm"
        title="Enroll in this course to view formulation PDFs"
      >
        <Lock size={14} className="text-amber-500" /> Unlock Formulation PDF with Enrollment
      </Link>
    );
  }

  if (variant === "compact-icon") {
    const firstPdf = pdfs[0];
    return (
      <>
        <button
          type="button"
          onClick={() => setActiveViewerPdf(firstPdf)}
          className="grid size-9 place-items-center rounded-xl bg-forest/5 text-forest hover:bg-forest/10 transition dark:bg-white/10 dark:text-cream shrink-0 cursor-pointer"
          title={`View ${firstPdf.title}`}
          aria-label={`View ${firstPdf.title}`}
        >
          <Eye size={15} />
        </button>

        {activeViewerPdf && (
          <ProtectedPdfViewerModal
            isOpen={Boolean(activeViewerPdf)}
            onClose={() => setActiveViewerPdf(null)}
            courseId={courseId}
            courseSlug={courseSlug}
            courseTitle={courseTitle}
            pdfId={activeViewerPdf.id}
            pdfTitle={activeViewerPdf.title}
            initialSaved={savedSet.has(makeSavedPdfKey(courseSlug, activeViewerPdf.id))}
            onSavedChange={(saved) => {
              const key = makeSavedPdfKey(courseSlug, activeViewerPdf.id);
              setSavedSet((prev) => {
                const next = new Set(prev);
                if (saved) next.add(key);
                else next.delete(key);
                return next;
              });
            }}
            viewerEmail={viewerEmail}
          />
        )}
      </>
    );
  }

  if (variant === "detail-grid") {
    return (
      <>
        <div className="grid gap-3 sm:grid-cols-2">
          {pdfs.map((pdf, idx) => {
            const key = makeSavedPdfKey(courseSlug, pdf.id);
            const isSaved = savedSet.has(key);
            const isBusy = busyPdfId === pdf.id;

            return (
              <div
                key={pdf.id || idx}
                className="flex flex-col justify-between rounded-2xl border border-forest/10 bg-linen/40 p-4 dark:border-white/10 dark:bg-white/5 space-y-3 hover:border-leaf/30 transition shadow-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="grid size-6 place-items-center rounded-full bg-forest/10 text-[10px] font-black text-forest dark:bg-white/10 dark:text-cream shrink-0">
                      {idx + 1}
                    </span>
                    <h3 className="text-sm font-bold text-forest dark:text-cream leading-tight">
                      {pdf.title}
                    </h3>
                  </div>
                  {pdf.description && (
                    <p className="text-xs text-ink/60 dark:text-cream/60 pl-8 leading-relaxed">
                      {pdf.description}
                    </p>
                  )}
                </div>

                <div className="pt-2 sm:pl-8 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveViewerPdf(pdf)}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest px-3.5 py-2 sm:py-1.5 text-xs font-bold text-white shadow-soft hover:bg-leaf transition active:scale-95 cursor-pointer"
                  >
                    <Eye size={13} /> View PDF
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSaveToggle(pdf)}
                    disabled={isBusy}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 sm:py-1.5 text-xs font-bold border transition cursor-pointer ${
                      isSaved
                        ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300"
                        : "bg-white dark:bg-white/5 border-forest/15 dark:border-white/15 text-forest dark:text-cream hover:border-leaf"
                    }`}
                  >
                    {isBusy ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : isSaved ? (
                      <BookmarkCheck size={13} />
                    ) : (
                      <Bookmark size={13} />
                    )}
                    <span>{isSaved ? "Saved" : "Save"}</span>
                  </button>

                  <a
                    href={getPdfDownloadHref(courseSlug, pdf.id)}
                    download={getPdfDownloadFilename(pdf.title, courseTitle)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-2 sm:py-1.5 text-xs font-bold text-white shadow-xs transition active:scale-95"
                    title={`Download ${pdf.title}`}
                  >
                    <Download size={13} />
                    <span>Download</span>
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        {saveFeedback && (
          <p
            className={`text-xs font-bold mt-2 ${
              saveFeedback.type === "success"
                ? "text-emerald-700 dark:text-emerald-300"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {saveFeedback.text}
          </p>
        )}

        {activeViewerPdf && (
          <ProtectedPdfViewerModal
            isOpen={Boolean(activeViewerPdf)}
            onClose={() => setActiveViewerPdf(null)}
            courseId={courseId}
            courseSlug={courseSlug}
            courseTitle={courseTitle}
            pdfId={activeViewerPdf.id}
            pdfTitle={activeViewerPdf.title}
            initialSaved={savedSet.has(makeSavedPdfKey(courseSlug, activeViewerPdf.id))}
            onSavedChange={(saved) => {
              const key = makeSavedPdfKey(courseSlug, activeViewerPdf.id);
              setSavedSet((prev) => {
                const next = new Set(prev);
                if (saved) next.add(key);
                else next.delete(key);
                return next;
              });
            }}
            viewerEmail={viewerEmail}
          />
        )}
      </>
    );
  }

  // Default: "player" bar below video player
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
        {pdfs.map((pdf, idx) => {
          const displayLabel = pdf.title || `Formulation PDF ${idx + 1}`;
          const key = makeSavedPdfKey(courseSlug, pdf.id);
          const isSaved = savedSet.has(key);
          const isBusy = busyPdfId === pdf.id;

          return (
            <div key={pdf.id || idx} className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveViewerPdf(pdf)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl sm:rounded-full bg-emerald-600 hover:bg-emerald-700 border border-emerald-500/40 px-4 py-2.5 sm:py-2 text-xs sm:text-sm font-bold text-white transition shadow-sm active:scale-95 cursor-pointer"
                title={`View ${displayLabel}`}
              >
                <Eye size={15} /> View {displayLabel}
              </button>

              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => handleSaveToggle(pdf)}
                  disabled={isBusy}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-full px-3.5 py-2.5 sm:py-2 text-xs sm:text-sm font-bold border transition cursor-pointer ${
                    isSaved
                      ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                      : "bg-white/10 hover:bg-white/15 border-white/20 text-cream"
                  }`}
                  title={isSaved ? "Saved in PDFs menu (click to remove)" : "Save to My PDFs menu"}
                >
                  {isBusy ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : isSaved ? (
                    <BookmarkCheck size={14} />
                  ) : (
                    <Bookmark size={14} />
                  )}
                  <span>{isSaved ? "Saved" : "Save PDF"}</span>
                </button>

                <a
                  href={getPdfDownloadHref(courseSlug, pdf.id)}
                  download={getPdfDownloadFilename(pdf.title, courseTitle)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-full bg-white/10 hover:bg-white/20 border border-white/20 px-3.5 py-2.5 sm:py-2 text-xs sm:text-sm font-bold text-cream transition active:scale-95"
                  title={`Download ${displayLabel}`}
                >
                  <Download size={14} />
                  <span>Download</span>
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {saveFeedback && (
        <p
          className={`text-xs font-bold mt-1.5 w-full ${
            saveFeedback.type === "success" ? "text-emerald-300" : "text-rose-300"
          }`}
        >
          {saveFeedback.text}
        </p>
      )}

      {activeViewerPdf && (
        <ProtectedPdfViewerModal
          isOpen={Boolean(activeViewerPdf)}
          onClose={() => setActiveViewerPdf(null)}
          courseId={courseId}
          courseSlug={courseSlug}
          courseTitle={courseTitle}
          pdfId={activeViewerPdf.id}
          pdfTitle={activeViewerPdf.title}
          initialSaved={savedSet.has(makeSavedPdfKey(courseSlug, activeViewerPdf.id))}
          onSavedChange={(saved) => {
            const key = makeSavedPdfKey(courseSlug, activeViewerPdf.id);
            setSavedSet((prev) => {
              const next = new Set(prev);
              if (saved) next.add(key);
              else next.delete(key);
              return next;
            });
          }}
          viewerEmail={viewerEmail}
        />
      )}
    </>
  );
}
