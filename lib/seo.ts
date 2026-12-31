import type { Metadata } from "next";
import type { Course } from "@/lib/types";

export const SITE_URL = "https://learn.charanorganics.com";
export const SHOP_URL = "https://charanorganics.com";
export const BRAND_NAME = "Charan Organics Academy";
export const BRAND_LEGAL_NAME = "Charan Organics";
export const BRAND_LOGO_URL =
  "https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png";
export const SUPPORT_EMAIL = "orders@charanorganics.com";
export const SUPPORT_PHONE = "+918985482084";

export const SOCIAL_LINKS = [
  SHOP_URL,
  "https://www.youtube.com/@charanorganicsoapsvlogs",
  "https://www.youtube.com/@charanorganics",
  "https://www.instagram.com/charan_organics_cosmetics/",
  "https://www.instagram.com/charanorganics",
  "https://wa.me/918985482084",
];

export const DEFAULT_TITLE =
  "Learn Charan Organics | Charan Organics Academy – Natural Product Making Courses";

export const DEFAULT_DESCRIPTION =
  "Official learning academy by Charan Organics (charanorganics.com). Learn organic soap making, shampoo making, herbal hair oil, skincare formulation, candles, perfumes, incense sticks, detergents & natural cosmetic manufacturing online in Telugu, Hindi & English with certificates.";

export const DEFAULT_KEYWORDS: string[] = [
  "charan organics",
  "learn charan organics",
  "charan organics academy",
  "charan organics courses",
  "charan organics shop",
  "charan organics store",
  "charan organics ecommerce",
  "charan organics online classes",
  "charan organics soap making",
  "charan organics herbal courses",
  "organic product making courses india",
  "natural cosmetic formulation course",
  "soap making course online india",
  "cold process soap making course",
  "soap base making course",
  "herbal shampoo making course",
  "herbal hair oil making course",
  "ayurvedic skincare formulation course",
  "organic skincare course telugu",
  "organic skincare course hindi",
  "natural detergent making course",
  "candle making course india",
  "perfume making course india",
  "incense stick agarbatti making course",
  "cosmetic business training india",
  "free soap making classes online",
  "herbal cosmetic certification india",
  "diy organic products academy",
];

export function canonicalUrl(path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (normalized === "/") return SITE_URL;
  return `${SITE_URL}${normalized.replace(/\/+$/, "")}`;
}

export function buildPageMetadata({
  title,
  description,
  path,
  keywords,
  image,
  useSegmentOgImage = false,
  noIndex = false,
}: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  image?: string;
  useSegmentOgImage?: boolean;
  noIndex?: boolean;
}): Metadata {
  const url = canonicalUrl(path);
  const ogImages = useSegmentOgImage
    ? undefined
    : image
      ? [{ url: image, width: 1200, height: 630, alt: title }]
      : [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630, alt: BRAND_NAME }];

  return {
    title,
    description,
    keywords: keywords ? [...keywords, ...DEFAULT_KEYWORDS.slice(0, 10)] : undefined,
    alternates: {
      canonical: url,
      languages: {
        "en-IN": url,
        "x-default": url,
      },
    },
    openGraph: {
      title: `${title} | ${BRAND_NAME}`,
      description,
      url,
      siteName: BRAND_NAME,
      locale: "en_IN",
      type: "website",
      ...(ogImages ? { images: ogImages } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${BRAND_NAME}`,
      description,
      ...(ogImages ? { images: ogImages.map((img) => img.url) } : {}),
    },
    robots: noIndex
      ? {
          index: false,
          follow: false,
          googleBot: { index: false, follow: false },
        }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-video-preview": -1,
            "max-image-preview": "large",
            "max-snippet": -1,
          },
        },
  };
}

export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    "@id": `${SITE_URL}/#organization`,
    name: BRAND_NAME,
    alternateName: [
      "Learn Charan Organics",
      "Charan Organics",
      "Charan Organics Courses",
      "Charan Organics Online Classes",
    ],
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: BRAND_LOGO_URL,
    },
    image: `${SITE_URL}/opengraph-image`,
    description: DEFAULT_DESCRIPTION,
    email: SUPPORT_EMAIL,
    telephone: SUPPORT_PHONE,
    sameAs: SOCIAL_LINKS,
    areaServed: {
      "@type": "Country",
      name: "India",
    },
    parentOrganization: {
      "@type": "Organization",
      "@id": `${SHOP_URL}/#organization`,
      name: BRAND_LEGAL_NAME,
      alternateName: [
        "Charan Organics Shop",
        "Charan Organics Store",
        "Charan Organics E-Commerce",
      ],
      url: SHOP_URL,
      logo: BRAND_LOGO_URL,
    },
    contactPoint: {
      "@type": "ContactPoint",
      telephone: SUPPORT_PHONE,
      email: SUPPORT_EMAIL,
      contactType: "customer support",
      areaServed: "IN",
      availableLanguage: ["English", "Telugu", "Hindi"],
    },
  };
}

export function buildWebsiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: SITE_URL,
    name: "Learn Charan Organics – Charan Organics Academy",
    alternateName: [
      "Learn Charan Organics",
      "Charan Organics Academy",
      "Charan Organics Courses",
      "Charan Organics Shop Academy",
    ],
    description: DEFAULT_DESCRIPTION,
    inLanguage: "en-IN",
    publisher: {
      "@id": `${SITE_URL}/#organization`,
    },
  };
}

export function buildCourseJsonLd(course: Course) {
  const url = canonicalUrl(`/courses/${course.slug}`);
  const isFree = course.price === 0 || Boolean(course.isFree);
  const image = course.thumbnail?.startsWith("http")
    ? course.thumbnail
    : course.thumbnail?.startsWith("/")
      ? `${SITE_URL}${course.thumbnail}`
      : `${SITE_URL}/opengraph-image`;

  return {
    "@context": "https://schema.org",
    "@type": "Course",
    "@id": `${url}#course`,
    name: course.title,
    description: course.description,
    url,
    image,
    provider: {
      "@type": "EducationalOrganization",
      "@id": `${SITE_URL}/#organization`,
      name: BRAND_NAME,
      sameAs: [SITE_URL, SHOP_URL],
    },
    inLanguage: course.language || "English",
    educationalLevel: course.level || "Beginner",
    isAccessibleForFree: isFree,
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "Online",
      inLanguage: course.language || "English",
    },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "INR",
      price: isFree ? 0 : course.price,
      availability: course.isUpcoming
        ? "https://schema.org/PreOrder"
        : "https://schema.org/InStock",
      category: isFree ? "Free" : "Paid",
    },
  };
}

export function buildCourseListJsonLd(courses: Course[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Charan Organics Academy Courses",
    description:
      "Online organic and natural product manufacturing courses by Charan Organics.",
    numberOfItems: courses.length,
    itemListElement: courses.slice(0, 50).map((course, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: canonicalUrl(`/courses/${course.slug}`),
      name: course.title,
    })),
  };
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: canonicalUrl(item.path),
    })),
  };
}

export function buildFaqJsonLd(faqs: Array<{ question: string; answer: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export function buildReviewsJsonLd(
  reviews: Array<{
    id?: string;
    name: string;
    quote: string;
    rating?: number;
    created_at?: string;
  }>,
  aggregateStats?: { count: number; avg: number }
) {
  const validReviews = reviews.filter((r) => r.name && r.quote);
  const totalCount = aggregateStats?.count ?? validReviews.length;
  if (totalCount === 0) return null;

  const avg =
    aggregateStats && aggregateStats.count > 0
      ? Number(aggregateStats.avg.toFixed(1))
      : Number(
          (
            validReviews.reduce(
              (acc, r) => acc + Math.max(1, Math.min(5, r.rating || 5)),
              0
            ) / validReviews.length
          ).toFixed(1)
        );

  return {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    "@id": `${SITE_URL}/#organization`,
    name: BRAND_NAME,
    url: SITE_URL,
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: avg,
      bestRating: 5,
      worstRating: 1,
      reviewCount: totalCount,
    },
    ...(validReviews.length > 0
      ? {
          review: validReviews.slice(0, 10).map((r) => ({
            "@type": "Review",
            author: {
              "@type": "Person",
              name: r.name,
            },
            reviewBody: r.quote,
            reviewRating: {
              "@type": "Rating",
              ratingValue: Math.max(1, Math.min(5, r.rating || 5)),
              bestRating: 5,
              worstRating: 1,
            },
            ...(r.created_at ? { datePublished: r.created_at.slice(0, 10) } : {}),
          })),
        }
      : {}),
  };
}
