"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import LanguageAudioPlayer from "@/components/language/LanguageAudioPlayer";
import { normalizeAudioForUpload } from "@/lib/audio/audioUtils";

export function detectAttachmentKind(
  file: File
): "image" | "video" | "audio" | "document" {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext)) return "image";
  if (["mp4", "webm", "mov", "m4v"].includes(ext)) return "video";
  if (["mp3", "wav", "ogg", "m4a", "aif", "aiff", "flac"].includes(ext)) {
    return "audio";
  }
  return "document";
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function uploadChatAttachment(
  supabase: SupabaseClient,
  userId: string,
  file: File,
  bucket = "chat-media"
) {
  const kind = detectAttachmentKind(file);
  let uploadBlob: Blob = file;
  let ext = file.name.split(".").pop()?.toLowerCase() || "bin";
  let contentType = file.type || "application/octet-stream";

  if (kind === "audio") {
    const normalized = await normalizeAudioForUpload(file, file.name);
    uploadBlob = normalized.blob;
    ext = normalized.ext;
    contentType = normalized.contentType;
  }

  const path = `${userId}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(path, uploadBlob, {
      contentType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Upload failed: ${uploadError.message}`);
  }

  const publicUrl = supabase.storage
    .from(bucket)
    .getPublicUrl(path).data.publicUrl;

  return {
    attachment_url: publicUrl,
    attachment_name: file.name,
    attachment_type: kind,
    attachment_size: file.size,
  };
}

interface ChatAttachmentPreviewProps {
  url: string;
  name?: string | null;
  type?: string | null;
  size?: number | null;
  mine: boolean;
}

export function ChatAttachmentPreview({
  url,
  name,
  type,
  size,
  mine,
}: ChatAttachmentPreviewProps) {
  if (type === "image") {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="block overflow-hidden rounded-xl"
      >
        <img
          src={url}
          alt={name || "Photo"}
          className="max-h-72 w-auto rounded-xl object-contain bg-black/10"
        />
      </a>
    );
  }

  if (type === "video") {
    return (
      <video
        controls
        preload="metadata"
        src={`${url}#t=0.5`}
        className="max-h-72 w-full rounded-xl bg-black"
      />
    );
  }

  if (type === "audio") {
    return (
      <div className="bg-white text-gray-900 rounded-xl p-2 w-full max-w-[260px] sm:min-w-[220px]">
        <LanguageAudioPlayer src={url} />
      </div>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex items-center gap-3 rounded-xl p-3 border ${
        mine
          ? "bg-blue-700/60 border-blue-400/40 text-white"
          : "bg-gray-50 border-gray-200 text-gray-800"
      }`}
    >
      <span className="text-xl">📄</span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold truncate">{name || "Document"}</p>
        {size ? (
          <p className="text-[11px] opacity-80">
            {formatFileSize(size)} • Tap to open
          </p>
        ) : null}
      </div>
    </a>
  );
}
