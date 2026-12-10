import { getAllBanners } from "@/app/actions/banners";
import { createAdminClient } from "@/lib/supabase/admin";
import { BannersClient } from "@/components/admin/banners-client";

export const dynamic = "force-dynamic";

export default async function AdminBannersPage() {
  const admin = createAdminClient();

  const [banners, { data: courses }] = await Promise.all([
    getAllBanners(),
    admin
      .from("lms_courses")
      .select("id, title, slug")
      .order("sort_order", { ascending: true }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-black text-forest dark:text-cream">
            Banner Management
          </h1>
          <p className="mt-1 text-sm text-ink/60 dark:text-cream/60">
            Upload custom homepage hero banners, configure scheduling dates, and test responsive desktop/mobile previews.
          </p>
        </div>
      </div>

      <BannersClient
        initialBanners={banners}
        availableCourses={(courses ?? []).map((c: any) => ({
          id: c.id,
          title: c.title,
          slug: c.slug,
        }))}
      />
    </div>
  );
}
