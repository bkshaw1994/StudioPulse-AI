import type { NextConfig } from "next";
import path from "path";

const apiOrigin = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "base-uri 'self'",
              "frame-ancestors 'none'",
              "object-src 'none'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              `connect-src 'self' ${apiOrigin} http://localhost:8080 http://127.0.0.1:8080`,
              "img-src 'self' data: blob: https://i.ytimg.com https://yt3.ggpht.com",
              "media-src 'self' blob: http://localhost:8080 http://127.0.0.1:8080",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
