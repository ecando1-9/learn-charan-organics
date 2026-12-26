"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  MessageSquare,
  CheckCircle2,
  Clock,
  Pin,
  Trash2,
  Reply,
  Send,
  Loader2,
  ExternalLink,
  Search,
  ShieldCheck,
  AlertCircle,
  X,
} from "lucide-react";
import {
  replyToCommentAsAdmin,
  deleteLessonComment,
  type AdminCommentThread,
} from "@/app/actions/comments";

export function AdminCommentsClient({
  initialThreads,
}: {
  initialThreads: AdminCommentThread[];
}) {
  const [threads, setThreads] = useState<AdminCommentThread[]>(initialThreads);
  const [filter, setFilter] = useState<"all" | "unanswered" | "answered">("all");
  const [search, setSearch] = useState("");
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const unansweredCount = useMemo(
    () => threads.filter((t) => t.replies.length === 0).length,
    [threads]
  );
  const answeredCount = useMemo(
    () => threads.filter((t) => t.replies.length > 0).length,
    [threads]
  );

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (filter === "unanswered" && t.replies.length > 0) return false;
      if (filter === "answered" && t.replies.length === 0) return false;
      if (!q) return true;
      return (
        t.body.toLowerCase().includes(q) ||
        t.author_name.toLowerCase().includes(q) ||
        t.author_email.toLowerCase().includes(q) ||
        t.course_title.toLowerCase().includes(q)
      );
    });
  }, [threads, filter, search]);

  function formatDate(iso: string) {
    try {
      return new Date(iso).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "Recently";
    }
  }

  async function handleSendReply(threadId: string) {
    const text = replyText.trim();
    if (!text || submitting) return;

    try {
      setSubmitting(true);
      setErrorMsg(null);
      const res = await replyToCommentAsAdmin({
        parentCommentId: threadId,
        body: text,
      });

      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      if (res.reply) {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === threadId ? { ...t, replies: [...t.replies, res.reply!] } : t
          )
        );
        setReplyText("");
        setReplyingToId(null);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to send reply.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(
    commentId: string,
    courseSlug: string,
    lessonSlug: string,
    parentId?: string
  ) {
    if (
      !window.confirm(
        parentId
          ? "Delete this instructor reply?"
          : "Delete this student question and any replies?"
      )
    ) {
      return;
    }

    try {
      setDeletingId(commentId);
      const res = await deleteLessonComment(commentId, courseSlug, lessonSlug);
      if (res.error) {
        alert(res.error);
        return;
      }
      if (parentId) {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === parentId
              ? { ...t, replies: t.replies.filter((r) => r.id !== commentId) }
              : t
          )
        );
      } else {
        setThreads((prev) => prev.filter((t) => t.id !== commentId));
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Live Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10">
          <p className="text-xs font-bold uppercase text-ink/50 dark:text-cream/50">
            Total Questions
          </p>
          <p className="mt-2 text-3xl font-black text-forest dark:text-cream">
            {threads.length}
          </p>
          <p className="text-xs text-leaf font-bold mt-1">Across all courses</p>
        </div>

        <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-amber-500/25">
          <p className="text-xs font-bold uppercase text-amber-700 dark:text-amber-400">
            Needs Reply
          </p>
          <p className="mt-2 text-3xl font-black text-amber-600 dark:text-amber-400">
            {unansweredCount}
          </p>
          <p className="text-xs text-ink/50 dark:text-cream/50 mt-1">
            Waiting for instructor answer
          </p>
        </div>

        <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-emerald-500/25">
          <p className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
            Answered
          </p>
          <p className="mt-2 text-3xl font-black text-emerald-600 dark:text-emerald-400">
            {answeredCount}
          </p>
          <p className="text-xs text-leaf font-bold mt-1">
            {threads.length > 0
              ? `${Math.round((answeredCount / threads.length) * 100)}% response rate`
              : "No questions yet"}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-[2rem] bg-white p-5 sm:p-6 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "all", label: `All (${threads.length})` },
                { key: "unanswered", label: `Needs Reply (${unansweredCount})` },
                { key: "answered", label: `Answered (${answeredCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition cursor-pointer ${
                  filter === tab.key
                    ? "bg-forest text-white dark:bg-emerald-600"
                    : "bg-forest/5 text-forest hover:bg-forest/10 dark:bg-white/10 dark:text-cream"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40 dark:text-cream/40"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, course, question..."
              className="w-full rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 pl-9 pr-3 py-2 text-xs text-forest dark:text-cream outline-none focus:border-leaf"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle size={14} /> {errorMsg}
          </div>
        )}

        {/* Question Threads */}
        {filteredThreads.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-forest/15 dark:border-white/15 p-10 text-center space-y-2">
            <MessageSquare size={28} className="mx-auto text-ink/30 dark:text-cream/30" />
            <p className="text-sm font-bold text-forest dark:text-cream">
              No student questions match this view
            </p>
            <p className="text-xs text-ink/50 dark:text-cream/50">
              Questions posted in any course lesson will appear here instantly for reply.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredThreads.map((t) => {
              const isAnswered = t.replies.length > 0;
              const isReplyingHere = replyingToId === t.id;
              const initials = (t.author_name || "S")
                .split(" ")
                .map((n) => n[0])
                .join("")
                .slice(0, 2)
                .toUpperCase();

              return (
                <div
                  key={t.id}
                  className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
                    isAnswered
                      ? "border-emerald-500/25 bg-emerald-500/[0.02]"
                      : "border-amber-500/30 bg-amber-500/[0.03]"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="grid size-9 shrink-0 place-items-center rounded-full bg-forest/10 text-xs font-black text-forest dark:bg-white/10 dark:text-cream">
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-forest dark:text-cream text-sm">
                            {t.author_name}
                          </span>
                          <span className="text-[11px] text-ink/50 dark:text-cream/50">
                            {formatDate(t.created_at)}
                          </span>
                        </div>
                        {t.author_email && (
                          <p className="text-[11px] text-ink/50 dark:text-cream/50 truncate">
                            {t.author_email}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {t.course_slug ? (
                        <Link
                          href={`/learn/${t.course_slug}/${t.lesson_slug}`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold rounded-full bg-linen px-3 py-1 text-forest hover:bg-forest/10 dark:bg-white/10 dark:text-cream transition"
                        >
                          <span>{t.course_title}</span>
                          <ExternalLink size={11} />
                        </Link>
                      ) : (
                        <span className="text-[11px] font-bold rounded-full bg-linen px-3 py-1 text-forest dark:bg-white/10 dark:text-cream">
                          {t.course_title}
                        </span>
                      )}

                      {t.pinned && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2.5 py-0.5 text-[10px] font-black">
                          <Pin size={10} /> Pinned
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          isAnswered
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {isAnswered ? (
                          <>
                            <CheckCircle2 size={10} /> Answered
                          </>
                        ) : (
                          <>
                            <Clock size={10} /> Needs Reply
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-ink/85 dark:text-cream/85 leading-relaxed bg-linen/60 dark:bg-white/5 p-3.5 rounded-xl whitespace-pre-wrap break-words">
                    {t.body}
                  </p>

                  {/* Existing replies */}
                  {t.replies.length > 0 && (
                    <div className="ml-4 sm:ml-8 border-l-2 border-emerald-500/40 pl-3 sm:pl-4 space-y-2">
                      {t.replies.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3 flex items-start justify-between gap-2"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-forest dark:text-cream">
                                {r.author_name}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold">
                                <ShieldCheck size={10} /> Instructor Reply
                              </span>
                              <span className="text-[10px] text-ink/50 dark:text-cream/50">
                                {formatDate(r.created_at)}
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-ink/85 dark:text-cream/85 whitespace-pre-wrap break-words">
                              {r.body}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handleDelete(r.id, t.course_slug, t.lesson_slug, t.id)
                            }
                            disabled={deletingId === r.id}
                            className="p-1.5 rounded-lg text-ink/40 hover:text-rose-600 hover:bg-rose-500/10 transition shrink-0"
                            title="Delete reply"
                          >
                            {deletingId === r.id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Trash2 size={13} />
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (isReplyingHere) {
                          setReplyingToId(null);
                          setReplyText("");
                          setErrorMsg(null);
                        } else {
                          setReplyingToId(t.id);
                          setReplyText("");
                          setErrorMsg(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold transition shadow-xs cursor-pointer"
                    >
                      {isReplyingHere ? <X size={13} /> : <Reply size={13} />}
                      <span>
                        {isReplyingHere
                          ? "Cancel"
                          : isAnswered
                          ? "Add Another Reply"
                          : "Reply to Student"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(t.id, t.course_slug, t.lesson_slug)}
                      disabled={deletingId === t.id}
                      className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-500/10 transition cursor-pointer"
                    >
                      {deletingId === t.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Trash2 size={13} />
                      )}
                      <span>Delete</span>
                    </button>
                  </div>

                  {/* Inline Reply Box */}
                  {isReplyingHere && (
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 space-y-2.5">
                      <textarea
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                            e.preventDefault();
                            handleSendReply(t.id);
                          }
                        }}
                        disabled={submitting}
                        rows={3}
                        maxLength={2000}
                        placeholder={`Reply to ${t.author_name}'s question on ${t.course_title}...`}
                        className="w-full resize-none rounded-lg border border-forest/15 dark:border-white/10 bg-white dark:bg-white/5 p-3 text-xs sm:text-sm text-forest dark:text-cream outline-none focus:border-emerald-500"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingToId(null);
                            setReplyText("");
                          }}
                          className="rounded-lg px-3 py-1.5 text-xs font-semibold text-ink/60 dark:text-cream/60 hover:bg-forest/5 dark:hover:bg-white/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendReply(t.id)}
                          disabled={submitting || !replyText.trim()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-1.5 text-xs font-bold transition cursor-pointer"
                        >
                          {submitting ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Send size={13} />
                          )}
                          <span>{submitting ? "Sending..." : "Send Reply"}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
