"use client";

import { useState, useEffect } from "react";
import { formatCurrency, formatISTDate } from "@/lib/utils";
import { parseDurationVariants } from "@/lib/course-variants";
import { parsePdfResources } from "@/lib/course-pdfs";
import type { AdminCourse } from "@/app/admin/courses/page";
import { EditCourseModal } from "@/components/admin/course-create-form";
import { CourseAccessManagerModal } from "@/components/admin/course-access-manager-modal";
import { AdminCourseShareButton } from "@/components/admin/course-share-button";
import { CourseUploadOverlay } from "@/components/admin/course-upload-overlay";
import { useBunnyUploads } from "@/components/admin/bunny-upload-context";
import {
  buildAbsoluteShareUrl,
  buildCourseSharePath,
  buildReviewsSharePath,
  copyTextToClipboard,
} from "@/lib/share";
import {
  Eye, EyeOff, ImageOff, Loader2, Sparkles, Youtube, Users, Link2,
  CheckSquare, Square, MoreVertical, Pencil, Trash2, CheckCircle2, X, Clock, Calendar, MessageCircle
} from "lucide-react";
import {
  toggleCourseVisibility,
  bulkUpdateCourseVisibility,
  deleteCourse,
  bulkDeleteCourses
} from "@/app/actions/courses";

export function AdminCoursesTable({ courses }: { courses: AdminCourse[] }) {
  const { jobs: bunnyJobs } = useBunnyUploads();
  type CourseFilter = "visible" | "upcoming" | "paid" | "free" | "hidden";
  const [activeFilters, setActiveFilters] = useState<Set<CourseFilter>>(new Set());
  const [sortBy, setSortBy] = useState<"visible-first" | "alpha-asc" | "alpha-desc" | "newest" | "updated">("visible-first");
  const [filtersHydrated, setFiltersHydrated] = useState(false);

  // Restore saved filters & sort order after edits/reloads
  useEffect(() => {
    try {
      const savedFilters = sessionStorage.getItem("admin_courses_filters");
      if (savedFilters) {
        const parsed = JSON.parse(savedFilters);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((f): f is CourseFilter =>
            ["visible", "upcoming", "paid", "free", "hidden"].includes(f)
          );
          setActiveFilters(new Set(valid));
        }
      }
      const savedSort = sessionStorage.getItem("admin_courses_sort");
      if (
        savedSort &&
        ["visible-first", "alpha-asc", "alpha-desc", "newest", "updated"].includes(savedSort)
      ) {
        setSortBy(savedSort as typeof sortBy);
      }
    } catch {
      // ignore storage errors
    } finally {
      setFiltersHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!filtersHydrated) return;
    try {
      sessionStorage.setItem("admin_courses_filters", JSON.stringify(Array.from(activeFilters)));
      sessionStorage.setItem("admin_courses_sort", sortBy);
    } catch {
      // ignore storage errors
    }
  }, [activeFilters, sortBy, filtersHydrated]);

  function toggleFilter(filter: CourseFilter) {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(filter)) {
        next.delete(filter);
      } else {
        // Visibility group: mutually exclusive
        if (filter === "visible") next.delete("hidden");
        if (filter === "hidden") next.delete("visible");
        // Type group: mutually exclusive
        if (filter === "upcoming" || filter === "paid" || filter === "free") {
          next.delete("upcoming");
          next.delete("paid");
          next.delete("free");
        }
        next.add(filter);
      }
      return next;
    });
  }
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [editingCourse, setEditingCourse] = useState<AdminCourse | null>(null);
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [accessCourseId, setAccessCourseId] = useState<string | undefined>(undefined);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!courses.length) {
    return (
      <div className="rounded-[2rem] bg-white dark:bg-white/5 shadow-soft p-10 text-center">
        <p className="text-sm font-semibold text-ink/60 dark:text-cream/60">
          No courses yet. Add the first course using the button above.
        </p>
      </div>
    );
  }

  const upcomingCount = courses.filter((c) => c.availability_status === "upcoming").length;
  const visibleCount = courses.filter((c) => Boolean(c.published)).length;
  const hiddenCount = courses.filter((c) => !c.published).length;
  const freeCount = courses.filter((c) => Boolean((c as any).is_free) || Number(c.price_inr) === 0).length;
  const paidCount = courses.filter((c) => !Boolean((c as any).is_free) && Number(c.price_inr) > 0 && c.availability_status !== "upcoming").length;

  const filteredCourses = courses
    .filter((c) => {
      if (activeFilters.size === 0) return true;
      const isFree = Boolean((c as any).is_free) || Number(c.price_inr) === 0;
      const isUpcoming = c.availability_status === "upcoming";
      if (activeFilters.has("visible") && !c.published) return false;
      if (activeFilters.has("hidden") && c.published) return false;
      if (activeFilters.has("upcoming") && !isUpcoming) return false;
      if (activeFilters.has("paid") && (isFree || isUpcoming)) return false;
      if (activeFilters.has("free") && !isFree) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "alpha-asc") return a.title.localeCompare(b.title);
      if (sortBy === "alpha-desc") return b.title.localeCompare(a.title);
      if (sortBy === "newest") {
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      }
      if (sortBy === "updated") {
        const aTime = new Date((a as any).updated_at || a.created_at || 0).getTime();
        const bTime = new Date((b as any).updated_at || b.created_at || 0).getTime();
        return bTime - aTime;
      }
      // Default: visible (published) first, hidden last; then newest created
      const visDiff = Number(Boolean(b.published)) - Number(Boolean(a.published));
      if (visDiff !== 0) return visDiff;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });

  const allFilteredSelected =
    filteredCourses.length > 0 && filteredCourses.every((c) => selectedIds.has(c.id));

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredCourses.map((c) => c.id)));
    }
  }

  async function handleSingleToggle(courseId: string, currentPublished: boolean) {
    setUpdatingId(courseId);
    setOpenMenuId(null);
    setMessage(null);
    const result = await toggleCourseVisibility(courseId, !currentPublished);
    setUpdatingId(null);
    if (result.error) {
      setMessage(`Error: ${result.error}`);
    } else {
      window.location.reload();
    }
  }

  async function handleSingleDelete(course: AdminCourse) {
    if (!confirm(`Delete "${course.title}"? This action cannot be undone.`)) return;
    setUpdatingId(course.id);
    setOpenMenuId(null);
    setMessage(null);
    const result = await deleteCourse(course.id);
    setUpdatingId(null);
    if (result.error) {
      setMessage(`Delete failed: ${result.error}`);
    } else {
      window.location.reload();
    }
  }

  async function handleBulkVisibility(published: boolean) {
    if (selectedIds.size === 0) return;
    setBulkUpdating(true);
    setMessage(null);
    const ids = Array.from(selectedIds);
    const result = await bulkUpdateCourseVisibility(ids, published);
    setBulkUpdating(false);
    if (result.error) {
      setMessage(`Bulk update error: ${result.error}`);
    } else {
      setSelectedIds(new Set());
      window.location.reload();
    }
  }

  async function handleBulkDelete() {
    if (selectedIds.size === 0) return;
    if (!confirm(`Delete ${selectedIds.size} selected courses? This action cannot be undone.`)) return;
    setBulkUpdating(true);
    setMessage(null);
    const ids = Array.from(selectedIds);
    const result = await bulkDeleteCourses(ids);
    setBulkUpdating(false);
    if (result.error) {
      setMessage(`Bulk delete error: ${result.error}`);
    } else {
      setSelectedIds(new Set());
      window.location.reload();
    }
  }

  return (
    <div className="space-y-6">
      {/* Filter Tabs & Select All Toggle */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-white dark:bg-white/5 border border-forest/10 dark:border-white/10 w-full sm:w-fit">
          <button
            onClick={() => setActiveFilters(new Set())}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeFilters.size === 0
                ? "bg-forest text-white shadow-sm"
                : "text-ink/60 dark:text-cream/60 hover:text-ink dark:hover:text-cream"
            }`}
          >
            All Courses ({courses.length})
          </button>
          <button
            onClick={() => toggleFilter("visible")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeFilters.has("visible")
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-ink/60 dark:text-cream/60 hover:text-emerald-600"
            }`}
          >
            <Eye size={14} />
            <span>Visible ({visibleCount})</span>
          </button>
          <button
            onClick={() => toggleFilter("upcoming")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeFilters.has("upcoming")
                ? "bg-amber-500 text-white shadow-sm font-black"
                : "text-ink/60 dark:text-cream/60 hover:text-amber-500"
            }`}
          >
            <Clock size={14} />
            <span>Upcoming (Pre-Booking)</span>
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px]">{upcomingCount}</span>
          </button>
          <button
            onClick={() => toggleFilter("paid")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeFilters.has("paid")
                ? "bg-amber-600 text-white shadow-sm"
                : "text-ink/60 dark:text-cream/60 hover:text-amber-500"
            }`}
          >
            <Sparkles size={14} />
            <span>Premium</span>
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px]">{paidCount}</span>
          </button>
          <button
            onClick={() => toggleFilter("free")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeFilters.has("free")
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-ink/60 dark:text-cream/60 hover:text-emerald-500"
            }`}
          >
            <Youtube size={14} />
            <span>Free</span>
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px]">{freeCount}</span>
          </button>
          <button
            onClick={() => toggleFilter("hidden")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeFilters.has("hidden")
                ? "bg-red-600 text-white shadow-sm"
                : "text-ink/60 dark:text-cream/60 hover:text-red-500"
            }`}
          >
            <EyeOff size={14} />
            <span>Hidden ({hiddenCount})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort courses"
            className="rounded-xl border border-forest/15 bg-white dark:bg-[#0d1f17] px-3 py-2 text-xs font-bold text-forest dark:text-cream outline-none focus:border-emerald-500 cursor-pointer"
          >
            <option value="visible-first">Sort: Visible First</option>
            <option value="alpha-asc">Sort: Name (A → Z)</option>
            <option value="alpha-desc">Sort: Name (Z → A)</option>
            <option value="newest">Sort: Newest Created</option>
            <option value="updated">Sort: Last Edited</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setAccessCourseId(undefined);
              setAccessModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-black text-white shadow-sm transition cursor-pointer"
          >
            <Users size={15} />
            <span>Manage Course Access</span>
          </button>

          {/* Select All checkbox */}
          <button
            onClick={toggleSelectAllFiltered}
            className="inline-flex items-center gap-2 rounded-xl border border-forest/15 bg-white dark:bg-white/5 px-4 py-2 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 transition cursor-pointer"
          >
            {allFilteredSelected ? (
              <CheckSquare size={16} className="text-leaf" />
            ) : (
              <Square size={16} className="text-ink/40 dark:text-cream/40" />
            )}
            <span>{allFilteredSelected ? "Deselect All" : "Select All Courses"}</span>
          </button>
        </div>
      </div>

      {/* Sticky Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="sticky top-20 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-forest px-6 py-4 text-white shadow-2xl animate-in slide-in-from-top-2">
          <div className="flex items-center gap-3">
            <span className="grid size-7 place-items-center rounded-full bg-white/20 text-xs font-black">
              {selectedIds.size}
            </span>
            <span className="text-sm font-bold">Courses Selected</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleBulkVisibility(true)}
              disabled={bulkUpdating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition disabled:opacity-50 cursor-pointer"
            >
              <Eye size={14} /> Unhide Selected
            </button>
            <button
              onClick={() => handleBulkVisibility(false)}
              disabled={bulkUpdating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-600 transition disabled:opacity-50 cursor-pointer"
            >
              <EyeOff size={14} /> Hide Selected
            </button>
            <button
              onClick={handleBulkDelete}
              disabled={bulkUpdating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 transition disabled:opacity-50 cursor-pointer"
            >
              <Trash2 size={14} /> Delete Selected
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="p-2 text-white/60 hover:text-white transition cursor-pointer"
              title="Clear selection"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {message && (
        <div className="rounded-2xl bg-forest/5 dark:bg-white/5 border border-forest/10 dark:border-white/10 p-4 text-xs font-semibold text-forest dark:text-cream flex items-center justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-ink/40 hover:text-forest cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Courses Grid View */}
      {filteredCourses.length === 0 ? (
        <div className="rounded-[2rem] bg-white dark:bg-white/5 shadow-soft p-12 text-center">
          <p className="text-sm font-semibold text-ink/60 dark:text-cream/60">
            No courses match the active filter.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCourses.map((course) => {
            const isSelected = selectedIds.has(course.id);
            const isHidden = !course.published;
            const uploadJob = bunnyJobs[course.id];
            const isUploadingActive = Boolean(uploadJob && uploadJob.stage !== "published");
            const isBunny = Boolean(course.bunny_video_id) || Boolean(uploadJob?.videoId);
            const isUpcoming = course.availability_status === "upcoming";
            const videoId = course.youtube_url ? extractYtId(course.youtube_url) : null;
            const thumb = course.thumbnail_url || (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null);

            return (
              <div
                key={course.id}
                className={`group relative flex flex-col overflow-hidden rounded-[2rem] border transition-all duration-200 bg-white dark:bg-white/5 ${
                  isSelected
                    ? "border-emerald-600 ring-2 ring-emerald-500/20 shadow-md"
                    : "border-forest/10 dark:border-white/10 shadow-soft hover:shadow-glass"
                }`}
              >
                {/* Edge-to-Edge Uniform Thumbnail */}
                <div className="relative aspect-square w-full bg-linen/50 dark:bg-black/30 overflow-hidden">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={course.title}
                      className={`block h-full w-full object-cover object-center transition-all duration-500 ${
                        isUploadingActive
                          ? "grayscale opacity-45 scale-[0.99]"
                          : "group-hover:scale-[1.03]"
                      }`}
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-ink/30 dark:text-cream/30">
                      <ImageOff size={32} />
                    </div>
                  )}

                  {/* Grayed-out live upload progress overlay (Bunny Stream Library #768113) */}
                  <CourseUploadOverlay courseId={course.id} />

                  {/* Checkbox Overlay */}
                  <button
                    onClick={() => toggleSelect(course.id)}
                    className="absolute top-2.5 left-2.5 z-20 grid size-7 place-items-center rounded-xl bg-black/60 backdrop-blur text-white hover:bg-black/80 transition cursor-pointer"
                  >
                    {isSelected ? <CheckSquare size={16} className="text-leaf" /> : <Square size={16} />}
                  </button>

                  {/* 3-Dots Quick Action Menu */}
                  <div className="absolute top-2.5 right-2.5 z-20">
                    <button
                      onClick={() => setOpenMenuId(openMenuId === course.id ? null : course.id)}
                      className="grid size-7 place-items-center rounded-xl bg-black/60 backdrop-blur text-white hover:bg-black/80 transition cursor-pointer"
                    >
                      <MoreVertical size={16} />
                    </button>

                    {openMenuId === course.id && (
                      <div className="absolute right-0 mt-1 w-44 rounded-2xl bg-white dark:bg-[#111e17] p-2 text-xs shadow-2xl border border-forest/10 dark:border-white/15 z-20 space-y-1 animate-in fade-in zoom-in-95">
                        <button
                          onClick={() => handleSingleToggle(course.id, course.published)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-bold transition hover:bg-forest/5 dark:hover:bg-white/10 text-forest dark:text-cream cursor-pointer"
                        >
                          {isHidden ? <Eye size={14} className="text-emerald-500" /> : <EyeOff size={14} className="text-amber-500" />}
                          <span>{isHidden ? "Make Visible" : "Hide (Draft)"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            setAccessCourseId(course.id);
                            setAccessModalOpen(true);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-bold transition hover:bg-forest/5 dark:hover:bg-white/10 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                        >
                          <Users size={14} className="text-emerald-600" />
                          <span>Manage Access</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            setEditingCourse(course);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-bold transition hover:bg-forest/5 dark:hover:bg-white/10 text-forest dark:text-cream cursor-pointer"
                        >
                          <Pencil size={14} className="text-leaf" />
                          <span>Edit Details</span>
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            setOpenMenuId(null);
                            const ok = await copyTextToClipboard(
                              buildAbsoluteShareUrl(buildCourseSharePath(course.slug), true)
                            );
                            if (ok) {
                              setMessage(`Copied shareable link for "${course.title}"`);
                              setTimeout(() => setMessage(null), 2500);
                            }
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-bold transition hover:bg-forest/5 dark:hover:bg-white/10 text-forest dark:text-cream cursor-pointer"
                        >
                          <Link2 size={14} className="text-leaf" />
                          <span>Copy Course Link</span>
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            setOpenMenuId(null);
                            const ok = await copyTextToClipboard(
                              buildAbsoluteShareUrl(
                                buildReviewsSharePath({ courseSlug: course.slug, write: true }),
                                true
                              )
                            );
                            if (ok) {
                              setMessage(`Copied review request link for "${course.title}"`);
                              setTimeout(() => setMessage(null), 2500);
                            }
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-bold transition hover:bg-forest/5 dark:hover:bg-white/10 text-forest dark:text-cream cursor-pointer"
                        >
                          <MessageCircle size={14} className="text-emerald-600" />
                          <span>Copy Review Link</span>
                        </button>

                        <button
                          onClick={() => {
                            setOpenMenuId(null);
                            toggleSelect(course.id);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-bold transition hover:bg-forest/5 dark:hover:bg-white/10 text-forest dark:text-cream cursor-pointer"
                        >
                          {isSelected ? <CheckSquare size={14} className="text-leaf" /> : <Square size={14} />}
                          <span>{isSelected ? "Deselect" : "Select for Bulk"}</span>
                        </button>

                        <div className="h-px bg-forest/10 dark:bg-white/10 my-1" />

                        <button
                          onClick={() => handleSingleDelete(course)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition cursor-pointer"
                        >
                          <Trash2 size={14} />
                          <span>Delete Course</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="flex flex-col flex-1 p-4 gap-3">
                  {/* Status Badges — cleanly below thumbnail */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isUploadingActive ? (
                      <span className="rounded-full bg-slate-700 text-white text-[10px] font-black px-2.5 py-0.5 inline-flex items-center gap-1">
                        <Loader2 size={10} className="animate-spin" />
                        {uploadJob?.stage === "encoding"
                          ? `Processing ${uploadJob.progress}%`
                          : uploadJob?.stage === "error"
                          ? "Upload Paused"
                          : `Uploading ${uploadJob?.progress ?? 0}%`}
                      </span>
                    ) : (
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black inline-flex items-center gap-1 ${
                        isHidden
                          ? "bg-red-600 text-white"
                          : "bg-emerald-600 text-white"
                      }`}>
                        {isHidden ? <EyeOff size={10} /> : <Eye size={10} />}
                        {isHidden ? "HIDDEN (Draft)" : "VISIBLE"}
                      </span>
                    )}
                    {isUpcoming && (
                      <span className="rounded-full bg-amber-500 text-white text-[10px] font-black px-2.5 py-0.5 inline-flex items-center gap-1">
                        <Sparkles size={10} /> Pre-Booking
                      </span>
                    )}
                  </div>

                  <div className="flex-1">
                    <h3 className="font-black text-forest dark:text-cream leading-tight line-clamp-2">
                      {course.title}
                    </h3>
                    {isUpcoming && course.launch_date && (
                      <div className="mt-1.5 text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                        <Calendar size={12} /> Launches {formatISTDate(course.launch_date, true)}
                      </div>
                    )}
                    {course.description && (
                      <p className="mt-1 text-xs text-ink/55 dark:text-cream/55 line-clamp-2">
                        {course.description}
                      </p>
                    )}
                    {/* WhatsApp Group Link Status for every paid course */}
                    {course.price_inr > 0 && (
                      <div className="mt-2">
                        {course.whatsapp_group_link ? (
                          <a
                            href={course.whatsapp_group_link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 px-2.5 py-1 text-[10px] font-black hover:bg-emerald-500/20 transition"
                          >
                            <MessageCircle size={12} className="text-[#25D366]" />
                            WhatsApp Group Linked
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingCourse(course)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-dashed border-amber-500/40 px-2.5 py-1 text-[10px] font-bold hover:bg-amber-500/20 transition cursor-pointer"
                          >
                            <MessageCircle size={12} />
                            + Add WhatsApp Group Link
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Individual Price Display */}
                  <div className="flex items-center justify-between border-t border-forest/10 dark:border-white/10 pt-3">
                    <span className="text-lg font-black text-forest dark:text-cream">
                      {course.price_inr > 0 ? formatCurrency(course.price_inr) : <span className="text-leaf font-extrabold">FREE</span>}
                    </span>
                    <div className="flex items-center gap-2 text-xs text-ink/50 dark:text-cream/50 font-semibold">
                      {isBunny ? (
                        <span className="text-amber-500 font-bold">🐰 Bunny</span>
                      ) : course.youtube_url ? (
                        <span>📹 YouTube</span>
                      ) : isUpcoming ? (
                        <span className="text-amber-600 dark:text-amber-400 font-bold">⏳ Video pending</span>
                      ) : null}
                      {(() => {
                        const pdfCount = parsePdfResources(course.pdf_resources, course.pdf_url).length;
                        return pdfCount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-forest/5 dark:bg-white/10 px-1.5 py-0.5 text-[11px] font-bold text-forest dark:text-cream">
                            📄 {pdfCount} {pdfCount === 1 ? "PDF" : "PDFs"}
                          </span>
                        ) : null;
                      })()}
                    </div>
                  </div>

                  {/* Configured Duration Plan Badges */}
                  {Array.isArray(course.duration_variants) && course.duration_variants.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {parseDurationVariants(course.duration_variants, course.price_inr).map((v) => (
                        <span
                          key={v.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-forest/5 dark:bg-white/10 border border-forest/10 dark:border-white/10 px-2 py-0.5 text-[10px] font-bold text-ink/70 dark:text-cream/70"
                        >
                          <span className="text-leaf">●</span> {v.name}: ₹{v.price.toLocaleString("en-IN")}
                          {v.savingsLabel && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-extrabold text-[9px]">
                              ({v.savingsLabel})
                            </span>
                          )}
                          {v.isBestValue && (
                            <span className="text-amber-500 font-black text-[9px]">
                              ★ Best Value
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Quick Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAccessCourseId(course.id);
                        setAccessModalOpen(true);
                      }}
                      title="Manage enrolled students & add email tags"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600 hover:text-white py-2 px-3 text-xs font-black transition cursor-pointer active:scale-95"
                    >
                      <Users size={13} /> Access
                    </button>

                    <button
                      onClick={() => handleSingleToggle(course.id, course.published)}
                      disabled={updatingId === course.id}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold transition cursor-pointer ${
                        isHidden
                          ? "bg-emerald-600 text-white hover:bg-emerald-700"
                          : "bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:bg-amber-400/20 dark:text-amber-300"
                      }`}
                    >
                      {updatingId === course.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : isHidden ? (
                        <Eye size={13} />
                      ) : (
                        <EyeOff size={13} />
                      )}
                      <span>{isHidden ? "Unhide" : "Hide"}</span>
                    </button>

                    <AdminCourseShareButton
                      slug={course.slug}
                      title={course.title}
                      description={course.description}
                      thumbnail={thumb}
                      priceInr={Number(course.price_inr) || 0}
                      isFree={Boolean((course as any).is_free) || Number(course.price_inr) === 0}
                      isUpcoming={isUpcoming}
                    />

                    <button
                      type="button"
                      onClick={() => setEditingCourse(course)}
                      title="Edit course"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-forest/8 dark:bg-white/10 px-3 py-2 text-xs font-bold text-forest dark:text-cream hover:bg-forest/15 dark:hover:bg-white/20 transition cursor-pointer active:scale-95"
                    >
                      <Pencil size={13} /> Edit
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Course Access & Tag Emails Manager */}
      <CourseAccessManagerModal
        isOpen={accessModalOpen}
        onClose={() => setAccessModalOpen(false)}
        courses={courses.map((c) => ({
          id: c.id,
          title: c.title,
          slug: c.slug,
          price_inr: Number(c.price_inr) || 0,
          is_free: Boolean((c as any).is_free) || Number(c.price_inr) === 0,
        }))}
        initialCourseId={accessCourseId}
      />

      {/* Editing Course Modal controlled by 3-dots or edit button */}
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
            sortOrder: editingCourse.sort_order ?? 999,
            availabilityStatus: (editingCourse.availability_status as any) || "available",
            launchDate: editingCourse.launch_date || null,
            whatsappGroupLink: editingCourse.whatsapp_group_link || "",
          }}
          onDone={() => setEditingCourse(null)}
        />
      )}
    </div>
  );
}

function extractYtId(url: string) {
  return url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/)?.[1]
    ?? url.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1]
    ?? url.match(/embed\/([a-zA-Z0-9_-]+)/)?.[1]
    ?? url;
}
