import { createClient } from "@/lib/supabase/server";
import { claimPreEnrollments } from "@/lib/pre-enrollments";
import { getUserAccessiblePdfLibrary } from "@/lib/saved-pdfs";
import { PdfLibraryClient } from "@/components/pdfs/pdf-library-client";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "My Course PDFs & Saved Guides",
  description: "View-only formulation PDFs and saved course study guides for enrolled Charan Organics Academy students.",
  path: "/pdfs",
  noIndex: true,
});

export default async function PdfsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return <PdfLibraryClient isLoggedIn={false} initialAccessiblePdfs={[]} />;
  }

  try {
    await claimPreEnrollments(user);
  } catch {
    // non-fatal
  }

  const library = await getUserAccessiblePdfLibrary(user.id, user.email);

  return (
    <PdfLibraryClient
      isLoggedIn={true}
      viewerEmail={user.email}
      initialAccessiblePdfs={library.accessiblePdfs}
    />
  );
}
