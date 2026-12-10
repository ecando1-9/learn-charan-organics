"use client";

import { useRef } from "react";
import Link from "next/link";
import { Sparkles, ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import type { Course } from "@/lib/types";
import { CourseCard } from "@/components/course/course-card";

interface UpcomingCoursesSectionProps {
  courses: Course[];
}

export function UpcomingCoursesSection({ courses }: UpcomingCoursesSectionProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  if (!courses || courses.length === 0) {
    return null;
  }

  function scroll(direction: "left" | "right") {
    if (!scrollContainerRef.current) return;
    const { clientWidth } = scrollContainerRef.current;
    const scrollAmount = clientWidth * 0.85;
    scrollContainerRef.current.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth",
    });
  }

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-amber-500/[0.04] via-emerald-500/[0.02] to-transparent py-10 sm:py-16 border-b border-forest/10 dark:border-white/10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
              <span className="flex size-2 rounded-full bg-amber-500 animate-ping" />
              <Sparkles size={14} />
              <span>Advance Registration Open</span>
            </div>
            <h2 className="mt-1 text-2xl sm:text-4xl font-black text-forest dark:text-cream flex items-center gap-2.5">
              <span>Upcoming Courses & Pre-Booking</span>
              <span className="rounded-full bg-amber-500/20 text-amber-900 border border-amber-400/40 text-xs sm:text-sm font-black px-3 py-0.5">
                {courses.length} {courses.length === 1 ? "Batch" : "Batches"}
              </span>
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-ink/65 dark:text-cream/65 max-w-2xl">
              Lock in your enrollment at early-bird prices. Video access automatically unlocks on the configured launch date.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-end">
            {courses.length > 2 && (
              <div className="flex items-center gap-1.5 mr-1 sm:mr-2">
                <button
                  type="button"
                  onClick={() => scroll("left")}
                  aria-label="Scroll left"
                  className="grid size-8 sm:size-9 place-items-center rounded-full border border-forest/15 dark:border-white/15 bg-white dark:bg-white/5 text-forest dark:text-cream hover:bg-forest/5 transition shadow-sm active:scale-95 cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => scroll("right")}
                  aria-label="Scroll right"
                  className="grid size-8 sm:size-9 place-items-center rounded-full border border-forest/15 dark:border-white/15 bg-white dark:bg-white/5 text-forest dark:text-cream hover:bg-forest/5 transition shadow-sm active:scale-95 cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}

            <Link
              href="/courses"
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold shadow-md transition active:scale-95"
            >
              <span>View All Courses</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>

        {/* 2-Column Responsive Track on Mobile / 2-3 Columns on Desktop */}
        <div
          ref={scrollContainerRef}
          className="flex gap-3 sm:gap-6 overflow-x-auto pb-4 scroll-smooth snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0"
        >
          {courses.slice(0, 6).map((course) => (
            <div
              key={course.id || course.slug}
              className="w-[calc(50%-6px)] min-w-[calc(50%-6px)] sm:w-[calc(50%-12px)] sm:min-w-[calc(50%-12px)] lg:w-[calc(33.333%-16px)] lg:min-w-[calc(33.333%-16px)] snap-start shrink-0 flex flex-col"
            >
              <CourseCard course={course} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
