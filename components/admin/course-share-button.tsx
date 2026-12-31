"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";
import {
  buildCourseShareMessage,
  buildCourseSharePath,
  buildReviewsShareMessage,
  buildReviewsSharePath,
} from "@/lib/share";
import { ShareSheetModal, type ShareOption } from "@/components/share/share-sheet";

interface AdminCourseShareButtonProps {
  slug: string;
  title: string;
  description?: string | null;
  thumbnail?: string | null;
  priceInr: number;
  isFree?: boolean;
  isUpcoming?: boolean;
  className?: string;
}

export function AdminCourseShareButton({
  slug,
  title,
  description,
  thumbnail,
  priceInr,
  isFree,
  isUpcoming,
  className,
}: AdminCourseShareButtonProps) {
  const [open, setOpen] = useState(false);

  const coursePath = buildCourseSharePath(slug);
  const reviewPath = buildReviewsSharePath({ courseSlug: slug, write: true });

  const options: ShareOption[] = [
    {
      id: `admin-course-${slug}`,
      tabLabel: "Course Link",
      hint: "Send to prospective students — opens the full course page with preview card.",
      path: coursePath,
      title,
      description:
        description?.trim() ||
        "Learn step-by-step with video lessons, PDF notes & certificate.",
      message: buildCourseShareMessage({
        title,
        url: "{{URL}}",
        price: priceInr,
        isFree: isFree || priceInr === 0,
      }),
      badge: isUpcoming
        ? "Pre-Booking"
        : isFree || priceInr === 0
          ? "FREE Class"
          : `₹${Math.round(priceInr).toLocaleString("en-IN")}`,
      thumbnailUrl: thumbnail?.startsWith("http") ? thumbnail : null,
      useCanonical: true,
    },
    {
      id: `admin-review-${slug}`,
      tabLabel: "Ask for Review",
      hint: "Send to enrolled students — opens the review form with this course pre-selected.",
      path: reviewPath,
      title: `Review ${title}`,
      description:
        "Share your honest rating, feedback, and batch photos in under a minute.",
      message: buildReviewsShareMessage({
        url: "{{URL}}",
        mode: "write",
        courseTitle: title,
      }),
      badge: "Student Review Form",
      statsLine: "1-min form",
      useCanonical: true,
    },
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Share course link or review request link"
        className={
          className ||
          "inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest/8 dark:bg-white/10 px-3 py-2 text-xs font-bold text-forest dark:text-cream hover:bg-forest/15 dark:hover:bg-white/20 transition cursor-pointer active:scale-95"
        }
      >
        <Share2 size={13} />
        <span>Share</span>
      </button>

      <ShareSheetModal
        isOpen={open}
        onClose={() => setOpen(false)}
        heading="Share Course & Review Links"
        options={options}
      />
    </>
  );
}
