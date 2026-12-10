"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import {
  MessageCircle,
  Send,
  Trash2,
  Pin,
  ShieldCheck,
  User,
  Loader2,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import {
  getLessonComments,
  postLessonComment,
  deleteLessonComment,
  type LessonCommentItem,
} from "@/app/actions/comments";

export function LessonDiscussion({
  courseSlug,
  lessonSlug,
  isEnrolled = false,
}: {
  courseSlug: string;
  lessonSlug: string;
  isEnrolled?: boolean;
}) {
  const [comments, setComments] = useState<LessonCommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Load comments on mount or when course/lesson changes
  useEffect(() => {
    let isMounted = true;
    async function load() {
      try {
        setLoading(true);
        setErrorMsg(null);
        const data = await getLessonComments(courseSlug, lessonSlug);
        if (isMounted) {
          setComments(Array.isArray(data) ? data : []);
        }
      } catch (err: any) {
        if (isMounted) {
          console.warn("[LessonDiscussion] Failed to load comments:", err);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      isMounted = false;
    };
  }, [courseSlug, lessonSlug]);

  // Handle comment submission
  async function handleSubmit() {
    const text = commentText.trim();
    if (!text || submitting) return;

    try {
      setSubmitting(true);
      setErrorMsg(null);

      const res = await postLessonComment({
        courseSlug,
        lessonSlug,
        body: text,
      });

      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      if (res.comment) {
        setComments((prev) => [res.comment!, ...prev]);
        setCommentText("");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to post comment. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // Handle Ctrl+Enter shortcut
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  }

  // Handle comment deletion
  async function handleDelete(commentId: string) {
    if (!window.confirm("Are you sure you want to delete this comment?")) return;

    try {
      setDeletingId(commentId);
      const res = await deleteLessonComment(commentId, courseSlug, lessonSlug);
      if (res.error) {
        alert(res.error);
      } else {
        setComments((prev) => prev.filter((c) => c.id !== commentId));
      }
    } catch (err: any) {
      alert("Failed to delete comment: " + (err?.message || "Unknown error"));
    } finally {
      setDeletingId(null);
    }
  }

  // Format timestamp helper
  function formatCommentDate(dateStr: string) {
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return "Recently";
      return date.toLocaleDateString("en-IN", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "Recently";
    }
  }

  return (
    <section className="mt-8 rounded-[2rem] border border-white/10 bg-white/5 p-4 sm:p-6 backdrop-blur-sm">
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <h2 className="flex items-center gap-2 text-lg font-black sm:text-xl text-white">
          <MessageCircle size={22} className="text-emerald-400" />
          <span>Lesson Discussion & Q&amp;A</span>
        </h2>
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/10 text-cream/80">
          {comments.length} {comments.length === 1 ? "Question" : "Questions"}
        </span>
      </div>

      {/* Input box to post questions */}
      <div className="mt-5 space-y-3">
        <div className="relative rounded-2xl border border-white/10 bg-white/5 focus-within:border-emerald-500/50 focus-within:ring-1 focus-within:ring-emerald-500/30 transition shadow-inner">
          <textarea
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={submitting}
            maxLength={2000}
            rows={3}
            className="w-full resize-none rounded-2xl bg-transparent p-4 text-sm text-white outline-none placeholder:text-cream/40 focus:outline-none"
            placeholder="Ask a question about this lesson, formulation steps, or ingredients..."
          />

          {/* Action toolbar with clear Send Button */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 px-4 py-2.5 bg-white/[0.02]">
            <div className="flex items-center gap-2 text-xs text-cream/40">
              <span className="hidden sm:inline">Ctrl + Enter to send</span>
              {commentText.length > 0 && (
                <span className={commentText.length > 1800 ? "text-amber-400 font-semibold" : ""}>
                  {commentText.length} / 2000
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || !commentText.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 disabled:opacity-40 disabled:pointer-events-none px-5 py-2.5 text-xs sm:text-sm font-bold text-white transition shadow-lg shadow-emerald-950/40 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin text-white" />
                  <span>Posting...</span>
                </>
              ) : (
                <>
                  <Send size={15} className="text-emerald-100" />
                  <span>Send Question</span>
                </>
              )}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2 text-xs sm:text-sm text-rose-300">
            <AlertCircle size={15} className="shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Comments List */}
      <div className="mt-6 space-y-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-10 text-cream/50">
            <Loader2 size={24} className="animate-spin text-emerald-400 mb-2" />
            <p className="text-xs">Loading lesson questions...</p>
          </div>
        ) : comments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-400 mb-2">
              <Sparkles size={20} />
            </div>
            <p className="text-sm font-bold text-cream">No questions yet for this lesson</p>
            <p className="mt-1 text-xs text-cream/60">
              Be the first to ask! The instructor and student community will answer here.
            </p>
          </div>
        ) : (
          comments.map((comment) => {
            const isAdmin = comment.author_role === "admin";
            const isAuthor = comment.is_author;
            const initials = (comment.author_name || "S")
              .split(" ")
              .map((n) => n[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();

            return (
              <div
                key={comment.id}
                className={`rounded-2xl border p-4 sm:p-5 transition ${
                  comment.pinned
                    ? "border-amber-500/40 bg-amber-500/[0.06] shadow-sm shadow-amber-950/20"
                    : isAdmin
                    ? "border-emerald-500/30 bg-emerald-500/[0.04]"
                    : "border-white/10 bg-white/[0.04]"
                }`}
              >
                {/* Header row: Author details & meta */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {/* Avatar */}
                    {comment.author_avatar ? (
                      <img
                        src={comment.author_avatar}
                        alt={comment.author_name}
                        className="h-9 w-9 rounded-full object-cover border border-white/20"
                      />
                    ) : (
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-black uppercase ${
                          isAdmin
                            ? "bg-gradient-to-br from-amber-400 to-amber-600 text-black shadow-md shadow-amber-900/30"
                            : "bg-white/10 text-cream border border-white/10"
                        }`}
                      >
                        {initials}
                      </div>
                    )}

                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="text-xs sm:text-sm font-bold text-white">
                          {comment.author_name}
                        </span>

                        {isAdmin && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                            <ShieldCheck size={11} /> Instructor / Admin
                          </span>
                        )}

                        {isAuthor && !isAdmin && (
                          <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            You
                          </span>
                        )}

                        {comment.pinned && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 text-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                            <Pin size={10} /> Pinned
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-cream/50 mt-0.5">
                        {formatCommentDate(comment.created_at)}
                      </p>
                    </div>
                  </div>

                  {/* Delete button if user is author or admin */}
                  {comment.can_delete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(comment.id)}
                      disabled={deletingId === comment.id}
                      className="rounded-lg p-1.5 text-cream/40 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Delete this comment"
                    >
                      {deletingId === comment.id ? (
                        <Loader2 size={14} className="animate-spin text-rose-400" />
                      ) : (
                        <Trash2 size={14} />
                      )}
                    </button>
                  )}
                </div>

                {/* Comment Body */}
                <div className="mt-3 text-xs sm:text-sm text-cream/90 whitespace-pre-wrap break-words leading-relaxed pl-12">
                  {comment.body}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
