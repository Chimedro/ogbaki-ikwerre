import { unwrapRelation, type MemberStatus } from "@/types/database";

export const STATUS_BG_COLORS = [
  { hex: "#065f46", label: "Ikwerre Emerald" },
  { hex: "#1e40af", label: "Royal Blue" },
  { hex: "#6b21a8", label: "Deep Plum" },
  { hex: "#b45309", label: "Sunset Amber" },
  { hex: "#9f1239", label: "Crimson" },
  { hex: "#111827", label: "Midnight" },
] as const;

export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 45 * 1024 * 1024;

export interface StatusAuthorGroup {
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  statuses: MemberStatus[];
  latestAt: number;
  hasUnviewed: boolean;
}

export function normalizeStatusUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname.includes(".")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getLinkDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "External Link";
  }
}

export function getYouTubeThumbnailUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    let videoId: string | null = null;
    if (host === "youtu.be") {
      videoId = parsed.pathname.replace(/^\/+/, "").split("/")[0] || null;
    } else if (host.includes("youtube.com")) {
      if (parsed.pathname.startsWith("/shorts/")) {
        videoId = parsed.pathname.replace("/shorts/", "").split("/")[0] || null;
      } else if (parsed.pathname.startsWith("/live/")) {
        videoId = parsed.pathname.replace("/live/", "").split("/")[0] || null;
      } else {
        videoId = parsed.searchParams.get("v");
      }
    }
    if (!videoId || !/^[a-zA-Z0-9_-]{6,}$/.test(videoId)) return null;
    return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  } catch {
    return null;
  }
}

export function formatStatusAge(createdAt: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(createdAt).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export function formatRemaining24h(expiresAt: string): string {
  const diffMs = Math.max(0, new Date(expiresAt).getTime() - Date.now());
  const totalMins = Math.ceil(diffMs / 60000);
  if (totalMins <= 60) return `${Math.max(1, totalMins)}m left`;
  const hrs = Math.ceil(totalMins / 60);
  return `${hrs}h left`;
}

export function splitTextWithUrls(
  text: string
): Array<{ text: string; href: string | null }> {
  const parts = text.split(/(https?:\/\/[^\s]+)/gi);
  return parts
    .filter((p) => p.length > 0)
    .map((part) => {
      if (/^https?:\/\/[^\s]+$/i.test(part)) {
        return { text: part, href: part };
      }
      return { text: part, href: null };
    });
}

export function groupStatusesByAuthor(
  statuses: MemberStatus[],
  currentUserId: string,
  viewedStatusIds: Set<string>,
  nowMs = Date.now()
): {
  myStatuses: MemberStatus[];
  friendGroups: StatusAuthorGroup[];
} {
  const active = statuses.filter(
    (s) => new Date(s.expires_at).getTime() > nowMs
  );

  const myStatuses = active
    .filter((s) => s.author_id === currentUserId)
    .sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

  const byAuthor = new Map<string, MemberStatus[]>();
  for (const status of active) {
    if (status.author_id === currentUserId) continue;
    const list = byAuthor.get(status.author_id) ?? [];
    list.push(status);
    byAuthor.set(status.author_id, list);
  }

  const friendGroups: StatusAuthorGroup[] = [];
  for (const [authorId, list] of byAuthor.entries()) {
    list.sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    const firstProfile = unwrapRelation(list[0]?.profiles);
    const latestAt = Math.max(
      ...list.map((s) => new Date(s.created_at).getTime())
    );
    const hasUnviewed = list.some((s) => !viewedStatusIds.has(s.id));

    friendGroups.push({
      authorId,
      authorName: firstProfile?.display_name || "Community Member",
      authorAvatar: firstProfile?.avatar_url ?? null,
      statuses: list,
      latestAt,
      hasUnviewed,
    });
  }

  friendGroups.sort((a, b) => {
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    return b.latestAt - a.latestAt;
  });

  return { myStatuses, friendGroups };
}
