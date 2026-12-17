import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  let siteUrl = (process.env.NEXT_PUBLIC_MARKETING_URL || "https://studiopulse-ai.vercel.app").trim();
  while (siteUrl.endsWith("/")) {
    siteUrl = siteUrl.slice(0, -1);
  }
  return [
    {
      url: `${siteUrl}/`,
      lastModified: "2026-12-17",
      changeFrequency: "weekly",
      priority: 1,
      images: [`${siteUrl}/og-preview.svg`],
    },
  ];
}
