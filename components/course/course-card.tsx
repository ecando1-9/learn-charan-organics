"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Clock, PlayCircle, CheckCircle2, Calendar, Sparkles } from "lucide-react";
import type { Course } from "@/lib/types";
import { formatCurrency, formatISTDate } from "@/lib/utils";

const fallbackThumb = "https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png";

export function CourseCard({ course }: { course: Course }) {
  const isFree = course.price === 0 || Boolean(course.isFree);
  const isEnrolled = Boolean(course.isEnrolled) && !isFree;
  const isPending = Boolean(course.isPending) && !isFree;
  const isUpcoming = course.isUpcoming || course.availabilityStatus === "upcoming";
  const [paymentActive, setPaymentActive] = useState(() => {
    if (!course.hasActivePayment || isEnrolled || isPending || isFree) return false;
    if (!course.activePaymentExpiresAt) return true;
    return new Date(course.activePaymentExpiresAt).getTime() > Date.now();
  });

  useEffect(() => {
    if (!course.hasActivePayment || isEnrolled || isPending || isFree) {
      setPaymentActive(false);
      return;
    }
    if (!course.activePaymentExpiresAt) {
      setPaymentActive(true);
      return;
    }
    const remainingMs = new Date(course.activePaymentExpiresAt).getTime() - Date.now();
    if (remainingMs <= 0) {
      setPaymentActive(false);
      return;
    }
    setPaymentActive(true);
    const timer = setTimeout(() => setPaymentActive(false), remainingMs);
    return () => clearTimeout(timer);
  }, [course.hasActivePayment, course.activePaymentExpiresAt, isEnrolled, isPending, isFree]);

  const hasActivePayment = paymentActive && !isEnrolled && !isPending && !isFree;
  const [imgSrc, setImgSrc] = useState(course.thumbnail || fallbackThumb);
  const [isNavigating, setIsNavigating] = useState(false);

  // If upcoming, always navigate to course details to pre-book or read launch status
  const destinationUrl = isUpcoming
    ? `/courses/${course.slug}`
    : isEnrolled
    ? `/learn/${course.slug}/main-video`
    : isFree
    ? `/learn/${course.slug}/main-video`
    : `/courses/${course.slug}`;

  function handleClick() {
    setIsNavigating(true);
    // Auto reset if navigation takes too long or user navigates back
    setTimeout(() => {
      setIsNavigating(false);
    }, 6000);
  }

  const formattedLaunch = course.launchDate ? formatISTDate(course.launchDate) : null;

  return (
    <Link
      href={destinationUrl}
      onClick={handleClick}
      className={`group relative flex h-full flex-col min-w-0 overflow-hidden rounded-2xl sm:rounded-3xl border transition-all duration-300 hover:-translate-y-1 hover:shadow-glass ${
        isEnrolled
          ? "border-emerald-500/40 bg-emerald-500/5 shadow-soft dark:border-emerald-500/30 dark:bg-emerald-950/20"
          : isPending
          ? "border-amber-500/50 bg-amber-500/5 shadow-soft dark:border-amber-500/40 dark:bg-amber-950/20"
          : isUpcoming
          ? "border-amber-500/40 bg-gradient-to-b from-amber-500/[0.03] to-transparent shadow-soft dark:border-amber-500/30 dark:bg-white/5"
          : "border-forest/10 bg-white shadow-soft dark:border-white/10 dark:bg-white/5"
      }`}
    >
      {/* Instant Buffering Indicator Overlay upon Click/Tap */}
      {isNavigating && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/60 backdrop-blur-xs p-4 text-center text-white animate-in fade-in duration-150">
          <div className="size-10 sm:size-12 rounded-full border-3 border-emerald-400/30 border-t-emerald-400 animate-spin" />
          <span className="mt-2 text-xs font-bold text-emerald-200">Opening…</span>
        </div>
      )}

      {/* Edge-to-Edge Uniform Thumbnail — zero left/right space, aligned rows */}
      <div className="relative aspect-square w-full overflow-hidden bg-linen/50 dark:bg-black/30">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imgSrc}
          alt={course.title}
          onError={() => setImgSrc(fallbackThumb)}
          className="block h-full w-full object-cover object-center transition duration-500 group-hover:scale-[1.03]"
        />
      </div>

      {/* Card Details — uniform row baselines so sibling cards always align */}
      <div className="flex flex-1 flex-col p-3 sm:p-5 gap-2 sm:gap-3">
        {/* Tags & Status Row — placed cleanly BELOW thumbnail so image is 100% visible */}
        <div className="flex flex-wrap items-center gap-1.5 min-h-[24px]">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 sm:px-2.5 text-[10px] sm:text-[11px] font-black shrink-0 ${
              isEnrolled
                ? "bg-emerald-700 text-white"
                : isPending
                ? "bg-amber-500 text-white"
                : hasActivePayment
                ? "bg-sky-600 text-white"
                : isUpcoming
                ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs"
                : isFree
                ? "bg-emerald-600 text-white"
                : "bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
            }`}
          >
            {isEnrolled ? (
              "Enrolled"
            ) : isPending ? (
              <>
                <Clock size={10} /> Pending
              </>
            ) : hasActivePayment ? (
              <>
                <Clock size={10} /> Payment Active
              </>
            ) : isUpcoming ? (
              <>
                <Sparkles size={10} /> Pre-Booking Open
              </>
            ) : isFree ? (
              "Free Class"
            ) : (
              "Premium"
            )}
          </span>

          {course.category &&
            course.category.trim().toLowerCase() !== course.title.trim().toLowerCase() && (
              <span className="inline-flex items-center rounded-full bg-forest/8 dark:bg-white/10 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold text-forest/80 dark:text-cream/80 truncate max-w-full">
                {course.category}
              </span>
            )}
        </div>

        {/* Launch Date Tag for Upcoming Courses */}
        {isUpcoming && formattedLaunch && (
          <div className="inline-flex w-fit items-center gap-1 rounded-lg bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold text-amber-800 dark:text-amber-300">
            <Calendar size={11} className="text-amber-500 shrink-0" />
            <span>Launches {formattedLaunch}</span>
          </div>
        )}

        <div className="space-y-1">
          <h3 className="line-clamp-2 min-h-[2.15rem] sm:min-h-[2.6rem] text-xs sm:text-base font-black text-forest dark:text-cream leading-snug sm:leading-tight">
            {course.title}
          </h3>
          <p className="hidden sm:block text-xs text-ink/60 dark:text-cream/60 truncate">
            By {course.instructor}
          </p>
          {isUpcoming && course.description && (
            <p className="sm:hidden text-[11px] text-ink/65 dark:text-cream/65 line-clamp-1">
              {course.description}
            </p>
          )}
        </div>

        {/* Metadata — anchored cleanly above footer */}
        <div className="mt-auto flex items-center gap-2 pt-1 text-[10px] sm:text-xs font-semibold text-ink/65 dark:text-cream/65">
          {isUpcoming ? (
            <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold">
              <Sparkles className="size-3 sm:size-4 shrink-0" />
              <span>Coming Soon</span>
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <PlayCircle className="size-3 sm:size-4 text-leaf shrink-0" />
              <span className="truncate">1 video</span>
            </span>
          )}
          <span className="text-ink/30 dark:text-cream/30">•</span>
          <span className="flex items-center gap-1">
            <Clock className="size-3 sm:size-4 text-leaf shrink-0" />
            <span className="truncate">{course.duration}</span>
          </span>
        </div>

        {/* Price & CTA Footer */}
        <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-center sm:justify-between border-t border-forest/10 dark:border-white/10 pt-2.5 sm:pt-3.5">
          <div className="text-xs sm:text-base font-black text-forest dark:text-cream">
            {isEnrolled ? (
              <span className="text-emerald-700 dark:text-emerald-400 text-[11px] sm:text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap">
                <CheckCircle2 size={13} className="shrink-0" /> {isUpcoming ? "Enrolled" : "Purchased"}
              </span>
            ) : isPending ? (
              <span className="text-amber-600 dark:text-amber-400 text-[11px] sm:text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap">
                <Clock size={13} className="shrink-0" /> Access Pending
              </span>
            ) : isFree ? (
              <span className="text-leaf">FREE</span>
            ) : (
              <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                {course.durationVariants && course.durationVariants.length > 1 && (
                  <span className="text-[10px] sm:text-xs font-semibold text-ink/45 dark:text-cream/45">
                    From
                  </span>
                )}
                {formatCurrency(course.price)}
              </span>
            )}
          </div>
          <span
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 sm:py-1.5 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors w-full sm:w-auto ${
              isEnrolled
                ? "bg-forest text-white group-hover:bg-leaf dark:bg-emerald-600 dark:group-hover:bg-emerald-500 shadow-xs"
                : isPending
                ? "bg-[#008069] text-white hover:bg-[#016B57] shadow-xs font-bold"
                : hasActivePayment
                ? "bg-sky-600 text-white group-hover:bg-sky-700 shadow-xs font-bold"
                : isUpcoming
                ? "bg-amber-500 text-white group-hover:bg-amber-600 shadow-xs font-bold"
                : isFree
                ? "bg-leaf/12 text-leaf group-hover:bg-leaf group-hover:text-white"
                : "bg-emerald-600 text-white group-hover:bg-emerald-700 shadow-xs"
            }`}
          >
            {isEnrolled
              ? isUpcoming
                ? "View Details →"
                : "Start Learning →"
              : isPending
              ? "Pending • WhatsApp →"
              : hasActivePayment
              ? "Continue Payment →"
              : isUpcoming
              ? "Pre-Book Now →"
              : isFree
              ? "Start Free →"
              : "Enroll →"}
          </span>
        </div>
      </div>
    </Link>
  );
}
