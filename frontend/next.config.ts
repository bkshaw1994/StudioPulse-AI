import type { NextConfig } from "next";
import path from "path";

const rawApiInput = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").trim();
let apiOrigin = rawApiInput;
while (apiOrigin.endsWith("/")) {
  apiOrigin = apiOrigin.slice(0, -1);
}
try {
  apiOrigin = new URL(apiOrigin).origin;
} catch {
  // Keep trimmed fallback string if URL parsing fails
}

const isDev = process.env.NODE_ENV !== "production";
const localOrigins = isDev ? " http://localhost:8080 http://127.0.0.1:8080" : "";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname),
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "i.ytimg.com" },
      { protocol: "https", hostname: "yt3.ggpht.com" },
      { protocol: "https", hostname: "**.cdninstagram.com" },
      { protocol: "https", hostname: "**.fbcdn.net" },
    ],
  },
  headers() {
    return Promise.resolve([
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "base-uri 'self'",
              "frame-ancestors 'none'",
              "object-src 'none'",
              "form-action 'self'",
              `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
              "style-src 'self' 'unsafe-inline'",
              "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com",
              `connect-src 'self' ${apiOrigin}${localOrigins}`,
              "img-src 'self' data: blob: https://i.ytimg.com https://yt3.ggpht.com https://*.cdninstagram.com https://*.fbcdn.net",
              `media-src 'self' blob: ${apiOrigin}${localOrigins}`,
            ].join("; "),
          },
        ],
      },
    ]);
  },
};

export default nextConfig;
