"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

export function RevenueRefreshBar({ updatedAtIso }: { updatedAtIso: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [lastLabel, setLastLabel] = useState("");

  useEffect(() => {
    try {
      setLastLabel(
        new Date(updatedAtIso).toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    } catch {
      setLastLabel("Just now");
    }
  }, [updatedAtIso]);

  // Auto-refresh once whenever the admin returns to this browser tab (0 idle polling cost)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        startTransition(() => {
          router.refresh();
        });
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  function handleRefresh() {
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
        <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
        Live Data
      </span>
      {lastLabel && (
        <span className="text-[11px] font-medium text-ink/50 dark:text-cream/50">
          Updated {lastLabel} IST
        </span>
      )}
      <button
        type="button"
        onClick={handleRefresh}
        disabled={isPending}
        className="inline-flex items-center gap-1.5 rounded-xl border border-forest/15 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-forest/5 dark:hover:bg-white/10 px-3.5 py-2 text-xs font-bold text-forest dark:text-cream transition cursor-pointer disabled:opacity-60"
      >
        <RefreshCw size={13} className={isPending ? "animate-spin" : ""} />
        <span>{isPending ? "Refreshing..." : "Refresh"}</span>
      </button>
    </div>
  );
}
