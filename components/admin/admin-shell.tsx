"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Award, BarChart3, BookOpen, CreditCard, ExternalLink, FileText, Globe, Home,
  Menu, MessageSquare, PlayCircle, ReceiptText, ShieldAlert, Users, Users2, Youtube,
  ShieldCheck, Sparkles, Megaphone, Image as ImageIcon, MessageSquareHeart, Settings, X
} from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { LogoutButton } from "@/components/logout-button";
import { NotificationsPopover } from "@/components/notifications-popover";
import { BunnyUploadProvider } from "@/components/admin/bunny-upload-context";
import { cn } from "@/lib/utils";

const logoUrl = "https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png";

type NavItem = {
  href: string;
  label: string;
  shortLabel?: string;
  icon: any;
  tone?: "amber";
};

type NavSection = {
  title: string;
  items: NavItem[];
};

const navSections: NavSection[] = [
  {
    title: "Academy & Promotions",
    items: [
      { href: "/admin", label: "Overview", icon: Home },
      { href: "/admin/courses", label: "Courses", icon: BookOpen },
      { href: "/admin/upcoming-courses", label: "Upcoming Courses", shortLabel: "Upcoming", icon: Sparkles },
      { href: "/admin/announcements", label: "Announcements", shortLabel: "Announce", icon: Megaphone },
      { href: "/admin/banners", label: "Banner Management", shortLabel: "Banners", icon: ImageIcon },
      { href: "/admin/reviews", label: "Student Reviews", shortLabel: "Reviews", icon: MessageSquareHeart },
    ],
  },
  {
    title: "Operations & Students",
    items: [
      { href: "/admin/students", label: "Students", icon: Users },
      { href: "/admin/enrollments", label: "Enrollments", icon: ReceiptText },
      { href: "/admin/payments", label: "Payments", icon: CreditCard },
      { href: "/admin/revenue", label: "Revenue", icon: BarChart3 },
      { href: "/admin/community", label: "Community", icon: Users2 },
      { href: "/admin/free-classes", label: "Free Classes", icon: Youtube },
      { href: "/admin/certificates", label: "Certificates", icon: Award },
      { href: "/admin/content", label: "Content", icon: FileText },
      { href: "/admin/comments", label: "Comments", icon: MessageSquare },
    ],
  },
  {
    title: "System & Analytics Tools",
    items: [
      { href: "/admin/settings", label: "Admin Settings", shortLabel: "Settings", icon: Settings, tone: "amber" },
      { href: "/admin/traffic", label: "Web Traffic", shortLabel: "Traffic", icon: Globe, tone: "amber" },
      { href: "/admin/analytics", label: "Video Analytics", shortLabel: "Analytics", icon: PlayCircle, tone: "amber" },
      { href: "/admin/logs", label: "System Logs", shortLabel: "Logs", icon: ShieldAlert, tone: "amber" },
    ],
  },
];

const allNavItems = navSections.flatMap((section) => section.items);

const mobileBottomItems: NavItem[] = [
  { href: "/admin", label: "Overview", icon: Home },
  { href: "/admin/courses", label: "Courses", icon: BookOpen },
  { href: "/admin/enrollments", label: "Enrollments", shortLabel: "Enroll", icon: ReceiptText },
  { href: "/admin/payments", label: "Payments", icon: CreditCard },
];

function isNavItemActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const activeItem = allNavItems.find((item) => isNavItemActive(pathname, item.href));
  const isMoreTabActive =
    Boolean(activeItem) && !mobileBottomItems.some((item) => item.href === activeItem?.href);

  // Close mobile drawer whenever route changes
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Lock body scroll and close on Escape while drawer is open
  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerOpen]);

  return (
    <BunnyUploadProvider>
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f4f7f1] dark:bg-[#07140f]">
      {/* Desktop Sidebar (xl+) */}
      <aside className="fixed left-0 top-0 hidden h-screen w-72 border-r border-forest/10 bg-white xl:flex flex-col dark:border-white/10 dark:bg-[#0c1f17] overflow-hidden z-30">
        {/* Sidebar top — brand logo */}
        <div className="shrink-0 px-5 pt-5 pb-4 border-b border-forest/8 dark:border-white/8">
          <BrandLogo href="/admin" />
        </div>

        {/* Scrollable nav area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {navSections.map((section, idx) => (
            <div
              key={section.title}
              className={idx > 0 ? "pt-2 border-t border-forest/10 dark:border-white/10" : undefined}
            >
              <p className="px-3 text-[10px] font-black uppercase tracking-wider text-forest/40 dark:text-cream/40 mb-2">
                {section.title}
              </p>
              <nav className="grid gap-1">
                {section.items.map((item) => {
                  const isActive = isNavItemActive(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-xs font-bold transition-all",
                        isActive
                          ? "bg-forest text-white shadow-sm dark:bg-emerald-600"
                          : "text-ink/70 hover:bg-linen hover:text-forest dark:text-cream/70 dark:hover:bg-white/10 dark:hover:text-cream"
                      )}
                    >
                      <item.icon
                        size={17}
                        className={
                          isActive
                            ? "text-white"
                            : item.tone === "amber"
                            ? "text-amber-600/70 dark:text-amber-400"
                            : "text-forest/70 dark:text-emerald-400"
                        }
                      />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>

        {/* Admin Profile Card (bottom of sidebar) */}
        <div className="shrink-0 border-t border-forest/10 dark:border-white/10 p-4">
          <div className="flex items-center gap-3 rounded-2xl bg-forest/5 dark:bg-white/5 px-4 py-3">
            <div className="relative size-10 shrink-0 overflow-hidden rounded-full bg-forest/10 dark:bg-white/10 border-2 border-forest/20 dark:border-white/20 flex items-center justify-center">
              <Image
                src={logoUrl}
                alt="Admin"
                width={36}
                height={36}
                className="h-full w-full object-contain p-0.5"
              />
            </div>
            <div className="flex-1 overflow-hidden">
              <p className="text-xs font-black text-forest dark:text-cream truncate flex items-center gap-1">
                <ShieldCheck size={11} className="text-leaf shrink-0" />
                Administrator
              </p>
              <p className="text-[10px] font-semibold text-ink/50 dark:text-cream/50 truncate">
                Charan Organics Academy
              </p>
            </div>
            <LogoutButton iconOnly />
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="min-w-0 max-w-full xl:pl-72">
        {/* Top Header */}
        <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-2 border-b border-forest/10 bg-[#f4f7f1]/95 px-3.5 backdrop-blur-xl sm:px-6 dark:border-white/10 dark:bg-[#07140f]/95">
          <div className="flex items-center gap-2.5 min-w-0 xl:hidden">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open all admin tabs"
              aria-expanded={drawerOpen}
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-forest/15 bg-white text-forest shadow-2xs transition hover:bg-forest/5 active:scale-95 dark:border-white/15 dark:bg-white/10 dark:text-cream cursor-pointer"
            >
              <Menu size={20} />
            </button>
            <BrandLogo href="/admin" compact />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-clay leading-none">
                Admin Panel
              </p>
              <p className="font-black text-forest dark:text-cream text-sm leading-tight truncate">
                {activeItem?.label ?? "Dashboard"}
              </p>
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-3">
            <div className="grid size-8 place-items-center rounded-full bg-forest/10 dark:bg-white/10">
              <ShieldCheck size={16} className="text-forest dark:text-leaf" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-clay leading-none">Secure Admin</p>
              <p className="font-black text-forest dark:text-cream text-sm leading-tight">Charan LMS Operations</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <NotificationsPopover />
            <Link
              href="/"
              className="rounded-full bg-forest px-3 sm:px-4 py-2 text-xs font-bold text-white hover:bg-moss transition shadow-sm whitespace-nowrap"
            >
              View site
            </Link>
            <div className="hidden sm:block">
              <LogoutButton />
            </div>
          </div>
        </header>

        {/* Mobile / Tablet Scrollable Quick-Tabs Strip (all 19 tabs reachable in 1 swipe) */}
        <div className="xl:hidden border-b border-forest/10 bg-white/85 backdrop-blur-md dark:border-white/10 dark:bg-[#0c1f17]/90 px-3.5 py-2.5 overflow-x-auto no-scrollbar w-full max-w-full">
          <div className="flex items-center gap-1.5 min-w-max">
            {allNavItems.map((item) => {
              const isActive = isNavItemActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition whitespace-nowrap",
                    isActive
                      ? "bg-forest text-white shadow-xs dark:bg-emerald-600"
                      : "bg-forest/[0.04] text-ink/75 border border-forest/10 hover:text-forest dark:bg-white/5 dark:text-cream/75 dark:border-white/10"
                  )}
                >
                  <item.icon
                    size={13}
                    className={
                      isActive
                        ? "text-white"
                        : item.tone === "amber"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-forest/70 dark:text-emerald-400"
                    }
                  />
                  <span>{item.shortLabel ?? item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="min-w-0 max-w-full px-3.5 py-5 pb-28 sm:px-6 lg:px-8 xl:pb-10">
          {children}
        </div>
      </main>

      {/* Mobile & Tablet Full Admin Drawer (all 19 tabs + logout) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[60] xl:hidden">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs touch-none"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />

          {/* Slide-over Panel */}
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation menu"
            className="fixed left-0 top-0 bottom-0 z-[61] flex h-[100dvh] w-[min(21rem,88vw)] flex-col bg-white shadow-2xl border-r border-forest/10 dark:bg-[#0c1f17] dark:border-white/10 animate-in slide-in-from-left duration-200"
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3.5 border-b border-forest/10 dark:border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandLogo href="/admin" compact />
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-wider text-leaf">
                    Admin Menu
                  </p>
                  <p className="text-xs font-black text-forest dark:text-cream truncate">
                    All {allNavItems.length} Sections
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close admin menu"
                className="grid size-9 place-items-center rounded-xl bg-forest/5 text-forest hover:bg-forest/10 dark:bg-white/10 dark:text-cream transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {navSections.map((section, idx) => (
                <div
                  key={section.title}
                  className={idx > 0 ? "pt-3 border-t border-forest/10 dark:border-white/10" : undefined}
                >
                  <p className="px-2.5 text-[10px] font-black uppercase tracking-wider text-forest/45 dark:text-cream/45 mb-2">
                    {section.title}
                  </p>
                  <nav className="grid gap-1">
                    {section.items.map((item) => {
                      const isActive = isNavItemActive(pathname, item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setDrawerOpen(false)}
                          className={cn(
                            "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition",
                            isActive
                              ? "bg-forest text-white shadow-xs dark:bg-emerald-600"
                              : "text-ink/80 hover:bg-linen hover:text-forest dark:text-cream/80 dark:hover:bg-white/10"
                          )}
                        >
                          <item.icon
                            size={17}
                            className={
                              isActive
                                ? "text-white"
                                : item.tone === "amber"
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-forest/70 dark:text-emerald-400"
                            }
                          />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      );
                    })}
                  </nav>
                </div>
              ))}
            </div>

            {/* Footer actions inside drawer */}
            <div className="shrink-0 border-t border-forest/10 dark:border-white/10 p-4 space-y-2.5 bg-linen/40 dark:bg-white/[0.02]">
              <div className="flex items-center justify-between gap-2">
                <Link
                  href="/"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-forest/15 bg-white px-3.5 py-2 text-xs font-bold text-forest hover:bg-forest/5 dark:border-white/15 dark:bg-white/10 dark:text-cream transition"
                >
                  <ExternalLink size={14} /> View Public Site
                </Link>
                <LogoutButton />
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (4 Core Actions + All Tabs Drawer Trigger) */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 grid grid-cols-5 gap-1 border-t border-forest/10 bg-white/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur-xl xl:hidden dark:border-white/10 dark:bg-[#0c1f17]/95">
        {mobileBottomItems.map((item) => {
          const isActive = isNavItemActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center gap-1 rounded-2xl px-1 py-1.5 text-[10px] font-semibold transition",
                isActive ? "text-leaf font-bold" : "text-forest/70 dark:text-cream/70"
              )}
            >
              <item.icon size={18} />
              <span className="truncate max-w-full">{item.shortLabel ?? item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className={cn(
            "flex flex-col items-center gap-1 rounded-2xl px-1 py-1.5 text-[10px] font-semibold transition cursor-pointer",
            drawerOpen || isMoreTabActive
              ? "text-leaf font-bold"
              : "text-forest/70 dark:text-cream/70"
          )}
        >
          <Menu size={18} />
          <span className="truncate max-w-full">All Tabs</span>
        </button>
      </nav>
    </div>
    </BunnyUploadProvider>
  );
}
