import Link from "next/link";
import { ArrowLeft, MessageSquareHeart, Star, Sparkles, CheckCircle2 } from "lucide-react";
import { getTestimonialReviews } from "@/app/actions/testimonials";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Student Reviews & Formulations",
  description:
    "Browse verified student reviews, real soap & cosmetic formulation photos, and success stories from Charan Organics Academy learners across India.",
  path: "/testimonials",
  keywords: [
    "charan organics reviews",
    "charan organics academy testimonials",
    "soap making course reviews india",
  ],
});

export const dynamic = "force-dynamic";

export default async function TestimonialsPage() {
  const reviews = await getTestimonialReviews();

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((acc, r) => acc + (r.rating || 5), 0) / reviews.length).toFixed(1)
      : "5.0";

  return (
    <div className="min-h-screen bg-cream/30 py-10 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Top Breadcrumb & Header */}
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-moss hover:text-forest transition mb-3"
          >
            <ArrowLeft size={14} /> Back to Academy Home
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-linen pb-6">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 text-xs font-black text-forest">
                <Sparkles size={12} className="text-leaf" /> Verified Student Reviews
              </span>
              <h1 className="text-3xl sm:text-5xl font-black text-forest tracking-tight mt-2">
                What Our Makers Create
              </h1>
              <p className="text-sm text-moss mt-1 max-w-2xl">
                Authentic feedback, practical results, and formulation snapshots from thousands of enrolled students across India.
              </p>
            </div>

            <div className="flex items-center gap-3 bg-white p-3.5 rounded-2xl border border-linen shadow-sm shrink-0">
              <div className="flex text-amber-400">
                <Star size={20} fill="currentColor" />
              </div>
              <div>
                <div className="text-xl font-black text-forest leading-none">{avgRating} / 5.0</div>
                <div className="text-[11px] text-moss mt-0.5">
                  Based on {reviews.length} Verified Reviews
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Reviews Grid */}
        {reviews.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-linen bg-white p-12 text-center">
            <MessageSquareHeart className="mx-auto size-12 text-moss/50 mb-3" />
            <h3 className="text-lg font-bold text-forest">No reviews yet</h3>
            <p className="text-sm text-moss mt-1">
              Be the first to share your learning results!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {reviews.map((item, idx) => {
              const hasImages = Array.isArray(item.images) && item.images.length > 0;

              return (
                <div
                  key={item.id || idx}
                  className="rounded-3xl border border-linen bg-white p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    {/* Rating stars & verified badge */}
                    <div className="flex items-center justify-between">
                      <div className="flex text-amber-400 gap-0.5">
                        {Array.from({ length: item.rating || 5 }).map((_, i) => (
                          <Star key={i} size={14} fill="currentColor" />
                        ))}
                      </div>
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <CheckCircle2 size={10} /> Verified Student
                      </span>
                    </div>

                    {/* Quote */}
                    <p className="text-xs sm:text-sm text-forest/90 leading-relaxed italic">
                      &ldquo;{item.quote}&rdquo;
                    </p>

                    {/* Batch Photos */}
                    {hasImages && (
                      <div className="pt-2">
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                          {item.images!.map((img, imgIdx) => (
                            <a
                              key={imgIdx}
                              href={img.url}
                              target="_blank"
                              rel="ugc noopener noreferrer"
                              className="size-16 rounded-xl overflow-hidden border border-linen shrink-0 hover:scale-105 transition"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={img.url}
                                alt="Student batch"
                                className="h-full w-full object-cover"
                              />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Student signature */}
                  <div className="pt-3 border-t border-linen flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-full bg-forest text-white font-black text-xs shrink-0 shadow-sm">
                      {item.avatar}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-forest truncate">{item.name}</p>
                      <p className="text-[10px] text-moss truncate">{item.role}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
