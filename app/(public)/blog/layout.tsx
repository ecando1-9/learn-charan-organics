import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Formulation Blog & Technical Guides",
  description:
    "Authoritative guides on organic cosmetic chemistry, cold-process soap saponification, Taila Paka herbal hair oil, natural preservatives, and starting a cosmetics brand in India.",
  path: "/blog",
  keywords: [
    "soap saponification guide",
    "ayurvedic hair oil formulation",
    "cosmetics license india",
    "charan organics blog",
    "organic cosmetic formulation guides",
  ],
});

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return children;
}
