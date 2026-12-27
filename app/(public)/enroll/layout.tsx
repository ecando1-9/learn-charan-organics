import { Suspense } from "react";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Enroll in Courses",
  description:
    "Select organic soap, shampoo, herbal hair oil, and skincare formulation courses and enroll securely online on Charan Organics Academy.",
  path: "/enroll",
  keywords: [
    "enroll charan organics",
    "charan organics course fees",
    "join soap making course india",
  ],
});

export default function EnrollLayout({ children }: { children: React.ReactNode }) {
  return <Suspense>{children}</Suspense>;
}
