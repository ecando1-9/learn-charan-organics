"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Search, SlidersHorizontal, Sparkles, Youtube, X, BookOpen, CheckCircle2 } from "lucide-react";
import { CourseCard } from "@/components/course/course-card";
import type { Course } from "@/lib/types";

export function CourseFilters({ courses }: { courses: Course[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [level, setLevel] = useState("All");
  const [typeFilter, setTypeFilter] = useState<"All" | "Premium" | "Free">("All");

  const categories = useMemo(
    () => Array.from(new Set(courses.map((c) => c.category))).sort(),
    [courses]
  );

  const filtered = useMemo(
    () =>
      courses.filter((course) => {
        const matchesQuery =
          course.title.toLowerCase().includes(query.toLowerCase()) ||
          course.category.toLowerCase().includes(query.toLowerCase());
        const matchesCategory = category === "All" || course.category === category;
        const matchesLevel = level === "All" || course.level === level;

        const isFree = course.price === 0 || Boolean(course.isFree);
        const matchesType =
          typeFilter === "All"
            ? true
            : typeFilter === "Free"
            ? isFree
            : !isFree;

        return matchesQuery && matchesCategory && matchesLevel && matchesType;
      }),
    [query, category, level, typeFilter, courses]
  );

  const isPaidEnrolled = (c: Course) =>
    Boolean(c.isEnrolled) && c.price > 0 && !c.isFree;

  const enrolledCourses = useMemo(
    () => filtered.filter((c) => isPaidEnrolled(c)),
    [filtered]
  );
  const otherCourses = useMemo(
    () => filtered.filter((c) => !isPaidEnrolled(c)),
    [filtered]
  );

  const hasFilters = query || category !== "All" || level !== "All" || typeFilter !== "All";

  function clearAll() {
    setQuery("");
    setCategory("All");
    setLevel("All");
    setTypeFilter("All");
  }

  return (
    <div>
      {/* ── Type Tabs (Premium vs Free) ── */}
      <div className="mb-3 grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-white/[0.04] border border-forest/10 dark:border-white/10 w-full sm:w-fit shadow-2xs">
        <button
          type="button"
          onClick={() => setTypeFilter("All")}
          className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-lg text-[11px] sm:text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            typeFilter === "All"
              ? "bg-forest text-white shadow-xs dark:bg-emerald-600"
              : "text-ink/65 dark:text-cream/65 hover:text-forest dark:hover:text-cream"
          }`}
        >
          All ({courses.length})
        </button>
        <button
          type="button"
          onClick={() => setTypeFilter("Premium")}
          className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-lg text-[11px] sm:text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            typeFilter === "Premium"
              ? "bg-amber-500 text-white shadow-xs"
              : "text-ink/65 dark:text-cream/65 hover:text-amber-600"
          }`}
        >
          <Sparkles size={13} className="shrink-0" />
          <span>Premium</span>
        </button>
        <button
          type="button"
          onClick={() => setTypeFilter("Free")}
          className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-lg text-[11px] sm:text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            typeFilter === "Free"
              ? "bg-emerald-600 text-white shadow-xs"
              : "text-ink/65 dark:text-cream/65 hover:text-emerald-600"
          }`}
        >
          <Youtube size={13} className="shrink-0" />
          <span>Free Classes</span>
        </button>
      </div>

      {/* ── Filter bar (Grounded corporate bar that scrolls naturally with the page) ── */}
      <div className="rounded-2xl border border-forest/12 dark:border-white/10 bg-white dark:bg-white/[0.04] shadow-2xs p-2 flex flex-col gap-2 sm:flex-row sm:items-center">
        {/* Search input */}
        <label className="group flex flex-1 items-center gap-2.5 rounded-xl bg-forest/[0.04] dark:bg-white/[0.06] border border-transparent px-3.5 py-2.5 transition focus-within:border-leaf/40 focus-within:bg-white dark:focus-within:bg-white/10 cursor-text">
          <Search
            size={16}
            className="shrink-0 text-leaf transition-colors"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search courses, categories…"
            className="w-full bg-transparent text-xs sm:text-sm font-medium text-ink dark:text-cream placeholder:text-ink/40 dark:placeholder:text-cream/40 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="shrink-0 rounded-full p-0.5 text-ink/40 hover:text-ink dark:text-cream/40 dark:hover:text-cream transition"
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </label>

        {/* Divider */}
        <div className="hidden sm:block w-px h-7 bg-forest/10 dark:bg-white/10 shrink-0 mx-0.5" />

        {/* Category & Level filters side-by-side on mobile */}
        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <div className="relative flex items-center sm:w-44">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full appearance-none rounded-xl bg-forest/[0.04] dark:bg-[#1a2e1f] border border-transparent pl-3 sm:pl-4 pr-8 py-2.5 text-xs sm:text-sm font-semibold text-ink dark:text-cream outline-none cursor-pointer transition hover:bg-forest/[0.07] dark:hover:bg-[#1f3824] focus:border-leaf/40"
              aria-label="Filter by category"
            >
              <option value="All" className="bg-[#1a2e1f] text-cream">All Categories</option>
              {categories.map((item) => (
                <option key={item} className="bg-[#1a2e1f] text-cream">{item}</option>
              ))}
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-2.5 text-ink/40 dark:text-cream/40"
            />
          </div>

          <div className="hidden sm:block w-px h-7 bg-forest/10 dark:bg-white/10 shrink-0 mx-0.5" />

          <div className="relative flex items-center sm:w-40">
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="w-full appearance-none rounded-xl bg-forest/[0.04] dark:bg-[#1a2e1f] border border-transparent pl-3 sm:pl-4 pr-8 py-2.5 text-xs sm:text-sm font-semibold text-ink dark:text-cream outline-none cursor-pointer transition hover:bg-forest/[0.07] dark:hover:bg-[#1f3824] focus:border-leaf/40"
              aria-label="Filter by level"
            >
              {["All", "Beginner", "Intermediate", "Advanced"].map((item) => (
                <option key={item} value={item} className="bg-[#1a2e1f] text-cream">
                  {item === "All" ? "All Levels" : item}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-2.5 text-ink/40 dark:text-cream/40"
            />
          </div>
        </div>
      </div>

      {/* ── Results bar ── */}
      <div className="mt-6 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink/55 dark:text-cream/55">
          <SlidersHorizontal size={15} />
          <span>
            <span className="text-forest dark:text-cream font-black">{filtered.length}</span>
            {" "}course{filtered.length !== 1 ? "s" : ""} found
          </span>
        </div>
        {hasFilters && (
          <button
            onClick={clearAll}
            className="flex items-center gap-1.5 text-xs font-semibold text-leaf hover:text-forest dark:hover:text-cream transition"
          >
            <X size={13} /> Clear filters
          </button>
        )}
      </div>

      {/* ── Course grid sections ── */}
      {filtered.length ? (
        <div className="mt-6 space-y-10">
          {/* Section 1: My Purchased / Enrolled Courses (Shown FIRST) */}
          {enrolledCourses.length > 0 && (
            <div className="rounded-2xl sm:rounded-3xl bg-emerald-500/[0.05] p-3.5 sm:p-6 border border-emerald-500/20 space-y-4 shadow-2xs">
              <div className="flex items-center gap-2 border-b border-emerald-500/20 pb-3">
                <div className="grid size-7 place-items-center rounded-lg bg-emerald-700 text-white font-bold text-xs shrink-0 shadow-2xs">
                  <CheckCircle2 size={15} />
                </div>
                <h2 className="text-base sm:text-xl font-black text-forest dark:text-cream flex items-center gap-2">
                  My Enrolled Courses
                  <span className="rounded-md bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 text-xs px-2 py-0.5 font-bold">
                    {enrolledCourses.length}
                  </span>
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                {enrolledCourses.map((course) => (
                  <CourseCard key={course.slug} course={course} />
                ))}
              </div>
            </div>
          )}

          {/* Section 2: Other Available Courses */}
          {otherCourses.length > 0 && (
            <div className="space-y-4">
              {enrolledCourses.length > 0 && (
                <div className="flex items-center gap-2 border-b border-forest/10 dark:border-white/10 pb-3">
                  <BookOpen className="text-leaf" size={18} />
                  <h2 className="text-base sm:text-xl font-black text-forest dark:text-cream">
                    Explore Other Courses ({otherCourses.length})
                  </h2>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                {otherCourses.map((course) => (
                  <CourseCard key={course.slug} course={course} />
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6 rounded-[2rem] bg-white p-10 text-center shadow-soft dark:bg-white/5">
          <div className="text-4xl mb-4">🔍</div>
          <h2 className="text-xl font-black text-forest dark:text-cream">No courses found</h2>
          <p className="mt-2 text-sm text-ink/60 dark:text-cream/60">
            Try adjusting your search or filters.
          </p>
          <button onClick={clearAll} className="mt-4 text-sm font-bold text-leaf hover:underline">
            Clear all filters
          </button>
        </div>
      )}
    </div>
  );
}
