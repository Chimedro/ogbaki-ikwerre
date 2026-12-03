"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import MemberAvatar from "@/components/ui/MemberAvatar";
import { getEmbedUrl } from "@/lib/media/embedUtils";
import {
  formatRemaining24h,
  formatStatusAge,
  getLinkDomain,
  getYouTubeThumbnailUrl,
  splitTextWithUrls,
  type StatusAuthorGroup,
} from "@/components/chat/statusUtils";
import {
  unwrapRelation,
  type DirectMessage,
  type MemberStatus,
  type MemberStatusView,
} from "@/types/database";

const SLIDE_DURATION_MS = 6000;

interface StatusViewerModalProps {
  supabase: SupabaseClient;
  currentUserId: string;
  myName: string;
  groups: StatusAuthorGroup[];
  initialGroupIndex: number;
  connectedPartnerIds: Set<string>;
  onClose: () => void;
  onMarkViewed: (statusId: string) => void;
  onDeleteStatus: (statusId: string) => Promise<void>;
  onReplySent: (inserted: DirectMessage) => void;
}

export default function StatusViewerModal({
  supabase,
  currentUserId,
  myName,
  groups,
  initialGroupIndex,
  connectedPartnerIds,
  onClose,
  onMarkViewed,
  onDeleteStatus,
  onReplySent,
}: StatusViewerModalProps) {
  const [groupIdx, setGroupIdx] = useState(
    Math.max(0, Math.min(initialGroupIndex, Math.max(0, groups.length - 1)))
  );
  const [slideIdx, setSlideIdx] = useState(() => {
    const startGroup = groups[initialGroupIndex];
    if (!startGroup) return 0;
    return 0;
  });
  const [progress, setProgress] = useState(0);
  const [manualPaused, setManualPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showLinkEmbed, setShowLinkEmbed] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [replyFocused, setReplyFocused] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [replyToast, setReplyToast] = useState<string | null>(null);

  const [showViewers, setShowViewers] = useState(false);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewers, setViewers] = useState<MemberStatusView[]>([]);
  const [viewerCounts, setViewerCounts] = useState<Record<string, number>>({});
  const [deleting, setDeleting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const recordedViewsRef = useRef<Set<string>>(new Set());

  const safeGroupIdx = Math.min(groupIdx, Math.max(0, groups.length - 1));
  const currentGroup = groups[safeGroupIdx] ?? null;
  const safeSlideIdx = currentGroup
    ? Math.min(slideIdx, Math.max(0, currentGroup.statuses.length - 1))
    : 0;
  const currentStatus: MemberStatus | null =
    currentGroup?.statuses[safeSlideIdx] ?? null;

  const isOwnStatus = currentStatus?.author_id === currentUserId;
  const isPaused =
    manualPaused ||
    holding ||
    replyFocused ||
    showViewers ||
    showLinkEmbed ||
    deleting;

  const goNext = useCallback(() => {
    setShowLinkEmbed(false);
    setShowViewers(false);
    setReplyToast(null);
    setProgress(0);

    if (!currentGroup) {
      onClose();
      return;
    }

    if (safeSlideIdx + 1 < currentGroup.statuses.length) {
      setSlideIdx(safeSlideIdx + 1);
      return;
    }

    if (safeGroupIdx + 1 < groups.length) {
      setGroupIdx(safeGroupIdx + 1);
      setSlideIdx(0);
      return;
    }

    onClose();
  }, [currentGroup, groups.length, onClose, safeGroupIdx, safeSlideIdx]);

  const goPrev = useCallback(() => {
    setShowLinkEmbed(false);
    setShowViewers(false);
    setReplyToast(null);
    setProgress(0);

    if (safeSlideIdx > 0) {
      setSlideIdx(safeSlideIdx - 1);
      return;
    }

    if (safeGroupIdx > 0) {
      const prevGroup = groups[safeGroupIdx - 1];
      setGroupIdx(safeGroupIdx - 1);
      setSlideIdx(Math.max(0, (prevGroup?.statuses.length ?? 1) - 1));
    }
  }, [groups, safeGroupIdx, safeSlideIdx]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (replyFocused) return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") goNext();
      if (e.key === "ArrowLeft") goPrev();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNext, goPrev, onClose, replyFocused]);

  // Record view receipt for friend statuses
  useEffect(() => {
    if (!currentStatus || isOwnStatus) return;
    const statusId = currentStatus.id;
    onMarkViewed(statusId);

    if (recordedViewsRef.current.has(statusId)) return;
    recordedViewsRef.current.add(statusId);

    supabase
      .from("member_status_views")
      .upsert({
        status_id: statusId,
        viewer_id: currentUserId,
        viewed_at: new Date().toISOString(),
      })
      .then(() => {
        // Silent background receipt
      });
  }, [currentStatus, currentUserId, isOwnStatus, onMarkViewed, supabase]);

  const fetchStatusViewers = useCallback(
    async (statusId: string): Promise<MemberStatusView[]> => {
      const { data } = await supabase
        .from("member_status_views")
        .select("status_id, viewer_id, viewed_at")
        .eq("status_id", statusId)
        .order("viewed_at", { ascending: false });

      const rows = (data as MemberStatusView[] | null) ?? [];
      if (rows.length === 0) return [];

      const viewerIds = Array.from(new Set(rows.map((r) => r.viewer_id)));
      const { data: profData } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url")
        .in("id", viewerIds);

      const profileMap = new Map<
        string,
        { id: string; display_name: string | null; avatar_url?: string | null }
      >();
      for (const p of
        (profData as
          | { id: string; display_name: string | null; avatar_url?: string | null }[]
          | null) ?? []) {
        profileMap.set(p.id, p);
      }

      return rows.map((r) => ({
        ...r,
        profiles: profileMap.get(r.viewer_id) ?? null,
      }));
    },
    [supabase]
  );

  // Fetch viewer count for own status
  useEffect(() => {
    if (!currentStatus || !isOwnStatus) return;
    let cancelled = false;
    fetchStatusViewers(currentStatus.id).then((rows) => {
      if (cancelled) return;
      setViewers(rows);
      setViewerCounts((prev) => ({
        ...prev,
        [currentStatus.id]: rows.length,
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [currentStatus, fetchStatusViewers, isOwnStatus]);

  // Auto-advance non-video statuses
  useEffect(() => {
    if (!currentStatus || currentStatus.status_type === "video" || isPaused) {
      return;
    }

    const tickMs = 50;
    const increment = tickMs / SLIDE_DURATION_MS;

    const id = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + increment;
        if (next >= 1) {
          window.clearInterval(id);
          window.setTimeout(goNext, 0);
          return 1;
        }
        return next;
      });
    }, tickMs);

    return () => window.clearInterval(id);
  }, [currentStatus, goNext, isPaused]);

  // Pause / resume active video
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || currentStatus?.status_type !== "video") return;
    if (isPaused) {
      vid.pause();
    } else {
      vid.play().catch(() => {
        // Ignore browser autoplay policies if muted state changes
      });
    }
  }, [currentStatus, isPaused]);

  const handleOpenViewers = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentStatus) return;
    setShowViewers(true);
    setViewersLoading(true);
    const rows = await fetchStatusViewers(currentStatus.id);
    setViewers(rows);
    setViewerCounts((prev) => ({ ...prev, [currentStatus.id]: rows.length }));
    setViewersLoading(false);
  };

  const handleDeleteCurrent = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentStatus || deleting) return;
    setDeleting(true);
    try {
      await onDeleteStatus(currentStatus.id);
      setProgress(0);
      if (currentGroup && currentGroup.statuses.length <= 1) {
        if (groups.length <= 1) {
          onClose();
        } else if (safeGroupIdx + 1 < groups.length) {
          setGroupIdx(safeGroupIdx + 1);
          setSlideIdx(0);
        } else {
          setGroupIdx(Math.max(0, safeGroupIdx - 1));
          setSlideIdx(0);
        }
      } else if (safeSlideIdx >= (currentGroup?.statuses.length ?? 1) - 1) {
        setSlideIdx(Math.max(0, safeSlideIdx - 1));
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!currentStatus || !replyText.trim() || sendingReply) return;

    const statusLabel =
      currentStatus.status_type === "text"
        ? `"${(currentStatus.text_content || "").slice(0, 45)}"`
        : currentStatus.status_type === "link"
        ? `link (${currentStatus.link_title || getLinkDomain(currentStatus.link_url || "")})`
        : `${currentStatus.status_type} status`;

    const bodyText = `Replied to your status (${statusLabel}): ${replyText.trim()}`;

    setSendingReply(true);
    try {
      const { data: inserted, error } = await supabase
        .from("direct_messages")
        .insert({
          sender_id: currentUserId,
          recipient_id: currentStatus.author_id,
          content: bodyText,
        })
        .select("*")
        .single();

      if (error) throw error;

      if (inserted) {
        onReplySent(inserted as DirectMessage);
      }

      await supabase.from("notifications").insert({
        recipient_id: currentStatus.author_id,
        actor_id: currentUserId,
        type: "direct_message",
        title: `${myName} replied to your status`,
        body: replyText.trim().slice(0, 90),
        link_url: `/messages?with=${currentUserId}`,
      });

      setReplyText("");
      setReplyFocused(false);
      setReplyToast("Sent privately to chat ✓");
      window.setTimeout(() => setReplyToast(null), 2200);
    } catch {
      setReplyToast("Could not send reply");
    } finally {
      setSendingReply(false);
    }
  };

  const linkEmbed = useMemo(
    () =>
      currentStatus?.status_type === "link" && currentStatus.link_url
        ? getEmbedUrl(currentStatus.link_url)
        : null,
    [currentStatus]
  );

  const linkThumb = useMemo(
    () =>
      currentStatus?.status_type === "link" && currentStatus.link_url
        ? getYouTubeThumbnailUrl(currentStatus.link_url)
        : null,
    [currentStatus]
  );

  if (!currentGroup || !currentStatus) {
    return null;
  }

  const canReplyInChat =
    !isOwnStatus && connectedPartnerIds.has(currentStatus.author_id);
  const viewerCount = viewerCounts[currentStatus.id] ?? viewers.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black text-white flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${currentGroup.authorName} status viewer`}
    >
      {/* Top Progress Bars + Author Header */}
      <div className="relative z-20 px-3 pt-3 pb-2 bg-gradient-to-b from-black/80 via-black/45 to-transparent space-y-2.5 max-w-2xl w-full mx-auto">
        <div className="flex gap-1">
          {currentGroup.statuses.map((st, idx) => {
            const widthPct =
              idx < safeSlideIdx
                ? 100
                : idx === safeSlideIdx
                ? Math.min(100, Math.max(0, progress * 100))
                : 0;
            return (
              <div
                key={st.id}
                className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden"
              >
                <div
                  className="h-full bg-white transition-[width] duration-75"
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href={`/members/${currentStatus.author_id}`}
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="flex items-center gap-2.5 min-w-0 hover:opacity-90"
            >
              <MemberAvatar
                src={currentGroup.authorAvatar}
                name={currentGroup.authorName}
                sizeClass="w-9 h-9 text-xs"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {isOwnStatus ? "My Status" : currentGroup.authorName}
                </p>
                <p className="text-[11px] text-white/75 flex items-center gap-1.5">
                  <span>{formatStatusAge(currentStatus.created_at)}</span>
                  <span>&bull;</span>
                  <span>{formatRemaining24h(currentStatus.expires_at)}</span>
                  {currentStatus.visibility === "community" && (
                    <>
                      <span>&bull;</span>
                      <span>🌍 Public</span>
                    </>
                  )}
                </p>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setManualPaused((p) => !p);
              }}
              className="rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-1 text-xs font-semibold"
            >
              {manualPaused ? "▶ Play" : "⏸ Pause"}
            </button>

            {currentStatus.status_type === "video" && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMuted((m) => !m);
                }}
                className="rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-1 text-xs font-semibold"
              >
                {muted ? "🔇" : "🔊"}
              </button>
            )}

            {isOwnStatus && (
              <button
                type="button"
                onClick={handleDeleteCurrent}
                disabled={deleting}
                className="rounded-full bg-red-600/85 hover:bg-red-600 px-2.5 py-1 text-xs font-semibold disabled:opacity-50"
              >
                {deleting ? "..." : "Delete"}
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Close status viewer"
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-base font-bold"
            >
              &times;
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Stage with Tap Zones */}
      <div
        className="relative flex-1 min-h-0 flex items-center justify-center max-w-2xl w-full mx-auto px-3 pb-4"
        onMouseDown={() => setHolding(true)}
        onMouseUp={() => setHolding(false)}
        onMouseLeave={() => setHolding(false)}
        onTouchStart={() => setHolding(true)}
        onTouchEnd={() => setHolding(false)}
      >
        {/* Left/Right Tap Navigation Overlays */}
        <button
          type="button"
          aria-label="Previous status"
          onClick={goPrev}
          className="absolute inset-y-0 left-0 w-[30%] z-10 focus:outline-none"
        />
        <button
          type="button"
          aria-label="Next status"
          onClick={goNext}
          className="absolute inset-y-0 right-0 w-[70%] z-10 focus:outline-none"
        />

        {/* TEXT STATUS */}
        {currentStatus.status_type === "text" && (
          <div
            className="w-full h-full max-h-[76dvh] rounded-3xl p-6 sm:p-10 flex items-center justify-center text-center shadow-2xl overflow-y-auto"
            style={{ backgroundColor: currentStatus.background_color || "#065f46" }}
          >
            <p className="relative z-20 text-xl sm:text-3xl font-extrabold leading-relaxed whitespace-pre-wrap break-words max-w-lg">
              {splitTextWithUrls(currentStatus.text_content || "").map(
                (part, i) =>
                  part.href ? (
                    <a
                      key={i}
                      href={part.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="underline decoration-white/80 underline-offset-4 text-emerald-100 hover:text-white"
                    >
                      {part.text}
                    </a>
                  ) : (
                    <span key={i}>{part.text}</span>
                  )
              )}
            </p>
          </div>
        )}

        {/* IMAGE STATUS */}
        {currentStatus.status_type === "image" && currentStatus.media_url && (
          <div className="w-full h-full flex flex-col items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={currentStatus.media_url}
              alt={currentStatus.text_content || "Member status photo"}
              className="max-h-[70dvh] max-w-full rounded-2xl object-contain"
            />
            {currentStatus.text_content && (
              <div className="relative z-20 mt-3 bg-black/70 border border-white/10 rounded-xl px-4 py-2 text-sm sm:text-base text-center max-w-lg">
                {currentStatus.text_content}
              </div>
            )}
          </div>
        )}

        {/* VIDEO STATUS */}
        {currentStatus.status_type === "video" && currentStatus.media_url && (
          <div className="w-full h-full flex flex-col items-center justify-center">
            <video
              key={currentStatus.id}
              ref={videoRef}
              src={currentStatus.media_url}
              autoPlay
              playsInline
              muted={muted}
              onTimeUpdate={(e) => {
                const vid = e.currentTarget;
                if (vid.duration > 0) {
                  setProgress(vid.currentTime / vid.duration);
                }
              }}
              onEnded={goNext}
              onClick={(e) => {
                e.stopPropagation();
                setManualPaused((p) => !p);
              }}
              className="relative z-20 max-h-[68dvh] max-w-full rounded-2xl bg-black"
            />
            {currentStatus.text_content && (
              <div className="relative z-20 mt-3 bg-black/70 border border-white/10 rounded-xl px-4 py-2 text-sm sm:text-base text-center max-w-lg">
                {currentStatus.text_content}
              </div>
            )}
          </div>
        )}

        {/* LINK STATUS */}
        {currentStatus.status_type === "link" && currentStatus.link_url && (
          <div
            className="w-full h-full max-h-[76dvh] rounded-3xl p-5 sm:p-8 flex flex-col items-center justify-center text-center shadow-2xl"
            style={{ backgroundColor: currentStatus.background_color || "#1e40af" }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative z-20 w-full max-w-md bg-black/35 backdrop-blur-xs border border-white/20 rounded-2xl overflow-hidden text-left shadow-xl"
            >
              {showLinkEmbed && linkEmbed?.type === "iframe" ? (
                <div className="aspect-video w-full bg-black">
                  <iframe
                    src={linkEmbed.url}
                    title={currentStatus.link_title || "Embedded link"}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                linkThumb && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={linkThumb}
                    alt={currentStatus.link_title || "Video preview"}
                    className="w-full h-44 object-cover bg-black/40"
                  />
                )
              )}

              <div className="p-4 space-y-2.5">
                <p className="text-[11px] uppercase tracking-wider text-emerald-200 font-bold">
                  🔗 {getLinkDomain(currentStatus.link_url)}
                </p>
                <p className="text-base sm:text-lg font-extrabold text-white leading-snug">
                  {currentStatus.link_title || currentStatus.link_url}
                </p>
                {currentStatus.text_content && (
                  <p className="text-sm text-white/90 whitespace-pre-wrap">
                    {currentStatus.text_content}
                  </p>
                )}

                <div className="pt-2 flex flex-wrap gap-2">
                  {linkEmbed?.type === "iframe" && !showLinkEmbed && (
                    <button
                      type="button"
                      onClick={() => setShowLinkEmbed(true)}
                      className="rounded-xl bg-white text-gray-900 px-3.5 py-2 text-xs font-bold hover:bg-gray-100"
                    >
                      ▶ Play Video Here
                    </button>
                  )}
                  <a
                    href={currentStatus.link_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1"
                  >
                    Open Link &nearr;
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Footer: Viewers (Own) OR Reply Privately (Friend) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-20 max-w-2xl w-full mx-auto px-3 pb-4 pt-1"
      >
        {replyToast && (
          <div className="mb-2 text-center">
            <span className="inline-block rounded-full bg-emerald-600 text-white px-3 py-1 text-xs font-semibold">
              {replyToast}
            </span>
          </div>
        )}

        {isOwnStatus ? (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleOpenViewers}
              className="rounded-full bg-white/15 hover:bg-white/25 px-4 py-2 text-xs font-bold text-white flex items-center gap-2"
            >
              <span>👁</span>
              <span>
                Viewed by {viewerCount} {viewerCount === 1 ? "person" : "people"}
              </span>
            </button>
          </div>
        ) : canReplyInChat ? (
          <form onSubmit={handleSendReply} className="flex items-center gap-2">
            <input
              type="text"
              value={replyText}
              onFocus={() => setReplyFocused(true)}
              onBlur={() => setReplyFocused(false)}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={`Reply privately to ${currentGroup.authorName}...`}
              className="flex-1 rounded-full bg-white/15 border border-white/25 px-4 py-2.5 text-[16px] sm:text-sm text-white placeholder-white/65 focus:outline-none focus:bg-white/20"
            />
            <button
              type="submit"
              disabled={sendingReply || !replyText.trim()}
              className="rounded-full bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"
            >
              {sendingReply ? "..." : "Send"}
            </button>
          </form>
        ) : (
          <div className="flex justify-center">
            <Link
              href={`/members/${currentStatus.author_id}`}
              onClick={onClose}
              className="rounded-full bg-white/15 hover:bg-white/25 px-4 py-2 text-xs font-semibold text-white"
            >
              View {currentGroup.authorName}&apos;s Profile &rarr;
            </Link>
          </div>
        )}
      </div>

      {/* Viewers Sheet for Own Status */}
      {showViewers && (
        <div
          onClick={() => setShowViewers(false)}
          className="fixed inset-0 z-30 bg-black/60 flex items-end sm:items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white text-gray-900 w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl p-4 max-h-[65dvh] flex flex-col"
          >
            <div className="flex items-center justify-between pb-3 border-b border-gray-200">
              <h3 className="text-sm font-extrabold text-gray-900">
                Viewed by {viewerCount}
              </h3>
              <button
                type="button"
                onClick={() => setShowViewers(false)}
                className="w-7 h-7 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center font-bold"
              >
                &times;
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-gray-100 flex-1 mt-1">
              {viewersLoading ? (
                <p className="py-8 text-center text-xs text-gray-500">
                  Loading viewers...
                </p>
              ) : viewers.length === 0 ? (
                <p className="py-8 text-center text-xs text-gray-500">
                  No views yet. Connected members who watch your status will
                  appear here.
                </p>
              ) : (
                viewers.map((v) => {
                  const prof = unwrapRelation(v.profiles);
                  const viewerName = prof?.display_name || "Community Member";
                  return (
                    <Link
                      key={v.viewer_id}
                      href={`/members/${v.viewer_id}`}
                      onClick={onClose}
                      className="flex items-center justify-between py-2.5 hover:bg-gray-50 px-1 rounded-lg"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MemberAvatar
                          src={prof?.avatar_url}
                          name={viewerName}
                          sizeClass="w-8 h-8 text-xs"
                        />
                        <span className="text-sm font-semibold text-gray-900 truncate">
                          {viewerName}
                        </span>
                      </div>
                      <span className="text-[11px] text-gray-500 shrink-0">
                        {formatStatusAge(v.viewed_at)}
                      </span>
                    </Link>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
