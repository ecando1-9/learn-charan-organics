import { AboutAcademySection } from "@/components/home/about-academy-section";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "About Charan Organics Academy",
  description:
    "Learn about Charan Organics (charanorganics.com), our trademark registration under The Trademarks Act 1999, ayurvedic formulation heritage, and online manufacturing courses.",
  path: "/about",
  keywords: [
    "about charan organics",
    "charan organics trademark",
    "charan organics founder",
    "charan organics academy india",
  ],
});

export default function AboutPage() {
  return (
    <div className="py-6">
      <AboutAcademySection showFullDetails />
    </div>
  );
}
