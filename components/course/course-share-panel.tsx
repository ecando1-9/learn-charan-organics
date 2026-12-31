"use client";

import { useState } from "react";
import { Check, Link2, Share2 } from "lucide-react";
import {
  buildAbsoluteShareUrl,
  buildCourseShareMessage,
  buildCourseSharePath,
  buildReviewsShareMessage,
  buildReviewsSharePath,
  copyTextToClipboard,
} from "@/lib/share";
import { ShareSheetModal, type ShareOption } from "@/components/share/share-sheet";

interface CourseShareControlsProps {
  slug: string;
  title: string;
  description: string;
  thumbnail?: string | null;
  price: number;
  isFree: boolean;
  isUpcoming?: boolean;
  language?: string;
  category?: string;
  variant?: "hero" | "sidebar";
}

export function CourseShareControls({
  slug,
  title,
  description,
  thumbnail,
  price,
  isFree,
  isUpcoming,
  language,
  category,
  variant = "hero",
}: CourseShareControlsProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const coursePath = buildCourseSharePath(slug);
  const reviewPath = buildReviewsSharePath({ courseSlug: slug, write: true });

  const options: ShareOption[] = [
    {
      id: `course-${slug}`,
      tabLabel: "Course Link",
      hint: "Best for sharing course details, syllabus & enrollment with new learners.",
      path: coursePath,
      title,
      description:
        description ||
        "Learn step-by-step with video lessons, PDF notes & verified certificate.",
      message: buildCourseShareMessage({
        title,
        url: "{{URL}}",
        price,
        isFree,
        language,
        category,
      }),
      badge: isUpcoming
        ? "Pre-Booking"
        : isFree
          ? "FREE Class"
          : price > 0
            ? `₹${Math.round(price).toLocaleString("en-IN")}`
            : category || "Course",
      statsLine: language || undefined,
      thumbnailUrl: thumbnail?.startsWith("http") ? thumbnail : null,
      useCanonical: false,
    },
    {
      id: `review-${slug}`,
      tabLabel: "Ask for Review",
      hint: "Send this link to students so they can rate & review this course directly.",
      path: reviewPath,
      title: `Review ${title}`,
      description:
        "Takes less than a minute — share your rating, feedback, and batch photos.",
      message: buildReviewsShareMessage({
        url: "{{URL}}",
        mode: "write",
        courseTitle: title,
      }),
      badge: "Student Feedback",
      statsLine: "1-min form",
      thumbnailUrl: null,
      useCanonical: false,
    },
  ];

  async function handleQuickCopy() {
    const ok = await copyTextToClipboard(buildAbsoluteShareUrl(coursePath));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  if (variant === "sidebar") {
    return (
      <>
        <div className="flex items-center gap-2 pt-2 border-t border-forest/10 dark:border-white/10">
          <button
            type="button"
            onClick={handleQuickCopy}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-forest/15 bg-linen/70 hover:bg-linen text-forest dark:border-white/15 dark:bg-white/10 dark:text-cream dark:hover:bg-white/15 px-3 py-2 text-xs font-bold transition active:scale-[0.98] cursor-pointer"
          >
            {copied ? <Check size={14} className="text-emerald-600 dark:text-emerald-400" /> : <Link2 size={14} />}
            <span>{copied ? "Link Copied!" : "Copy Link"}</span>
          </button>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest/10 hover:bg-forest/15 text-forest dark:bg-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-500/30 px-3 py-2 text-xs font-bold transition active:scale-[0.98] cursor-pointer"
          >
            <Share2 size={14} />
            <span>Share Course</span>
          </button>
        </div>

        <ShareSheetModal
          isOpen={open}
          onClose={() => setOpen(false)}
          heading="Share Course"
          options={options}
        />
      </>
    );
  }

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/12 hover:bg-white/20 border border-white/20 text-cream px-4 py-2 text-xs font-bold backdrop-blur transition active:scale-[0.98] cursor-pointer"
        >
          <Share2 size={14} />
          <span>Share Course</span>
        </button>
        <button
          type="button"
          onClick={handleQuickCopy}
          className="inline-flex items-center gap-1.5 rounded-full bg-transparent hover:bg-white/10 border border-white/15 text-cream/85 px-3.5 py-2 text-xs font-semibold transition active:scale-[0.98] cursor-pointer"
        >
          {copied ? <Check size={14} className="text-emerald-300" /> : <Link2 size={14} />}
          <span>{copied ? "Copied!" : "Copy Course Link"}</span>
        </button>
      </div>

      <ShareSheetModal
        isOpen={open}
        onClose={() => setOpen(false)}
        heading="Share Course"
        options={options}
      />
    </>
  );
}
