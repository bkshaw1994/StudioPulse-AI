import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  let siteUrl = (process.env.NEXT_PUBLIC_MARKETING_URL || "https://studiopulse-ai.vercel.app").trim();
  while (siteUrl.endsWith("/")) {
    siteUrl = siteUrl.slice(0, -1);
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
