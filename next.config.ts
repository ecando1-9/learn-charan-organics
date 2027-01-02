import type { NextConfig } from "next";

const securityHeaders = [
  // Prevent clickjacking — no one can embed your site in an iframe
  { key: "X-Frame-Options", value: "DENY" },
  // Stop browsers from sniffing MIME types
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Enable XSS filter in older browsers
  { key: "X-XSS-Protection", value: "1; mode=block" },
  // Don't send referrer info to external sites
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Prevent access to device camera/mic/location from the site (allow payment for Cashfree Checkout)
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Force HTTPS for 1 year (enable on production only)
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  // Content Security Policy — blocks XSS, data injection, rogue scripts
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // Scripts: self + Bunny player + Cashfree Checkout SDK + inline scripts Next.js needs
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://iframe.mediadelivery.net https://cdn.jsdelivr.net https://sdk.cashfree.com",
      // Styles: self + inline
      "style-src 'self' 'unsafe-inline'",
      // Images: self + Unsplash + Pexels + Pixabay + YouTube + Cloudflare R2 + Cloudinary (legacy) + Bunny CDN + Cashfree + data URIs
      "img-src 'self' data: blob: https://images.pexels.com https://cdn.pixabay.com https://images.unsplash.com https://unsplash.com https://img.youtube.com https://media.charanorganics.com https://*.r2.dev https://*.r2.cloudflarestorage.com https://res.cloudinary.com https://*.b-cdn.net https://i.ytimg.com https://*.cashfree.com",
      // Fonts: self
      "font-src 'self' data:",
      // Iframes: self/blob for compatible PDF fallback + Bunny Stream embed + YouTube nocookie + Cashfree Checkout
      "frame-src 'self' blob: https://iframe.mediadelivery.net https://www.youtube-nocookie.com https://www.youtube.com https://sdk.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://payments.cashfree.com https://payments-test.cashfree.com",
      // API/fetch calls: self + Supabase + R2 + Bunny (including direct TUS video uploads) + Cashfree
      `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://media.charanorganics.com https://*.r2.dev https://*.r2.cloudflarestorage.com https://api.bunny.net https://video.bunnycdn.com https://api.cashfree.com https://sandbox.cashfree.com https://sdk.cashfree.com https://payments.cashfree.com https://payments-test.cashfree.com`,
      // Media files (video/audio)
      "media-src 'self' blob: https://*.b-cdn.net",
      // Workers
      "worker-src 'self' blob:",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },

  // Handle accidental URL-encoded {{1}} prefix in approved Meta WhatsApp button URLs
  // (e.g. https://learn.charanorganics.com/%7B%7B1%7D%7Dgo/whatsapp/<slug>) at CDN edge (0 serverless cost).
  async redirects() {
    const waPrefix = ":prefix(%7B%7B1%7D%7D|%7b%7b1%7d%7d|\\{\\{1\\}\\})";
    return [
      {
        source: `/${waPrefix}go/whatsapp/:slug`,
        destination: "/go/whatsapp/:slug",
        permanent: false,
      },
      {
        source: `/${waPrefix}courses/:slug`,
        destination: "/courses/:slug",
        permanent: false,
      },
      {
        source: `/${waPrefix}courses`,
        destination: "/courses",
        permanent: false,
      },
      {
        source: `/${waPrefix}learn/:slug/:lesson`,
        destination: "/learn/:slug/:lesson",
        permanent: false,
      },
      {
        source: `/${waPrefix}dashboard/courses`,
        destination: "/dashboard/courses",
        permanent: false,
      },
    ];
  },

  // Security headers applied to page & API routes (excluding static assets)
  async headers() {
    return [
      {
        source: "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|manifest.webmanifest|opengraph-image|twitter-image).*)",
        headers: securityHeaders,
      },
    ];
  },

  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86400,
    remotePatterns: [
      { protocol: "https", hostname: "images.pexels.com" },
      { protocol: "https", hostname: "cdn.pixabay.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "img.youtube.com" },
      { protocol: "https", hostname: "media.charanorganics.com" },
      { protocol: "https", hostname: "*.r2.dev" },
      { protocol: "https", hostname: "*.r2.cloudflarestorage.com" },
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "*.b-cdn.net" },
    ],
  },
};

export default nextConfig;
