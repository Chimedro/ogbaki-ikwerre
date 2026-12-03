"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import MemberAvatar from "@/components/ui/MemberAvatar";

export type CallMode = "audio" | "video";

export interface CallPartnerInfo {
  partnerId: string;
  partnerName: string;
  partnerAvatar?: string | null;
  mode: CallMode;
}

interface CallContextValue {
  startCall: (partner: CallPartnerInfo) => Promise<void>;
  callActive: boolean;
}

const CallContext = createContext<CallContextValue>({
  startCall: async () => {},
  callActive: false,
});

export function useCall() {
  return useContext(CallContext);
}

type CallStatus = "idle" | "calling" | "incoming" | "connecting" | "connected";

interface CallState {
  status: CallStatus;
  callId: string | null;
  partnerId: string | null;
  partnerName: string;
  partnerAvatar: string | null;
  mode: CallMode;
}

type CallSignalPayload =
  | {
      type: "offer";
      callId: string;
      fromId: string;
      fromName: string;
      fromAvatar: string | null;
      mode: CallMode;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: "answer";
      callId: string;
      fromId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: "ice";
      callId: string;
      fromId: string;
      candidate: RTCIceCandidateInit;
    }
  | {
      type: "reject" | "busy" | "hangup";
      callId: string;
      fromId: string;
    };

const INITIAL_CALL_STATE: CallState = {
  status: "idle",
  callId: null,
  partnerId: null,
  partnerName: "",
  partnerAvatar: null,
  mode: "audio",
};

function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL?.trim();
  if (turnUrl) {
    const turnServer: RTCIceServer = { urls: turnUrl };
    if (process.env.NEXT_PUBLIC_TURN_USERNAME) {
      turnServer.username = process.env.NEXT_PUBLIC_TURN_USERNAME;
    }
    if (process.env.NEXT_PUBLIC_TURN_CREDENTIAL) {
      turnServer.credential = process.env.NEXT_PUBLIC_TURN_CREDENTIAL;
    }
    servers.push(turnServer);
  }

  return servers;
}

function formatDuration(sec: number): string {
  const mins = Math.floor(sec / 60)
    .toString()
    .padStart(2, "0");
  const secs = (sec % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
}

export default function CallProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [myProfile, setMyProfile] = useState<{
    name: string;
    avatar: string | null;
  }>({ name: "Member", avatar: null });

  const [callState, setCallState] = useState<CallState>(INITIAL_CALL_STATE);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [minimized, setMinimized] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const acceptedPartnersRef = useRef<Set<string>>(new Set());
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingOfferRef = useRef<Extract<
    CallSignalPayload,
    { type: "offer" }
  > | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callStateRef = useRef<CallState>(INITIAL_CALL_STATE);
  const ringTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  const showBriefNotice = useCallback((msg: string) => {
    setCallNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setCallNotice(null);
    }, 3500);
  }, []);

  const cleanupMediaAndPc = useCallback(() => {
    if (ringTimerRef.current !== null) {
      window.clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => t.stop());
      remoteStreamRef.current = null;
    }
    pendingOfferRef.current = null;
    pendingIceRef.current = [];
    setCallState(INITIAL_CALL_STATE);
    setMicEnabled(true);
    setCamEnabled(true);
    setMinimized(false);
    setElapsedSeconds(0);
  }, []);

  const sendSignal = useCallback(
    async (targetUserId: string, payload: CallSignalPayload) => {
      const ch = supabase.channel(`ogbaki-call-inbox-${targetUserId}`);
      try {
        await ch.httpSend("call-signal", payload);
      } finally {
        await supabase.removeChannel(ch);
      }
    },
    [supabase]
  );

  // Load current user, profile summary, and accepted connected members
  useEffect(() => {
    let cancelled = false;

    const loadIdentity = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled) return;

      if (!user) {
        setUserId(null);
        acceptedPartnersRef.current = new Set();
        return;
      }

      setUserId(user.id);
      const [profRes, connRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("display_name, avatar_url")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("member_connections")
          .select("requester_id, recipient_id")
          .eq("status", "accepted")
          .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`),
      ]);

      if (cancelled) return;
      setMyProfile({
        name:
          profRes.data?.display_name ||
          user.email?.split("@")[0] ||
          "Member",
        avatar: profRes.data?.avatar_url ?? null,
      });

      const partnerIds = new Set<string>();
      for (const c of connRes.data ?? []) {
        partnerIds.add(
          c.requester_id === user.id ? c.recipient_id : c.requester_id
        );
      }
      acceptedPartnersRef.current = partnerIds;
    };

    loadIdentity();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      void loadIdentity();
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [supabase]);

  // Verify accepted connection dynamically when receiving a call from a newly connected member
  const verifyConnection = useCallback(
    async (myId: string, peerId: string) => {
      if (acceptedPartnersRef.current.has(peerId)) return true;
      const { data } = await supabase
        .from("member_connections")
        .select("id")
        .eq("status", "accepted")
        .or(
          `and(requester_id.eq.${myId},recipient_id.eq.${peerId}),and(requester_id.eq.${peerId},recipient_id.eq.${myId})`
        )
        .limit(1);

      const allowed = Boolean(data && data.length > 0);
      if (allowed) {
        acceptedPartnersRef.current.add(peerId);
      }
      return allowed;
    },
    [supabase]
  );

  // Subscribe to incoming WebRTC call signals
  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`ogbaki-call-inbox-${userId}`)
      .on("broadcast", { event: "call-signal" }, async ({ payload }) => {
        const msg = payload as CallSignalPayload;
        if (!msg || msg.fromId === userId) return;

        const current = callStateRef.current;

        if (msg.type === "offer") {
          const isConnected = await verifyConnection(userId, msg.fromId);
          if (!isConnected) return;

          if (current.status !== "idle") {
            void sendSignal(msg.fromId, {
              type: "busy",
              callId: msg.callId,
              fromId: userId,
            });
            return;
          }

          pendingOfferRef.current = msg;
          pendingIceRef.current = [];
          setCallState({
            status: "incoming",
            callId: msg.callId,
            partnerId: msg.fromId,
            partnerName: msg.fromName,
            partnerAvatar: msg.fromAvatar,
            mode: msg.mode,
          });
          setCamEnabled(msg.mode === "video");

          if (ringTimerRef.current !== null) {
            window.clearTimeout(ringTimerRef.current);
          }
          ringTimerRef.current = window.setTimeout(() => {
            if (callStateRef.current.callId === msg.callId) {
              cleanupMediaAndPc();
              showBriefNotice("Missed call");
            }
          }, 35000);
          return;
        }

        if (msg.callId !== current.callId) return;

        if (msg.type === "answer" && pcRef.current) {
          if (ringTimerRef.current !== null) {
            window.clearTimeout(ringTimerRef.current);
            ringTimerRef.current = null;
          }
          await pcRef.current.setRemoteDescription(
            new RTCSessionDescription(msg.sdp)
          );
          for (const ice of pendingIceRef.current) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(ice));
            } catch {
              // Ignore malformed candidate
            }
          }
          pendingIceRef.current = [];
          setCallState((prev) => ({ ...prev, status: "connected" }));
          return;
        }

        if (msg.type === "ice") {
          if (pcRef.current && pcRef.current.remoteDescription) {
            try {
              await pcRef.current.addIceCandidate(
                new RTCIceCandidate(msg.candidate)
              );
            } catch {
              // Ignore malformed candidate
            }
          } else {
            pendingIceRef.current.push(msg.candidate);
          }
          return;
        }

        if (msg.type === "reject") {
          cleanupMediaAndPc();
          showBriefNotice("Call declined");
          return;
        }

        if (msg.type === "busy") {
          cleanupMediaAndPc();
          showBriefNotice("Member is currently on another call");
          return;
        }

        if (msg.type === "hangup") {
          cleanupMediaAndPc();
          showBriefNotice("Call ended");
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [
    supabase,
    userId,
    verifyConnection,
    sendSignal,
    cleanupMediaAndPc,
    showBriefNotice,
  ]);

  // Subtle Web Audio ringtone pulse while dialing / receiving call
  useEffect(() => {
    if (callState.status !== "incoming" && callState.status !== "calling") {
      return;
    }

    const playTone = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = callState.status === "incoming" ? 523.25 : 440;
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.45);
        window.setTimeout(() => {
          void ctx.close();
        }, 600);
      } catch {
        // Ignore browser autoplay restrictions before user gesture
      }
    };

    playTone();
    const id = window.setInterval(playTone, 2400);
    return () => {
      window.clearInterval(id);
    };
  }, [callState.status]);

  // Call duration timer
  useEffect(() => {
    if (callState.status !== "connected") return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [callState.status]);

  // Bind local/remote streams to DOM audio/video elements whenever active view renders
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
    }
  }, [callState.status, minimized, camEnabled]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      cleanupMediaAndPc();
    };
  }, [cleanupMediaAndPc]);

  const createPeerConnection = useCallback(
    (callId: string, partnerId: string, localStream: MediaStream) => {
      const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (stream) {
          stream.getTracks().forEach((t) => {
            if (!remoteStream.getTracks().some((rt) => rt.id === t.id)) {
              remoteStream.addTrack(t);
            }
          });
        } else {
          remoteStream.addTrack(event.track);
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && userId) {
          void sendSignal(partnerId, {
            type: "ice",
            callId,
            fromId: userId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === "failed" ||
          pc.connectionState === "closed"
        ) {
          cleanupMediaAndPc();
          showBriefNotice("Call disconnected");
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [userId, sendSignal, cleanupMediaAndPc, showBriefNotice]
  );

  const startCall = useCallback(
    async ({ partnerId, partnerName, partnerAvatar, mode }: CallPartnerInfo) => {
      if (!userId) {
        showBriefNotice("Sign in to place a call");
        return;
      }
      if (callStateRef.current.status !== "idle") {
        showBriefNotice("Finish your active call first");
        return;
      }

      const isConnected = await verifyConnection(userId, partnerId);
      if (!isConnected) {
        showBriefNotice("Only connected members can call each other");
        return;
      }

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof RTCPeerConnection === "undefined"
      ) {
        showBriefNotice("Browser does not support audio/video calling");
        return;
      }

      try {
        const localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === "video",
        });
        localStreamRef.current = localStream;
        setMicEnabled(true);
        setCamEnabled(mode === "video");

        const callId = crypto.randomUUID();
        pendingIceRef.current = [];
        setCallState({
          status: "calling",
          callId,
          partnerId,
          partnerName,
          partnerAvatar: partnerAvatar ?? null,
          mode,
        });

        const pc = createPeerConnection(callId, partnerId, localStream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        await sendSignal(partnerId, {
          type: "offer",
          callId,
          fromId: userId,
          fromName: myProfile.name,
          fromAvatar: myProfile.avatar,
          mode,
          sdp: offer,
        });

        ringTimerRef.current = window.setTimeout(() => {
          if (callStateRef.current.callId === callId) {
            void sendSignal(partnerId, {
              type: "hangup",
              callId,
              fromId: userId,
            });
            cleanupMediaAndPc();
            showBriefNotice("No answer");
          }
        }, 35000);
      } catch (err) {
        cleanupMediaAndPc();
        showBriefNotice(
          err instanceof Error
            ? `Could not access mic/camera: ${err.message}`
            : "Could not start call"
        );
      }
    },
    [
      userId,
      myProfile.name,
      myProfile.avatar,
      verifyConnection,
      createPeerConnection,
      sendSignal,
      cleanupMediaAndPc,
      showBriefNotice,
    ]
  );

  const handleAcceptCall = async () => {
    const offerMsg = pendingOfferRef.current;
    if (!offerMsg || !userId) return;

    if (ringTimerRef.current !== null) {
      window.clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }

    try {
      const localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: offerMsg.mode === "video",
      });
      localStreamRef.current = localStream;
      setMicEnabled(true);
      setCamEnabled(offerMsg.mode === "video");
      setCallState((prev) => ({ ...prev, status: "connecting" }));

      const pc = createPeerConnection(
        offerMsg.callId,
        offerMsg.fromId,
        localStream
      );
      await pc.setRemoteDescription(new RTCSessionDescription(offerMsg.sdp));

      for (const ice of pendingIceRef.current) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(ice));
        } catch {
          // Ignore malformed candidate
        }
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await sendSignal(offerMsg.fromId, {
        type: "answer",
        callId: offerMsg.callId,
        fromId: userId,
        sdp: answer,
      });

      setCallState((prev) => ({ ...prev, status: "connected" }));
    } catch (err) {
      await sendSignal(offerMsg.fromId, {
        type: "reject",
        callId: offerMsg.callId,
        fromId: userId,
      });
      cleanupMediaAndPc();
      showBriefNotice(
        err instanceof Error
          ? `Call failed: ${err.message}`
          : "Could not answer call"
      );
    }
  };

  const handleDeclineOrEnd = () => {
    const current = callStateRef.current;
    if (userId && current.partnerId && current.callId) {
      void sendSignal(current.partnerId, {
        type: current.status === "incoming" ? "reject" : "hangup",
        callId: current.callId,
        fromId: userId,
      });
    }
    cleanupMediaAndPc();
  };

  const toggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !micEnabled;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
  };

  const toggleCam = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !camEnabled;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCamEnabled(next);
  };

  const contextValue = useMemo(
    () => ({
      startCall,
      callActive: callState.status !== "idle",
    }),
    [startCall, callState.status]
  );

  return (
    <CallContext.Provider value={contextValue}>
      {children}

      {/* Hidden audio element ensures audio playback even when minimized or in audio mode */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Brief Call Notice Toast */}
      {callNotice && callState.status === "idle" && (
        <div className="fixed bottom-5 right-5 z-[70] rounded-xl bg-gray-900 text-white border border-gray-700 px-4 py-2.5 text-xs font-semibold shadow-xl">
          {callNotice}
        </div>
      )}

      {/* Incoming Call Modal */}
      {callState.status === "incoming" && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-gray-900 text-white rounded-3xl border border-gray-700 p-7 text-center shadow-2xl space-y-5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-green-900/60 border border-green-700 px-3 py-1 text-[11px] font-bold text-green-300">
              <span>🔒</span>
              <span>
                End-to-End Encrypted{" "}
                {callState.mode === "video" ? "Video" : "Audio"} Call
              </span>
            </div>

            <div className="flex flex-col items-center gap-3">
              <div className="ring-4 ring-green-500/40 rounded-full animate-pulse">
                <MemberAvatar
                  src={callState.partnerAvatar}
                  name={callState.partnerName}
                  sizeClass="w-20 h-20 text-2xl"
                />
              </div>
              <div>
                <h2 className="text-xl font-extrabold">
                  {callState.partnerName}
                </h2>
                <p className="text-xs text-gray-300 mt-0.5">
                  is calling you on Ogbaki...
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={handleDeclineOrEnd}
                className="rounded-2xl bg-red-600 py-3 text-sm font-bold text-white hover:bg-red-700 transition-colors"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => void handleAcceptCall()}
                className="rounded-2xl bg-green-600 py-3 text-sm font-bold text-white hover:bg-green-700 transition-colors"
              >
                Accept
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active / Outgoing Call Overlay */}
      {(callState.status === "calling" ||
        callState.status === "connecting" ||
        callState.status === "connected") && (
        <div
          className={
            minimized
              ? "fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 sm:w-72 z-[70] bg-gray-900 text-white rounded-2xl border border-gray-700 p-3.5 shadow-2xl"
              : "fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          }
        >
          {minimized ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <MemberAvatar
                  src={callState.partnerAvatar}
                  name={callState.partnerName}
                  sizeClass="w-9 h-9 text-xs"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">
                    {callState.partnerName}
                  </p>
                  <p className="text-[11px] text-green-400 font-mono">
                    {callState.status === "connected"
                      ? `🔒 ${formatDuration(elapsedSeconds)}`
                      : "Connecting..."}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMinimized(false)}
                  className="rounded-lg bg-gray-800 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-gray-700"
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={handleDeclineOrEnd}
                  className="rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-bold hover:bg-red-700"
                >
                  End
                </button>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl w-full bg-gray-900 text-white rounded-3xl border border-gray-700 overflow-hidden shadow-2xl">
              <div className="px-5 py-3.5 border-b border-gray-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="inline-flex items-center gap-1 rounded-full bg-green-900/70 border border-green-700 px-2.5 py-0.5 text-[11px] font-bold text-green-300 shrink-0">
                    🔒 End-to-End Encrypted
                  </span>
                  <span className="text-sm font-bold truncate">
                    {callState.partnerName}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono text-gray-300">
                    {callState.status === "calling"
                      ? "Ringing..."
                      : callState.status === "connecting"
                        ? "Securing connection..."
                        : formatDuration(elapsedSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMinimized(true)}
                    className="rounded-lg border border-gray-700 px-2.5 py-1 text-xs font-semibold text-gray-300 hover:bg-gray-800"
                  >
                    Minimize
                  </button>
                </div>
              </div>

              <div className="relative bg-gray-950 min-h-[300px] sm:min-h-[380px] flex items-center justify-center p-6">
                {callState.mode === "video" ? (
                  <>
                    <video
                      ref={remoteVideoRef}
                      autoPlay
                      playsInline
                      className="w-full max-h-[420px] rounded-2xl object-cover bg-black"
                    />
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="absolute bottom-4 right-4 w-28 sm:w-36 aspect-video rounded-xl object-cover border-2 border-gray-700 bg-gray-900 scale-x-[-1] shadow-lg"
                    />
                  </>
                ) : (
                  <div className="text-center space-y-4">
                    <div
                      className={`inline-block rounded-full ${
                        callState.status === "connected"
                          ? "ring-4 ring-green-500/40"
                          : "ring-4 ring-blue-500/40 animate-pulse"
                      }`}
                    >
                      <MemberAvatar
                        src={callState.partnerAvatar}
                        name={callState.partnerName}
                        sizeClass="w-24 h-24 text-3xl"
                      />
                    </div>
                    <div>
                      <p className="text-xl font-extrabold">
                        {callState.partnerName}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        {callState.status === "connected"
                          ? "Direct WebRTC peer-to-peer audio active"
                          : "Waiting for answer..."}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 bg-gray-900 border-t border-gray-800 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`rounded-2xl px-4 py-2.5 text-xs font-bold border transition-colors ${
                    micEnabled
                      ? "bg-gray-800 border-gray-700 text-white hover:bg-gray-700"
                      : "bg-amber-600 border-amber-500 text-white"
                  }`}
                >
                  {micEnabled ? "🎙 Mic On" : "🔇 Mic Muted"}
                </button>

                {callState.mode === "video" && (
                  <button
                    type="button"
                    onClick={toggleCam}
                    className={`rounded-2xl px-4 py-2.5 text-xs font-bold border transition-colors ${
                      camEnabled
                        ? "bg-gray-800 border-gray-700 text-white hover:bg-gray-700"
                        : "bg-amber-600 border-amber-500 text-white"
                    }`}
                  >
                    {camEnabled ? "📹 Camera On" : "📷 Camera Off"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDeclineOrEnd}
                  className="rounded-2xl bg-red-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-red-700 transition-colors"
                >
                  End Call
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </CallContext.Provider>
  );
}
