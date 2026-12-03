import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSiteUrl } from "@/lib/siteUrl";

const STATIC_PUBLIC_ROUTES: Array<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}> = [
  { path: "", changeFrequency: "daily", priority: 1 },
  { path: "/explore", changeFrequency: "weekly", priority: 0.9 },
  { path: "/roots", changeFrequency: "weekly", priority: 0.9 },
  { path: "/people", changeFrequency: "daily", priority: 0.85 },
  { path: "/museum", changeFrequency: "daily", priority: 0.85 },
  { path: "/museum/map", changeFrequency: "weekly", priority: 0.75 },
  { path: "/stories", changeFrequency: "daily", priority: 0.85 },
  { path: "/exhibitions", changeFrequency: "weekly", priority: 0.8 },
  { path: "/timeline", changeFrequency: "weekly", priority: 0.8 },
  { path: "/language", changeFrequency: "daily", priority: 0.85 },
  { path: "/language/learn", changeFrequency: "weekly", priority: 0.85 },
  { path: "/feed", changeFrequency: "daily", priority: 0.8 },
  { path: "/youth", changeFrequency: "daily", priority: 0.85 },
  { path: "/organizations", changeFrequency: "weekly", priority: 0.75 },
  { path: "/meetings", changeFrequency: "weekly", priority: 0.7 },
  { path: "/leadership", changeFrequency: "weekly", priority: 0.7 },
  { path: "/projects", changeFrequency: "weekly", priority: 0.75 },
  { path: "/events", changeFrequency: "daily", priority: 0.75 },
  { path: "/opportunities", changeFrequency: "daily", priority: 0.75 },
  { path: "/marketplace", changeFrequency: "daily", priority: 0.7 },
  { path: "/search", changeFrequency: "weekly", priority: 0.6 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const siteUrl = getSiteUrl();
  const now = new Date();

  const entries: MetadataRoute.Sitemap = STATIC_PUBLIC_ROUTES.map((route) => ({
    url: `${siteUrl}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return entries;
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const [
      nodesRes,
      peopleRes,
      storiesRes,
      artifactsRes,
      exhibitionsRes,
      projectsRes,
      meetingsRes,
    ] = await Promise.all([
      supabase.from("lineage_nodes").select("slug, created_at").limit(1000),
      supabase.from("people").select("id").limit(1000),
      supabase.from("stories").select("id, created_at").limit(1000),
      supabase
        .from("artifacts")
        .select("id, created_at")
        .eq("status", "published")
        .or("visibility.is.null,visibility.eq.public")
        .limit(1000),
      supabase.from("exhibitions").select("id, created_at").limit(500),
      supabase.from("projects").select("id, created_at").limit(500),
      supabase.from("meetings").select("id").limit(500),
    ]);

    for (const node of nodesRes.data ?? []) {
      if (!node.slug) continue;
      entries.push({
        url: `${siteUrl}/explore/${encodeURIComponent(node.slug)}`,
        lastModified: node.created_at ? new Date(node.created_at) : now,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }

    for (const person of peopleRes.data ?? []) {
      entries.push({
        url: `${siteUrl}/people/${person.id}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }

    for (const story of storiesRes.data ?? []) {
      entries.push({
        url: `${siteUrl}/stories/${story.id}`,
        lastModified: story.created_at ? new Date(story.created_at) : now,
        changeFrequency: "monthly",
        priority: 0.75,
      });
    }

    for (const artifact of artifactsRes.data ?? []) {
      entries.push({
        url: `${siteUrl}/museum/${artifact.id}`,
        lastModified: artifact.created_at ? new Date(artifact.created_at) : now,
        changeFrequency: "monthly",
        priority: 0.75,
      });
    }

    for (const exhibition of exhibitionsRes.data ?? []) {
      entries.push({
        url: `${siteUrl}/exhibitions/${exhibition.id}`,
        lastModified: exhibition.created_at
          ? new Date(exhibition.created_at)
          : now,
        changeFrequency: "weekly",
        priority: 0.75,
      });
    }

    for (const project of projectsRes.data ?? []) {
      entries.push({
        url: `${siteUrl}/projects/${project.id}`,
        lastModified: project.created_at ? new Date(project.created_at) : now,
        changeFrequency: "weekly",
        priority: 0.65,
      });
    }

    for (const meeting of meetingsRes.data ?? []) {
      entries.push({
        url: `${siteUrl}/meetings/${meeting.id}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }
  } catch {
    // Fall back to static public routes if Supabase is unreachable during generation
  }

  return entries;
}
