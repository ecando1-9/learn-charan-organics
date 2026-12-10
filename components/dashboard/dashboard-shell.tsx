"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Award, BookOpen, FileText, Home, Settings, Users2 } from "lucide-react";
import { SiteHeader } from "@/components/layout/site-header";
import { cn } from "@/lib/utils";

const dashboardNav = [
  { href: "/dashboard", label: "Overview", icon: Home },
  { href: "/dashboard/courses", label: "My Learning", icon: BookOpen },
  { href: "/pdfs", label: "Course PDFs", icon: FileText },
  { href: "/community", label: "Community", icon: Users2 },
  { href: "/dashboard/certificates", label: "Certificates", icon: Award },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isCommunity = pathname?.startsWith("/community");

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-linen dark:bg-[#07140f] flex flex-col">
      {/* 1. Global Academy Main Header on all dashboard & community pages */}
      <SiteHeader />

      <div className="flex-1 flex w-full min-w-0">
        {/* 2. Desktop Sidebar (sits cleanly under SiteHeader) */}
        <aside className="fixed left-0 top-16 hidden h-[calc(100vh-4rem)] w-72 border-r border-forest/10 bg-white/85 p-5 backdrop-blur-xl lg:flex flex-col justify-between dark:border-white/10 dark:bg-[#0a1d15]/90 z-30 overflow-y-auto">
          <div>
            <div className="px-3.5 py-3 rounded-2xl bg-forest/[0.04] dark:bg-white/[0.04] mb-5 border border-forest/10 dark:border-white/10">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-leaf">Student Portal</p>
              <h2 className="font-black text-forest dark:text-cream text-base mt-0.5">Learning Workspace</h2>
            </div>
            <nav className="grid gap-1">
              {dashboardNav.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/dashboard" && pathname?.startsWith(item.href));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold transition",
                      isActive
                        ? "bg-forest text-cream shadow-xs dark:bg-emerald-600 dark:text-white"
                        : "text-ink/70 hover:bg-forest/5 hover:text-forest dark:text-cream/70 dark:hover:bg-white/10 dark:hover:text-white"
                    )}
                  >
                    <item.icon size={17} /> {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-forest/10 dark:border-white/10 text-[11px] font-medium text-ink/45 dark:text-cream/45">
            Charan Organics Academy LMS
          </div>
        </aside>

        {/* 3. Main Content Area */}
        <main className="flex-1 lg:pl-72 w-full min-w-0 max-w-full">
          {/* Quick pill tabs on mobile for non-community dashboard pages */}
          {!isCommunity && (
            <div className="lg:hidden border-b border-forest/10 bg-white/80 backdrop-blur-md dark:border-white/10 dark:bg-[#07140f]/90 px-3.5 py-2.5 overflow-x-auto no-scrollbar w-full max-w-full">
              <div className="flex items-center gap-1.5 min-w-max">
                {dashboardNav.map((item) => {
                  const isActive =
                    pathname === item.href ||
                    (item.href !== "/dashboard" && pathname?.startsWith(item.href));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition whitespace-nowrap",
                        isActive
                          ? "bg-forest text-white dark:bg-emerald-600 shadow-xs"
                          : "bg-forest/[0.04] text-ink/75 dark:bg-white/5 dark:text-cream/75 border border-forest/10 dark:border-white/10"
                      )}
                    >
                      <item.icon size={13} />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Page content */}
          <div
            className={cn(
              isCommunity
                ? "p-0 w-full min-w-0"
                : "mx-auto w-full max-w-6xl min-w-0 px-3.5 py-5 sm:px-6 lg:px-8 sm:py-7 pb-24 sm:pb-28 lg:pb-10"
            )}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
