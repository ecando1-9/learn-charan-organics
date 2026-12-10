import Link from "next/link";
import { ArrowRight, Play, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { FreeClass } from "@/lib/types";

function extractYouTubeId(url: string | null | undefined): string {
  if (!url) return "";
  return (
    url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/)?.[1] ??
    url.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1] ??
    url.match(/embed\/([a-zA-Z0-9_-]+)/)?.[1] ??
    ""
  );
}

async function getFreeClasses(): Promise<FreeClass[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("lms_free_classes")
    .select("*")
    .eq("published", true)
    .order("sort_order", { ascending: true })
    .limit(8);

  const standalone = (data ?? []) as FreeClass[];
  if (standalone.length > 0) return standalone;

  const { data: freeCourses } = await supabase
    .from("lms_courses")
    .select("id, title, description, youtube_url, thumbnail_url")
    .eq("published", true)
    .or("is_free.eq.true,price_inr.eq.0")
    .limit(8);

  return (freeCourses ?? []).map((c) => ({
    id: c.id,
    title: c.title.trim(),
    description: c.description || null,
    youtube_video_id: extractYouTubeId(c.youtube_url),
    thumbnail_url: c.thumbnail_url || null,
    sort_order: 1,
    published: true,
    created_at: new Date().toISOString(),
  }));
}

export async function FreeClassesStrip() {
  const classes = await getFreeClasses();

  if (classes.length === 0) return null;

  return (
    <section className="bg-forest text-white py-14 sm:py-18">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-400">
              <Sparkles size={14} className="text-leaf" />
              <span>100% Free Video Masterclasses</span>
            </div>
            <h2 className="mt-1 text-2xl sm:text-4xl font-black text-white">
              Free Masterclasses
            </h2>
            <p className="mt-1.5 max-w-2xl text-xs sm:text-sm text-white/75">
              Learn practical natural product manufacturing, soap wrapping, and cosmetic formulation fundamentals with step-by-step masterclasses.
            </p>
          </div>
          <Link
            href="/free-classes"
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 px-5 py-2.5 text-xs sm:text-sm font-bold text-white transition active:scale-95"
          >
            <span>View all free classes</span>
            <ArrowRight size={16} />
          </Link>
        </div>

        {/* Double-row 4x2 grid on PC (8 classes) / Swipe on Mobile */}
        <div className="flex sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 overflow-x-auto sm:overflow-visible pb-4 sm:pb-0 scroll-smooth snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0">
          {classes.map((fc) => {
            const thumb =
              fc.thumbnail_url ||
              `https://img.youtube.com/vi/${fc.youtube_video_id}/hqdefault.jpg`;
            return (
              <Link
                key={fc.id}
                href="/free-classes"
                className="group relative w-72 sm:w-auto shrink-0 snap-center overflow-hidden rounded-[2rem] bg-white/10 transition hover:bg-white/20 flex flex-col justify-between"
              >
                <div className="relative h-44 overflow-hidden rounded-t-[2rem]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={thumb}
                    alt={fc.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition group-hover:opacity-100">
                    <span className="grid size-12 place-items-center rounded-full bg-white/90 text-forest shadow-lg">
                      <Play size={20} className="translate-x-0.5 text-forest" />
                    </span>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="line-clamp-2 text-sm font-black leading-snug text-white">
                      {fc.title}
                    </p>
                    {fc.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-white/60">
                        {fc.description}
                      </p>
                    )}
                  </div>
                  <p className="mt-3 text-xs font-bold text-emerald-300 group-hover:translate-x-1 transition-transform">
                    Watch Free Class →
                  </p>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Mobile Swipe Hint */}
        {classes.length > 1 && (
          <div className="sm:hidden text-center pt-1">
            <span className="text-[11px] font-bold text-white/60">
              👈 Swipe horizontally to see more free classes 👉
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
