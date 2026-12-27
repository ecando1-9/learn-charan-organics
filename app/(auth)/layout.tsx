import type { Metadata } from "next";
import { SiteHeader } from "@/components/layout/site-header";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-linen dark:bg-[#07140f] flex flex-col">
      <SiteHeader />
      <main className="flex-1 grid place-items-center p-4 pb-24 lg:pb-8">{children}</main>
    </div>
  );
}
