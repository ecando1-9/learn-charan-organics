"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AccessibleCoursePdfItem } from "@/lib/saved-pdfs";
import { makeSavedPdfKey } from "@/lib/saved-pdfs-keys";
import {
  getUserSavedPdfKeysAction,
  toggleSaveCoursePdfAction,
} from "@/app/actions/saved-pdfs";
import {
  broadcastSavedPdfChange,
  subscribeSavedPdfChanges,
} from "@/lib/saved-pdfs-sync";
import { ProtectedPdfViewerModal } from "@/components/course/protected-pdf-viewer";
import { warmupPdfJs } from "@/lib/pdfjs-loader";

export function PdfLibraryClient({
  isLoggedIn,
  viewerEmail,
  initialAccessiblePdfs,
}: {
  isLoggedIn: boolean;
  viewerEmail?: string | null;
  initialAccessiblePdfs: AccessibleCoursePdfItem[];
}) {
  const [items, setItems] = useState<AccessibleCoursePdfItem[]>(initialAccessiblePdfs);
  const [tab, setTab] = useState<"all" | "saved">("all");
  const [search, setSearch] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [viewerItem, setViewerItem] = useState<AccessibleCoursePdfItem | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const router = useRouter();

  useEffect(() => {
    setItems(initialAccessiblePdfs);
  }, [initialAccessiblePdfs]);

  useEffect(() => {
    if (!isLoggedIn) return;

    const syncSavedKeysFromServer = () => {
      getUserSavedPdfKeysAction()
        .then((keys) => {
          const keySet = new Set(keys);
          setItems((prev) =>
            prev.map((x) => {
              const key = makeSavedPdfKey(x.courseSlug, x.pdfId);
              const saved = keySet.has(key);
              if (x.isSaved === saved) return x;
              return {
                ...x,
                isSaved: saved,
                savedAt: saved ? x.savedAt || new Date().toISOString() : undefined,
              };
            })
          );
        })
        .catch(() => {});
    };

    syncSavedKeysFromServer();
    warmupPdfJs();

    const unsubBroadcast = subscribeSavedPdfChanges((detail) => {
      const targetKey = makeSavedPdfKey(detail.courseSlug, detail.pdfId);
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((x) =>
          makeSavedPdfKey(x.courseSlug, x.pdfId) === targetKey
            ? { ...x, isSaved: detail.saved, savedAt: detail.saved ? nowIso : undefined }
            : x
        )
      );
    });

    const onFocus = () => syncSavedKeysFromServer();
    window.addEventListener("focus", onFocus);

    return () => {
      unsubBroadcast();
      window.removeEventListener("focus", onFocus);
    };
  }, [isLoggedIn]);

  const savedItems = useMemo(
    () =>
      items
        .filter((i) => i.isSaved)
        .sort((a, b) => (b.savedAt || "").localeCompare(a.savedAt || "")),
    [items]
  );

  const { filteredSaved, filteredRemaining } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchesSearch = (i: AccessibleCoursePdfItem) =>
      !q ||
      i.courseTitle.toLowerCase().includes(q) ||
      i.pdfTitle.toLowerCase().includes(q) ||
      i.courseCategory.toLowerCase().includes(q);

    return {
      filteredSaved: savedItems.filter(matchesSearch),
      filteredRemaining: items.filter((i) => !i.isSaved && matchesSearch(i)),
    };
  }, [savedItems, items, search]);

  const visibleItems =
    tab === "saved" ? filteredSaved : [...filteredSaved, ...filteredRemaining];

  async function handleToggleSave(item: AccessibleCoursePdfItem) {
    const key = makeSavedPdfKey(item.courseSlug, item.pdfId);
    if (busyKey) return;
    setBusyKey(key);
    setToastMsg(null);

    try {
      const res = await toggleSaveCoursePdfAction({
        courseId: item.courseId,
        courseSlug: item.courseSlug,
        courseTitle: item.courseTitle,
        pdfId: item.pdfId,
        pdfTitle: item.pdfTitle,
      });

      setBusyKey(null);
      if (res.error) {
        setToastMsg({ type: "error", text: res.error });
        setTimeout(() => setToastMsg(null), 3500);
        return;
      }

      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((x) =>
          makeSavedPdfKey(x.courseSlug, x.pdfId) === key
            ? { ...x, isSaved: res.saved, savedAt: res.saved ? nowIso : undefined }
            : x
        )
      );
      broadcastSavedPdfChange({
        courseSlug: item.courseSlug,
        pdfId: item.pdfId,
        saved: res.saved,
      });
      router.refresh();
      setToastMsg({
        type: "success",
        text: res.saved
          ? `"${item.pdfTitle}" pinned to Saved PDFs at the top!`
          : `Removed "${item.pdfTitle}" from Saved PDFs.`,
      });
      setTimeout(() => setToastMsg(null), 2600);
    } catch (err: any) {
      setBusyKey(null);
      setToastMsg({ type: "error", text: err?.message || "Failed to update Saved PDFs." });
      setTimeout(() => setToastMsg(null), 3500);
    }
  }

  if (!isLoggedIn) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14 sm:py-20">
        <div className="rounded-[2.5rem] border border-forest/15 dark:border-white/10 bg-white dark:bg-[#0d1f17] p-8 sm:p-12 text-center shadow-soft space-y-5">
          <div className="mx-auto grid size-16 place-items-center rounded-3xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
            <Lock size={28} />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-leaf">
              Protected Formulation Library
            </p>
            <h1 className="text-2xl sm:text-4xl font-black text-forest dark:text-cream">
              Course PDFs &amp; Study Guides
            </h1>
            <p className="mx-auto max-w-md text-sm text-ink/65 dark:text-cream/65">
              Sign in to view all formulation PDFs from your enrolled courses and access the guides you saved for quick reference.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/login?redirectTo=/pdfs"
              className="rounded-full bg-forest hover:bg-leaf px-7 py-3 text-sm font-black text-white shadow-md transition"
            >
              Sign In to View PDFs
            </Link>
            <Link
              href="/courses"
              className="rounded-full border border-forest/20 dark:border-white/15 px-6 py-3 text-sm font-bold text-forest dark:text-cream hover:bg-forest/5 transition"
            >
              Browse Courses
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-3.5 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/25 px-3 py-1 text-[11px] font-black text-emerald-700 dark:text-emerald-300">
            <ShieldCheck size={13} /> Enrolled Course PDFs
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-forest dark:text-cream tracking-tight">
            My Course PDFs &amp; Saved Guides
          </h1>
          <p className="text-xs sm:text-sm text-ink/65 dark:text-cream/65 max-w-2xl">
            View, save, or download formulation PDFs from your enrolled courses. Saved PDFs stay pinned at the top with their course name.
          </p>
        </div>

        <Link
          href="/dashboard/courses"
          className="self-start md:self-auto inline-flex items-center gap-2 rounded-full bg-forest hover:bg-leaf px-4 sm:px-5 py-2 sm:py-2.5 text-xs font-black text-white shadow-sm transition"
        >
          <BookOpen size={14} /> Go to My Learning
        </Link>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-full bg-white dark:bg-white/5 p-1 border border-forest/10 dark:border-white/10 shadow-2xs w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setTab("all")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-black transition cursor-pointer whitespace-nowrap ${
              tab === "all"
                ? "bg-forest text-white dark:bg-emerald-600 shadow-xs"
                : "text-ink/70 hover:text-forest dark:text-cream/70"
            }`}
          >
            <FileText size={13} />
            <span>All Course PDFs ({items.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("saved")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-black transition cursor-pointer whitespace-nowrap ${
              tab === "saved"
                ? "bg-forest text-white dark:bg-emerald-600 shadow-xs"
                : "text-ink/70 hover:text-forest dark:text-cream/70"
            }`}
          >
            <BookmarkCheck size={13} />
            <span>Saved Only ({savedItems.length})</span>
          </button>
        </div>

        <label className="flex items-center gap-2 rounded-full border border-forest/15 dark:border-white/15 bg-white dark:bg-white/5 px-4 py-2.5 sm:py-2 text-xs shadow-2xs w-full sm:w-72">
          <Search size={14} className="text-ink/40 dark:text-cream/40 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by course or PDF name..."
            className="bg-transparent outline-none text-xs text-forest dark:text-cream placeholder:text-ink/40 dark:placeholder:text-cream/40 w-full"
          />
        </label>
      </div>

      {/* Save Feedback Toast */}
      {toastMsg && (
        <div
          className={`rounded-2xl px-4 py-2.5 text-xs font-bold border ${
            toastMsg.type === "success"
              ? "bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
              : "bg-rose-500/12 border-rose-500/30 text-rose-800 dark:text-rose-300"
          }`}
        >
          {toastMsg.text}
        </div>
      )}

      {/* Grid of PDFs: Saved first on top, then Remaining accessible PDFs */}
      {visibleItems.length === 0 ? (
        <div className="rounded-[2rem] border border-dashed border-forest/20 dark:border-white/15 bg-white/70 dark:bg-white/[0.03] p-10 text-center space-y-4">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-forest/10 dark:bg-white/10 text-forest dark:text-cream">
            {tab === "saved" ? <Bookmark size={24} /> : <FileText size={24} />}
          </div>
          <div className="space-y-1">
            <p className="text-base font-black text-forest dark:text-cream">
              {tab === "saved"
                ? "No Saved PDFs Yet"
                : "No Accessible Course PDFs Found"}
            </p>
            <p className="text-xs text-ink/60 dark:text-cream/60 max-w-md mx-auto">
              {tab === "saved"
                ? "Click 'Save' on any PDF in your course library to pin it to the top here with its course title."
                : "Enroll in a course or browse free classes to unlock formulation handbooks and guides."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {tab === "saved" && items.length > 0 && (
              <button
                type="button"
                onClick={() => setTab("all")}
                className="rounded-full bg-forest hover:bg-leaf px-5 py-2.5 text-xs font-black text-white transition cursor-pointer"
              >
                View All My Course PDFs ({items.length})
              </button>
            )}
            <Link
              href="/courses"
              className="rounded-full border border-forest/20 dark:border-white/15 px-5 py-2.5 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 transition"
            >
              Browse Courses
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {filteredSaved.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-black text-forest dark:text-cream flex items-center gap-2">
                  <BookmarkCheck size={16} className="text-emerald-600 dark:text-emerald-400" />
                  <span>Saved PDFs ({filteredSaved.length})</span>
                </h2>
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  Pinned at top
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredSaved.map((item) => {
                  const key = makeSavedPdfKey(item.courseSlug, item.pdfId);
                  return (
                    <PdfLibraryCard
                      key={key}
                      item={item}
                      isBusy={busyKey === key}
                      onView={() => setViewerItem(item)}
                      onToggleSave={() => handleToggleSave(item)}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {tab === "all" && filteredRemaining.length > 0 && (
            <section className="space-y-3">
              {filteredSaved.length > 0 && (
                <div className="flex items-center justify-between pt-2 border-t border-forest/10 dark:border-white/10">
                  <h2 className="text-sm sm:text-base font-black text-forest dark:text-cream flex items-center gap-2">
                    <FileText size={16} className="text-leaf" />
                    <span>Remaining Course PDFs ({filteredRemaining.length})</span>
                  </h2>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredRemaining.map((item) => {
                  const key = makeSavedPdfKey(item.courseSlug, item.pdfId);
                  return (
                    <PdfLibraryCard
                      key={key}
                      item={item}
                      isBusy={busyKey === key}
                      onView={() => setViewerItem(item)}
                      onToggleSave={() => handleToggleSave(item)}
                    />
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {viewerItem && (
        <ProtectedPdfViewerModal
          isOpen={Boolean(viewerItem)}
          onClose={() => setViewerItem(null)}
          courseId={viewerItem.courseId}
          courseSlug={viewerItem.courseSlug}
          courseTitle={viewerItem.courseTitle}
          pdfId={viewerItem.pdfId}
          pdfTitle={viewerItem.pdfTitle}
          initialSaved={viewerItem.isSaved}
          onSavedChange={(saved) => {
            const key = makeSavedPdfKey(viewerItem.courseSlug, viewerItem.pdfId);
            const nowIso = new Date().toISOString();
            setItems((prev) =>
              prev.map((x) =>
                makeSavedPdfKey(x.courseSlug, x.pdfId) === key
                  ? { ...x, isSaved: saved, savedAt: saved ? nowIso : undefined }
                  : x
              )
            );
            setViewerItem((prev) => (prev ? { ...prev, isSaved: saved } : null));
          }}
          viewerEmail={viewerEmail}
        />
      )}
    </div>
  );
}

function PdfLibraryCard({
  item,
  isBusy,
  onView,
  onToggleSave,
}: {
  item: AccessibleCoursePdfItem;
  isBusy: boolean;
  onView: () => void;
  onToggleSave: () => void;
}) {
  return (
    <div
      className={`flex flex-col justify-between rounded-[1.75rem] border p-5 shadow-soft hover:border-leaf/40 transition space-y-4 ${
        item.isSaved
          ? "border-emerald-500/35 bg-white dark:bg-[#0e241b]"
          : "border-forest/12 dark:border-white/10 bg-white dark:bg-[#0d1f17]"
      }`}
    >
      <div className="space-y-2.5">
        {/* Prominent Course Title Badge */}
        <div className="flex items-start justify-between gap-2">
          <Link
            href={`/courses/${item.courseSlug}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/25 px-3 py-1 text-[11px] font-black text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 transition"
            title={`Course: ${item.courseTitle}`}
          >
            <GraduationCap size={13} className="shrink-0" />
            <span className="line-clamp-1">{item.courseTitle}</span>
          </Link>

          <div className="flex items-center gap-1 shrink-0">
            {item.isSaved && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-700 dark:text-emerald-300">
                Saved
              </span>
            )}
            {item.isFreeCourse && (
              <span className="rounded-full bg-forest/8 dark:bg-white/10 px-2 py-0.5 text-[10px] font-bold text-ink/60 dark:text-cream/60">
                Free
              </span>
            )}
          </div>
        </div>

        {/* PDF Document Title */}
        <div className="flex items-start gap-2.5 pt-0.5">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-forest/8 dark:bg-white/10 text-forest dark:text-emerald-300">
            <FileText size={17} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-forest dark:text-cream leading-snug line-clamp-2">
              {item.pdfTitle}
            </h2>
            <p className="text-[11px] text-ink/55 dark:text-cream/55 mt-0.5">
              Course: <span className="font-bold text-ink/75 dark:text-cream/75">{item.courseTitle}</span>
            </p>
          </div>
        </div>

        {item.description && (
          <p className="text-xs text-ink/65 dark:text-cream/65 line-clamp-2 leading-relaxed">
            {item.description}
          </p>
        )}
      </div>

      {/* Action Row: View + Save + Download (Responsive for PC & Mobile) */}
      <div className="pt-3 border-t border-forest/10 dark:border-white/10 grid grid-cols-[1fr_auto_auto] items-center gap-2">
        <button
          type="button"
          onClick={onView}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest hover:bg-leaf px-3 sm:px-4 py-2.5 text-xs font-black text-white shadow-sm transition active:scale-95 cursor-pointer"
        >
          <Eye size={14} />
          <span>View PDF</span>
        </button>

        <button
          type="button"
          onClick={onToggleSave}
          disabled={isBusy}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold border transition cursor-pointer ${
            item.isSaved
              ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300"
              : "bg-forest/[0.03] dark:bg-white/5 border-forest/15 dark:border-white/15 text-forest dark:text-cream hover:border-leaf"
          }`}
          title={item.isSaved ? "Remove from Saved PDFs" : "Save PDF with Course Title"}
        >
          {isBusy ? (
            <Loader2 size={13} className="animate-spin" />
          ) : item.isSaved ? (
            <BookmarkCheck size={14} />
          ) : (
            <Bookmark size={14} />
          )}
          <span>{item.isSaved ? "Saved" : "Save"}</span>
        </button>

        <a
          href={`/api/courses/${encodeURIComponent(item.courseSlug)}/pdf?id=${encodeURIComponent(item.pdfId)}&download=true`}
          download={item.pdfTitle.toLowerCase().endsWith(".pdf") ? item.pdfTitle : `${item.pdfTitle}.pdf`}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white shadow-xs transition active:scale-95"
          title={`Download ${item.pdfTitle}`}
          aria-label={`Download ${item.pdfTitle}`}
        >
          <Download size={14} />
          <span className="hidden sm:inline">Download</span>
        </a>
      </div>
    </div>
  );
}
