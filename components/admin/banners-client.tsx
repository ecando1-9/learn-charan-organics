"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import {
  Calendar, CheckCircle2, ChevronRight, Edit3, ExternalLink, Eye, EyeOff,
  Image as ImageIcon, Loader2, Monitor, MoveDown, MoveUp, Phone, Plus,
  Sparkles, Smartphone, Tablet, Trash2, Upload, X
} from "lucide-react";
import type { Banner } from "@/lib/types";
import { formatISTDate } from "@/lib/utils";
import { createBanner, updateBanner, deleteBanner, toggleBannerActive } from "@/app/actions/banners";
import { uploadImageAction } from "@/app/actions/cloudinary";

export function BannersClient({
  initialBanners,
  availableCourses = [],
}: {
  initialBanners: Banner[];
  availableCourses?: { id: string; title: string; slug: string }[];
}) {
  const [banners, setBanners] = useState<Banner[]>(initialBanners);
  const [showModal, setShowModal] = useState(false);
  const [editingBanner, setEditingBanner] = useState<Banner | null>(null);
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [previewBanner, setPreviewBanner] = useState<Banner | null>(null);

  // Form states
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imagePublicId, setImagePublicId] = useState("");
  const [ctaText, setCtaText] = useState("Explore Now");
  const [ctaLink, setCtaLink] = useState("/courses");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 16));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)
  );
  const [sortOrder, setSortOrder] = useState(0);
  const [isActive, setIsActive] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function openCreateModal() {
    setEditingBanner(null);
    setTitle("");
    setDescription("");
    setImageUrl("");
    setImagePublicId("");
    setCtaText("Explore Courses");
    setCtaLink("/courses");
    setStartDate(new Date().toISOString().slice(0, 16));
    setEndDate(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16));
    setSortOrder(banners.length + 1);
    setIsActive(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowModal(true);
  }

  function openEditModal(banner: Banner) {
    setEditingBanner(banner);
    setTitle(banner.title);
    setDescription(banner.description || "");
    setImageUrl(banner.imageUrl);
    setImagePublicId(banner.imagePublicId || "");
    setCtaText(banner.ctaText || "Explore Now");
    setCtaLink(banner.ctaLink || "/courses");
    setStartDate(banner.startDate ? new Date(banner.startDate).toISOString().slice(0, 16) : "");
    setEndDate(banner.endDate ? new Date(banner.endDate).toISOString().slice(0, 16) : "");
    setSortOrder(banner.sortOrder);
    setIsActive(banner.isActive);
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowModal(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setErrorMsg(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", "banners");

    const res = await uploadImageAction(formData);
    setUploading(false);

    if (res.success && res.url) {
      setImageUrl(res.url);
      setImagePublicId(res.publicId || "");
    } else {
      setErrorMsg(res.error || "Failed to upload banner to Cloudinary.");
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !imageUrl.trim()) {
      setErrorMsg("Banner title and image are required.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      if (editingBanner) {
        const res = await updateBanner(editingBanner.id, {
          title,
          description,
          imageUrl,
          imagePublicId,
          ctaText,
          ctaLink,
          startDate,
          endDate,
          sortOrder: Number(sortOrder) || 0,
          isActive,
        });

        if (res.error) {
          setErrorMsg(res.error);
        } else {
          setSuccessMsg("Banner updated successfully!");
          setTimeout(() => {
            setShowModal(false);
            window.location.reload();
          }, 800);
        }
      } else {
        const res = await createBanner({
          title,
          description,
          imageUrl,
          imagePublicId,
          ctaText,
          ctaLink,
          startDate,
          endDate,
          sortOrder: Number(sortOrder) || 0,
          isActive,
        });

        if (res.error) {
          setErrorMsg(res.error);
        } else {
          setSuccessMsg("Banner created and published!");
          setTimeout(() => {
            setShowModal(false);
            window.location.reload();
          }, 800);
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Error saving banner.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(banner: Banner) {
    try {
      const nextState = !banner.isActive;
      const res = await toggleBannerActive(banner.id, nextState);
      if (!res.error) {
        setBanners((prev) =>
          prev.map((b) => (b.id === banner.id ? { ...b, isActive: nextState } : b))
        );
      } else {
        alert(res.error || "Failed to update banner status.");
      }
    } catch (err: any) {
      alert(err?.message || "Failed to update banner status.");
    }
  }

  async function handleDelete(banner: Banner) {
    if (!confirm(`Delete banner "${banner.title}"? This will also remove the image asset.`)) return;

    try {
      const res = await deleteBanner(banner.id, banner.imagePublicId);
      if (!res.error) {
        setBanners((prev) => prev.filter((b) => b.id !== banner.id));
        if (previewBanner?.id === banner.id) setPreviewBanner(null);
      } else {
        alert("Failed to delete banner: " + res.error);
      }
    } catch (err: any) {
      alert(err?.message || "Failed to delete banner.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Banner Notice: Explaining Default Banner Fallback */}
      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-4 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-emerald-600 shrink-0" />
          <span>
            <strong>Zero-Blank Fallback Guarantee:</strong> When custom banners are active, they will display on the homepage. If all custom banners are disabled, deleted or expired, the homepage automatically falls back to default academy banners.
          </span>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-full bg-forest hover:bg-leaf text-white px-4 py-2 text-xs font-bold transition shadow-sm shrink-0 cursor-pointer"
        >
          <Plus size={15} /> Upload Banner
        </button>
      </div>

      {/* Recommended Banner Image Dimensions & Ratios */}
      <div className="rounded-2xl border border-forest/10 bg-white dark:bg-white/5 dark:border-white/10 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-forest dark:text-cream">
          <ImageIcon size={16} className="text-leaf" />
          <span>Recommended Banner Dimensions & Aspect Ratios (PC & Mobile Visibility)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-forest/5 dark:bg-white/5 p-3 space-y-1">
            <p className="font-bold text-forest dark:text-cream flex items-center gap-1.5">
              <Monitor size={14} className="text-leaf" /> Desktop (PC & Laptop)
            </p>
            <p className="text-ink/75 dark:text-cream/75">
              <strong>Ratio:</strong> 16:9 or 21:9 ultra-wide
            </p>
            <p className="text-ink/75 dark:text-cream/75">
              <strong>Size:</strong> 1920 × 720 px or 1920 × 800 px (Min 1440 × 600 px)
            </p>
          </div>
          <div className="rounded-xl bg-forest/5 dark:bg-white/5 p-3 space-y-1">
            <p className="font-bold text-forest dark:text-cream flex items-center gap-1.5">
              <Smartphone size={14} className="text-leaf" /> Mobile Devices
            </p>
            <p className="text-ink/75 dark:text-cream/75">
              <strong>Ratio:</strong> 4:3, 16:9, or 1:1 square
            </p>
            <p className="text-ink/75 dark:text-cream/75">
              <strong>Size:</strong> 1080 × 800 px or 800 × 600 px (Min 600 × 400 px)
            </p>
          </div>
          <div className="rounded-xl bg-forest/5 dark:bg-white/5 p-3 space-y-1 sm:col-span-2 lg:col-span-1">
            <p className="font-bold text-forest dark:text-cream flex items-center gap-1.5">
              <Sparkles size={14} className="text-leaf" /> Safe Text Area
            </p>
            <p className="text-ink/75 dark:text-cream/75">
              Keep primary course text and logos in the <strong>center 70%</strong> so nothing is cropped on narrow mobile screens or wide monitors.
            </p>
          </div>
        </div>
      </div>

      {/* Main List */}
      {banners.length === 0 ? (
        <div className="rounded-[2.5rem] bg-white dark:bg-white/5 border border-forest/10 dark:border-white/10 p-12 text-center space-y-4 shadow-soft">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-forest/5 dark:bg-white/10 text-forest dark:text-cream">
            <ImageIcon size={28} />
          </div>
          <div>
            <h3 className="text-lg font-black text-forest dark:text-cream">No Custom Banners Yet</h3>
            <p className="text-xs text-ink/60 dark:text-cream/60 max-w-md mx-auto mt-1 leading-relaxed">
              The homepage is currently displaying the built-in default banners. Upload custom promotional banners to highlight seasonal courses, offers, or new classes.
            </p>
          </div>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-full bg-forest hover:bg-leaf text-white px-5 py-2.5 text-xs font-black shadow-md transition cursor-pointer"
          >
            <Plus size={14} /> Upload First Banner
          </button>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {banners.map((b) => (
            <div
              key={b.id}
              className={`group flex flex-col rounded-[2rem] border overflow-hidden bg-white dark:bg-white/5 shadow-soft transition hover:shadow-glass ${
                b.isActive
                  ? "border-forest/10 dark:border-white/10"
                  : "border-red-500/20 opacity-70 bg-gray-50 dark:bg-black/20"
              }`}
            >
              {/* Banner Image Preview Container */}
              <div className="relative aspect-[16/9] w-full bg-black/10 overflow-hidden">
                <img
                  src={b.imageUrl}
                  alt={b.title}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />

                {/* Status Badge */}
                <span
                  className={`absolute top-3 left-3 rounded-full text-[10px] font-black px-2.5 py-0.5 shadow-md flex items-center gap-1 ${
                    b.isActive
                      ? "bg-emerald-600 text-white"
                      : "bg-red-600 text-white"
                  }`}
                >
                  {b.isActive ? <Eye size={11} /> : <EyeOff size={11} />}
                  {b.isActive ? "Active on Home" : "Disabled"}
                </span>

                <span className="absolute bottom-3 right-3 rounded-full bg-black/70 backdrop-blur-md text-white text-[10px] font-bold px-2 py-0.5">
                  Priority: #{b.sortOrder}
                </span>
              </div>

              {/* Banner Details */}
              <div className="p-5 flex flex-col flex-1 justify-between space-y-3">
                <div className="space-y-1.5">
                  <h3 className="font-black text-forest dark:text-cream text-base leading-snug line-clamp-1">
                    {b.title}
                  </h3>
                  {b.description && (
                    <p className="text-xs text-ink/65 dark:text-cream/65 line-clamp-2">
                      {b.description}
                    </p>
                  )}

                  {/* Dates */}
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-ink/50 dark:text-cream/50 pt-1">
                    <Calendar size={12} className="text-leaf" />
                    <span>
                      {formatISTDate(b.startDate)} &rarr; {formatISTDate(b.endDate)}
                    </span>
                  </div>

                  {/* Destination */}
                  <div className="text-[11px] text-ink/60 dark:text-cream/60 truncate pt-0.5">
                    CTA: <b>{b.ctaText}</b> &middot; Destination: <span className="font-mono text-leaf">{b.ctaLink}</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-2 border-t border-forest/10 dark:border-white/10 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewBanner(b)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-leaf hover:underline cursor-pointer"
                  >
                    <Monitor size={13} /> Live Preview
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggle(b)}
                      className={`p-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                        b.isActive
                          ? "text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                          : "text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                      }`}
                      title={b.isActive ? "Disable banner" : "Enable banner"}
                    >
                      {b.isActive ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(b)}
                      className="p-2 rounded-xl text-forest dark:text-cream hover:bg-forest/5 dark:hover:bg-white/10 transition cursor-pointer"
                      title="Edit banner"
                    >
                      <Edit3 size={15} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(b)}
                      className="p-2 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition cursor-pointer"
                      title="Delete banner"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── CREATE / EDIT BANNER MODAL ── */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
        >
          <div className="relative w-full max-w-lg rounded-[2.5rem] bg-white dark:bg-[#0e1f18] border border-forest/15 dark:border-white/10 shadow-2xl p-6 sm:p-7 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-forest/10 dark:border-white/10 pb-3">
              <div>
                <h3 className="text-lg font-black text-forest dark:text-cream">
                  {editingBanner ? "Edit Banner" : "Upload New Banner"}
                </h3>
                <p className="text-xs text-ink/55 dark:text-cream/55">
                  Configure promotional hero banners stored securely on Cloudinary.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="grid size-8 place-items-center rounded-full bg-forest/5 hover:bg-forest/10 dark:bg-white/10 text-forest dark:text-cream cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-red-50 p-2.5 text-xs font-semibold text-red-600 dark:bg-red-950/30 dark:text-red-400">
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div className="rounded-xl bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
                {successMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              {/* Image Preview & Upload Input */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wide text-ink/70 dark:text-cream/70">
                  Banner Image (Cloudinary) *
                </label>

                {imageUrl ? (
                  <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden border border-forest/15 dark:border-white/15 bg-black/5">
                    <img src={imageUrl} alt="Banner preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl("");
                        setImagePublicId("");
                      }}
                      className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-black/70 text-white hover:bg-black transition cursor-pointer"
                      title="Replace image"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-forest/20 dark:border-white/20 rounded-2xl p-6 text-center hover:bg-forest/5 dark:hover:bg-white/5 transition cursor-pointer space-y-2"
                  >
                    <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-forest/10 dark:bg-white/10 text-forest dark:text-cream">
                      {uploading ? <Loader2 size={24} className="animate-spin text-leaf" /> : <Upload size={24} className="text-leaf" />}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-forest dark:text-cream">
                        {uploading ? "Uploading to Cloudinary..." : "Click to select banner image"}
                      </p>
                      <p className="text-[10px] text-ink/60 dark:text-cream/60">
                        PC: 1920×720px (16:9) &middot; Mobile: 1080×800px (4:3) &middot; High-Res JPG/PNG/WebP
                      </p>
                    </div>
                  </div>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={handleImageUpload}
                  disabled={uploading}
                />
              </div>

              {/* Title */}
              <div>
                <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                  Banner Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Master Organic Soap Formulations"
                  className="w-full rounded-2xl border border-forest/15 bg-linen px-4 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                  Description / Message
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Subtitle or brief announcement..."
                  className="w-full rounded-2xl border border-forest/15 bg-linen px-4 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream resize-none"
                />
              </div>

              {/* CTA Text & Link */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                    Button CTA Text
                  </label>
                  <input
                    type="text"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    placeholder="e.g. Enroll Now"
                    className="w-full rounded-2xl border border-forest/15 bg-linen px-4 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                    Destination URL / Course
                  </label>
                  <input
                    type="text"
                    value={ctaLink}
                    onChange={(e) => setCtaLink(e.target.value)}
                    placeholder="e.g. /courses/soap-making"
                    className="w-full rounded-2xl border border-forest/15 bg-linen px-4 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                  />
                </div>
              </div>

              {/* Dynamic Course Selector: Choose ANY available course */}
              {availableCourses.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                    Quick Link to Course (All {availableCourses.length} Available Courses)
                  </label>
                  <select
                    onChange={(e) => {
                      const selectedId = e.target.value;
                      if (!selectedId) return;
                      const match = availableCourses.find((c) => c.id === selectedId);
                      if (match) {
                        setCtaLink(`/courses/${match.slug}`);
                        setCtaText("Enroll Now");
                        if (!title) {
                          setTitle(match.title);
                        }
                      }
                    }}
                    defaultValue=""
                    className="w-full rounded-2xl border border-forest/15 bg-linen px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream cursor-pointer"
                  >
                    <option value="">-- Select Any Available Course from Academy --</option>
                    {availableCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} (/courses/{c.slug})
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-ink/50 dark:text-cream/50">
                    Selecting a course automatically links the banner CTA to its full course page (with curriculum, video preview, and the <strong>Payment / Register button</strong>).
                  </p>
                </div>
              )}

              {/* Scheduling Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                    Display Start Date (IST)
                  </label>
                  <input
                    type="datetime-local"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-2xl border border-forest/15 bg-linen px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                    Display End Date (IST)
                  </label>
                  <input
                    type="datetime-local"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-2xl border border-forest/15 bg-linen px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                  />
                </div>
              </div>

              {/* Priority & Status */}
              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                    Display Priority #
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(Number(e.target.value))}
                    className="w-full rounded-2xl border border-forest/15 bg-linen px-4 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                  />
                </div>

                <div className="pt-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="size-4 rounded accent-leaf cursor-pointer"
                    />
                    <span className="text-xs font-bold text-forest dark:text-cream">
                      Active (Display on site)
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-forest/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 rounded-full border border-forest/15 py-2.5 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-forest hover:bg-leaf py-2.5 text-xs font-bold text-white shadow-md transition disabled:opacity-50 cursor-pointer"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  <span>{editingBanner ? "Save Changes" : "Publish Banner"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── LIVE RESPONSIVE PREVIEW MODAL ── */}
      {previewBanner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in"
          onClick={() => setPreviewBanner(null)}
        >
          <div
            className="relative w-full max-w-4xl rounded-[2.5rem] bg-[#07140f] border border-white/20 p-6 space-y-4 shadow-2xl text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl">
                  <button
                    onClick={() => setPreviewDevice("desktop")}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      previewDevice === "desktop" ? "bg-emerald-600 text-white" : "text-white/60 hover:text-white"
                    }`}
                  >
                    <Monitor size={14} /> Desktop (16:9)
                  </button>
                  <button
                    onClick={() => setPreviewDevice("tablet")}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      previewDevice === "tablet" ? "bg-emerald-600 text-white" : "text-white/60 hover:text-white"
                    }`}
                  >
                    <Tablet size={14} /> Tablet
                  </button>
                  <button
                    onClick={() => setPreviewDevice("mobile")}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      previewDevice === "mobile" ? "bg-emerald-600 text-white" : "text-white/60 hover:text-white"
                    }`}
                  >
                    <Smartphone size={14} /> Mobile
                  </button>
                </div>
              </div>

              <button
                onClick={() => setPreviewBanner(null)}
                className="grid size-8 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Simulated Hero Carousel Slide */}
            <div
              className={`mx-auto rounded-[2rem] overflow-hidden relative border border-white/15 bg-black transition-all duration-300 ${
                previewDevice === "desktop"
                  ? "w-full aspect-[21/9] max-h-[420px]"
                  : previewDevice === "tablet"
                  ? "w-[640px] max-w-full aspect-[16/9]"
                  : "w-[340px] max-w-full aspect-[4/5]"
              }`}
            >
              <img
                src={previewBanner.imageUrl}
                alt={previewBanner.title}
                className="absolute inset-0 h-full w-full object-cover opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/50 to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />

              <div className="relative z-10 h-full flex flex-col justify-center p-6 sm:p-8 max-w-lg space-y-3">
                <span className="inline-flex items-center gap-1 w-fit rounded-full bg-emerald-500/30 px-3 py-1 text-[11px] font-black text-emerald-200 border border-emerald-400/40">
                  <Sparkles size={12} /> Featured Academy Showcase
                </span>
                <h2 className="text-xl sm:text-3xl font-black text-white leading-tight drop-shadow-md">
                  {previewBanner.title}
                </h2>
                {previewBanner.description && (
                  <p className="text-xs sm:text-sm text-gray-200 font-medium line-clamp-2">
                    {previewBanner.description}
                  </p>
                )}
                <div className="pt-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-xl">
                    {previewBanner.ctaText} &rarr;
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
