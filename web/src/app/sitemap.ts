import type { MetadataRoute } from "next";
import { BRANDS, SITE } from "@/data/site";

// Static pages and brand pages. Model pages are discovered through brand-page links.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE.url}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE.url}/sell`, changeFrequency: "weekly", priority: 0.9 },
    ...BRANDS.map((b) => ({ url: `${SITE.url}/sell/${b.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
  ];
}
