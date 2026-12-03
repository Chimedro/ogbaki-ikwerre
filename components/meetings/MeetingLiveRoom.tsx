"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { getEmbedUrl } from "@/lib/media/embedUtils";
import type { MeetingStream } from "@/types/database";

interface MeetingLiveRoomProps {
  meetingId: string;
  familyName: string;
  userId: string | null;
  canAccessStream: boolean;
  canHostStream: boolean;
  initialStream: MeetingStream | null;
  v9Ready: boolean;
}

export default function MeetingLiveRoom({
  meetingId,
  familyName,
  userId,
  canAccessStream,
  canHostStream,
  initialStream,
  v9Ready,
}: MeetingLiveRoomProps) {
  const supabase = useMemo(() => createClient(), []);
  const [stream, setStream] = useState<MeetingStream | null>(initialStream);
  const [joinedRoom, setJoinedRoom] = useState(false);

  const [mode, setMode] = useState<"built_in_room" | "external_link">(
    initialStream?.stream_mode || "built_in_room"
  );
  const [streamUrl, setStreamUrl] = useState(initialStream?.stream_url || "");
  const [streamNote, setStreamNote] = useState(
    initialStream?.stream_note || ""
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!canAccessStream || !v9Ready) return;

    const channel = supabase
      .channel(`meeting-stream-${meetingId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "meeting_streams",
          filter: `meeting_id=eq.${meetingId}`,
        },
        (payload) => {
          if (payload.eventType === "DELETE") {
            setStream(null);
            setJoinedRoom(false);
            return;
          }
          const updated = payload.new as MeetingStream;
          setStream(updated);
          if (!updated.is_live) {
            setJoinedRoom(false);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, meetingId, canAccessStream, v9Ready]);

  if (!canAccessStream) {
    return (
      <section className="mb-8 rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
              <span>🔒</span>
              <span>Private Family Stream</span>
            </div>
            <h2 className="text-lg font-bold text-gray-900">
              Verified {familyName} Members Only
            </h2>
            <p className="text-sm text-gray-600 max-w-2xl">
              Outside guests cannot view or join this family meeting&apos;s live
              broadcast. Only verified members belonging to{" "}
              <span className="font-semibold text-gray-900">{familyName}</span>{" "}
              can enter the live stream room.
            </p>
          </div>

          <div className="shrink-0">
            {!userId ? (
              <Link
                href="/auth"
                className="inline-block rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
              >
                Sign In to Verify &rarr;
              </Link>
            ) : (
              <Link
                href="/roots/my-lineage"
                className="inline-block rounded-xl border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100"
              >
                Verify Family Lineage &rarr;
              </Link>
            )}
          </div>
        </div>
      </section>
    );
  }

  const handleSaveBroadcast = async (
    nextLive: boolean,
    rotateSecret = false
  ) => {
    if (!canHostStream || !userId) return;
    if (
      nextLive &&
      mode === "external_link" &&
      !/^https?:\/\//i.test(streamUrl.trim())
    ) {
      setFeedback(
        "Please enter a valid https:// YouTube Live, Zoom, or Google Meet link."
      );
      return;
    }

    setBusy(true);
    setFeedback(null);

    const existingSecret =
      !rotateSecret && stream?.room_secret
        ? stream.room_secret
        : crypto.randomUUID().replace(/-/g, "");

    const payload = {
      meeting_id: meetingId,
      stream_mode: mode,
      room_secret: existingSecret,
      stream_url: mode === "external_link" ? streamUrl.trim() || null : null,
      stream_note: streamNote.trim() || null,
      is_live: nextLive,
      started_by: userId,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("meeting_streams")
      .upsert(payload, { onConflict: "meeting_id" })
      .select("*")
      .single();

    if (error) {
      setFeedback(`Could not update stream: ${error.message}`);
    } else if (data) {
      setStream(data as MeetingStream);
      setFeedback(
        nextLive
          ? "Live family stream is active for verified members."
          : "Live broadcast ended."
      );
      if (!nextLive) setJoinedRoom(false);
    }

    setBusy(false);
  };

  const builtInRoomUrl = stream?.room_secret
    ? `https://meet.jit.si/ogbaki-ikwerre-${stream.room_secret}#config.prejoinPageEnabled=true&config.disableDeepLinking=true`
    : null;
  const externalEmbed = getEmbedUrl(stream?.stream_url ?? null);

  return (
    <section className="mb-8 rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gray-900 text-white">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {stream?.is_live ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                Live Family Stream
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-800 border border-gray-700 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-gray-300">
                Private Family Room • Offline
              </span>
            )}
            <span className="text-xs text-emerald-300 font-medium">
              ✓ Verified {familyName} Access
            </span>
          </div>
          <h2 className="text-xl font-bold">
            Live Family Gathering &amp; Remote Join
          </h2>
          {stream?.stream_note && (
            <p className="text-xs sm:text-sm text-gray-300">
              {stream.stream_note}
            </p>
          )}
        </div>

        {stream?.is_live && stream.stream_mode === "built_in_room" && builtInRoomUrl && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setJoinedRoom((prev) => !prev)}
              className={`rounded-xl px-5 py-2.5 text-sm font-bold transition-colors ${
                joinedRoom
                  ? "bg-red-600 text-white hover:bg-red-700"
                  : "bg-green-600 text-white hover:bg-green-700"
              }`}
            >
              {joinedRoom ? "Leave Live Video" : "Join Family Live Room"}
            </button>
            <a
              href={builtInRoomUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl border border-gray-600 px-3.5 py-2.5 text-xs font-semibold text-gray-200 hover:bg-gray-800"
            >
              Open Full Tab ↗
            </a>
          </div>
        )}
      </div>

      {!v9Ready && (
        <div className="p-4 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
          Run <code>supabase/v9_family_meeting_streams.sql</code> in Supabase to
          enable private family live streaming.
        </div>
      )}

      {/* Active Broadcast Area */}
      <div className="p-5 sm:p-6 space-y-5">
        {!stream?.is_live ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center space-y-1.5">
            <p className="text-sm font-semibold text-gray-800">
              No live stream is active yet for this meeting.
            </p>
            <p className="text-xs text-gray-500">
              When a host or family elder starts the broadcast, verified{" "}
              {familyName} members can join live right here without refreshing.
            </p>
          </div>
        ) : stream.stream_mode === "built_in_room" && builtInRoomUrl ? (
          joinedRoom ? (
            <div className="space-y-3">
              <div className="aspect-video w-full rounded-xl overflow-hidden border border-gray-300 bg-black">
                <iframe
                  src={builtInRoomUrl}
                  title={`${familyName} Private Live Room`}
                  allow="camera; microphone; fullscreen; display-capture; autoplay"
                  className="w-full h-full border-0"
                />
              </div>
              <p className="text-[11px] text-gray-500">
                Private room access is strictly scoped to verified{" "}
                {familyName} members inside Ogbaki. Please do not share the
                room URL with outside guests.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-green-200 bg-green-50/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-green-950">
                  Family live video room is open now
                </p>
                <p className="text-xs text-green-800 mt-0.5">
                  Click &ldquo;Join Family Live Room&rdquo; to connect audio/video
                  or watch the hall gathering live.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setJoinedRoom(true)}
                className="shrink-0 rounded-xl bg-green-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-green-800"
              >
                Enter Live Room &rarr;
              </button>
            </div>
          )
        ) : externalEmbed?.type === "iframe" ? (
          <div className="space-y-2">
            <div className="aspect-video w-full rounded-xl overflow-hidden border border-gray-300 bg-black">
              <iframe
                src={externalEmbed.url}
                title={`${familyName} Private Live Stream`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
            <p className="text-[11px] text-gray-500">
              Private embed visible only to verified {familyName} members.
            </p>
          </div>
        ) : externalEmbed?.type === "external" ? (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-blue-950">
                Live Meeting Broadcast Link Active
              </p>
              <p className="text-xs text-blue-800 mt-0.5">
                Shared exclusively with verified {familyName} members.
              </p>
            </div>
            <a
              href={externalEmbed.url}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-800"
            >
              Join Private Stream ↗
            </a>
          </div>
        ) : null}

        {/* Host / Steward Broadcast Controls */}
        {canHostStream && v9Ready && (
          <div className="pt-4 border-t border-gray-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-gray-900">
                Host / Steward Stream Controls
              </h3>
              {stream?.is_live && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveBroadcast(false)}
                  className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-3 py-1.5 text-xs font-bold hover:bg-red-100 disabled:opacity-50"
                >
                  End Live Stream
                </button>
              )}
            </div>

            {feedback && (
              <p className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                {feedback}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode("built_in_room")}
                className={`text-left rounded-xl border p-3.5 transition-colors ${
                  mode === "built_in_room"
                    ? "border-blue-600 bg-blue-50/70"
                    : "border-gray-200 bg-white hover:bg-gray-50"
                }`}
              >
                <p className="text-xs font-bold text-gray-900">
                  Built-in Family Video Room
                </p>
                <p className="text-[11px] text-gray-600 mt-0.5">
                  Instant secret live conference room right inside this page.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode("external_link")}
                className={`text-left rounded-xl border p-3.5 transition-colors ${
                  mode === "external_link"
                    ? "border-blue-600 bg-blue-50/70"
                    : "border-gray-200 bg-white hover:bg-gray-50"
                }`}
              >
                <p className="text-xs font-bold text-gray-900">
                  Private Stream / Call URL
                </p>
                <p className="text-[11px] text-gray-600 mt-0.5">
                  Embed YouTube Live (unlisted) or share a Zoom / Google Meet
                  link strictly with verified members.
                </p>
              </button>
            </div>

            {mode === "external_link" && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Private Stream or Meeting URL *
                </label>
                <input
                  type="url"
                  value={streamUrl}
                  onChange={(e) => setStreamUrl(e.target.value)}
                  placeholder="https://youtube.com/live/... or https://meet.google.com/..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Broadcast Note for Family Members (Optional)
              </label>
              <input
                type="text"
                value={streamNote}
                onChange={(e) => setStreamNote(e.target.value)}
                placeholder="e.g. Hall camera live now — please mute mic unless called upon"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {mode === "built_in_room" && stream?.room_secret ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveBroadcast(true, true)}
                  className="text-xs font-semibold text-gray-600 hover:text-gray-900 underline disabled:opacity-50"
                >
                  Rotate Secret Room Code &amp; Go Live
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveBroadcast(true)}
                className="rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {busy
                  ? "Saving..."
                  : stream?.is_live
                    ? "Update Live Stream"
                    : "Start Live Family Stream"}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
