"use client";

import { useState, useRef, useMemo } from "react";
import Link from "next/link";
import {
  Bell, Calendar, CheckCircle2, ChevronRight, Edit3, ExternalLink, Eye, EyeOff,
  Image as ImageIcon, Loader2, Plus, Sparkles, Tag, Trash2, Upload, X, AlertCircle,
  Megaphone, Clock, Flame, ShieldAlert
} from "lucide-react";
import type { Announcement, AnnouncementType } from "@/lib/types";
import { formatISTDate } from "@/lib/utils";
import {
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  toggleAnnouncementActive,
  type AnnouncementInput,
} from "@/app/actions/announcements";
import { uploadImageAction } from "@/app/actions/cloudinary";

const ANNOUNCEMENT_TYPES: AnnouncementType[] = [
  "General",
  "Course Announcement",
  "Offer",
  "Important Notice",
];

export function AnnouncementsClient({
  initialAnnouncements,
  availableCourses = [],
}: {
  initialAnnouncements: Announcement[];
  availableCourses?: { id: string; title: string; slug: string }[];
}) {
  const [announcements, setAnnouncements] = useState<Announcement[]>(initialAnnouncements);
  const [filterTab, setFilterTab] = useState<"all" | "active" | "scheduled" | "expired">("all");
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<Announcement | null>(null);

  // Form states
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [type, setType] = useState<AnnouncementType>("General");
  const [courseId, setCourseId] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imagePublicId, setImagePublicId] = useState("");
  const [ctaText, setCtaText] = useState("Learn More");
  const [ctaLink, setCtaLink] = useState("/courses");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 16));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)
  );
  const [priority, setPriority] = useState(0);
  const [isActive, setIsActive] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const now = new Date();

  function openCreateModal() {
    setEditingItem(null);
    setTitle("");
    setMessage("");
    setType("General");
    setCourseId("");
    setImageUrl("");
    setImagePublicId("");
    setCtaText("Learn More");
    setCtaLink("/courses");
    setStartDate(new Date().toISOString().slice(0, 16));
    setEndDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16));
    setPriority(0);
    setIsActive(true);
    setErrorMsg(null);
    setShowModal(true);
  }

  function openEditModal(item: Announcement) {
    setEditingItem(item);
    setTitle(item.title);
    setMessage(item.message);
    setType(item.type);
    setCourseId(item.courseId || "");
    setImageUrl(item.imageUrl || "");
    setImagePublicId(item.imagePublicId || "");
    setCtaText(item.ctaText || "Learn More");
    setCtaLink(item.ctaLink || "/courses");
    setStartDate(item.startDate ? item.startDate.slice(0, 16) : new Date().toISOString().slice(0, 16));
    setEndDate(
      item.endDate
        ? item.endDate.slice(0, 16)
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)
    );
    setPriority(item.priority || 0);
    setIsActive(item.isActive);
    setErrorMsg(null);
    setShowModal(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setErrorMsg(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", "announcements");

    try {
      const res = await uploadImageAction(formData);
      if (res.success && res.url) {
        setImageUrl(res.url);
        setImagePublicId(res.publicId || "");
      } else {
        setErrorMsg(res.error || "Failed to upload image");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleCourseSelect(selectedId: string) {
    setCourseId(selectedId);
    if (!selectedId) return;
    const match = availableCourses.find((c) => c.id === selectedId);
    if (match) {
      setCtaLink(`/courses/${match.slug}`);
      if (!ctaText || ctaText === "Learn More") {
        setCtaText("View Course");
      }
      if (!title) {
        setTitle(`New Batch: ${match.title}`);
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg("Announcement title is required.");
      return;
    }
    if (!message.trim()) {
      setErrorMsg("Announcement message is required.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    const payload: AnnouncementInput = {
      title,
      message,
      type,
      courseId: courseId || null,
      imageUrl: imageUrl || null,
      imagePublicId: imagePublicId || null,
      ctaText: ctaText || undefined,
      ctaLink: ctaLink || undefined,
      startDate: new Date(startDate).toISOString(),
      endDate: new Date(endDate).toISOString(),
      isActive,
      priority: Number(priority) || 0,
    };

    try {
      if (editingItem) {
        const res = await updateAnnouncement(editingItem.id, payload);
        if (res.success && res.announcement) {
          setAnnouncements((prev) =>
            prev.map((a) => (a.id === editingItem.id ? res.announcement! : a))
          );
          setSuccessMsg("Announcement updated successfully!");
          setShowModal(false);
        } else {
          setErrorMsg(res.error || "Failed to update announcement");
        }
      } else {
        const res = await createAnnouncement(payload);
        if (res.success && res.announcement) {
          setAnnouncements((prev) => [res.announcement!, ...prev]);
          setSuccessMsg("Announcement created successfully!");
          setShowModal(false);
        } else {
          setErrorMsg(res.error || "Failed to create announcement");
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Error saving announcement");
    } finally {
      setSaving(false);
      setTimeout(() => setSuccessMsg(null), 4000);
    }
  }

  async function handleToggleActive(item: Announcement) {
    const nextState = !item.isActive;
    setAnnouncements((prev) =>
      prev.map((a) => (a.id === item.id ? { ...a, isActive: nextState } : a))
    );
    try {
      const res = await toggleAnnouncementActive(item.id, nextState);
      if (!res.success) {
        setAnnouncements((prev) =>
          prev.map((a) => (a.id === item.id ? { ...a, isActive: !nextState } : a))
        );
        alert("Failed to toggle status: " + res.error);
      }
    } catch (err: any) {
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, isActive: !nextState } : a))
      );
      alert("Failed to toggle status: " + (err?.message || "Server error"));
    }
  }

  async function handleDelete(item: Announcement) {
    if (!confirm(`Are you sure you want to delete "${item.title}"?`)) return;

    setAnnouncements((prev) => prev.filter((a) => a.id !== item.id));
    try {
      const res = await deleteAnnouncement(item.id, item.imagePublicId);
      if (!res.success) {
        alert("Failed to delete announcement: " + res.error);
        setAnnouncements((prev) => [...prev, item]);
      }
    } catch (err: any) {
      alert("Failed to delete announcement: " + (err?.message || "Server error"));
      setAnnouncements((prev) => [...prev, item]);
    }
  }

  // Filtered lists
  const filteredAnnouncements = useMemo(() => {
    return announcements.filter((a) => {
      const s = new Date(a.startDate);
      const e = new Date(a.endDate);
      const isCurrentActive = a.isActive && s <= now && e >= now;
      const isScheduled = a.isActive && s > now;
      const isExpired = e < now;

      if (filterTab === "active") return isCurrentActive;
      if (filterTab === "scheduled") return isScheduled;
      if (filterTab === "expired") return isExpired;
      return true;
    });
  }, [announcements, filterTab, now]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let scheduledCount = 0;
    let expiredCount = 0;
    for (const a of announcements) {
      const s = new Date(a.startDate);
      const e = new Date(a.endDate);
      if (a.isActive && s <= now && e >= now) activeCount++;
      else if (a.isActive && s > now) scheduledCount++;
      if (e < now) expiredCount++;
    }
    return { total: announcements.length, activeCount, scheduledCount, expiredCount };
  }, [announcements, now]);

  function getTypeBadge(type: AnnouncementType) {
    switch (type) {
      case "Offer":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
            <Flame size={12} /> Special Offer
          </span>
        );
      case "Course Announcement":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-leaf/15 border border-leaf/30 px-2.5 py-0.5 text-xs font-bold text-forest dark:text-emerald-300">
            <Sparkles size={12} /> Course Launch
          </span>
        );
      case "Important Notice":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:text-rose-300">
            <ShieldAlert size={12} /> Important Notice
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/15 border border-slate-500/30 px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:text-slate-300">
            <Megaphone size={12} /> General
          </span>
        );
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-forest tracking-tight">
            Announcements & Promotions
          </h1>
          <p className="text-sm text-moss mt-1">
            Broadcast updates, discounts, new course batches, and notices across your academy homepage.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-forest hover:bg-leaf text-white px-5 py-2.5 text-sm font-bold shadow-lg transition active:scale-95"
        >
          <Plus size={18} />
          <span>New Announcement</span>
        </button>
      </div>

      {successMsg && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3.5 text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 size={16} /> {successMsg}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-linen bg-white p-4 shadow-sm">
          <p className="text-xs font-bold text-moss uppercase tracking-wider">Total Broadcasts</p>
          <p className="text-2xl sm:text-3xl font-black text-forest mt-1">{stats.total}</p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm">
          <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-1">
            <span className="size-2 rounded-full bg-emerald-500 animate-pulse" /> Live Now
          </p>
          <p className="text-2xl sm:text-3xl font-black text-emerald-800 mt-1">{stats.activeCount}</p>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 shadow-sm">
          <p className="text-xs font-bold text-blue-700 uppercase tracking-wider flex items-center gap-1">
            <Clock size={12} /> Scheduled
          </p>
          <p className="text-2xl sm:text-3xl font-black text-blue-800 mt-1">{stats.scheduledCount}</p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm">
          <p className="text-xs font-bold text-amber-700 uppercase tracking-wider">Expired / Past</p>
          <p className="text-2xl sm:text-3xl font-black text-amber-800 mt-1">{stats.expiredCount}</p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex border-b border-linen gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: "all", label: `All (${announcements.length})` },
            { id: "active", label: `Live Now (${stats.activeCount})` },
            { id: "scheduled", label: `Scheduled (${stats.scheduledCount})` },
            { id: "expired", label: `Expired (${stats.expiredCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilterTab(tab.id)}
            className={`px-4 py-2 text-xs sm:text-sm font-bold border-b-2 transition whitespace-nowrap ${
              filterTab === tab.id
                ? "border-forest text-forest"
                : "border-transparent text-moss hover:text-forest"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Announcements List */}
      {filteredAnnouncements.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-linen bg-white p-12 text-center">
          <Megaphone className="mx-auto size-12 text-moss/50 mb-3" />
          <h3 className="text-lg font-bold text-forest">No announcements in this view</h3>
          <p className="text-sm text-moss mt-1 max-w-md mx-auto">
            {filterTab === "active"
              ? "No live announcements are currently running. Create one to highlight updates on the homepage."
              : "Try switching tabs or create a new announcement."}
          </p>
          <button
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-forest text-white px-4 py-2 text-xs font-bold shadow hover:bg-leaf transition"
          >
            <Plus size={15} /> Create Announcement
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAnnouncements.map((item) => {
            const start = new Date(item.startDate);
            const end = new Date(item.endDate);
            const isLive = item.isActive && start <= now && end >= now;
            const isFuture = item.isActive && start > now;
            const isPast = end < now;

            return (
              <div
                key={item.id}
                className={`relative rounded-2xl border bg-white p-5 shadow-sm transition hover:shadow-md flex flex-col justify-between ${
                  !item.isActive
                    ? "opacity-60 border-gray-200"
                    : isLive
                    ? "border-emerald-300 ring-1 ring-emerald-300/50"
                    : "border-linen"
                }`}
              >
                <div>
                  {/* Top Bar: Badge & Controls */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      {getTypeBadge(item.type)}
                      {isLive && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 text-white px-2 py-0.5 text-[10px] font-black uppercase">
                          <span className="size-1.5 rounded-full bg-white animate-pulse" /> Live
                        </span>
                      )}
                      {isFuture && (
                        <span className="rounded-full bg-blue-100 text-blue-700 px-2 py-0.5 text-[10px] font-bold">
                          Upcoming
                        </span>
                      )}
                      {isPast && (
                        <span className="rounded-full bg-gray-100 text-gray-600 px-2 py-0.5 text-[10px] font-bold">
                          Expired
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleToggleActive(item)}
                        title={item.isActive ? "Pause Announcement" : "Activate Announcement"}
                        className={`p-1.5 rounded-lg border transition ${
                          item.isActive
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                            : "bg-gray-100 text-gray-500 border-gray-200 hover:bg-gray-200"
                        }`}
                      >
                        {item.isActive ? <Eye size={15} /> : <EyeOff size={15} />}
                      </button>
                      <button
                        onClick={() => openEditModal(item)}
                        className="p-1.5 rounded-lg border border-linen text-moss hover:text-forest hover:bg-cream transition"
                        title="Edit"
                      >
                        <Edit3 size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(item)}
                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition"
                        title="Delete"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="flex gap-4 items-start">
                    {item.imageUrl && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="size-16 rounded-xl object-cover border border-linen shrink-0"
                      />
                    )}
                    <div className="space-y-1 min-w-0 flex-1">
                      <h3 className="font-black text-forest text-base leading-snug line-clamp-2">
                        {item.title}
                      </h3>
                      <p className="text-xs text-moss leading-relaxed line-clamp-3">
                        {item.message}
                      </p>
                    </div>
                  </div>

                  {/* Course linkage or CTA destination */}
                  <div className="mt-3 pt-3 border-t border-linen flex flex-wrap items-center gap-2 text-xs">
                    {item.courseTitle ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-cream text-forest px-2 py-0.5 font-bold">
                        <Tag size={11} /> Course: {item.courseTitle}
                      </span>
                    ) : item.ctaLink ? (
                      <span className="inline-flex items-center gap-1 text-moss font-semibold">
                        <ExternalLink size={11} /> {item.ctaLink}
                      </span>
                    ) : null}

                    {item.priority > 0 && (
                      <span className="rounded bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 font-bold text-[10px]">
                        Priority: {item.priority}
                      </span>
                    )}
                  </div>
                </div>

                {/* Footer Dates */}
                <div className="mt-3 pt-2 text-[11px] text-moss/80 flex items-center justify-between border-t border-linen/50">
                  <span className="flex items-center gap-1">
                    <Calendar size={12} /> {formatISTDate(item.startDate)} → {formatISTDate(item.endDate)}
                  </span>
                  {item.ctaText && (
                    <span className="font-bold text-forest underline">{item.ctaText} →</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl my-8 max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setShowModal(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-moss hover:bg-cream hover:text-forest"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-2 mb-4">
              <Megaphone className="text-leaf size-6" />
              <h2 className="text-xl font-black text-forest">
                {editingItem ? "Edit Announcement" : "Create New Announcement"}
              </h2>
            </div>

            {errorMsg && (
              <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-bold text-rose-700 flex items-center gap-2">
                <AlertCircle size={15} /> {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Type and Priority */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-moss uppercase mb-1">
                    Announcement Type *
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as AnnouncementType)}
                    className="w-full rounded-xl border border-linen bg-cream/40 p-2.5 text-sm font-semibold text-forest focus:border-forest focus:outline-none"
                  >
                    {ANNOUNCEMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-moss uppercase mb-1">
                    Display Priority (0 = Normal, 10 = High)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={priority}
                    onChange={(e) => setPriority(parseInt(e.target.value) || 0)}
                    className="w-full rounded-xl border border-linen bg-cream/40 p-2.5 text-sm font-semibold text-forest focus:border-forest focus:outline-none"
                  />
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-bold text-moss uppercase mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Diwali Batch Open: Organic Skincare Masterclass"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-linen bg-cream/40 p-2.5 text-sm font-semibold text-forest focus:border-forest focus:outline-none"
                />
              </div>

              {/* Message */}
              <div>
                <label className="block text-xs font-bold text-moss uppercase mb-1">
                  Message / Details *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Write clear, engaging announcement copy explaining the special batch, offer, or notice."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-xl border border-linen bg-cream/40 p-2.5 text-sm font-semibold text-forest focus:border-forest focus:outline-none resize-none"
                />
              </div>

              {/* Optional Promotional Image via Cloudinary */}
              <div>
                <label className="block text-xs font-bold text-moss uppercase mb-1">
                  Promotional Image (Optional — via Cloudinary)
                </label>

                {imageUrl ? (
                  <div className="relative rounded-xl border border-linen overflow-hidden p-2 bg-cream/30 flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl}
                      alt="Preview"
                      className="size-16 rounded-lg object-cover border border-linen"
                    />
                    <div className="text-xs text-moss truncate flex-1 font-mono">
                      {imageUrl}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl("");
                        setImagePublicId("");
                      }}
                      className="rounded-lg bg-rose-50 text-rose-600 border border-rose-200 p-2 text-xs font-bold hover:bg-rose-100"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-xl border border-linen bg-cream/50 px-4 py-2.5 text-xs font-bold text-forest hover:bg-cream transition disabled:opacity-50"
                    >
                      {uploading ? (
                        <>
                          <Loader2 size={15} className="animate-spin" /> Uploading to Cloudinary...
                        </>
                      ) : (
                        <>
                          <Upload size={15} /> Upload Image (Max 5MB)
                        </>
                      )}
                    </button>
                    <span className="text-xs text-moss">PNG, JPG, WEBP formats</span>
                  </div>
                )}
              </div>

              {/* Link to Course preset */}
              {availableCourses.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-moss uppercase mb-1">
                    Link to Specific Course (Optional Preset)
                  </label>
                  <select
                    value={courseId}
                    onChange={(e) => handleCourseSelect(e.target.value)}
                    className="w-full rounded-xl border border-linen bg-cream/40 p-2.5 text-sm font-semibold text-forest focus:border-forest focus:outline-none"
                  >
                    <option value="">-- No Specific Course (Custom URL) --</option>
                    {availableCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Custom CTA Text & CTA Link */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-moss uppercase mb-1">
                    Button / Link Text
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Enroll Now, Pre-Book Now, View Offer"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    className="w-full rounded-xl border border-linen bg-cream/40 p-2.5 text-sm font-semibold text-forest focus:border-forest focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-moss uppercase mb-1">
                    Destination URL
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. /courses/herbal-soap or /courses"
                    value={ctaLink}
                    onChange={(e) => setCtaLink(e.target.value)}
                    className="w-full rounded-xl border border-linen bg-cream/40 p-2.5 text-sm font-semibold text-forest focus:border-forest focus:outline-none"
                  />
                </div>
              </div>

              {/* Schedule Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-moss uppercase mb-1">
                    Start Date & Time (IST) *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-linen bg-cream/40 p-2.5 text-sm font-semibold text-forest focus:border-forest focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-moss uppercase mb-1">
                    End Date & Time (IST) *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-xl border border-linen bg-cream/40 p-2.5 text-sm font-semibold text-forest focus:border-forest focus:outline-none"
                  />
                </div>
              </div>

              {/* Status active checkbox */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isActiveAnnounce"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="size-4 rounded accent-forest"
                />
                <label htmlFor="isActiveAnnounce" className="text-sm font-bold text-forest cursor-pointer">
                  Active (Immediately eligible to display within scheduled dates)
                </label>
              </div>

              {/* Live Preview Card */}
              <div className="pt-2">
                <p className="text-xs font-bold text-moss uppercase mb-2">Homepage Preview</p>
                <div className="rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-50 to-teal-50/50 p-4 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {imageUrl && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={imageUrl}
                        alt="Preview"
                        className="size-12 rounded-xl object-cover border border-emerald-200 shrink-0"
                      />
                    )}
                    <div>
                      <div className="flex items-center gap-2 mb-0.5">
                        {getTypeBadge(type)}
                      </div>
                      <h4 className="text-sm font-bold text-forest">{title || "Your Announcement Title"}</h4>
                      <p className="text-xs text-moss line-clamp-1">{message || "Your message copy will display here..."}</p>
                    </div>
                  </div>
                  {ctaText && (
                    <span className="shrink-0 rounded-xl bg-forest px-4 py-2 text-xs font-bold text-white shadow">
                      {ctaText} →
                    </span>
                  )}
                </div>
              </div>

              {/* Buttons */}
              <div className="flex justify-end gap-3 pt-3 border-t border-linen">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-linen px-4 py-2 text-xs font-bold text-moss hover:bg-cream"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="inline-flex items-center gap-2 rounded-xl bg-forest hover:bg-leaf text-white px-5 py-2 text-xs font-bold shadow disabled:opacity-50 transition"
                >
                  {saving && <Loader2 size={14} className="animate-spin" />}
                  {editingItem ? "Update Announcement" : "Create Announcement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
