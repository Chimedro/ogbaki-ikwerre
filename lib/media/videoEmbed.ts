function extractYouTubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      return parsed.pathname.split("/").filter(Boolean)[0] ?? null;
    }

    if (host === "youtube.com" || host === "m.youtube.com") {
      if (parsed.pathname.startsWith("/embed/")) {
        return parsed.pathname.split("/")[2] ?? null;
      }
      const v = parsed.searchParams.get("v");
      if (v) return v;
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (parts[0] === "shorts" && parts[1]) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Converts common YouTube/Vimeo share links into embeddable iframe URLs, or
 * returns null when a direct video stream URL should use native `<video>`.
 */
export function getEmbeddableVideoUrl(url?: string | null): string | null {
  if (!url) return null;
  const ytId = extractYouTubeId(url);
  if (ytId) return `https://www.youtube.com/embed/${ytId}`;

  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "vimeo.com") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id && /^\d+$/.test(id)
        ? `https://player.vimeo.com/video/${id}`
        : null;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Returns an image thumbnail URL when a video link has one (e.g. YouTube).
 */
export function getVideoThumbnailUrl(url?: string | null): string | null {
  if (!url) return null;
  const ytId = extractYouTubeId(url);
  return ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;
}
