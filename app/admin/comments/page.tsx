import Link from "next/link";
import { Users2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAllAdminComments } from "@/app/actions/comments";
import { AdminCommentsClient } from "@/components/admin/admin-comments-client";

export const dynamic = "force-dynamic";

export default async function AdminCommentsPage() {
  const threads = await getAllAdminComments();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">
            Student Interaction
          </p>
          <h1 className="text-3xl font-black text-forest dark:text-cream">
            Course Comments &amp; Q&amp;A Moderation
          </h1>
          <p className="mt-1 text-sm text-ink/60 dark:text-cream/60">
            Reply directly to student questions across every course and lesson — students receive an instant notification.
          </p>
        </div>
        <Link href="/admin/community">
          <Button className="rounded-full bg-forest text-white hover:bg-leaf text-xs font-bold">
            <Users2 size={15} /> Batch Community Chat
          </Button>
        </Link>
      </div>

      <AdminCommentsClient initialThreads={threads} />
    </div>
  );
}
