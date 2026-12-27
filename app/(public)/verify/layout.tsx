import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Verify Certificate",
  description:
    "Verify the authenticity of digital diplomas and course completion certificates issued by Charan Organics Academy using the credential serial number.",
  path: "/verify",
  keywords: [
    "charan organics certificate verify",
    "verify charan organics diploma",
  ],
});

export default function VerifyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
