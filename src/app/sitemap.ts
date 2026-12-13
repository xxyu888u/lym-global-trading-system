import type { MetadataRoute } from "next";
const baseUrl = "https://lym-global-trading-system-li6902381-8583.vercel.app";
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    { url: baseUrl, lastModified, changeFrequency: "daily", priority: 1 },
    { url: baseUrl + "/advertise", lastModified, changeFrequency: "weekly", priority: 0.7 },
    { url: baseUrl + "/en", lastModified, changeFrequency: "daily", priority: 0.9 },
    { url: baseUrl + "/en/advertise", lastModified, changeFrequency: "weekly", priority: 0.7 }
  ];
}
