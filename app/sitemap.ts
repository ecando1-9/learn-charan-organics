import type { MetadataRoute } from "next";
import { getPublishedCourses } from "@/lib/course-data";
import { SITE_URL } from "@/lib/seo";

export const dynamic = "force-dynamic";

type StaticEntry = {
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
};

const STATIC_ROUTES: StaticEntry[] = [
  { path: "", changeFrequency: "daily", priority: 1.0 },
  { path: "/courses", changeFrequency: "daily", priority: 0.95 },
  { path: "/free-classes", changeFrequency: "weekly", priority: 0.9 },
  { path: "/about", changeFrequency: "monthly", priority: 0.8 },
  { path: "/instructors", changeFrequency: "monthly", priority: 0.75 },
  { path: "/testimonials", changeFrequency: "weekly", priority: 0.8 },
  { path: "/blog", changeFrequency: "weekly", priority: 0.85 },
  { path: "/faq", changeFrequency: "monthly", priority: 0.75 },
  { path: "/contact", changeFrequency: "monthly", priority: 0.7 },
  { path: "/enroll", changeFrequency: "weekly", priority: 0.8 },
  { path: "/verify", changeFrequency: "monthly", priority: 0.5 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.3 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.3 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  let courses: Awaited<ReturnType<typeof getPublishedCourses>> = [];

  try {
    courses = await getPublishedCourses();
  } catch (err) {
    console.warn("[sitemap] Failed to load published courses:", err);
  }

  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const seenSlugs = new Set<string>();
  const courseEntries: MetadataRoute.Sitemap = courses
    .filter((course) => {
      if (!course.slug || seenSlugs.has(course.slug)) return false;
      seenSlugs.add(course.slug);
      return true;
    })
    .map((course) => {
      const parsedDate = course.createdAt ? new Date(course.createdAt) : now;
      const lastModified = Number.isNaN(parsedDate.getTime()) ? now : parsedDate;
      const thumb = course.thumbnail;
      const validImage =
        thumb && thumb.startsWith("https://") && !thumb.includes("&")
          ? thumb
          : thumb && thumb.startsWith("/") && !thumb.endsWith(".svg")
            ? `${SITE_URL}${thumb}`
            : undefined;

      return {
        url: `${SITE_URL}/courses/${encodeURIComponent(course.slug)}`,
        lastModified,
        changeFrequency: "weekly",
        priority: course.featured ? 0.9 : 0.85,
        ...(validImage ? { images: [validImage] } : {}),
      };
    });

  return [...staticEntries, ...courseEntries];
}
