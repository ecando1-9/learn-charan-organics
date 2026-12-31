"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import {
  Star, MessageSquareHeart, Plus, CheckCircle2, Sparkles, Loader2,
  Upload, X, ArrowRight
} from "lucide-react";
import {
  getTestimonialReviews,
  submitTestimonialReview,
  type StudentReview,
  type ReviewImage,
} from "@/app/actions/testimonials";
import { uploadImageAction } from "@/app/actions/cloudinary";
import { ShareTriggerButton } from "@/components/share/share-sheet";
import { buildReviewsShareMessage, buildReviewsSharePath } from "@/lib/share";

export function CourseReviews({
  courseTitle,
  courseSlug,
}: {
  courseTitle: string;
  courseSlug: string;
}) {
  const [reviews, setReviews] = useState<StudentReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [activeImageModal, setActiveImageModal] = useState<string | null>(null);

  // Form states
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [quote, setQuote] = useState("");
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [uploadedImages, setUploadedImages] = useState<ReviewImage[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadReviews();
  }, [courseTitle]);

  async function loadReviews() {
    try {
      setLoading(true);
      const data = await getTestimonialReviews(courseTitle);
      if (Array.isArray(data)) {
        setReviews(data);
      }
    } catch (err: any) {
      console.warn("[CourseReviews] Warning loading reviews:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (uploadedImages.length + files.length > 5) {
      setError("Maximum 5 batch photos allowed.");
      return;
    }

    setUploadingImage(true);
    setError(null);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > 5 * 1024 * 1024) {
        setError("Photos must be under 5MB each.");
        continue;
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "reviews");

      try {
        const res = await uploadImageAction(formData);
        if (res.success && res.url) {
          setUploadedImages((prev) => [
            ...prev,
            { url: res.url!, publicId: res.publicId },
          ]);
        } else {
          setError(res.error || "Failed to upload photo");
        }
      } catch (err: any) {
        setError(err?.message || "Upload failed");
      }
    }

    setUploadingImage(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removeUploadedImage(index: number) {
    setUploadedImages((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !quote.trim()) return;

    setSubmitting(true);
    setError(null);

    try {
      const res = await submitTestimonialReview(
        name,
        role,
        quote,
        rating,
        courseTitle,
        courseSlug,
        uploadedImages
      );

      if (res?.error) {
        setError(res.error);
      } else {
        setSuccess(true);
        const initials = name
          .trim()
          .split(" ")
          .map((n) => n[0])
          .filter(Boolean)
          .join("")
          .substring(0, 2)
          .toUpperCase();

        const newReview: StudentReview = {
          name: name.trim(),
          role: `${role.trim() || "Student"} • ${courseTitle}`,
          quote: quote.trim(),
          avatar: initials || "ST",
          rating,
          images: uploadedImages,
          isNew: true,
        };

        setReviews((prev) => [newReview, ...prev]);

        setTimeout(() => {
          setSuccess(false);
          setShowForm(false);
          setName("");
          setRole("");
          setQuote("");
          setRating(5);
          setUploadedImages([]);
        }, 1800);
      }
    } catch (err: any) {
      const msg = typeof err === "string" ? err : err?.message || "Failed to submit review. Please try again.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((acc, r) => acc + (r.rating || 5), 0) / reviews.length).toFixed(1)
      : null;

  function cleanRole(roleStr: string) {
    if (!roleStr) return "Verified Student";
    const parts = roleStr.split("•");
    const rolePart = parts[0]?.trim();
    return rolePart || "Verified Student";
  }

  return (
    <div className="rounded-[2.5rem] bg-white p-6 sm:p-8 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-6">
      {/* ── HEADER ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-forest/10 dark:border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <MessageSquareHeart size={18} />
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-forest dark:text-cream">
              Student Reviews & Experiences
            </h2>
          </div>
          <p className="text-xs text-ink/60 dark:text-cream/60 mt-1">
            Real feedback from formulation learners who took <b>{courseTitle}</b>.
          </p>
        </div>

        {/* Rating score badge, Share & Add review toggle */}
        <div className="flex flex-wrap items-center gap-2.5">
          {reviews.length > 0 && avgRating ? (
            <div className="flex items-center gap-2 rounded-2xl bg-linen dark:bg-white/10 px-3.5 py-2 border border-forest/5 dark:border-white/5">
              <div className="flex text-amber-400">
                <Star size={16} fill="currentColor" />
              </div>
              <span className="text-sm font-black text-forest dark:text-cream">{avgRating}</span>
              <span className="text-xs text-ink/40 dark:text-cream/40">
                ({reviews.length} {reviews.length === 1 ? "review" : "reviews"})
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-2xl bg-linen dark:bg-white/10 px-3.5 py-2 border border-forest/5 dark:border-white/5 text-xs font-bold text-ink/60 dark:text-cream/60">
              <Sparkles size={13} className="text-amber-500" />
              <span>No reviews yet</span>
            </div>
          )}

          <Link
            href={buildReviewsSharePath({ courseSlug })}
            className="inline-flex items-center gap-1 rounded-full border border-forest/15 dark:border-white/15 bg-linen/60 dark:bg-white/10 px-3 py-2 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 dark:hover:bg-white/15 transition"
          >
            <span>All Reviews</span>
            <ArrowRight size={13} />
          </Link>

          <ShareTriggerButton
            label="Share"
            heading="Share Course Reviews"
            options={[
              {
                id: `course-reviews-write-${courseSlug}`,
                tabLabel: "Ask for Review",
                hint: "Send to students so they open the review form with this course pre-selected.",
                path: buildReviewsSharePath({ courseSlug, write: true }),
                title: `Review ${courseTitle}`,
                description: "Takes less than a minute — share your rating, feedback, and batch photos.",
                message: buildReviewsShareMessage({
                  url: "{{URL}}",
                  mode: "write",
                  courseTitle,
                }),
                badge: "Quick Review Form",
                statsLine: "1-min form",
              },
              {
                id: `course-reviews-browse-${courseSlug}`,
                tabLabel: "Read Reviews",
                hint: "Share reviews for this course with new people.",
                path: buildReviewsSharePath({ courseSlug }),
                title: `${courseTitle} — Student Reviews`,
                description:
                  reviews.length > 0 && avgRating
                    ? `Rated ${avgRating}/5 across ${reviews.length} ${reviews.length === 1 ? "review" : "reviews"}.`
                    : `Read student feedback & batch photos for ${courseTitle}.`,
                message: buildReviewsShareMessage({
                  url: "{{URL}}",
                  mode: "browse",
                  avgRating,
                  count: reviews.length,
                  courseTitle,
                }),
                badge: "Course Reviews",
                ratingLabel: avgRating || "5.0",
              },
            ]}
            className="rounded-full border border-forest/15 dark:border-white/15 bg-white dark:bg-white/10 px-3 py-2 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 dark:hover:bg-white/15"
            iconSize={13}
          />

          {!showForm && (
            <button
              onClick={() => setShowForm(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-forest hover:bg-leaf text-white px-4 py-2 text-xs font-black shadow-md transition scale-100 hover:scale-105 cursor-pointer"
            >
              <Plus size={14} /> Write Review
            </button>
          )}
        </div>
      </div>

      {/* ── WRITE REVIEW EXPANDABLE FORM ── */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl bg-linen/60 dark:bg-white/[0.04] p-5 sm:p-6 border border-emerald-500/20 shadow-sm space-y-4 animate-in fade-in"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-forest dark:text-cream flex items-center gap-2">
              <Sparkles size={16} className="text-amber-500" /> Share Your Experience for {courseTitle}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs font-bold text-ink/40 hover:text-forest dark:text-cream/40 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {/* Rating Stars Picker */}
          <div>
            <label className="block text-xs font-bold text-forest dark:text-cream mb-1.5">
              Rating *
            </label>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  onClick={() => setRating(star)}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(null)}
                  className="p-1 text-amber-400 hover:scale-110 transition cursor-pointer"
                >
                  <Star
                    size={22}
                    fill={(hoverRating ?? rating) >= star ? "currentColor" : "none"}
                    className={
                      (hoverRating ?? rating) >= star
                        ? "text-amber-400"
                        : "text-ink/20 dark:text-cream/20"
                    }
                  />
                </button>
              ))}
              <span className="ml-2 text-xs font-bold text-forest dark:text-cream">
                {rating === 5
                  ? "⭐⭐⭐⭐⭐ Outstanding"
                  : rating === 4
                  ? "⭐⭐⭐⭐ Great"
                  : `${rating} Stars`}
              </span>
            </div>
          </div>

          {/* Inputs Row */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-bold text-ink/60 dark:text-cream/60 uppercase mb-1">
                Your Name *
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sunita Devi"
                required
                className="w-full rounded-xl border border-forest/15 bg-white px-3.5 py-2 text-xs font-medium text-forest outline-none focus:ring-2 focus:ring-emerald-500 dark:bg-white/10 dark:text-cream"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-ink/60 dark:text-cream/60 uppercase mb-1">
                Role / Title (Optional)
              </label>
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g. Home Soap Maker / Beginner"
                className="w-full rounded-xl border border-forest/15 bg-white px-3.5 py-2 text-xs font-medium text-forest outline-none focus:ring-2 focus:ring-emerald-500 dark:bg-white/10 dark:text-cream"
              />
            </div>
          </div>

          {/* Review Text */}
          <div>
            <label className="block text-[11px] font-bold text-ink/60 dark:text-cream/60 uppercase mb-1">
              Your Review / Formulation Feedback *
            </label>
            <textarea
              rows={3}
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              placeholder="How was the video demonstration, formulation formula, and batch scaling instructions? Did you successfully make your product?"
              required
              className="w-full rounded-xl border border-forest/15 bg-white p-3 text-xs font-medium text-forest outline-none focus:ring-2 focus:ring-emerald-500 dark:bg-white/10 dark:text-cream"
            />
          </div>

          {/* Image Upload for Batch photos */}
          <div>
            <label className="block text-[11px] font-bold text-ink/60 dark:text-cream/60 uppercase mb-1">
              Batch Photos (Optional)
            </label>

            {uploadedImages.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {uploadedImages.map((img, i) => (
                  <div key={i} className="relative size-14 rounded-xl overflow-hidden border border-forest/20">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt="Batch" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeUploadedImage(i)}
                      className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white hover:bg-rose-600"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {uploadedImages.length < 5 && (
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={handleImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-forest/20 bg-white dark:bg-white/10 px-3.5 py-1.5 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 cursor-pointer disabled:opacity-50"
                >
                  {uploadingImage ? (
                    <>
                      <Loader2 size={13} className="animate-spin" /> Uploading...
                    </>
                  ) : (
                    <>
                      <Upload size={13} /> Add Photos
                    </>
                  )}
                </button>
                <span className="text-[10px] text-ink/40 dark:text-cream/40">
                  Max 5 photos, PNG/JPG/WEBP
                </span>
              </div>
            )}
          </div>

          {error && (
            <p className="text-xs font-bold text-red-600 bg-red-50 p-2.5 rounded-xl border border-red-500/20">
              {error}
            </p>
          )}

          {success && (
            <p className="text-xs font-bold text-emerald-700 bg-emerald-50 p-2.5 rounded-xl border border-emerald-500/20 flex items-center gap-1.5">
              <CheckCircle2 size={15} /> Thank you! Your review was published and is visible on both this course and the homepage.
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-full px-4 py-2 text-xs font-bold border border-forest/20 text-forest dark:border-white/20 dark:text-cream cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingImage}
              className="inline-flex items-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 text-xs font-bold shadow-md transition disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              Submit Review
            </button>
          </div>
        </form>
      )}

      {/* ── REVIEWS LIST ── */}
      {loading ? (
        <div className="py-8 text-center text-xs text-ink/50 dark:text-cream/50 flex items-center justify-center gap-2">
          <Loader2 size={15} className="animate-spin text-leaf" />
          <span>Loading course reviews...</span>
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-3xl bg-linen/40 dark:bg-white/[0.03] p-8 text-center space-y-3 border border-forest/10 dark:border-white/10">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <MessageSquareHeart size={22} />
          </div>
          <h3 className="text-base font-black text-forest dark:text-cream">
            Be the first student to review {courseTitle}!
          </h3>
          <p className="text-xs text-ink/65 dark:text-cream/65 max-w-md mx-auto leading-relaxed">
            Have you watched the lessons and formulated batches for this course? Share your genuine feedback and tips with other learners.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-forest hover:bg-leaf text-white px-5 py-2.5 text-xs font-black shadow-md transition cursor-pointer"
            >
              <Plus size={14} /> Write the First Review
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {reviews.map((item, idx) => {
            const hasImages = Array.isArray(item.images) && item.images.length > 0;

            return (
              <div
                key={`${item.id || item.name}-${idx}`}
                className={`rounded-2xl p-4 sm:p-5 border flex flex-col justify-between transition-all ${
                  item.isNew
                    ? "bg-emerald-500/10 border-emerald-500/40 shadow-sm ring-1 ring-emerald-500/20"
                    : "bg-linen/40 dark:bg-white/[0.03] border-forest/10 dark:border-white/10"
                }`}
              >
                <div className="space-y-2.5">
                  {/* Rating stars & Verified Learner badge */}
                  <div className="flex items-center justify-between">
                    <div className="flex text-amber-400 gap-0.5">
                      {Array.from({ length: item.rating || 5 }).map((_, i) => (
                        <Star key={i} size={13} fill="currentColor" />
                      ))}
                    </div>
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <CheckCircle2 size={10} /> Verified Learner
                    </span>
                  </div>

                  {/* Quote */}
                  <p className="text-xs sm:text-sm font-medium text-ink/80 dark:text-cream/85 leading-relaxed italic">
                    &ldquo;{item.quote}&rdquo;
                  </p>

                  {/* Uploaded Photos Gallery */}
                  {hasImages && (
                    <div className="flex items-center gap-2 overflow-x-auto pt-1">
                      {item.images!.map((img, imgIdx) => (
                        <button
                          key={imgIdx}
                          type="button"
                          onClick={() => setActiveImageModal(img.url)}
                          className="size-14 rounded-xl overflow-hidden border border-forest/15 shrink-0 hover:scale-105 transition cursor-pointer"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.url}
                            alt="Student batch result"
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Student info */}
                <div className="mt-3.5 pt-3 border-t border-forest/10 dark:border-white/10 flex items-center gap-2.5">
                  <div className="size-8 rounded-full bg-forest/10 dark:bg-white/10 text-forest dark:text-cream grid place-items-center text-xs font-black shrink-0">
                    {item.avatar}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-forest dark:text-cream truncate">
                      {item.name}
                    </p>
                    <p className="text-[10px] text-ink/50 dark:text-cream/50 truncate">
                      {cleanRole(item.role)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox */}
      {activeImageModal && (
        <div
          onClick={() => setActiveImageModal(null)}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md cursor-pointer animate-in fade-in"
        >
          <div className="relative max-w-2xl max-h-[85vh] rounded-2xl overflow-hidden bg-black">
            <button
              onClick={() => setActiveImageModal(null)}
              className="absolute right-3 top-3 z-10 rounded-full bg-black/70 p-2 text-white hover:bg-black transition"
            >
              <X size={18} />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeImageModal}
              alt="Batch photo"
              className="max-h-[80vh] w-auto object-contain mx-auto rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
