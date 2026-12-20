import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

const supabaseOrigin = URL.canParse(process.env.NEXT_PUBLIC_SUPABASE_URL || '')
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin
  : null;
const imageSources = ["'self'", "data:", "blob:", "https://cdn.discordapp.com", "https://lh3.googleusercontent.com",
  "https://i.ytimg.com", ...(supabaseOrigin && /^https?:/.test(supabaseOrigin) ? [supabaseOrigin] : [])];

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src ${imageSources.join(" ")}`,
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com https://drive.google.com",
  "media-src 'self' blob: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://discord.com",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Classic dynamic rendering: almost every page depends on the session cookie.
  cacheComponents: false,
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ["@electric-sql/pglite", "exceljs", "postgres"],
  outputFileTracingIncludes: {
    "/*": ["./db/migrations/**/*"],
    "/**": ["./db/migrations/**/*"],
  },
  experimental: {
    serverActions: { bodySizeLimit: "3mb" },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "cdn.discordapp.com" }],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
