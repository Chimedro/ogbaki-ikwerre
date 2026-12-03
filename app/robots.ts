import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/siteUrl";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/admin/",
          "/messages",
          "/notifications",
          "/profile",
          "/auth",
          "/pwa-icon/",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
