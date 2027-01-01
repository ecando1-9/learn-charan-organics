import { NextRequest, NextResponse } from "next/server";
import { getPublishedCourses } from "@/lib/course-data";

export const revalidate = 300;

const ALLOWED_ORIGINS = new Set([
  "https://charanorganics.com",
  "https://www.charanorganics.com",
  "http://localhost:3000",
]);

function getCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Origin",
  };

  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}

export async function OPTIONS(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return new NextResponse(null, { status: 403 });
  }
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(origin),
  });
}

export async function GET(req: NextRequest) {
  const origin = req.headers.get("origin");
  const headers = getCorsHeaders(origin);

  try {
    const allCourses = await getPublishedCourses();

    const courses = allCourses
      .filter((c) => Number(c.price) > 0 && !c.isFree)
      .map((c) => ({
        id: c.id,
        slug: c.slug,
        title: c.title,
        price: Number(c.price),
        thumbnail_url: c.thumbnail || null,
        short_description: (c.description || "").trim().slice(0, 180),
      }));

    return NextResponse.json({ courses }, { status: 200, headers });
  } catch (err) {
    console.error("[GET /api/courses/public] Error:", err);
    return NextResponse.json(
      { error: "Unable to load courses right now." },
      { status: 500, headers: { "X-Content-Type-Options": "nosniff", "Vary": "Origin" } }
    );
  }
}
