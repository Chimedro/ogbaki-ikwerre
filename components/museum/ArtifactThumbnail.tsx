"use client";

import { useState } from "react";
import { getVideoThumbnailUrl } from "@/lib/media/videoEmbed";
import type { Artifact } from "@/types/database";

interface ArtifactThumbnailProps {
  artifact: Pick<
    Artifact,
    "title" | "artifact_type" | "file_url" | "external_media_url"
  >;
  className?: string;
}

/**
 * Displays a visual preview for photographs, cultural objects, uploaded video
 * clips (capturing a frame cleanly), YouTube thumbnails, audio, and documents.
 */
export default function ArtifactThumbnail({
  artifact,
  className = "h-56 w-full",
}: ArtifactThumbnailProps) {
  const [videoFailed, setVideoFailed] = useState(false);

  const artType = artifact.artifact_type || "photograph";
  const mediaSrc = artifact.external_media_url || artifact.file_url;
  const lowerSrc = (mediaSrc || "").toLowerCase().split("?")[0];
  const isVideo =
    artType === "video" ||
    /\.(mp4|webm|mov|m4v)$/.test(lowerSrc) ||
    Boolean(getVideoThumbnailUrl(mediaSrc));
  const isAudio =
    artType === "audio" || /\.(mp3|wav|ogg|m4a|aif|aiff)$/.test(lowerSrc);
  const isDoc =
    artType === "document" ||
    (artifact.file_url?.toLowerCase().endsWith(".pdf") ?? false);

  const ytThumb = isVideo ? getVideoThumbnailUrl(mediaSrc) : null;

  return (
    <div
      className={`${className} bg-gray-900 relative overflow-hidden flex items-center justify-center`}
    >
      {isVideo ? (
        ytThumb ? (
          <>
            <img
              src={ytThumb}
              alt={artifact.title}
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div className="relative z-10 w-12 h-12 rounded-full bg-black/70 text-white flex items-center justify-center text-lg shadow-lg border border-white/25">
              ▶
            </div>
          </>
        ) : mediaSrc && !videoFailed ? (
          <>
            <video
              src={`${mediaSrc}#t=0.5`}
              muted
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.duration && Number.isFinite(v.duration) && v.duration > 1) {
                  v.currentTime = Math.min(1, v.duration * 0.15);
                }
              }}
              onError={() => setVideoFailed(true)}
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div className="relative z-10 w-12 h-12 rounded-full bg-black/65 text-white flex items-center justify-center text-lg shadow-lg border border-white/25">
              ▶
            </div>
          </>
        ) : (
          <div className="text-center text-white px-4 space-y-2">
            <div className="w-12 h-12 mx-auto rounded-full bg-white/15 flex items-center justify-center text-xl">
              ▶
            </div>
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Video History
            </p>
          </div>
        )
      ) : isAudio ? (
        <div className="text-center text-white px-4 space-y-2">
          <div className="w-12 h-12 mx-auto rounded-full bg-white/15 flex items-center justify-center text-xl">
            🎙
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-green-300">
            Audio Archive
          </p>
        </div>
      ) : isDoc ? (
        <div className="text-center text-white px-4 space-y-2">
          <div className="w-12 h-12 mx-auto rounded-full bg-white/15 flex items-center justify-center text-xl">
            📜
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-200">
            Historical Document
          </p>
        </div>
      ) : (
        <img
          src={artifact.file_url}
          alt={artifact.title}
          className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />
      )}
    </div>
  );
}
