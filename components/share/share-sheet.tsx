"use client";

import { useEffect, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  QrCode,
  Share2,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  buildAbsoluteShareUrl,
  copyTextToClipboard,
  getFacebookShareUrl,
  getTelegramShareUrl,
  getTwitterShareUrl,
  getWhatsappShareUrl,
} from "@/lib/share";

export type ShareOption = {
  id: string;
  tabLabel: string;
  hint?: string;
  path: string;
  title: string;
  description: string;
  message: string;
  badge?: string;
  ratingLabel?: string;
  thumbnailUrl?: string | null;
  previewImagePath?: string | null;
  statsLine?: string;
  useCanonical?: boolean;
};

interface ShareSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  heading?: string;
  options: ShareOption[];
  initialOptionId?: string;
}

export function ShareSheetModal({
  isOpen,
  onClose,
  heading = "Share Link",
  options,
  initialOptionId,
}: ShareSheetModalProps) {
  const [mounted, setMounted] = useState(false);
  const [activeId, setActiveId] = useState(initialOptionId || options[0]?.id || "");
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [previewImgFailed, setPreviewImgFailed] = useState(false);

  useEffect(() => {
    setMounted(true);
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveId(initialOptionId || options[0]?.id || "");
      setCopiedLink(false);
      setCopiedMsg(false);
      setShowQr(false);
      setPreviewImgFailed(false);
    }
  }, [isOpen, initialOptionId, options]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  const activeOption = useMemo(
    () => options.find((o) => o.id === activeId) || options[0],
    [options, activeId]
  );

  const shareUrl = useMemo(() => {
    if (!activeOption || !mounted) return "";
    return buildAbsoluteShareUrl(activeOption.path, Boolean(activeOption.useCanonical));
  }, [activeOption, mounted]);

  const displayHost = useMemo(() => {
    if (!shareUrl) return "learn.charanorganics.com";
    try {
      return new URL(shareUrl).host;
    } catch {
      return "learn.charanorganics.com";
    }
  }, [shareUrl]);

  const shareMessage = useMemo(() => {
    if (!activeOption) return "";
    if (!shareUrl) return activeOption.message;
    // Replace placeholder if message already had canonical url, otherwise append cleanly
    if (activeOption.message.includes("{{URL}}")) {
      return activeOption.message.replace("{{URL}}", shareUrl);
    }
    if (activeOption.message.includes(shareUrl)) {
      return activeOption.message;
    }
    return `${activeOption.message}\n${shareUrl}`;
  }, [activeOption, shareUrl]);

  useEffect(() => {
    setPreviewImgFailed(false);
    setCopiedLink(false);
    setCopiedMsg(false);
    setQrDataUrl(null);
  }, [activeId]);

  useEffect(() => {
    if (!isOpen || !showQr || !shareUrl) return;
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#12382a", light: "#fffaf0" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, showQr, shareUrl]);

  if (!mounted || !isOpen || !activeOption) return null;

  async function handleCopyLink() {
    if (!shareUrl) return;
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    }
  }

  async function handleCopyMessage() {
    const ok = await copyTextToClipboard(shareMessage);
    if (ok) {
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2200);
    }
  }

  async function handleNativeShare() {
    if (!navigator.share || !shareUrl) return;
    try {
      await navigator.share({
        title: activeOption.title,
        text: activeOption.description,
        url: shareUrl,
      });
    } catch {
      // User dismissed native share sheet
    }
  }

  function handleDownloadQr() {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    const safeName = activeOption.id.replace(/[^a-z0-9-_]/gi, "-").toLowerCase();
    a.download = `charan-organics-${safeName}-qr.png`;
    a.click();
  }

  const showThumbnail = Boolean(activeOption.thumbnailUrl) && !previewImgFailed;

  const content = (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-[2rem] sm:rounded-[2rem] bg-cream dark:bg-[#0d2119] border border-forest/15 dark:border-white/10 shadow-2xl text-ink dark:text-cream"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-forest/10 dark:border-white/10 bg-cream/95 dark:bg-[#0d2119]/95 backdrop-blur px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-leaf/12 text-leaf dark:bg-emerald-500/15 dark:text-emerald-300">
              <Share2 size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-black text-forest dark:text-cream truncate">
                {heading}
              </h2>
              <p className="text-[11px] text-ink/55 dark:text-cream/55 truncate">
                Preview how this link looks when shared
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-forest/5 hover:bg-forest/10 text-forest dark:bg-white/10 dark:text-cream dark:hover:bg-white/15 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Option Tabs (e.g. Course Page vs Review Form) */}
          {options.length > 1 && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-forest/5 dark:bg-white/5 p-1">
                {options.map((opt) => {
                  const selected = opt.id === activeOption.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setActiveId(opt.id)}
                      className={cn(
                        "rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer",
                        selected
                          ? "bg-white text-forest shadow-sm dark:bg-emerald-600 dark:text-white"
                          : "text-ink/65 hover:text-forest dark:text-cream/65 dark:hover:text-cream"
                      )}
                    >
                      {opt.tabLabel}
                    </button>
                  );
                })}
              </div>
              {activeOption.hint && (
                <p className="text-[11px] text-ink/60 dark:text-cream/60 text-center">
                  {activeOption.hint}
                </p>
              )}
            </div>
          )}

          {/* Live Link Preview Card (What new people see on WhatsApp / Social) */}
          <div className="rounded-2xl overflow-hidden border border-forest/12 dark:border-white/12 bg-white dark:bg-[#112a20] shadow-sm">
            <div className="relative bg-gradient-to-br from-[#0a2318] via-[#12382a] to-[#1d573f] p-4 sm:p-5 text-cream overflow-hidden">
              <div className="absolute -right-10 -top-10 size-36 rounded-full bg-emerald-400/15 blur-2xl pointer-events-none" />
              <div className="relative flex items-center gap-3.5">
                {showThumbnail ? (
                  <div className="size-20 sm:size-24 shrink-0 overflow-hidden rounded-2xl border border-white/20 bg-black/20 shadow-md">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeOption.thumbnailUrl!}
                      alt={activeOption.title}
                      onError={() => setPreviewImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="size-16 sm:size-20 shrink-0 rounded-2xl border border-emerald-300/30 bg-emerald-400/15 grid place-items-center shadow-inner">
                    {activeOption.ratingLabel ? (
                      <div className="flex flex-col items-center">
                        <Star size={20} className="text-amber-300 fill-amber-300" />
                        <span className="text-xs font-black text-white mt-0.5">
                          {activeOption.ratingLabel}
                        </span>
                      </div>
                    ) : (
                      <Sparkles size={24} className="text-emerald-300" />
                    )}
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeOption.badge && (
                      <span className="inline-flex items-center rounded-full bg-emerald-400/20 border border-emerald-300/35 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                        {activeOption.badge}
                      </span>
                    )}
                    {activeOption.statsLine && (
                      <span className="text-[10px] font-semibold text-amber-200">
                        {activeOption.statsLine}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-black leading-snug text-white line-clamp-2">
                    {activeOption.title}
                  </h3>
                  <p className="text-[11px] leading-relaxed text-cream/80 line-clamp-2">
                    {activeOption.description}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-linen/70 dark:bg-black/20 text-[11px]">
              <span className="font-semibold text-ink/60 dark:text-cream/60 truncate">
                {displayHost}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-leaf dark:text-emerald-400 shrink-0">
                Share Preview
              </span>
            </div>
          </div>

          {/* Copy Link Field */}
          <div className="flex items-center gap-2 rounded-2xl border border-forest/15 dark:border-white/15 bg-white dark:bg-white/5 p-1.5 pl-3.5">
            <input
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Shareable URL"
              className="w-full bg-transparent text-xs font-medium text-forest dark:text-cream outline-none truncate"
            />
            <button
              type="button"
              onClick={handleCopyLink}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-95 cursor-pointer",
                copiedLink
                  ? "bg-emerald-600 text-white"
                  : "bg-forest text-white hover:bg-leaf dark:bg-emerald-600 dark:hover:bg-emerald-500"
              )}
            >
              {copiedLink ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedLink ? "Copied!" : "Copy Link"}</span>
            </button>
          </div>

          {/* Primary Share Actions */}
          <div className={cn("grid gap-2.5", canNativeShare ? "grid-cols-3" : "grid-cols-2")}>
            <a
              href={getWhatsappShareUrl(shareMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#008069] hover:bg-[#016B57] text-white px-3 py-3 text-xs font-bold shadow-sm transition active:scale-[0.98]"
            >
              <MessageCircle size={15} />
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={handleCopyMessage}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-2xl border px-3 py-3 text-xs font-bold transition active:scale-[0.98] cursor-pointer",
                copiedMsg
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "border-forest/15 bg-white text-forest hover:bg-forest/5 dark:border-white/15 dark:bg-white/5 dark:text-cream dark:hover:bg-white/10"
              )}
            >
              {copiedMsg ? <Check size={15} /> : <Copy size={15} />}
              <span>{copiedMsg ? "Copied!" : "Copy Caption"}</span>
            </button>

            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-forest/15 bg-white text-forest hover:bg-forest/5 dark:border-white/15 dark:bg-white/5 dark:text-cream dark:hover:bg-white/10 px-3 py-3 text-xs font-bold transition active:scale-[0.98] cursor-pointer"
              >
                <Share2 size={15} />
                <span>More</span>
              </button>
            )}
          </div>

          {/* Secondary Quick Channels & QR Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-forest/10 dark:border-white/10">
            <div className="flex items-center gap-2 text-xs">
              <a
                href={getTelegramShareUrl(shareUrl, activeOption.title)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-forest/5 hover:bg-forest/10 dark:bg-white/10 dark:hover:bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-forest dark:text-cream transition"
              >
                Telegram <ExternalLink size={11} />
              </a>
              <a
                href={getFacebookShareUrl(shareUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-forest/5 hover:bg-forest/10 dark:bg-white/10 dark:hover:bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-forest dark:text-cream transition"
              >
                Facebook <ExternalLink size={11} />
              </a>
              <a
                href={getTwitterShareUrl(shareUrl, activeOption.title)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-forest/5 hover:bg-forest/10 dark:bg-white/10 dark:hover:bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-forest dark:text-cream transition"
              >
                X <ExternalLink size={11} />
              </a>
            </div>

            <button
              type="button"
              onClick={() => setShowQr((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-full border border-forest/15 dark:border-white/15 px-3 py-1.5 text-[11px] font-bold text-forest dark:text-cream hover:bg-forest/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <QrCode size={13} />
              <span>{showQr ? "Hide QR" : "QR Code"}</span>
            </button>
          </div>

          {/* QR Code Panel */}
          {showQr && (
            <div className="rounded-2xl bg-white dark:bg-white/5 border border-forest/10 dark:border-white/10 p-4 flex flex-col items-center gap-3 text-center">
              {qrDataUrl ? (
                <>
                  <div className="rounded-2xl border border-forest/10 bg-[#fffaf0] p-2.5 shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={`QR code for ${activeOption.title}`}
                      className="size-44 rounded-lg"
                    />
                  </div>
                  <p className="text-[11px] text-ink/60 dark:text-cream/60 max-w-xs">
                    Scan to open this link directly. Great for product boxes, WhatsApp Status, or workshop cards.
                  </p>
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="inline-flex items-center gap-1.5 rounded-full bg-forest text-white hover:bg-leaf px-4 py-2 text-xs font-bold transition cursor-pointer"
                  >
                    <Download size={14} /> Download QR Image
                  </button>
                </>
              ) : (
                <p className="text-xs text-ink/50 dark:text-cream/50 py-6">Generating QR code...</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}

interface ShareTriggerButtonProps {
  label?: string;
  heading?: string;
  options: ShareOption[];
  initialOptionId?: string;
  className?: string;
  iconSize?: number;
  ariaLabel?: string;
  children?: React.ReactNode;
}

export function ShareTriggerButton({
  label = "Share",
  heading = "Share Link",
  options,
  initialOptionId,
  className,
  iconSize = 15,
  ariaLabel,
  children,
}: ShareTriggerButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={ariaLabel || label}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] cursor-pointer",
          className
        )}
      >
        {children ?? (
          <>
            <Share2 size={iconSize} />
            {label ? <span>{label}</span> : null}
          </>
        )}
      </button>

      <ShareSheetModal
        isOpen={open}
        onClose={() => setOpen(false)}
        heading={heading}
        options={options}
        initialOptionId={initialOptionId}
      />
    </>
  );
}
