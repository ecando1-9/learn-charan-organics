"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import {
  Star, Plus, X, MessageSquareHeart, CheckCircle2, Sparkles, ChevronLeft,
  ChevronRight, Loader2, Upload, ArrowRight
} from "lucide-react";
import {
  getTestimonialReviews,
  submitTestimonialReview,
  type StudentReview,
  type ReviewImage,
} from "@/app/actions/testimonials";
import { uploadImageAction } from "@/app/actions/cloudinary";
import { ShareTriggerButton } from "@/components/share/share-sheet";
import { buildReviewsShareMessage, buildReviewsSharePath, splitReviewQuote } from "@/lib/share";

interface TestimonialsSectionProps {
  initialReviews?: StudentReview[];
  totalReviewCount?: number;
}

export function TestimonialsSection({ initialReviews = [], totalReviewCount }: TestimonialsSectionProps) {
  const [list, setList] = useState<StudentReview[]>(initialReviews);
  const displayTotal = typeof totalReviewCount === "number" && totalReviewCount > list.length
    ? totalReviewCount
    : list.length;
  const [loading, setLoading] = useState(initialReviews.length === 0);
  const [showModal, setShowModal] = useState(false);
  const [activeImageModal, setActiveImageModal] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [isAutoPaused, setIsAutoPaused] = useState(false);

  function toggleExpanded(key: string) {
    setExpandedIds((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  // Form states
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [quote, setQuote] = useState("");
  const [rating, setRating] = useState(5);
  const [uploadedImages, setUploadedImages] = useState<ReviewImage[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const currentCardIdxRef = useRef(0);
  const hasExpandedCard = Object.values(expandedIds).some(Boolean);

  useEffect(() => {
    // Only load via action if initialReviews wasn't pre-populated by SSR
    if (initialReviews.length === 0) {
      loadReviews();
    }
  }, [initialReviews]);

  function scrollToCardIndex(nextIndex: number) {
    const container = scrollContainerRef.current;
    if (!container) return;
    const cards = Array.from(container.children) as HTMLElement[];
    if (cards.length <= 1) return;

    const maxScroll = container.scrollWidth - container.clientWidth;
    if (maxScroll <= 12) return;

    const wrapped = ((nextIndex % cards.length) + cards.length) % cards.length;
    currentCardIdxRef.current = wrapped;

    if (wrapped === 0) {
      container.scrollTo({ left: 0, behavior: "smooth" });
      return;
    }

    const target = cards[wrapped];
    const desiredLeft = Math.max(0, Math.min(maxScroll, target.offsetLeft - container.offsetLeft));
    container.scrollTo({ left: desiredLeft, behavior: "smooth" });
  }

  // Automatic horizontal swipe every 5 seconds in a continuous infinite loop
  useEffect(() => {
    if (isAutoPaused || showModal || activeImageModal || hasExpandedCard || list.length <= 1) {
      return;
    }

    const timer = setInterval(() => {
      const container = scrollContainerRef.current;
      if (!container) return;

      const cards = Array.from(container.children) as HTMLElement[];
      if (cards.length <= 1) return;

      const maxScroll = container.scrollWidth - container.clientWidth;
      if (maxScroll <= 12) return;

      // If already at the very end, smoothly loop back to card 0
      if (container.scrollLeft >= maxScroll - 24) {
        scrollToCardIndex(0);
        return;
      }

      // Advance strictly to the next card aligned from the left edge
      const nextIdx = (currentCardIdxRef.current + 1) % cards.length;
      const targetLeft = cards[nextIdx].offsetLeft - container.offsetLeft;
      if (targetLeft > maxScroll - 4) {
        currentCardIdxRef.current = cards.length - 1;
        container.scrollTo({ left: maxScroll, behavior: "smooth" });
      } else {
        scrollToCardIndex(nextIdx);
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [isAutoPaused, showModal, activeImageModal, hasExpandedCard, list.length]);

  async function loadReviews() {
    try {
      setLoading(true);
      const reviews = await getTestimonialReviews();
      if (Array.isArray(reviews)) {
        setList(reviews);
      }
    } catch (err: any) {
      console.warn("[TestimonialsSection] Could not load reviews:", err);
    } finally {
      setLoading(false);
    }
  }

  function scroll(direction: "left" | "right") {
    const container = scrollContainerRef.current;
    if (!container) return;
    const cards = Array.from(container.children) as HTMLElement[];
    if (cards.length <= 1) return;
    const maxScroll = container.scrollWidth - container.clientWidth;
    if (direction === "right" && container.scrollLeft >= maxScroll - 24) {
      scrollToCardIndex(0);
      return;
    }
    const delta = direction === "right" ? 1 : -1;
    scrollToCardIndex(currentCardIdxRef.current + delta);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (uploadedImages.length + files.length > 5) {
      setErrorMsg("You can upload a maximum of 5 photos.");
      return;
    }

    setUploadingImage(true);
    setErrorMsg(null);

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 5 * 1024 * 1024) {
          setErrorMsg("Each image must be under 5MB.");
          continue;
        }

        const formData = new FormData();
        formData.append("file", file);
        formData.append("folder", "reviews");

        const res = await uploadImageAction(formData);
        if (res.success && res.url) {
          setUploadedImages((prev) => [
            ...prev,
            { url: res.url!, publicId: res.publicId },
          ]);
        } else {
          setErrorMsg(res.error || "Failed to upload image");
        }
      }
    } catch (err: any) {
      const msg = typeof err === "string" ? err : err?.message || "Upload failed";
      setErrorMsg(msg);
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function removeUploadedImage(index: number) {
    setUploadedImages((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleAddReview(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !quote.trim()) {
      setErrorMsg("Please fill in your name and review feedback.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await submitTestimonialReview(
        name,
        role,
        quote,
        rating,
        undefined,
        undefined,
        uploadedImages
      );

      if (res?.error) {
        setErrorMsg(res.error);
      } else {
        const initials = name
          .trim()
          .split(" ")
          .map((n) => n[0])
          .filter(Boolean)
          .join("")
          .substring(0, 2)
          .toUpperCase();

        const newItem: StudentReview = {
          name: name.trim(),
          role: role.trim() || "Student Maker",
          quote: quote.trim(),
          avatar: initials || "ST",
          rating,
          images: uploadedImages,
          isNew: true,
        };

        setList((prev) => [newItem, ...prev]);
        setSuccessMsg(res?.message || "Thank you! Your review has been submitted. 🎉");

        setTimeout(() => {
          setSuccessMsg(null);
          setShowModal(false);
          setName("");
          setRole("");
          setQuote("");
          setRating(5);
          setUploadedImages([]);
        }, 1600);
      }
    } catch (err: any) {
      const msg = typeof err === "string" ? err : err?.message || "Failed to submit review. Please try again.";
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      className="bg-forest text-cream py-10 sm:py-16 my-8 rounded-2xl sm:rounded-[2.5rem] max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative overflow-hidden shadow-2xl border border-emerald-500/20"
    >
      {/* Background Accent */}
      <div className="absolute -right-20 -top-20 size-80 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
      <div className="absolute -left-20 -bottom-20 size-80 rounded-full bg-leaf/10 blur-3xl pointer-events-none" />

      {/* Header with Title, Controls & Add Review Button */}
      <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 mb-8 border-b border-white/10 pb-5">
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
            <Sparkles size={13} /> Verified Student & Maker Feedback
          </p>
          <h2 className="text-2xl sm:text-4xl font-black text-white mt-1">
            Student Reviews & Results
          </h2>
          <p className="text-xs sm:text-sm text-cream/70 mt-1 max-w-xl">
            Real formulation pictures and reviews from creators who learned natural soap, haircare, and cosmetic formulation.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-stretch sm:self-auto justify-between sm:justify-end">
          {list.length > 3 && (
            <div className="hidden sm:flex items-center gap-1.5 mr-2">
              <button
                type="button"
                onClick={() => scroll("left")}
                aria-label="Previous reviews"
                className="grid size-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 transition active:scale-95 border border-white/10 cursor-pointer"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={() => scroll("right")}
                aria-label="Next reviews"
                className="grid size-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 transition active:scale-95 border border-white/10 cursor-pointer"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}

          <ShareTriggerButton
            label="Share"
            heading="Share Reviews Page"
            options={[
              {
                id: "home-reviews-browse",
                tabLabel: "Read Reviews",
                hint: "Send to new people checking student trust before joining.",
                path: buildReviewsSharePath(),
                title: "Student Reviews — Charan Organics Academy",
                description:
                  list.length > 0
                    ? `Rated ${(list.reduce((acc, r) => acc + (r.rating || 5), 0) / list.length).toFixed(1)}/5 across ${list.length} student reviews with real batch photos.`
                    : "Read authentic feedback and batch formulation photos from makers across India.",
                message: buildReviewsShareMessage({
                  url: "{{URL}}",
                  mode: "browse",
                  avgRating:
                    list.length > 0
                      ? (list.reduce((acc, r) => acc + (r.rating || 5), 0) / list.length).toFixed(1)
                      : null,
                  count: list.length,
                }),
                badge: "Student Reviews",
                ratingLabel:
                  list.length > 0
                    ? (list.reduce((acc, r) => acc + (r.rating || 5), 0) / list.length).toFixed(1)
                    : "5.0",
              },
              {
                id: "home-reviews-write",
                tabLabel: "Ask for Review",
                hint: "Send to students — opens the 1-minute review form directly.",
                path: buildReviewsSharePath({ write: true }),
                title: "Write a Review — Charan Organics Academy",
                description: "Share your rating, feedback, and batch photos in under a minute.",
                message: buildReviewsShareMessage({
                  url: "{{URL}}",
                  mode: "write",
                }),
                badge: "Quick Review Form",
                statsLine: "1-min form",
              },
            ]}
            className="rounded-full bg-white/10 hover:bg-white/20 text-cream px-3.5 py-2 text-xs font-bold border border-white/10"
            iconSize={13}
          />

          <Link
            href="/reviews"
            className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 text-cream px-3.5 py-2 text-xs font-bold transition border border-white/10"
          >
            <span>{displayTotal > 0 ? `See All (${displayTotal.toLocaleString("en-IN")})` : "See All"}</span>
            <ArrowRight size={13} />
          </Link>

          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 text-xs font-black shadow-lg transition active:scale-95 cursor-pointer"
          >
            <Plus size={15} /> Add Review
          </button>
        </div>
      </div>

      {/* Main Reviews Track */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-cream/60">
          <Loader2 size={18} className="animate-spin text-emerald-400" />
          <span>Loading verified student reviews...</span>
        </div>
      ) : list.length === 0 ? (
        <div className="py-12 text-center space-y-3">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-emerald-500/10 text-emerald-400">
            <MessageSquareHeart size={22} />
          </div>
          <h3 className="text-base font-black text-white">
            Be the first to share your learning experience!
          </h3>
          <p className="text-xs text-cream/70 max-w-md mx-auto leading-relaxed">
            Have you completed a formulation class? Share your batch photos, feedback, and product results to inspire fellow makers.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white px-5 py-2.5 text-xs font-black shadow-lg transition active:scale-95 cursor-pointer"
            >
              <Plus size={14} /> Add the First Review
            </button>
          </div>
        </div>
      ) : (
        <div className="relative">
          <div
            ref={scrollContainerRef}
            onTouchStart={() => setIsAutoPaused(true)}
            onTouchEnd={() => setIsAutoPaused(false)}
            className="flex items-stretch gap-4 sm:gap-6 overflow-x-auto pb-2 scroll-smooth snap-x snap-proximity scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0"
          >
            {list.map((item, idx) => {
              const hasImages = Array.isArray(item.images) && item.images.length > 0;
              const quoteParts = splitReviewQuote(item.quote);
              const cardKey = item.id || `${item.name}-${idx}`;
              const isExpanded = Boolean(expandedIds[cardKey]);
              const isLong =
                quoteParts.primary.length > 105 ||
                (quoteParts.telugu?.length ?? 0) > 95;

              return (
                <div
                  key={cardKey}
                  className={`w-[85vw] sm:w-[360px] md:w-[380px] snap-start shrink-0 rounded-2xl p-5 border flex flex-col justify-between gap-4 min-h-[225px] transition-all duration-300 hover:border-emerald-400/40 ${
                    item.isNew
                      ? "bg-emerald-500/20 border-emerald-400/50 shadow-lg ring-1 ring-emerald-400/30"
                      : "bg-white/[0.07] border-white/10 shadow-md backdrop-blur-xs"
                  }`}
                >
                  <div className="space-y-3">
                    {/* Rating stars & verified badge */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 text-amber-400">
                        {Array.from({ length: item.rating || 5 }).map((_, i) => (
                          <Star key={i} size={13} fill="currentColor" />
                        ))}
                      </div>

                      {item.isNew ? (
                        <span className="text-[10px] font-bold bg-emerald-500 text-white px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm">
                          <Sparkles size={10} /> New
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold bg-white/10 text-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1 border border-white/5">
                          <CheckCircle2 size={10} /> Verified Student
                        </span>
                      )}
                    </div>

                    {/* Quote text — cleanly clamped to uniform height with Read more toggle */}
                    <div className="space-y-2">
                      <p
                        className={`text-xs sm:text-sm leading-relaxed text-cream/95 italic whitespace-pre-line ${
                          isExpanded ? "" : "line-clamp-3"
                        }`}
                      >
                        &ldquo;{quoteParts.primary}&rdquo;
                      </p>
                      {quoteParts.telugu && (
                        <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2 space-y-0.5">
                          <span className="inline-block text-[9px] font-black uppercase tracking-wider text-emerald-300">
                            తెలుగు
                          </span>
                          <p
                            className={`text-xs leading-relaxed text-cream/90 whitespace-pre-line ${
                              isExpanded ? "" : "line-clamp-2"
                            }`}
                          >
                            {quoteParts.telugu}
                          </p>
                        </div>
                      )}
                      {isLong && (
                        <button
                          type="button"
                          onClick={() => toggleExpanded(cardKey)}
                          className="text-[11px] font-bold text-emerald-300 hover:text-emerald-200 underline underline-offset-2 cursor-pointer"
                        >
                          {isExpanded ? "Show less" : "See more"}
                        </button>
                      )}
                    </div>

                    {/* Uploaded Photos Gallery (if any) */}
                    {hasImages && (
                      <div className="pt-2">
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                          {item.images!.map((img, imgIdx) => (
                            <button
                              key={imgIdx}
                              type="button"
                              onClick={() => setActiveImageModal(img.url)}
                              className="relative group size-16 sm:size-18 rounded-xl overflow-hidden border border-white/20 shrink-0 cursor-pointer shadow-sm focus:outline-none"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={img.url}
                                alt={`Batch work by ${item.name}`}
                                className="h-full w-full object-cover transition duration-300 group-hover:scale-110"
                                loading="lazy"
                              />
                            </button>
                          ))}
                        </div>
                        <span className="text-[10px] text-emerald-300/80 font-semibold block mt-1">
                          📷 Student formulation results
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Author Footer */}
                  <div className="pt-3 border-t border-white/10 flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-full bg-emerald-500 text-white font-black text-xs shrink-0 shadow-md">
                      {item.avatar}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-white truncate">{item.name}</div>
                      <div
                        className="text-[10px] text-emerald-300 font-semibold truncate max-w-[220px]"
                        title={item.role}
                      >
                        {item.role || "Verified Student"}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mobile Swipe Hint */}
          <div className="sm:hidden text-center mt-3">
            <span className="text-[11px] font-bold text-cream/60">
              👈 Swipe cards to read more reviews 👉
            </span>
          </div>

          {/* Dedicated Reviews Page CTA */}
          <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-center sm:justify-between gap-3">
            <p className="text-xs text-cream/70 text-center sm:text-left">
              Want to browse more student reviews or share yours properly?
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href="/reviews"
                className="inline-flex items-center gap-1.5 rounded-full bg-white text-forest hover:bg-emerald-50 px-5 py-2.5 text-xs font-black shadow-md transition active:scale-[0.98]"
              >
                <span>
                  {displayTotal > list.length
                    ? `See All ${displayTotal.toLocaleString("en-IN")} Reviews`
                    : "See More Reviews"}
                </span>
                <ArrowRight size={14} />
              </Link>
              <Link
                href="/reviews#give-review"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-white px-4 py-2.5 text-xs font-bold transition active:scale-[0.98]"
              >
                <Plus size={14} />
                <span>Give a Review</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      {activeImageModal && (
        <div
          onClick={() => setActiveImageModal(null)}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md cursor-pointer animate-in fade-in"
        >
          <div className="relative max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl bg-black">
            <button
              type="button"
              onClick={() => setActiveImageModal(null)}
              className="absolute right-3 top-3 z-10 rounded-full bg-black/70 p-2 text-white hover:bg-black transition cursor-pointer"
            >
              <X size={20} />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeImageModal}
              alt="Enlarged review photo"
              className="max-h-[85vh] w-auto object-contain mx-auto rounded-xl"
            />
          </div>
        </div>
      )}

      {/* Write Review Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-200 text-gray-900 dark:text-cream overflow-y-auto">
          <div className="relative w-full max-w-lg rounded-3xl bg-white dark:bg-[#111b21] p-6 shadow-2xl border border-gray-200 dark:border-white/10 space-y-4 my-8 max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid size-9 place-items-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <MessageSquareHeart size={18} />
                </div>
                <div>
                  <h3 className="text-base font-black text-forest dark:text-cream">
                    Share Your Review & Formulation
                  </h3>
                  <p className="text-[11px] text-gray-500 dark:text-cream/60">
                    Upload photos of your batches and share your experience
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="grid size-8 place-items-center rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/40 p-3 text-xs font-bold text-red-600 border border-red-500/20">
                {errorMsg}
              </div>
            )}

            {successMsg ? (
              <div className="py-8 text-center space-y-2">
                <CheckCircle2 size={40} className="mx-auto text-emerald-500 animate-bounce" />
                <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {successMsg}
                </p>
              </div>
            ) : (
              <form onSubmit={handleAddReview} className="space-y-4">
                {/* Rating Selector */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-cream/50 mb-1.5">
                    Your Rating *
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        className="p-1 text-amber-400 hover:scale-125 transition cursor-pointer"
                      >
                        <Star size={24} fill={star <= rating ? "currentColor" : "none"} />
                      </button>
                    ))}
                    <span className="text-xs font-bold text-gray-600 dark:text-cream/70 ml-2">
                      {rating === 5 ? "⭐⭐⭐⭐⭐ Outstanding" : `${rating} / 5 Stars`}
                    </span>
                  </div>
                </div>

                {/* Name */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-cream mb-1">
                    Your Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ananya Sharma"
                    className="w-full rounded-xl border border-gray-300 dark:border-white/10 bg-gray-50 dark:bg-[#202c33] px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600 dark:text-cream"
                  />
                </div>

                {/* Role / Course */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-cream mb-1">
                    Role / Course Taken (Optional)
                  </label>
                  <input
                    type="text"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="e.g. Organic Soap & Shampoo Student"
                    className="w-full rounded-xl border border-gray-300 dark:border-white/10 bg-gray-50 dark:bg-[#202c33] px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600 dark:text-cream"
                  />
                </div>

                {/* Review Quote */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-cream mb-1">
                    Your Review Feedback <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={quote}
                    onChange={(e) => setQuote(e.target.value)}
                    placeholder="Share how the formulation recipe worked, clarity of instructions, or results..."
                    className="w-full rounded-xl border border-gray-300 dark:border-white/10 bg-gray-50 dark:bg-[#202c33] px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600 dark:text-cream resize-none"
                  />
                </div>

                {/* Optional Product Photos via Cloudinary */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-cream mb-1">
                    Add Product / Batch Photos (Optional, up to 5)
                  </label>

                  {uploadedImages.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                      {uploadedImages.map((img, i) => (
                        <div key={i} className="relative size-16 rounded-xl overflow-hidden border border-gray-200">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={img.url} alt="Uploaded" className="h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => removeUploadedImage(i)}
                            className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white hover:bg-red-600 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {uploadedImages.length < 5 && (
                    <div className="flex items-center gap-3">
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
                        className="inline-flex items-center gap-2 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20 px-4 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/50 transition cursor-pointer disabled:opacity-50"
                      >
                        {uploadingImage ? (
                          <>
                            <Loader2 size={14} className="animate-spin" /> Uploading to Cloudinary...
                          </>
                        ) : (
                          <>
                            <Upload size={14} /> Upload Photos
                          </>
                        )}
                      </button>
                      <span className="text-[11px] text-gray-500 dark:text-cream/60">
                        JPG, PNG, WEBP (Max 5MB)
                      </span>
                    </div>
                  )}
                </div>

                {/* Modal Footer Actions */}
                <div className="flex items-center gap-3 pt-3 border-t border-gray-100 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="flex-1 rounded-xl border border-gray-300 dark:border-white/10 py-2.5 text-xs font-bold text-gray-700 dark:text-cream hover:bg-gray-100 dark:hover:bg-white/5 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || uploadingImage}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 text-xs font-bold transition shadow-md cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                    <span>{isSubmitting ? "Submitting..." : "Submit Review"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
