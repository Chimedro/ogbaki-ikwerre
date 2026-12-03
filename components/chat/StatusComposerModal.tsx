"use client";

import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { uploadChatAttachment } from "@/components/chat/ChatAttachment";
import {
  getLinkDomain,
  getYouTubeThumbnailUrl,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  normalizeStatusUrl,
  STATUS_BG_COLORS,
} from "@/components/chat/statusUtils";
import type {
  MemberStatus,
  MemberStatusType,
  MemberStatusVisibility,
} from "@/types/database";

interface StatusComposerModalProps {
  supabase: SupabaseClient;
  currentUserId: string;
  myName: string;
  myAvatar: string | null;
  onClose: () => void;
  onCreated: (created: MemberStatus) => void;
}

export default function StatusComposerModal({
  supabase,
  currentUserId,
  myName,
  myAvatar,
  onClose,
  onCreated,
}: StatusComposerModalProps) {
  const [statusType, setStatusType] = useState<MemberStatusType>("text");
  const [textContent, setTextContent] = useState("");
  const [backgroundColor, setBackgroundColor] = useState<string>(
    STATUS_BG_COLORS[0].hex
  );
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [visibility, setVisibility] =
    useState<MemberStatusVisibility>("community");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewObjectUrl = useMemo(
    () => (mediaFile ? URL.createObjectURL(mediaFile) : null),
    [mediaFile]
  );

  useEffect(() => {
    return () => {
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    };
  }, [previewObjectUrl]);

  const normalizedLink = useMemo(
    () => normalizeStatusUrl(linkUrlInput),
    [linkUrlInput]
  );
  const youtubeThumb = useMemo(
    () => (normalizedLink ? getYouTubeThumbnailUrl(normalizedLink) : null),
    [normalizedLink]
  );

  const handleSelectMode = (nextMode: MemberStatusType) => {
    setStatusType(nextMode);
    setErrorMsg(null);
    if (nextMode === "text" || nextMode === "link") {
      setMediaFile(null);
    } else if (mediaFile) {
      const wantsImage = nextMode === "image";
      const isImage = mediaFile.type.startsWith("image/");
      if (wantsImage !== isImage) setMediaFile(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!file) return;

    if (statusType === "image") {
      if (!file.type.startsWith("image/")) {
        setErrorMsg("Please choose an image file (JPG, PNG, WEBP, GIF).");
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setErrorMsg("Image status must be 12 MB or smaller.");
        return;
      }
    }

    if (statusType === "video") {
      if (!file.type.startsWith("video/")) {
        setErrorMsg("Please choose a video file (MP4, MOV, WEBM).");
        return;
      }
      if (file.size > MAX_VIDEO_BYTES) {
        setErrorMsg("Video status must be 45 MB or smaller.");
        return;
      }
    }

    setMediaFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedText = textContent.trim();

    if (statusType === "text" && !trimmedText) {
      setErrorMsg("Write something for your text status.");
      return;
    }
    if ((statusType === "image" || statusType === "video") && !mediaFile) {
      setErrorMsg(
        statusType === "image"
          ? "Choose an image to post as your status."
          : "Choose a video to post as your status."
      );
      return;
    }
    if (statusType === "link" && !normalizedLink) {
      setErrorMsg("Enter a valid website or video link (e.g. youtube.com/...).");
      return;
    }

    setSubmitting(true);
    try {
      let mediaUrl: string | null = null;
      let mediaName: string | null = null;
      let mediaSize: number | null = null;

      if ((statusType === "image" || statusType === "video") && mediaFile) {
        const uploaded = await uploadChatAttachment(
          supabase,
          currentUserId,
          mediaFile,
          "status-media"
        );
        mediaUrl = uploaded.attachment_url;
        mediaName = uploaded.attachment_name;
        mediaSize = uploaded.attachment_size;
      }

      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const { data, error } = await supabase
        .from("member_statuses")
        .insert({
          author_id: currentUserId,
          status_type: statusType,
          text_content: trimmedText || null,
          background_color: backgroundColor,
          media_url: mediaUrl,
          media_name: mediaName,
          media_size: mediaSize,
          link_url: statusType === "link" ? normalizedLink : null,
          link_title: statusType === "link" ? linkTitle.trim() || null : null,
          visibility,
          expires_at: expiresAt,
        })
        .select("*")
        .single();

      if (error) throw error;

      const created: MemberStatus = {
        ...(data as MemberStatus),
        profiles: {
          id: currentUserId,
          display_name: myName,
          avatar_url: myAvatar,
        },
      };

      onCreated(created);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not publish status."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Post a 24-hour status"
    >
      <div className="bg-white w-full sm:max-w-lg sm:rounded-2xl rounded-t-2xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="px-4 py-3.5 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-gray-900">
              Post 24-Hour Status
            </h2>
            <p className="text-[11px] text-gray-500">
              Expires automatically after 24 hours
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200 flex items-center justify-center font-bold"
            aria-label="Close status composer"
          >
            &times;
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 space-y-4 overflow-y-auto flex-1"
        >
          {/* Mode Switcher */}
          <div className="grid grid-cols-4 gap-1.5 bg-gray-100 p-1 rounded-xl text-xs font-semibold">
            {(
              [
                { id: "text", label: "Aa Text" },
                { id: "image", label: "📷 Image" },
                { id: "video", label: "🎬 Video" },
                { id: "link", label: "🔗 Link" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectMode(tab.id)}
                className={`py-2 rounded-lg transition-colors ${
                  statusType === tab.id
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium">
              {errorMsg}
            </div>
          )}

          {/* TEXT MODE */}
          {statusType === "text" && (
            <div className="space-y-3">
              <div
                className="rounded-2xl p-6 min-h-[210px] flex items-center justify-center transition-colors shadow-inner"
                style={{ backgroundColor }}
              >
                <textarea
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  maxLength={500}
                  rows={4}
                  placeholder="Type status..."
                  className="w-full bg-transparent text-white placeholder-white/70 text-center text-lg sm:text-xl font-bold resize-none focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {STATUS_BG_COLORS.map((color) => (
                    <button
                      key={color.hex}
                      type="button"
                      onClick={() => setBackgroundColor(color.hex)}
                      title={color.label}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        backgroundColor === color.hex
                          ? "border-gray-900 scale-110"
                          : "border-white shadow-xs"
                      }`}
                      style={{ backgroundColor: color.hex }}
                    />
                  ))}
                </div>
                <span className="text-[11px] text-gray-400">
                  {textContent.length}/500
                </span>
              </div>
            </div>
          )}

          {/* IMAGE OR VIDEO MODE */}
          {(statusType === "image" || statusType === "video") && (
            <div className="space-y-3">
              {!previewObjectUrl ? (
                <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 hover:bg-gray-100/80 p-8 cursor-pointer transition-colors text-center">
                  <span className="text-3xl">
                    {statusType === "image" ? "🖼️" : "🎥"}
                  </span>
                  <span className="text-sm font-bold text-gray-800">
                    {statusType === "image"
                      ? "Tap to upload a photo"
                      : "Tap to upload a video"}
                  </span>
                  <span className="text-xs text-gray-500">
                    {statusType === "image"
                      ? "JPG, PNG, WEBP up to 12 MB"
                      : "MP4, MOV, WEBM up to 45 MB"}
                  </span>
                  <input
                    type="file"
                    accept={statusType === "image" ? "image/*" : "video/*"}
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              ) : (
                <div className="relative rounded-2xl overflow-hidden bg-black flex items-center justify-center max-h-72">
                  {statusType === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewObjectUrl}
                      alt="Status preview"
                      className="max-h-72 w-auto object-contain"
                    />
                  ) : (
                    <video
                      src={previewObjectUrl}
                      controls
                      playsInline
                      className="max-h-72 w-full bg-black"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setMediaFile(null)}
                    className="absolute top-2.5 right-2.5 rounded-full bg-black/70 text-white px-2.5 py-1 text-xs font-semibold hover:bg-black"
                  >
                    Change
                  </button>
                </div>
              )}

              <input
                type="text"
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                maxLength={220}
                placeholder="Add a caption (optional)..."
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-[16px] sm:text-sm text-black focus:border-emerald-600 focus:outline-none"
              />
            </div>
          )}

          {/* LINK MODE */}
          {statusType === "link" && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Link URL *
                </label>
                <input
                  type="text"
                  value={linkUrlInput}
                  onChange={(e) => setLinkUrlInput(e.target.value)}
                  placeholder="https://youtube.com/... or any website link"
                  className="w-full rounded-xl border border-gray-300 px-3.5 py-2 text-[16px] sm:text-sm text-black focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Link Title (optional)
                </label>
                <input
                  type="text"
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. Watch our New Yam Festival highlight"
                  className="w-full rounded-xl border border-gray-300 px-3.5 py-2 text-[16px] sm:text-sm text-black focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  maxLength={200}
                  placeholder="Say something about this link..."
                  className="w-full rounded-xl border border-gray-300 px-3.5 py-2 text-[16px] sm:text-sm text-black focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                {STATUS_BG_COLORS.map((color) => (
                  <button
                    key={color.hex}
                    type="button"
                    onClick={() => setBackgroundColor(color.hex)}
                    title={color.label}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      backgroundColor === color.hex
                        ? "border-gray-900 scale-110"
                        : "border-white shadow-xs"
                    }`}
                    style={{ backgroundColor: color.hex }}
                  />
                ))}
              </div>

              {normalizedLink && (
                <div
                  className="rounded-2xl p-4 text-white space-y-2.5"
                  style={{ backgroundColor }}
                >
                  {youtubeThumb && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={youtubeThumb}
                      alt="YouTube video preview"
                      className="w-full h-36 object-cover rounded-xl bg-black/30"
                    />
                  )}
                  <div className="bg-black/25 rounded-xl p-3 border border-white/15">
                    <p className="text-[11px] uppercase tracking-wider text-white/75 font-semibold">
                      🔗 {getLinkDomain(normalizedLink)}
                    </p>
                    <p className="text-sm font-bold text-white line-clamp-2 mt-0.5">
                      {linkTitle.trim() || normalizedLink}
                    </p>
                    {textContent.trim() && (
                      <p className="text-xs text-white/90 mt-1">
                        {textContent.trim()}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Audience */}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-100">
            <span className="text-xs font-semibold text-gray-600">
              Who can view:
            </span>
            <div className="inline-flex bg-gray-100 p-0.5 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setVisibility("community")}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  visibility === "community"
                    ? "bg-white text-blue-700 shadow-xs"
                    : "text-gray-600"
                }`}
              >
                🌍 All Members
              </button>
              <button
                type="button"
                onClick={() => setVisibility("connections")}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  visibility === "connections"
                    ? "bg-white text-emerald-700 shadow-xs"
                    : "text-gray-600"
                }`}
              >
                👥 Friends &amp; Groups
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? "Posting..." : "Post 24h Status"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
