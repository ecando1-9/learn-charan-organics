import type { MetadataRoute } from "next";
import { BRAND_LOGO_URL, BRAND_NAME, DEFAULT_DESCRIPTION } from "@/lib/seo";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${BRAND_NAME} – Learn Charan Organics`,
    short_name: "Learn Charan",
    description: DEFAULT_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: "#f7f3eb",
    theme_color: "#12382a",
    lang: "en-IN",
    categories: ["education", "lifestyle", "business"],
    icons: [
      {
        src: BRAND_LOGO_URL,
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
