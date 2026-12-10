import { createClient } from "@/lib/supabase/server";
import { claimPreEnrollments } from "@/lib/pre-enrollments";
import { getUserAccessiblePdfLibrary } from "@/lib/saved-pdfs";
import { PdfLibraryClient } from "@/components/pdfs/pdf-library-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "My Course PDFs & Saved Guides",
  description: "View-only formulation PDFs and saved course study guides.",
};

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
