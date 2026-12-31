"use client";

import { useState } from "react";
import {
  Star, Eye, EyeOff, Trash2, MessageSquareHeart, Link2, Check, Share2, ExternalLink
} from "lucide-react";
import Link from "next/link";
import type { StudentReview } from "@/lib/types";
import { formatISTDate } from "@/lib/utils";
import {
  toggleReviewPublishedAction,
  deleteReviewAction,
} from "@/app/actions/testimonials";
import { ShareTriggerButton } from "@/components/share/share-sheet";
import {
  buildAbsoluteShareUrl,
  buildReviewsShareMessage,
  buildReviewsSharePath,
  copyTextToClipboard,
} from "@/lib/share";

export function ReviewsClient({
  initialReviews,
}: {
  initialReviews: StudentReview[];
}) {
  const [reviews, setReviews] = useState<StudentReview[]>(initialReviews);
  const [filter, setFilter] = useState<"all" | "published" | "hidden" | "with-images">("all");
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<"browse" | "write" | null>(null);

  const publishedReviews = reviews.filter((r) => r.published);
  const avgPublished =
    publishedReviews.length > 0
      ? (
          publishedReviews.reduce((acc, r) => acc + (r.rating || 5), 0) /
          publishedReviews.length
        ).toFixed(1)
      : null;

  async function handleQuickCopy(kind: "browse" | "write") {
    const path =
      kind === "write" ? buildReviewsSharePath({ write: true }) : buildReviewsSharePath();
    const ok = await copyTextToClipboard(buildAbsoluteShareUrl(path, true));
    if (ok) {
      setCopiedKey(kind);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  }

  const filteredReviews = reviews.filter((r) => {
    if (filter === "published") return r.published;
    if (filter === "hidden") return !r.published;
    if (filter === "with-images") return Array.isArray(r.images) && r.images.length > 0;
    return true;
  });

  async function handleTogglePublished(item: StudentReview) {
    const next = !item.published;
    setReviews((prev) =>
      prev.map((r) => (r.id === item.id ? { ...r, published: next } : r))
    );
    try {
      const res = await toggleReviewPublishedAction(item.id!, next);
      if (!res.success) {
        setReviews((prev) =>
          prev.map((r) => (r.id === item.id ? { ...r, published: !next } : r))
        );
        alert("Failed to update status: " + res.error);
      }
    } catch (err: any) {
      setReviews((prev) =>
        prev.map((r) => (r.id === item.id ? { ...r, published: !next } : r))
      );
      alert("Failed to update status: " + (err?.message || "Server error"));
    }
  }

  async function handleDelete(item: StudentReview) {
    if (!confirm(`Delete review from "${item.name}"?`)) return;

    setReviews((prev) => prev.filter((r) => r.id !== item.id));
    try {
      const res = await deleteReviewAction(item.id!, item.images);
      if (!res.success) {
        alert("Failed to delete review: " + res.error);
        setReviews((prev) => [...prev, item]);
      }
    } catch (err: any) {
      alert("Failed to delete review: " + (err?.message || "Server error"));
      setReviews((prev) => [...prev, item]);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-forest tracking-tight">
            Student Reviews & Moderation
          </h1>
          <p className="text-sm text-moss mt-1">
            Review student testimonials, manage visibility, and moderate submitted product photos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "all", label: `All (${reviews.length})` },
              { id: "published", label: "Published" },
              { id: "hidden", label: "Hidden" },
              { id: "with-images", label: "With Photos 📷" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                filter === tab.id
                  ? "bg-forest text-white shadow-sm"
                  : "bg-white border border-linen text-moss hover:text-forest"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Share Reviews Links Bar */}
      <div className="rounded-2xl border border-emerald-500/20 bg-emerald-50/60 dark:bg-emerald-950/20 p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-sm font-black text-forest dark:text-cream flex items-center gap-1.5">
            <Share2 size={15} className="text-leaf" /> Shareable Review Links
          </h2>
          <p className="text-xs text-moss dark:text-cream/65 mt-0.5">
            Send the read link to new buyers for trust, or send the direct form link to students to collect reviews.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleQuickCopy("browse")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-forest/15 bg-white dark:bg-white/10 px-3.5 py-2 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 transition cursor-pointer"
          >
            {copiedKey === "browse" ? (
              <Check size={14} className="text-emerald-600" />
            ) : (
              <Link2 size={14} className="text-leaf" />
            )}
            <span>{copiedKey === "browse" ? "Copied /reviews!" : "Copy /reviews Link"}</span>
          </button>

          <button
            type="button"
            onClick={() => handleQuickCopy("write")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-white dark:bg-white/10 px-3.5 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 transition cursor-pointer"
          >
            {copiedKey === "write" ? (
              <Check size={14} className="text-emerald-600" />
            ) : (
              <MessageSquareHeart size={14} className="text-emerald-600" />
            )}
            <span>
              {copiedKey === "write" ? "Copied Form Link!" : "Copy Ask-for-Review Link"}
            </span>
          </button>

          <ShareTriggerButton
            label="Share & QR"
            heading="Share Reviews Page"
            options={[
              {
                id: "admin-reviews-browse",
                tabLabel: "Read Reviews",
                hint: "Best for new learners checking reviews before enrolling.",
                path: buildReviewsSharePath(),
                title: "Student Reviews — Charan Organics Academy",
                description:
                  publishedReviews.length > 0 && avgPublished
                    ? `Rated ${avgPublished}/5 across ${publishedReviews.length} student reviews.`
                    : "Read authentic student reviews & formulation photos.",
                message: buildReviewsShareMessage({
                  url: "{{URL}}",
                  mode: "browse",
                  avgRating: avgPublished,
                  count: publishedReviews.length,
                }),
                badge: "Student Reviews",
                ratingLabel: avgPublished || "5.0",
                useCanonical: true,
              },
              {
                id: "admin-reviews-write",
                tabLabel: "Ask for Review",
                hint: "Send to students — opens the 1-minute review form immediately.",
                path: buildReviewsSharePath({ write: true }),
                title: "Write a Review — Charan Organics Academy",
                description: "Share your rating, feedback, and batch photos in under a minute.",
                message: buildReviewsShareMessage({
                  url: "{{URL}}",
                  mode: "write",
                }),
                badge: "Quick Review Form",
                statsLine: "1-min form",
                useCanonical: true,
              },
            ]}
            className="rounded-xl bg-forest hover:bg-leaf text-white px-4 py-2 text-xs font-bold shadow-sm"
            iconSize={14}
          />

          <Link
            href="/reviews"
            target="_blank"
            className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-moss hover:text-forest dark:text-cream/70 dark:hover:text-cream transition"
          >
            <span>Open Page</span>
            <ExternalLink size={13} />
          </Link>
        </div>
      </div>

      {/* Grid of Reviews */}
      {filteredReviews.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-linen bg-white p-12 text-center">
          <MessageSquareHeart className="mx-auto size-12 text-moss/50 mb-3" />
          <h3 className="text-lg font-bold text-forest">No reviews found</h3>
          <p className="text-sm text-moss mt-1">No reviews match the current filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredReviews.map((item) => {
            const hasImages = Array.isArray(item.images) && item.images.length > 0;

            return (
              <div
                key={item.id}
                className={`rounded-2xl border bg-white p-5 shadow-sm flex flex-col justify-between transition ${
                  !item.published ? "opacity-60 border-gray-200" : "border-linen"
                }`}
              >
                <div className="space-y-3">
                  {/* Top Bar: Stars & Action Controls */}
                  <div className="flex items-center justify-between">
                    <div className="flex text-amber-400 gap-0.5">
                      {Array.from({ length: item.rating || 5 }).map((_, i) => (
                        <Star key={i} size={14} fill="currentColor" />
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleTogglePublished(item)}
                        title={item.published ? "Hide from website" : "Publish on website"}
                        className={`p-1.5 rounded-lg border transition ${
                          item.published
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                            : "bg-gray-100 text-gray-500 border-gray-200 hover:bg-gray-200"
                        }`}
                      >
                        {item.published ? <Eye size={15} /> : <EyeOff size={15} />}
                      </button>
                      <button
                        onClick={() => handleDelete(item)}
                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition"
                        title="Delete Review"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Quote */}
                  <p className="text-xs text-forest leading-relaxed italic line-clamp-4">
                    &ldquo;{item.quote}&rdquo;
                  </p>

                  {/* Image thumbnails */}
                  {hasImages && (
                    <div className="pt-2">
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {item.images!.map((img, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setSelectedImage(img.url)}
                            className="size-14 rounded-xl overflow-hidden border border-linen shrink-0 hover:scale-105 transition"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={img.url} alt="Batch photo" className="h-full w-full object-cover" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer User Info */}
                <div className="mt-4 pt-3 border-t border-linen flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="size-8 rounded-full bg-cream text-forest font-black grid place-items-center text-xs shrink-0 border border-linen">
                      {item.avatar}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-forest truncate">{item.name}</p>
                      <p className="text-[10px] text-moss truncate">{item.role}</p>
                    </div>
                  </div>

                  {item.created_at && (
                    <span className="text-[10px] text-moss shrink-0">
                      {formatISTDate(item.created_at)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox */}
      {selectedImage && (
        <div
          onClick={() => setSelectedImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm cursor-pointer"
        >
          <div className="relative max-w-2xl max-h-[85vh] rounded-2xl overflow-hidden bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={selectedImage}
              alt="Enlarged"
              className="max-h-[80vh] w-auto object-contain mx-auto rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
