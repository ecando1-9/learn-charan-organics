"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Megaphone, Flame, Sparkles, ShieldAlert, ChevronLeft, ChevronRight,
  ArrowRight, X, ExternalLink
} from "lucide-react";
import type { Announcement, AnnouncementType } from "@/lib/types";

interface AnnouncementsSectionProps {
  announcements: Announcement[];
}

export function AnnouncementsSection({ announcements }: AnnouncementsSectionProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || !announcements || announcements.length === 0) {
    return null;
  }

  const current = announcements[currentIndex] || announcements[0];

  function getBadgeDetails(type: AnnouncementType) {
    switch (type) {
      case "Offer":
        return {
          icon: Flame,
          label: "Special Offer",
          badgeClass: "bg-amber-500/20 text-amber-900 border-amber-400/40",
          cardBg: "from-amber-50 via-white to-emerald-50/30 border-amber-200/80",
          buttonClass: "bg-amber-700 hover:bg-amber-800 text-white",
        };
      case "Course Announcement":
        return {
          icon: Sparkles,
          label: "Course Update",
          badgeClass: "bg-emerald-500/20 text-forest border-emerald-400/40",
          cardBg: "from-emerald-50 via-white to-teal-50/30 border-emerald-200/80",
          buttonClass: "bg-forest hover:bg-leaf text-white",
        };
      case "Important Notice":
        return {
          icon: ShieldAlert,
          label: "Important Notice",
          badgeClass: "bg-rose-500/20 text-rose-900 border-rose-400/40",
          cardBg: "from-rose-50 via-white to-amber-50/20 border-rose-200/80",
          buttonClass: "bg-rose-700 hover:bg-rose-800 text-white",
        };
      default:
        return {
          icon: Megaphone,
          label: "Academy Announcement",
          badgeClass: "bg-slate-500/15 text-slate-900 border-slate-300",
          cardBg: "from-stone-50 via-white to-emerald-50/20 border-linen",
          buttonClass: "bg-forest hover:bg-leaf text-white",
        };
    }
  }

  const { icon: BadgeIcon, label, badgeClass, cardBg, buttonClass } = getBadgeDetails(current.type);

  function next() {
    setCurrentIndex((prev) => (prev + 1) % announcements.length);
  }

  function prev() {
    setCurrentIndex((prev) => (prev - 1 + announcements.length) % announcements.length);
  }

  return (
    <section className="relative w-full py-3 bg-gradient-to-b from-cream/60 to-white/80 border-b border-linen">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div
          className={`relative rounded-2xl border p-4 sm:p-5 shadow-sm bg-gradient-to-r ${cardBg} transition-all duration-300`}
        >
          {/* Close button */}
          <button
            onClick={() => setDismissed(true)}
            aria-label="Dismiss announcement"
            className="absolute right-3 top-3 p-1 rounded-full text-moss/60 hover:text-forest hover:bg-black/5 transition"
          >
            <X size={15} />
          </button>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pr-6 sm:pr-8">
            {/* Left side: Type badge, Image, Content */}
            <div className="flex items-start gap-3 sm:gap-4 min-w-0 flex-1">
              {current.imageUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={current.imageUrl}
                  alt={current.title}
                  className="size-14 sm:size-16 rounded-xl object-cover border border-black/10 shrink-0 shadow-sm"
                />
              )}

              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black border shadow-xs ${badgeClass}`}
                  >
                    <BadgeIcon size={12} /> {label}
                  </span>

                  {announcements.length > 1 && (
                    <span className="text-[10px] font-bold text-moss">
                      {currentIndex + 1} of {announcements.length}
                    </span>
                  )}
                </div>

                <h3 className="text-sm sm:text-base font-black text-forest leading-snug tracking-tight">
                  {current.title}
                </h3>
                <p className="text-xs sm:text-sm text-moss leading-relaxed line-clamp-2">
                  {current.message}
                </p>
              </div>
            </div>

            {/* Right side: Action CTA & Navigation */}
            <div className="flex items-center gap-3 shrink-0 self-end sm:self-center w-full sm:w-auto justify-between sm:justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-black/5">
              {announcements.length > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={prev}
                    aria-label="Previous announcement"
                    className="p-1.5 rounded-lg border border-black/10 text-moss hover:text-forest hover:bg-black/5 transition"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    onClick={next}
                    aria-label="Next announcement"
                    className="p-1.5 rounded-lg border border-black/10 text-moss hover:text-forest hover:bg-black/5 transition"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}

              {current.ctaLink ? (
                <Link
                  href={current.ctaLink}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold shadow-md transition active:scale-95 ${buttonClass}`}
                >
                  <span>{current.ctaText || "Explore"}</span>
                  <ArrowRight size={14} />
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
