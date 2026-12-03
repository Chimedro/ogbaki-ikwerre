export function getEmbedUrl(rawUrl: string | null | undefined): {
  type: "iframe" | "external";
  url: string;
} | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();

    if (host === "youtu.be") {
      const id = parsed.pathname.replace(/^\/+/, "").split("/")[0];
      if (id) {
        return {
          type: "iframe",
          url: `https://www.youtube.com/embed/${id}?autoplay=0`,
        };
      }
    }

    if (host.includes("youtube.com")) {
      if (parsed.pathname.startsWith("/embed/")) {
        return { type: "iframe", url: trimmed };
      }
      if (parsed.pathname.startsWith("/live/")) {
        const id = parsed.pathname.replace("/live/", "").split("/")[0];
        if (id) {
          return {
            type: "iframe",
            url: `https://www.youtube.com/embed/${id}?autoplay=0`,
          };
        }
      }
      const v = parsed.searchParams.get("v");
      if (v) {
        return {
          type: "iframe",
          url: `https://www.youtube.com/embed/${v}?autoplay=0`,
        };
      }
    }

    if (host.includes("vimeo.com")) {
      const id = parsed.pathname.split("/").filter(Boolean).pop();
      if (id && /^\d+$/.test(id)) {
        return {
          type: "iframe",
          url: `https://player.vimeo.com/video/${id}`,
        };
      }
    }

    return { type: "external", url: trimmed };
  } catch {
    return null;
  }
}
