"use client";

const EVENT_NAME = "charan:saved-pdfs-changed";
const CHANNEL_NAME = "charan-saved-pdfs";

export interface SavedPdfSyncDetail {
  courseSlug: string;
  pdfId: string;
  saved: boolean;
}

export function broadcastSavedPdfChange(detail: SavedPdfSyncDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail }));
  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(detail);
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel errors in restricted contexts
  }
}

export function subscribeSavedPdfChanges(
  handler: (detail: SavedPdfSyncDetail) => void
): () => void {
  if (typeof window === "undefined") return () => {};

  const onCustom = (e: Event) => {
    const custom = e as CustomEvent<SavedPdfSyncDetail>;
    if (custom?.detail) handler(custom.detail);
  };
  window.addEventListener(EVENT_NAME, onCustom);

  let ch: BroadcastChannel | null = null;
  try {
    if ("BroadcastChannel" in window) {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (e) => {
        if (e?.data) handler(e.data as SavedPdfSyncDetail);
      };
    }
  } catch {
    // ignore
  }

  return () => {
    window.removeEventListener(EVENT_NAME, onCustom);
    try {
      ch?.close();
    } catch {
      // ignore
    }
  };
}
