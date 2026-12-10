"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";

export function ScrollToTop() {
  const [visible, setVisible] = useState(false);
  const lastScrollY = useRef(0);
  const hideTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    function handleScroll() {
      const currentScrollY = window.scrollY;

      // Reset auto-hide timer whenever scrolling
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }

      // If user is at or near the very top, keep it hidden
      if (currentScrollY < 180) {
        setVisible(false);
        lastScrollY.current = currentScrollY;
        return;
      }

      // Check if user is scrolling upward
      if (currentScrollY < lastScrollY.current - 8) {
        setVisible(true);

        // Auto-disappear after 5 seconds of inactivity
        hideTimerRef.current = setTimeout(() => {
          setVisible(false);
        }, 5000);
      } else if (currentScrollY > lastScrollY.current + 12) {
        // Scrolling downward hides immediately
        setVisible(false);
      }

      lastScrollY.current = currentScrollY;
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  function scrollToTop() {
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
    setVisible(false);
  }

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Scroll to top"
      title="Scroll to top"
      className={`fixed bottom-5 right-5 z-40 grid size-10 place-items-center rounded-full bg-forest text-cream shadow-xl hover:bg-leaf dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-all duration-300 border border-white/20 active:scale-95 cursor-pointer ${
        visible
          ? "opacity-100 translate-y-0 pointer-events-auto scale-100"
          : "opacity-0 translate-y-3 pointer-events-none scale-90"
      }`}
    >
      <ArrowUp size={18} strokeWidth={2.5} />
    </button>
  );
}
