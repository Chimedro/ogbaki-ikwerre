"use client";

import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { checkIsReviewer } from "@/lib/auth/roles";
import { notifyUnreadSync } from "@/lib/unreadSync";
import MemberAvatar from "@/components/ui/MemberAvatar";
import { useCall } from "@/components/calls/CallProvider";
import { audioBufferToWavBlob } from "@/lib/audio/audioUtils";
import {
  ChatAttachmentPreview,
  detectAttachmentKind,
  formatFileSize,
  uploadChatAttachment,
} from "@/components/chat/ChatAttachment";
import StatusComposerModal from "@/components/chat/StatusComposerModal";
import StatusViewerModal from "@/components/chat/StatusViewerModal";
import {
  StatusStrip,
  StatusTabList,
} from "@/components/chat/StatusUpdatesPanel";
import {
  groupStatusesByAuthor,
  type StatusAuthorGroup,
} from "@/components/chat/statusUtils";
import {
  unwrapRelation,
  type DirectMessage,
  type MemberConnection,
  type MemberStatus,
  type Organization,
  type OrganizationMessage,
  type Profile,
} from "@/types/database";

const subscribeViewport = (cb: () => void) => {
  const mq = window.matchMedia("(max-width: 767px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const getIsMobileViewport = () =>
  window.matchMedia("(max-width: 767px)").matches;

function TrashIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

function SendArrowIcon({ className = "w-5 h-5 translate-x-[1px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M3.4 20.4 21.85 12.65a1 1 0 0 0 0-1.84L3.4 3.06a1 1 0 0 0-1.39 1.07L3.2 10.5l10.3 1.23-10.3 1.23-1.19 6.37a1 1 0 0 0 1.39 1.07Z" />
    </svg>
  );
}

export default function MessagesPage() {
  const supabase = useMemo(() => createClient(), []);
  const { startCall, callActive } = useCall();
  const isMobileScreen = useSyncExternalStore(
    subscribeViewport,
    getIsMobileViewport,
    () => false
  );
  const [mobileView, setMobileView] = useState<"list" | "chat">("list");
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [myName, setMyName] = useState("A community member");
  const [myAvatar, setMyAvatar] = useState<string | null>(null);

  const [partners, setPartners] = useState<Profile[]>([]);
  const [messages, setMessages] = useState<DirectMessage[]>([]);

  const [groups, setGroups] = useState<Organization[]>([]);
  const [groupMessages, setGroupMessages] = useState<OrganizationMessage[]>([]);
  const [orgReadMap, setOrgReadMap] = useState<Record<string, string>>({});

  const [statuses, setStatuses] = useState<MemberStatus[]>([]);
  const [viewedStatusIds, setViewedStatusIds] = useState<Set<string>>(
    () => new Set()
  );
  const [nowMs, setNowMs] = useState<number>(0);
  const [showStatusComposer, setShowStatusComposer] = useState(false);
  const [viewerTarget, setViewerTarget] = useState<
    { mode: "mine" } | { mode: "friends"; index: number } | null
  >(null);

  const [chatTab, setChatTab] = useState<"direct" | "groups" | "status">(
    "direct"
  );
  const [activePartnerId, setActivePartnerId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  const [sidebarSearch, setSidebarSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const attachmentPreviewUrl = useMemo(
    () => (attachment ? URL.createObjectURL(attachment) : null),
    [attachment]
  );

  useEffect(() => {
    return () => {
      if (attachmentPreviewUrl) URL.revokeObjectURL(attachmentPreviewUrl);
    };
  }, [attachmentPreviewUrl]);

  const attachmentKind = attachment ? detectAttachmentKind(attachment) : null;

  const [isRecording, setIsRecording] = useState(false);
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const voiceActionRef = useRef<"discard" | "send">("discard");
  const voiceTargetRef = useRef<{
    tab: "direct" | "groups";
    partnerId: string | null;
    groupId: string | null;
  } | null>(null);
  const messageListRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const resizeComposer = useCallback(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, []);

  const fetchActiveStatusesWithProfiles = useCallback(
    async (userId: string) => {
      const [{ data: statusData }, { data: statusViewData }] = await Promise.all([
        supabase
          .from("member_statuses")
          .select("*")
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: true }),
        supabase
          .from("member_status_views")
          .select("status_id")
          .eq("viewer_id", userId),
      ]);

      const rows = (statusData as MemberStatus[] | null) ?? [];
      const authorIds = Array.from(new Set(rows.map((r) => r.author_id)));
      const profileMap = new Map<
        string,
        Pick<Profile, "id" | "display_name" | "avatar_url" | "is_diaspora">
      >();

      if (authorIds.length > 0) {
        const { data: profData } = await supabase
          .from("profiles")
          .select("id, display_name, avatar_url, is_diaspora")
          .in("id", authorIds);
        for (const p of (profData as Profile[] | null) ?? []) {
          profileMap.set(p.id, {
            id: p.id,
            display_name: p.display_name,
            avatar_url: p.avatar_url,
            is_diaspora: p.is_diaspora,
          });
        }
      }

      return {
        statuses: rows.map((row) => ({
          ...row,
          profiles: profileMap.get(row.author_id) ?? null,
        })),
        viewedStatusIds: (
          (statusViewData as { status_id: string }[] | null) ?? []
        ).map((r) => r.status_id),
      };
    },
    [supabase]
  );

  const fetchChatData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        userId: null,
        myName: "Member",
        myAvatar: null,
        partners: [] as Profile[],
        messages: [] as DirectMessage[],
        groups: [] as Organization[],
        groupMessages: [] as OrganizationMessage[],
        orgReadMap: {} as Record<string, string>,
        statuses: [] as MemberStatus[],
        viewedStatusIds: [] as string[],
        initialTab: "direct" as "direct" | "groups" | "status",
        initialPartnerId: null as string | null,
        initialGroupId: null as string | null,
        hasDeepLink: false,
      };
    }

    const isAdmin = await checkIsReviewer(supabase, user.id);

    const [
      { data: connData },
      { data: msgData },
      { data: myProfile },
      { data: orgData },
      { data: myMemberships },
      statusResult,
    ] = await Promise.all([
      supabase
        .from("member_connections")
        .select("*")
        .eq("status", "accepted")
        .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`),
      supabase
        .from("direct_messages")
        .select("*")
        .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
        .order("created_at", { ascending: true }),
      supabase
        .from("profiles")
        .select("display_name, avatar_url")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("organizations")
        .select("*, lineage_nodes(name, slug)")
        .order("name", { ascending: true }),
      supabase
        .from("organization_memberships")
        .select("organization_id")
        .eq("profile_id", user.id)
        .eq("status", "active"),
      fetchActiveStatusesWithProfiles(user.id),
    ]);

    const connectedIds = Array.from(
      new Set(
        ((connData as MemberConnection[] | null) ?? []).map((c) =>
          c.requester_id === user.id ? c.recipient_id : c.requester_id
        )
      )
    );

    let partnerProfiles: Profile[] = [];
    if (connectedIds.length > 0) {
      const { data: profData } = await supabase
        .from("profiles")
        .select(
          "id, display_name, username, avatar_url, bio, current_location, is_diaspora, profession"
        )
        .in("id", connectedIds)
        .order("display_name", { ascending: true });
      partnerProfiles = (profData as Profile[] | null) ?? [];
    }

    const joinedOrgSet = new Set(
      (myMemberships ?? []).map(
        (m: { organization_id: string }) => m.organization_id
      )
    );
    const accessibleGroups = ((orgData as Organization[] | null) ?? []).filter(
      (o) => isAdmin || joinedOrgSet.has(o.id)
    );

    let loadedGroupMsgs: OrganizationMessage[] = [];
    const readMap: Record<string, string> = {};
    if (accessibleGroups.length > 0) {
      const [{ data: grpMsgData }, { data: readData }] = await Promise.all([
        supabase
          .from("organization_messages")
          .select("*, profiles(display_name, avatar_url)")
          .in(
            "organization_id",
            accessibleGroups.map((g) => g.id)
          )
          .order("created_at", { ascending: true }),
        supabase
          .from("organization_chat_reads")
          .select("organization_id, last_read_at")
          .eq("profile_id", user.id),
      ]);
      loadedGroupMsgs = (grpMsgData as OrganizationMessage[] | null) ?? [];
      (
        (readData as
          | { organization_id: string; last_read_at: string }[]
          | null) ?? []
      ).forEach((row) => {
        readMap[row.organization_id] = row.last_read_at;
      });
    }

    const params =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search)
        : null;
    const requestedWith = params?.get("with");
    const requestedGroup = params?.get("group");

    const requestedTab = params?.get("tab");

    let initialTab: "direct" | "groups" | "status" = "direct";
    const matchedPartner =
      requestedWith && partnerProfiles.some((p) => p.id === requestedWith)
        ? requestedWith
        : partnerProfiles[0]?.id ?? null;
    const matchedGroup =
      requestedGroup && accessibleGroups.some((g) => g.id === requestedGroup)
        ? requestedGroup
        : accessibleGroups[0]?.id ?? null;

    if (requestedTab === "status") {
      initialTab = "status";
    } else if (
      (requestedGroup && matchedGroup === requestedGroup) ||
      (!requestedWith && partnerProfiles.length === 0 && accessibleGroups.length > 0)
    ) {
      initialTab = "groups";
    }

    return {
      userId: user.id,
      myName:
        myProfile?.display_name || user.email?.split("@")[0] || "Community Member",
      myAvatar: myProfile?.avatar_url ?? null,
      partners: partnerProfiles,
      messages: (msgData as DirectMessage[] | null) ?? [],
      groups: accessibleGroups,
      groupMessages: loadedGroupMsgs,
      orgReadMap: readMap,
      statuses: statusResult.statuses,
      viewedStatusIds: statusResult.viewedStatusIds,
      initialTab,
      initialPartnerId: matchedPartner,
      initialGroupId: matchedGroup,
      hasDeepLink: Boolean(
        (requestedWith && matchedPartner === requestedWith) ||
          (requestedGroup && matchedGroup === requestedGroup)
      ),
    };
  }, [fetchActiveStatusesWithProfiles, supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchChatData().then((res) => {
      if (cancelled) return;
      setCurrentUserId(res.userId);
      setMyName(res.myName);
      setMyAvatar(res.myAvatar);
      setPartners(res.partners);
      setMessages(res.messages);
      setGroups(res.groups);
      setGroupMessages(res.groupMessages);
      setOrgReadMap(res.orgReadMap ?? {});
      setStatuses(res.statuses ?? []);
      setViewedStatusIds(new Set(res.viewedStatusIds ?? []));
      setNowMs(Date.now());
      setChatTab(res.initialTab);
      setActivePartnerId(res.initialPartnerId);
      setActiveGroupId(res.initialGroupId);
      if (res.hasDeepLink) {
        setMobileView("chat");
      }
      setLoading(false);
    });
    const expiryTick = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => {
      cancelled = true;
      window.clearInterval(expiryTick);
    };
  }, [fetchChatData]);

  // Realtime subscription for DM + Organization Group Chats
  useEffect(() => {
    if (!currentUserId) return;
    const channel = supabase
      .channel(`ogbaki-chat-${currentUserId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "direct_messages" },
        (payload) => {
          const msg = payload.new as DirectMessage;
          if (
            msg.sender_id !== currentUserId &&
            msg.recipient_id !== currentUserId
          ) {
            return;
          }
          setMessages((prev) =>
            prev.some((existing) => existing.id === msg.id)
              ? prev
              : [...prev, msg]
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "direct_messages" },
        (payload) => {
          const deletedId = (payload.old as { id?: string }).id;
          if (deletedId) {
            setMessages((prev) => prev.filter((m) => m.id !== deletedId));
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "organization_messages" },
        async (payload) => {
          const incoming = payload.new as OrganizationMessage;
          const { data: senderProf } = await supabase
            .from("profiles")
            .select("display_name, avatar_url")
            .eq("id", incoming.sender_id)
            .maybeSingle();

          const enriched: OrganizationMessage = {
            ...incoming,
            profiles: senderProf ?? null,
          };
          setGroupMessages((prev) =>
            prev.some((m) => m.id === enriched.id) ? prev : [...prev, enriched]
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "organization_messages" },
        (payload) => {
          const deletedId = (payload.old as { id?: string }).id;
          if (deletedId) {
            setGroupMessages((prev) => prev.filter((m) => m.id !== deletedId));
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "member_statuses" },
        async (payload) => {
          const incoming = payload.new as MemberStatus;
          if (new Date(incoming.expires_at).getTime() <= Date.now()) return;
          const { data: authorProf } = await supabase
            .from("profiles")
            .select("id, display_name, avatar_url, is_diaspora")
            .eq("id", incoming.author_id)
            .maybeSingle();

          const enriched: MemberStatus = {
            ...incoming,
            profiles: authorProf ?? null,
          };
          setStatuses((prev) =>
            prev.some((s) => s.id === enriched.id) ? prev : [...prev, enriched]
          );
          setNowMs(Date.now());
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "member_statuses" },
        (payload) => {
          const deletedId = (payload.old as { id?: string }).id;
          if (deletedId) {
            setStatuses((prev) => prev.filter((s) => s.id !== deletedId));
          }
        }
      )
      .subscribe();

    const syncStatuses = () => {
      fetchActiveStatusesWithProfiles(currentUserId).then((res) => {
        setStatuses(res.statuses);
        setViewedStatusIds(new Set(res.viewedStatusIds));
        setNowMs(Date.now());
      });
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        syncStatuses();
      }
    };

    window.addEventListener("focus", syncStatuses);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    const pollId = window.setInterval(syncStatuses, 20000);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("focus", syncStatuses);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.clearInterval(pollId);
    };
  }, [supabase, currentUserId, fetchActiveStatusesWithProfiles]);

  useEffect(() => {
    if (!currentUserId || chatTab !== "status") return;
    let cancelled = false;
    fetchActiveStatusesWithProfiles(currentUserId).then((res) => {
      if (cancelled) return;
      setStatuses(res.statuses);
      setViewedStatusIds(new Set(res.viewedStatusIds));
      setNowMs(Date.now());
    });
    return () => {
      cancelled = true;
    };
  }, [currentUserId, chatTab, fetchActiveStatusesWithProfiles]);

  const canMarkActiveRead = !isMobileScreen || mobileView === "chat";

  // Mark unread DMs as read
  const unreadActiveIds = useMemo(() => {
    if (
      !canMarkActiveRead ||
      !currentUserId ||
      chatTab !== "direct" ||
      !activePartnerId
    ) {
      return [];
    }
    return messages
      .filter(
        (m) =>
          m.sender_id === activePartnerId &&
          m.recipient_id === currentUserId &&
          !m.is_read
      )
      .map((m) => m.id);
  }, [canMarkActiveRead, messages, currentUserId, chatTab, activePartnerId]);

  useEffect(() => {
    if (unreadActiveIds.length === 0) return;
    let cancelled = false;
    supabase
      .from("direct_messages")
      .update({ is_read: true })
      .in("id", unreadActiveIds)
      .then(({ error }) => {
        if (cancelled || error) return;
        const idSet = new Set(unreadActiveIds);
        setMessages((prev) =>
          prev.map((m) => (idSet.has(m.id) ? { ...m, is_read: true } : m))
        );
        notifyUnreadSync();
      });
    return () => {
      cancelled = true;
    };
  }, [supabase, unreadActiveIds]);

  const activeGroupLatestUnreadAt = useMemo(() => {
    if (
      !canMarkActiveRead ||
      !currentUserId ||
      chatTab !== "groups" ||
      !activeGroupId
    ) {
      return null;
    }
    const cutoff = new Date(
      orgReadMap[activeGroupId] || "1970-01-01"
    ).getTime();
    let latest = 0;
    for (const m of groupMessages) {
      if (
        m.organization_id === activeGroupId &&
        m.sender_id !== currentUserId
      ) {
        const ts = new Date(m.created_at).getTime();
        if (ts > cutoff && ts > latest) latest = ts;
      }
    }
    return latest > 0 ? latest : null;
  }, [
    canMarkActiveRead,
    currentUserId,
    chatTab,
    activeGroupId,
    orgReadMap,
    groupMessages,
  ]);

  useEffect(() => {
    if (!currentUserId || !activeGroupId || !activeGroupLatestUnreadAt) return;
    let cancelled = false;
    const readIso = new Date(
      Math.max(Date.now(), activeGroupLatestUnreadAt)
    ).toISOString();
    supabase
      .from("organization_chat_reads")
      .upsert({
        organization_id: activeGroupId,
        profile_id: currentUserId,
        last_read_at: readIso,
      })
      .then(({ error }) => {
        if (cancelled || error) return;
        setOrgReadMap((prev) => ({ ...prev, [activeGroupId]: readIso }));
        notifyUnreadSync();
      });
    return () => {
      cancelled = true;
    };
  }, [supabase, currentUserId, activeGroupId, activeGroupLatestUnreadAt]);

  useEffect(() => {
    return () => {
      voiceActionRef.current = "discard";
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const activeDirectMessages = useMemo(() => {
    if (!currentUserId || !activePartnerId) return [];
    return messages.filter(
      (m) =>
        (m.sender_id === currentUserId && m.recipient_id === activePartnerId) ||
        (m.sender_id === activePartnerId && m.recipient_id === currentUserId)
    );
  }, [messages, currentUserId, activePartnerId]);

  const activeGroupMessages = useMemo(() => {
    if (!activeGroupId) return [];
    return groupMessages.filter((m) => m.organization_id === activeGroupId);
  }, [groupMessages, activeGroupId]);

  const shownMessageCount =
    chatTab === "direct"
      ? activeDirectMessages.length
      : activeGroupMessages.length;

  useEffect(() => {
    const container = messageListRef.current;
    if (!container) return;
    container.scrollTo({
      top: container.scrollHeight,
      behavior: "smooth",
    });
  }, [shownMessageCount, chatTab, activePartnerId, activeGroupId]);

  const dispatchMessagePayload = useCallback(
    async (
      textContent: string | null,
      fileToSend: File | null,
      targetTab: "direct" | "groups",
      partnerId: string | null,
      groupId: string | null
    ) => {
      if (!currentUserId) return;
      const uploadedMeta = fileToSend
        ? await uploadChatAttachment(supabase, currentUserId, fileToSend)
        : {
            attachment_url: null,
            attachment_name: null,
            attachment_type: null,
            attachment_size: null,
          };

      if (targetTab === "direct" && partnerId) {
        const { data: inserted, error: insertError } = await supabase
          .from("direct_messages")
          .insert({
            sender_id: currentUserId,
            recipient_id: partnerId,
            content: textContent,
            ...uploadedMeta,
          })
          .select("*")
          .single();

        if (insertError) throw insertError;

        if (inserted) {
          setMessages((prev) =>
            prev.some((m) => m.id === inserted.id)
              ? prev
              : [...prev, inserted as DirectMessage]
          );
        }

        await supabase.from("notifications").insert({
          recipient_id: partnerId,
          actor_id: currentUserId,
          type: "direct_message",
          title: `New message from ${myName}`,
          body:
            (textContent || "").slice(0, 90) ||
            (uploadedMeta.attachment_type === "audio"
              ? "Sent a voice note"
              : uploadedMeta.attachment_name
              ? `Shared ${uploadedMeta.attachment_name}`
              : "Sent an attachment"),
          link_url: `/messages?with=${currentUserId}`,
        });
      } else if (targetTab === "groups" && groupId) {
        const { data: inserted, error: insertError } = await supabase
          .from("organization_messages")
          .insert({
            organization_id: groupId,
            sender_id: currentUserId,
            content: textContent,
            ...uploadedMeta,
          })
          .select("*")
          .single();

        if (insertError) throw insertError;

        if (inserted) {
          const enriched: OrganizationMessage = {
            ...(inserted as OrganizationMessage),
            profiles: { display_name: myName, avatar_url: myAvatar },
          };
          setGroupMessages((prev) =>
            prev.some((m) => m.id === enriched.id) ? prev : [...prev, enriched]
          );
        }
      }
    },
    [currentUserId, myAvatar, myName, supabase]
  );

  const startVoiceNote = async () => {
    setFeedback(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setFeedback("Microphone recording is not supported in this browser.");
      return;
    }

    voiceTargetRef.current = {
      tab: chatTab === "groups" ? "groups" : "direct",
      partnerId: activePartnerId,
      groupId: activeGroupId,
    };
    voiceActionRef.current = "discard";

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        recorderRef.current = null;

        const action = voiceActionRef.current;
        const target = voiceTargetRef.current;
        const capturedChunks = [...chunksRef.current];
        chunksRef.current = [];

        if (action !== "send" || !target) {
          setSending(false);
          return;
        }

        const rawBlob = new Blob(capturedChunks, {
          type: recorder.mimeType || "audio/webm",
        });

        if (rawBlob.size === 0) {
          setSending(false);
          setFeedback("Recording was empty. Hold a moment and try again.");
          return;
        }

        let finalBlob: Blob = rawBlob;
        let finalName = "voice-note.webm";
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          const ctx = new AudioCtx();
          const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
          finalBlob = audioBufferToWavBlob(decoded);
          finalName = "voice-note.wav";
          await ctx.close();
        } catch {
          // Keep native recording if decodeAudioData fails
        }

        try {
          const voiceFile = new File([finalBlob], finalName, {
            type: finalBlob.type,
          });
          await dispatchMessagePayload(
            null,
            voiceFile,
            target.tab,
            target.partnerId,
            target.groupId
          );
        } catch (err) {
          setFeedback(
            err instanceof Error ? err.message : "Could not send voice note."
          );
        } finally {
          setSending(false);
        }
      };

      recorder.start();
      setIsRecording(true);
      setIsRecordingPaused(false);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        if (recorderRef.current?.state === "recording") {
          setRecordSeconds((s) => s + 1);
        }
      }, 1000);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Could not access microphone."
      );
    }
  };

  const cancelVoiceNote = () => {
    voiceActionRef.current = "discard";
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    setIsRecordingPaused(false);
    setRecordSeconds(0);
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const togglePauseVoiceNote = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === "recording" && typeof rec.pause === "function") {
      rec.pause();
      setIsRecordingPaused(true);
    } else if (rec.state === "paused" && typeof rec.resume === "function") {
      rec.resume();
      setIsRecordingPaused(false);
    }
  };

  const sendVoiceNote = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    voiceActionRef.current = "send";
    setIsRecording(false);
    setIsRecordingPaused(false);
    setRecordSeconds(0);
    setSending(true);
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      setSending(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId) return;
    if (!draft.trim() && !attachment) return;
    if (chatTab === "direct" && !activePartnerId) return;
    if (chatTab === "groups" && !activeGroupId) return;

    setSending(true);
    setFeedback(null);

    try {
      await dispatchMessagePayload(
        draft.trim() || null,
        attachment,
        chatTab === "groups" ? "groups" : "direct",
        activePartnerId,
        activeGroupId
      );

      setDraft("");
      setAttachment(null);
      if (composerRef.current) {
        composerRef.current.style.height = "auto";
      }
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Could not send message."
      );
    } finally {
      setSending(false);
    }
  };

  const handleUnsendDirect = async (msgId: string) => {
    const { error } = await supabase
      .from("direct_messages")
      .delete()
      .eq("id", msgId);
    if (!error) {
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    }
  };

  const handleDeleteGroupMsg = async (msgId: string) => {
    const { error } = await supabase
      .from("organization_messages")
      .delete()
      .eq("id", msgId);
    if (!error) {
      setGroupMessages((prev) => prev.filter((m) => m.id !== msgId));
    }
  };

  const q = sidebarSearch.trim().toLowerCase();
  const filteredPartners = partners.filter((p) => {
    if (!q) return true;
    return (
      (p.display_name || "").toLowerCase().includes(q) ||
      (p.username || "").toLowerCase().includes(q) ||
      (p.current_location || "").toLowerCase().includes(q)
    );
  });

  const filteredGroups = groups.filter((g) => {
    if (!q) return true;
    const node = unwrapRelation(g.lineage_nodes);
    return (
      g.name.toLowerCase().includes(q) ||
      (node?.name || "").toLowerCase().includes(q)
    );
  });

  const totalUnreadDirect = useMemo(
    () =>
      messages.filter(
        (m) => m.recipient_id === currentUserId && !m.is_read
      ).length,
    [messages, currentUserId]
  );

  const unreadCountForOrg = useCallback(
    (orgId: string) => {
      const cutoff = new Date(orgReadMap[orgId] || "1970-01-01").getTime();
      return groupMessages.filter(
        (m) =>
          m.organization_id === orgId &&
          m.sender_id !== currentUserId &&
          new Date(m.created_at).getTime() > cutoff
      ).length;
    },
    [groupMessages, orgReadMap, currentUserId]
  );

  const totalUnreadGroups = useMemo(
    () => groups.reduce((acc, g) => acc + unreadCountForOrg(g.id), 0),
    [groups, unreadCountForOrg]
  );

  const activePartner =
    partners.find((p) => p.id === activePartnerId) ?? null;
  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? null;

  const connectedPartnerIdSet = useMemo(
    () => new Set(partners.map((p) => p.id)),
    [partners]
  );

  const { myStatuses, friendGroups } = useMemo(() => {
    if (!currentUserId || nowMs === 0) {
      return {
        myStatuses: [] as MemberStatus[],
        friendGroups: [] as StatusAuthorGroup[],
      };
    }
    return groupStatusesByAuthor(statuses, currentUserId, viewedStatusIds, nowMs);
  }, [statuses, currentUserId, viewedStatusIds, nowMs]);

  const filteredFriendStatusGroups = !q
    ? friendGroups
    : friendGroups.filter((g) => g.authorName.toLowerCase().includes(q));

  const unviewedStatusGroupCount = friendGroups.filter(
    (g) => g.hasUnviewed
  ).length;

  const handleMarkStatusViewed = useCallback((statusId: string) => {
    setViewedStatusIds((prev) => {
      if (prev.has(statusId)) return prev;
      const next = new Set(prev);
      next.add(statusId);
      return next;
    });
  }, []);

  const handleDeleteStatus = useCallback(
    async (statusId: string) => {
      const { error } = await supabase
        .from("member_statuses")
        .delete()
        .eq("id", statusId);
      if (!error) {
        setStatuses((prev) => prev.filter((s) => s.id !== statusId));
      }
    },
    [supabase]
  );

  const viewerGroups: StatusAuthorGroup[] = useMemo(() => {
    if (!viewerTarget || !currentUserId) return [];
    if (viewerTarget.mode === "mine") {
      if (myStatuses.length === 0) return [];
      return [
        {
          authorId: currentUserId,
          authorName: "My Status",
          authorAvatar: myAvatar,
          statuses: myStatuses,
          latestAt: new Date(
            myStatuses[myStatuses.length - 1].created_at
          ).getTime(),
          hasUnviewed: false,
        },
      ];
    }
    return friendGroups;
  }, [viewerTarget, currentUserId, myStatuses, myAvatar, friendGroups]);

  if (loading) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] bg-[#fcfaf5] flex items-center justify-center text-gray-500">
        Opening private chat &amp; organization rooms...
      </div>
    );
  }

  if (!currentUserId) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] bg-[#fcfaf5] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-2xl border border-gray-200 text-center space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">Member Messages</h1>
          <p className="text-sm text-gray-600">
            Sign in to chat privately with connections or join Organization
            &amp; Family group chat rooms.
          </p>
          <Link
            href="/auth"
            className="inline-block rounded-xl bg-gray-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  const openFriendStatusAt = (filteredIdx: number) => {
    const target = filteredFriendStatusGroups[filteredIdx];
    if (!target) return;
    const realIdx = friendGroups.findIndex((g) => g.authorId === target.authorId);
    if (realIdx >= 0) {
      setViewerTarget({ mode: "friends", index: realIdx });
    }
  };

  return (
    <div className="h-[calc(100dvh-4rem)] w-full max-w-full bg-white overflow-hidden flex flex-col">
      <div className="w-full max-w-full flex-1 min-h-0 overflow-hidden grid grid-cols-1 md:grid-rows-[minmax(0,1fr)] md:grid-cols-12">
        {/* Left Sidebar */}
        <div
          className={`${
            mobileView === "chat" ? "hidden md:flex" : "flex"
          } md:col-span-4 xl:col-span-3 min-h-0 h-full overflow-hidden md:border-r border-gray-200 flex-col bg-gray-50/50`}
        >
          <div className="px-3 pt-2.5 pb-2 border-b border-gray-200 bg-white space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold text-gray-900 truncate">
                  Chats
                </h1>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  <Link href="/connect" className="text-blue-700 hover:underline">
                    Network
                  </Link>
                  <span className="text-gray-300">&bull;</span>
                  <Link
                    href="/organizations"
                    className="text-green-700 hover:underline"
                  >
                    Orgs
                  </Link>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowStatusComposer(true)}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs shrink-0"
              >
                + Status
              </button>
            </div>
            <div className="grid grid-cols-3 bg-gray-100 p-1 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setChatTab("direct")}
                  className={`py-1.5 rounded-lg transition-colors flex items-center justify-center gap-1 ${
                    chatTab === "direct"
                      ? "bg-white text-gray-900 shadow-xs"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <span>Direct ({partners.length})</span>
                  {totalUnreadDirect > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-blue-600 text-white text-[10px]">
                      {totalUnreadDirect}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setChatTab("groups")}
                  className={`py-1.5 rounded-lg transition-colors flex items-center justify-center gap-1 ${
                    chatTab === "groups"
                      ? "bg-white text-gray-900 shadow-xs"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <span>Groups ({groups.length})</span>
                  {totalUnreadGroups > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-green-600 text-white text-[10px]">
                      {totalUnreadGroups}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setChatTab("status")}
                  className={`py-1.5 rounded-lg transition-colors flex items-center justify-center gap-1 ${
                    chatTab === "status"
                      ? "bg-white text-emerald-800 shadow-xs"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <span>Status</span>
                  {unviewedStatusGroupCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px]">
                      {unviewedStatusGroupCount}
                    </span>
                  )}
                </button>
              </div>

              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder={
                    chatTab === "direct"
                      ? "Search connected members..."
                      : chatTab === "groups"
                      ? "Search family / org rooms..."
                      : "Search status updates..."
                  }
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-[16px] sm:text-sm text-black focus:border-blue-600 focus:outline-none"
                />
            </div>

            {chatTab !== "status" && (
              <StatusStrip
                myName={myName}
                myAvatar={myAvatar}
                myStatuses={myStatuses}
                friendGroups={friendGroups}
                onOpenComposer={() => setShowStatusComposer(true)}
                onViewMyStatus={() => setViewerTarget({ mode: "mine" })}
                onViewFriendGroup={(idx) =>
                  setViewerTarget({ mode: "friends", index: idx })
                }
              />
            )}

            <div className="overflow-y-auto overscroll-contain flex-1 min-h-0 divide-y divide-gray-100">
              {chatTab === "status" ? (
                <StatusTabList
                  myName={myName}
                  myAvatar={myAvatar}
                  myStatuses={myStatuses}
                  friendGroups={filteredFriendStatusGroups}
                  onOpenComposer={() => setShowStatusComposer(true)}
                  onViewMyStatus={() => setViewerTarget({ mode: "mine" })}
                  onViewFriendGroup={openFriendStatusAt}
                />
              ) : chatTab === "direct" ? (
                  filteredPartners.length === 0 ? (
                    <div className="p-6 text-center text-xs text-gray-500">
                      No connected members match.{" "}
                      <Link href="/connect" className="text-blue-700 underline">
                        Connect with kinsfolk
                      </Link>
                    </div>
                  ) : (
                    filteredPartners.map((partner) => {
                      const partnerMsgs = messages.filter(
                        (m) =>
                          (m.sender_id === currentUserId &&
                            m.recipient_id === partner.id) ||
                          (m.sender_id === partner.id &&
                            m.recipient_id === currentUserId)
                      );
                      const lastMsg = partnerMsgs[partnerMsgs.length - 1];
                      const unread = partnerMsgs.filter(
                        (m) => m.sender_id === partner.id && !m.is_read
                      ).length;
                      const isActive = partner.id === activePartnerId;

                      return (
                        <div
                          key={partner.id}
                          onClick={() => {
                            setActivePartnerId(partner.id);
                            setMobileView("chat");
                          }}
                          className={`w-full text-left p-3.5 flex items-center gap-3 transition-colors cursor-pointer ${
                            isActive ? "bg-blue-50" : "hover:bg-gray-100"
                          }`}
                        >
                          <Link
                            href={`/members/${partner.id}`}
                            onClick={(e) => e.stopPropagation()}
                            title={`View ${partner.display_name || "Member"} profile`}
                            className="shrink-0 hover:opacity-85 transition-opacity"
                          >
                            <MemberAvatar
                              src={partner.avatar_url}
                              name={partner.display_name || partner.username}
                              sizeClass="w-10 h-10 text-sm"
                            />
                          </Link>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-sm text-gray-900 truncate">
                                {partner.display_name || "Connected Member"}
                              </span>
                              {unread > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                                  {unread}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-gray-500 truncate mt-0.5">
                              {lastMsg
                                ? lastMsg.content ||
                                  (lastMsg.attachment_name
                                    ? `📎 ${lastMsg.attachment_name}`
                                    : "Attachment")
                                : partner.current_location ||
                                  "Start a conversation"}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )
                ) : filteredGroups.length === 0 ? (
                  <div className="p-6 text-center text-xs text-gray-500">
                    Join an organization in{" "}
                    <Link
                      href="/organizations"
                      className="text-green-700 underline"
                    >
                      Organizations
                    </Link>{" "}
                    to unlock its family/community group chat room.
                  </div>
                ) : (
                  filteredGroups.map((org) => {
                    const node = unwrapRelation(org.lineage_nodes);
                    const msgs = groupMessages.filter(
                      (m) => m.organization_id === org.id
                    );
                    const lastMsg = msgs[msgs.length - 1];
                    const orgUnread = unreadCountForOrg(org.id);
                    const isActive = org.id === activeGroupId;

                    return (
                      <div
                        key={org.id}
                        onClick={() => {
                          setActiveGroupId(org.id);
                          setMobileView("chat");
                        }}
                        className={`w-full text-left p-3.5 flex items-center gap-3 transition-colors cursor-pointer ${
                          isActive ? "bg-green-50" : "hover:bg-gray-100"
                        }`}
                      >
                        <Link
                          href={
                            node?.slug
                              ? `/explore/${node.slug}`
                              : "/organizations"
                          }
                          onClick={(e) => e.stopPropagation()}
                          title={`View ${org.name}`}
                          className="w-10 h-10 rounded-full bg-green-100 text-green-800 font-bold text-sm flex items-center justify-center shrink-0 hover:bg-green-200 transition-colors"
                        >
                          {org.name.charAt(0).toUpperCase()}
                        </Link>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-gray-900 truncate">
                              {org.name}
                            </span>
                            {orgUnread > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-green-600 text-white text-[10px] font-bold">
                                {orgUnread}
                              </span>
                            ) : (
                              msgs.length > 0 && (
                                <span className="text-[10px] text-gray-400">
                                  {msgs.length}
                                </span>
                              )
                            )}
                          </div>
                          <p className="text-xs text-gray-500 truncate mt-0.5">
                            {lastMsg
                              ? lastMsg.content ||
                                (lastMsg.attachment_name
                                  ? `📎 ${lastMsg.attachment_name}`
                                  : "Shared media")
                              : node?.name || org.org_type.replace(/_/g, " ")}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Panel */}
            <div
              className={`${
                mobileView === "list" ? "hidden md:flex" : "flex"
              } md:col-span-8 xl:col-span-9 min-h-0 h-full overflow-hidden flex-col bg-[#f8f9fb]`}
            >
              {(chatTab === "direct" && activePartner) ||
              (chatTab === "groups" && activeGroup) ? (
                <>
                  {/* Conversation Header */}
                  {chatTab === "direct" && activePartner ? (
                    <div className="p-3 sm:p-4 bg-white border-b border-gray-200 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
                      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => setMobileView("list")}
                          aria-label="Back to chats list"
                          className="md:hidden -ml-1 rounded-xl p-2 text-gray-700 hover:bg-gray-100 font-bold shrink-0"
                        >
                          &larr;
                        </button>
                        <Link
                          href={`/members/${activePartner.id}`}
                          className="flex items-center gap-2.5 sm:gap-3 min-w-0 group"
                        >
                          <MemberAvatar
                            src={activePartner.avatar_url}
                            name={
                              activePartner.display_name ||
                              activePartner.username
                            }
                            sizeClass="w-10 h-10 text-sm"
                          />
                          <div className="min-w-0">
                            <h2 className="font-bold text-gray-900 truncate group-hover:text-blue-700 group-hover:underline">
                              {activePartner.display_name || "Connected Member"}
                            </h2>
                            <p className="text-[11px] sm:text-xs text-gray-500 truncate">
                              {activePartner.profession
                                ? `${activePartner.profession} • `
                                : ""}
                              {activePartner.is_diaspora
                                ? "Diaspora"
                                : "Homeland"}
                              {activePartner.current_location
                                ? ` (${activePartner.current_location})`
                                : ""}
                            </p>
                          </div>
                        </Link>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={callActive}
                          onClick={() =>
                            void startCall({
                              partnerId: activePartner.id,
                              partnerName:
                                activePartner.display_name ||
                                activePartner.username ||
                                "Connected Member",
                              partnerAvatar: activePartner.avatar_url,
                              mode: "audio",
                            })
                          }
                          title="Start End-to-End Encrypted Audio Call"
                          className="rounded-xl border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-100 disabled:opacity-40"
                        >
                          📞 Call
                        </button>
                        <button
                          type="button"
                          disabled={callActive}
                          onClick={() =>
                            void startCall({
                              partnerId: activePartner.id,
                              partnerName:
                                activePartner.display_name ||
                                activePartner.username ||
                                "Connected Member",
                              partnerAvatar: activePartner.avatar_url,
                              mode: "video",
                            })
                          }
                          title="Start End-to-End Encrypted Video Call"
                          className="rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-40"
                        >
                          📹 Video
                        </button>
                        <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold text-green-700 bg-green-50 border border-green-200 px-2.5 py-1 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-600 animate-pulse" />
                          Connected DM
                        </span>
                      </div>
                    </div>
                  ) : activeGroup ? (
                    <div className="p-3 sm:p-4 bg-white border-b border-gray-200 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
                      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => setMobileView("list")}
                          aria-label="Back to chats list"
                          className="md:hidden -ml-1 rounded-xl p-2 text-gray-700 hover:bg-gray-100 font-bold shrink-0"
                        >
                          &larr;
                        </button>
                        <Link
                          href={
                            unwrapRelation(activeGroup.lineage_nodes)?.slug
                              ? `/explore/${
                                  unwrapRelation(activeGroup.lineage_nodes)!.slug
                                }`
                              : "/organizations"
                          }
                          className="flex items-center gap-2.5 sm:gap-3 min-w-0 group"
                        >
                          <div className="w-10 h-10 rounded-full bg-green-100 text-green-800 font-bold flex items-center justify-center shrink-0 group-hover:bg-green-200 transition-colors">
                            {activeGroup.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <h2 className="font-bold text-gray-900 truncate group-hover:text-green-700 group-hover:underline">
                              {activeGroup.name}
                            </h2>
                            <p className="text-xs text-gray-500 truncate">
                              {unwrapRelation(activeGroup.lineage_nodes)?.name ||
                                activeGroup.org_type.replace(/_/g, " ")}{" "}
                              &bull; Group Hall
                            </p>
                          </div>
                        </Link>
                      </div>
                      <Link
                        href="/organizations"
                        className="hidden sm:inline-block text-xs font-semibold text-green-700 bg-green-50 border border-green-200 px-3 py-1 rounded-full shrink-0 hover:bg-green-100"
                      >
                        Organization Room
                      </Link>
                    </div>
                  ) : null}

                  {/* Scrollable Messages OR Focused WhatsApp Attachment Preview */}
                  {attachment ? (
                    <div className="flex-1 min-h-0 bg-gray-950 text-white flex flex-col justify-between p-3 sm:p-5 overflow-hidden">
                      <div className="flex items-center justify-between gap-3 shrink-0">
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-white truncate">
                            {attachment.name}
                          </p>
                          <p className="text-[11px] text-white/65">
                            {formatFileSize(attachment.size)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachment(null)}
                          title="Delete selected file"
                          aria-label="Delete selected file"
                          className="w-10 h-10 rounded-full bg-white/15 hover:bg-red-600 text-white flex items-center justify-center transition-colors shrink-0"
                        >
                          <TrashIcon />
                        </button>
                      </div>

                      <div className="flex-1 min-h-0 flex items-center justify-center py-3 overflow-hidden">
                        {attachmentKind === "image" && attachmentPreviewUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={attachmentPreviewUrl}
                            alt={attachment.name}
                            className="max-h-full max-w-full rounded-2xl object-contain"
                          />
                        ) : attachmentKind === "video" && attachmentPreviewUrl ? (
                          <video
                            controls
                            playsInline
                            src={attachmentPreviewUrl}
                            className="max-h-full max-w-full rounded-2xl bg-black"
                          />
                        ) : attachmentKind === "audio" && attachmentPreviewUrl ? (
                          <div className="bg-white/10 border border-white/15 rounded-2xl p-5 max-w-sm w-full space-y-3 text-center">
                            <div className="text-4xl">🎵</div>
                            <p className="text-sm font-bold truncate">
                              {attachment.name}
                            </p>
                            <audio
                              controls
                              src={attachmentPreviewUrl}
                              className="w-full"
                            />
                          </div>
                        ) : (
                          <div className="bg-white/10 border border-white/15 rounded-2xl p-6 max-w-sm w-full text-center space-y-2">
                            <div className="text-5xl">📄</div>
                            <p className="text-sm font-bold break-words">
                              {attachment.name}
                            </p>
                            <p className="text-xs text-white/70">
                              {formatFileSize(attachment.size)}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      ref={messageListRef}
                      className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4"
                    >
                      {chatTab === "direct" ? (
                      activeDirectMessages.length === 0 ? (
                        <div className="h-full flex items-center justify-center text-center text-sm text-gray-500 px-6">
                          Say hello to{" "}
                          {activePartner?.display_name || "your connection"}!
                          Share messages, family photos, documents, videos, or
                          voice notes below.
                        </div>
                      ) : (
                        activeDirectMessages.map((msg) => {
                          const mine = msg.sender_id === currentUserId;
                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${
                                mine ? "items-end" : "items-start"
                              }`}
                            >
                              <div
                                className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 shadow-xs space-y-2 ${
                                  mine
                                    ? "bg-blue-600 text-white"
                                    : "bg-white border border-gray-200 text-gray-900"
                                }`}
                              >
                                {msg.attachment_url && (
                                  <ChatAttachmentPreview
                                    url={msg.attachment_url}
                                    name={msg.attachment_name}
                                    type={msg.attachment_type}
                                    size={msg.attachment_size}
                                    mine={mine}
                                  />
                                )}
                                  {msg.content && (
                                    <p className="text-[15px] sm:text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                      {msg.content}
                                    </p>
                                  )}
                              </div>
                              <div className="flex items-center gap-2 mt-1 px-1 text-[10px] text-gray-400">
                                <span>
                                  {new Date(msg.created_at).toLocaleTimeString(
                                    [],
                                    { hour: "2-digit", minute: "2-digit" }
                                  )}
                                </span>
                                {mine && (
                                  <>
                                    <span>{msg.is_read ? "• Read" : ""}</span>
                                    <button
                                      type="button"
                                      onClick={() => handleUnsendDirect(msg.id)}
                                      className="hover:text-red-500"
                                    >
                                      Unsend
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )
                    ) : activeGroupMessages.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-center text-sm text-gray-500 px-6">
                        Welcome to the{" "}
                        <strong className="mx-1">{activeGroup?.name}</strong>{" "}
                        group room! Coordinate meetings, share flyers/documents,
                        or post family updates with fellow members.
                      </div>
                    ) : (
                      activeGroupMessages.map((msg) => {
                        const mine = msg.sender_id === currentUserId;
                        const sender = unwrapRelation(msg.profiles);
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${
                              mine ? "items-end" : "items-start"
                            }`}
                          >
                            {!mine && (
                              <Link
                                href={`/members/${msg.sender_id}`}
                                className="inline-flex items-center gap-2 mb-1 px-1 group"
                              >
                                <MemberAvatar
                                  src={sender?.avatar_url}
                                  name={sender?.display_name}
                                  sizeClass="w-5 h-5 text-[10px]"
                                />
                                <span className="text-xs font-bold text-gray-700 group-hover:text-blue-700 group-hover:underline">
                                  {sender?.display_name || "Member"}
                                </span>
                              </Link>
                            )}

                            <div
                              className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 shadow-xs space-y-2 ${
                                mine
                                  ? "bg-green-700 text-white"
                                  : "bg-white border border-gray-200 text-gray-900"
                              }`}
                            >
                              {msg.attachment_url && (
                                <ChatAttachmentPreview
                                  url={msg.attachment_url}
                                  name={msg.attachment_name}
                                  type={msg.attachment_type}
                                  size={msg.attachment_size}
                                  mine={mine}
                                />
                              )}
                              {msg.content && (
                                <p className="text-[15px] sm:text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                  {msg.content}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 mt-1 px-1 text-[10px] text-gray-400">
                              <span>
                                {new Date(msg.created_at).toLocaleTimeString(
                                  [],
                                  { hour: "2-digit", minute: "2-digit" }
                                )}
                              </span>
                                {mine && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteGroupMsg(msg.id)}
                                    className="hover:text-red-500"
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {/* Composer */}
                  <form
                    onSubmit={handleSendMessage}
                    className="px-2.5 sm:px-4 py-2.5 sm:py-3 bg-[#f0f2f5] border-t border-gray-200 space-y-2 shrink-0"
                  >
                    {feedback && (
                      <p className="text-xs text-red-600 font-medium px-1">
                        {feedback}
                      </p>
                    )}

                    {isRecording ? (
                      <div className="flex items-center justify-between gap-3 w-full md:w-auto md:min-w-[360px] md:ml-auto bg-white rounded-full px-2 py-1.5 border border-gray-200 shadow-xs">
                        {/* Left end: Delete (Trash symbol) */}
                        <button
                          type="button"
                          onClick={cancelVoiceNote}
                          title="Delete recording"
                          aria-label="Delete recording"
                          className="w-10 h-10 rounded-full text-gray-500 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors shrink-0"
                        >
                          <TrashIcon />
                        </button>

                        {/* Middle: Recording indicator + Timer + Pause/Resume symbol */}
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-2 text-sm font-semibold text-gray-800 tabular-nums">
                            <span
                              className={`w-2.5 h-2.5 rounded-full ${
                                isRecordingPaused
                                  ? "bg-amber-500"
                                  : "bg-red-600 animate-pulse"
                              }`}
                            />
                            <span>
                              {Math.floor(recordSeconds / 60)}:
                              {String(recordSeconds % 60).padStart(2, "0")}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={togglePauseVoiceNote}
                            title={
                              isRecordingPaused
                                ? "Resume recording"
                                : "Pause recording"
                            }
                            aria-label={
                              isRecordingPaused
                                ? "Resume recording"
                                : "Pause recording"
                            }
                            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                              isRecordingPaused
                                ? "bg-red-50 text-red-600 hover:bg-red-100"
                                : "bg-gray-100 text-gray-800 hover:bg-gray-200"
                            }`}
                          >
                            {isRecordingPaused ? (
                              <svg
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                className="w-5 h-5"
                              >
                                <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z" />
                                <path d="M19 11a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.92V20H8.5a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H13v-2.08A7 7 0 0 0 19 11Z" />
                              </svg>
                            ) : (
                              <svg
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                className="w-5 h-5"
                              >
                                <rect x="6" y="5" width="4" height="14" rx="1" />
                                <rect x="14" y="5" width="4" height="14" rx="1" />
                              </svg>
                            )}
                          </button>
                        </div>

                        {/* Right end: Send arrow symbol */}
                        <button
                          type="button"
                          onClick={sendVoiceNote}
                          title="Send voice note"
                          aria-label="Send voice note"
                          className={`w-10 h-10 rounded-full text-white flex items-center justify-center shadow-xs transition-colors shrink-0 ${
                            chatTab === "groups"
                              ? "bg-green-700 hover:bg-green-800"
                              : "bg-blue-600 hover:bg-blue-700"
                          }`}
                        >
                          <SendArrowIcon />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-end gap-2 min-w-0">
                        {!attachment && (
                          <label
                            title="Attach photo, video, audio, or file"
                            aria-label="Attach photo, video, audio, or file"
                            className="cursor-pointer w-10 h-10 rounded-full border border-gray-300 bg-white flex items-center justify-center text-gray-700 hover:bg-gray-100 shrink-0"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="w-5 h-5"
                            >
                              <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                            </svg>
                            <input
                              type="file"
                              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                              onChange={(e) => {
                                const picked = e.target.files?.[0] ?? null;
                                if (picked) setAttachment(picked);
                                e.target.value = "";
                              }}
                              className="hidden"
                            />
                          </label>
                        )}

                        <textarea
                          ref={composerRef}
                          rows={1}
                          value={draft}
                          onChange={(e) => {
                            setDraft(e.target.value);
                            resizeComposer();
                          }}
                          onKeyDown={(e) => {
                            if (
                              !isMobileScreen &&
                              e.key === "Enter" &&
                              !e.shiftKey
                            ) {
                              e.preventDefault();
                              e.currentTarget.form?.requestSubmit();
                            }
                          }}
                          placeholder={
                            attachment
                              ? "Add a caption..."
                              : chatTab === "direct"
                              ? `Message ${
                                  activePartner?.display_name || "connection"
                                }...`
                              : `Message ${activeGroup?.name || "group"}...`
                          }
                          className="flex-1 min-w-0 w-full rounded-2xl border border-gray-300 bg-white px-3.5 py-2.5 text-[16px] leading-[1.35] text-black resize-none overflow-y-auto min-h-[44px] max-h-[144px] focus:border-blue-600 focus:outline-none"
                        />

                        {draft.trim() || attachment ? (
                          <button
                            type="submit"
                            disabled={sending}
                            title="Send message"
                            aria-label="Send message"
                            className={`w-10 h-10 rounded-full text-white flex items-center justify-center disabled:opacity-50 shrink-0 shadow-xs transition-colors ${
                              chatTab === "groups"
                                ? "bg-green-700 hover:bg-green-800"
                                : "bg-blue-600 hover:bg-blue-700"
                            }`}
                          >
                            {sending ? (
                              <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                            ) : (
                              <SendArrowIcon />
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={startVoiceNote}
                            disabled={sending}
                            title="Record voice note"
                            aria-label="Record voice note"
                            className={`w-10 h-10 rounded-full text-white flex items-center justify-center disabled:opacity-50 shrink-0 shadow-xs transition-colors ${
                              chatTab === "groups"
                                ? "bg-green-700 hover:bg-green-800"
                                : "bg-blue-600 hover:bg-blue-700"
                            }`}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="currentColor"
                              className="w-5 h-5"
                            >
                              <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z" />
                              <path d="M19 11a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.92V20H8.5a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H13v-2.08A7 7 0 0 0 19 11Z" />
                            </svg>
                          </button>
                        )}
                      </div>
                    )}
                  </form>
                </>
              ) : chatTab === "status" ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10 space-y-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-3xl">
                    🟢
                  </div>
                  <div className="space-y-1 max-w-sm">
                    <h2 className="text-lg font-extrabold text-gray-900">
                      24-Hour Member Statuses
                    </h2>
                    <p className="text-sm text-gray-600">
                      Share quick text thoughts, photos, short videos, or links
                      with kinsfolk. Every status disappears automatically after
                      24 hours.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowStatusComposer(true)}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white shadow-xs"
                  >
                    + Post 24h Status
                  </button>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center text-gray-500 text-sm px-6 text-center">
                  {chatTab === "direct"
                    ? "Select a connected member on the left to start chatting."
                    : "Select an organization group room on the left to view messages."}
                </div>
              )}
            </div>
      </div>

      {showStatusComposer && currentUserId && (
        <StatusComposerModal
          supabase={supabase}
          currentUserId={currentUserId}
          myName={myName}
          myAvatar={myAvatar}
          onClose={() => setShowStatusComposer(false)}
          onCreated={(created) => {
            setStatuses((prev) =>
              prev.some((s) => s.id === created.id) ? prev : [...prev, created]
            );
            setNowMs(Date.now());
          }}
        />
      )}

      {viewerTarget && viewerGroups.length > 0 && currentUserId && (
        <StatusViewerModal
          supabase={supabase}
          currentUserId={currentUserId}
          myName={myName}
          groups={viewerGroups}
          initialGroupIndex={
            viewerTarget.mode === "mine" ? 0 : viewerTarget.index
          }
          connectedPartnerIds={connectedPartnerIdSet}
          onClose={() => setViewerTarget(null)}
          onMarkViewed={handleMarkStatusViewed}
          onDeleteStatus={handleDeleteStatus}
          onReplySent={(inserted) => {
            setMessages((prev) =>
              prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted]
            );
          }}
        />
      )}
    </div>
  );
}
