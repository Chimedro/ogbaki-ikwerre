"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import MemberAvatar from "@/components/ui/MemberAvatar";
import { useCall } from "@/components/calls/CallProvider";
import { audioBufferToWavBlob } from "@/lib/audio/audioUtils";
import {
  ChatAttachmentPreview,
  formatFileSize,
  uploadChatAttachment,
} from "@/components/chat/ChatAttachment";
import { getEmbedUrl } from "@/lib/media/embedUtils";
import {
  unwrapRelation,
  type LineageNode,
  type WallPost,
  type YouthCheer,
  type YouthSpotlight,
} from "@/types/database";

type HubTab = "spotlights" | "music" | "guilds" | "wins";

const SPOTLIGHT_TYPES = [
  { value: "celeb", label: "Icon & Celeb 🌟" },
  { value: "musician", label: "Musician & Artist 🎵" },
  { value: "skill_leader", label: "High-Income Skill Leader 💻" },
  { value: "creator", label: "Content Creator & Film 🎬" },
  { value: "entrepreneur", label: "Entrepreneur & Brand 🚀" },
  { value: "athlete", label: "Athlete & Sports 🏆" },
] as const;

const SKILL_GUILDS = [
  {
    name: "Tech & AI",
    icon: "💻",
    summary: "Software engineering, AI tools, cybersecurity, product & data.",
  },
  {
    name: "Music & Audio",
    icon: "🎵",
    summary: "Afrobeats, Ikwerre fusion, mixing, vocals, and distribution.",
  },
  {
    name: "Content & Film",
    icon: "🎬",
    summary: "YouTube, short-form storytelling, cinematography & editing.",
  },
  {
    name: "Design & Brand",
    icon: "🎨",
    summary: "UI/UX, graphics, motion design, fashion & brand identity.",
  },
  {
    name: "Business & Trade",
    icon: "🚀",
    summary: "E-commerce, real estate, exports, consulting & remote sales.",
  },
  {
    name: "Health & Science",
    icon: "🩺",
    summary: "Medicine, nursing, biotech, wellness & global research.",
  },
  {
    name: "Skilled Trades",
    icon: "🛠️",
    summary: "Solar, engineering, fabrication, auto tech & modern crafts.",
  },
  {
    name: "Culture & Arts",
    icon: "🥁",
    summary: "Dance, comedy, theatre, sports & cultural ambassadorship.",
  },
];

type NodeOption = Pick<LineageNode, "id" | "name" | "slug">;

export default function YouthAndCreatorsHubPage() {
  const supabase = useMemo(() => createClient(), []);
  const { startCall, callActive } = useCall();

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [connectedIds, setConnectedIds] = useState<Set<string>>(new Set());

  const [spotlights, setSpotlights] = useState<YouthSpotlight[]>([]);
  const [cheers, setCheers] = useState<YouthCheer[]>([]);
  const [youthPosts, setYouthPosts] = useState<WallPost[]>([]);
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [v11Ready, setV11Ready] = useState(true);

  const [activeTab, setActiveTab] = useState<HubTab>("spotlights");
  const [typeFilter, setTypeFilter] = useState("all");
  const [guildFilter, setGuildFilter] = useState("all");
  const [search, setSearch] = useState("");

  // Showcase / Nomination Form State
  const [showForm, setShowForm] = useState(false);
  const [editingSpotlightId, setEditingSpotlightId] = useState<string | null>(
    null
  );
  const [existingMediaUrl, setExistingMediaUrl] = useState<string | null>(null);
  const [existingMediaType, setExistingMediaType] = useState<string | null>(
    null
  );
  const [creatorName, setCreatorName] = useState("");
  const [linkMyProfile, setLinkMyProfile] = useState(true);
  const [spotlightType, setSpotlightType] =
    useState<YouthSpotlight["spotlight_type"]>("creator");
  const [skillGuild, setSkillGuild] = useState("Tech & AI");
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [lineageNodeId, setLineageNodeId] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  const fetchHubData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const [
      spotlightsRes,
      cheersRes,
      postsRes,
      nodesRes,
      myProfileRes,
      connRes,
    ] = await Promise.all([
      supabase
        .from("youth_spotlights")
        .select(
          "id, profile_id, creator_name, spotlight_type, skill_guild, headline, bio, media_url, media_type, external_url, lineage_node_id, is_featured, submitted_by, created_at, profiles!youth_spotlights_profile_id_fkey(display_name, avatar_url, is_diaspora), lineage_nodes(name, slug)"
        )
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("youth_cheers").select("*"),
      supabase
        .from("posts")
        .select(
          "id, lineage_node_id, author_id, title, post_type, content, media_url, media_type, media_name, promo_url, skill_tag, created_at, profiles(display_name, avatar_url, is_diaspora), lineage_nodes(name, slug)"
        )
        .order("created_at", { ascending: false })
        .limit(40),
      supabase.from("lineage_nodes").select("id, name, slug").order("name"),
      user
        ? supabase
            .from("profiles")
            .select("display_name")
            .eq("id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      user
        ? supabase
            .from("member_connections")
            .select("requester_id, recipient_id")
            .eq("status", "accepted")
            .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`)
        : Promise.resolve({ data: [] }),
    ]);

    let finalPosts = (postsRes.data as unknown as WallPost[] | null) ?? [];
    if (postsRes.error) {
      const { data: basicPosts } = await supabase
        .from("posts")
        .select(
          "id, lineage_node_id, author_id, title, post_type, content, created_at, profiles(display_name, avatar_url, is_diaspora), lineage_nodes(name, slug)"
        )
        .order("created_at", { ascending: false })
        .limit(40);
      finalPosts = (basicPosts as unknown as WallPost[] | null) ?? [];
    }

    const partnerSet = new Set<string>();
    if (user) {
      for (const c of (connRes.data as
        | { requester_id: string; recipient_id: string }[]
        | null) ?? []) {
        partnerSet.add(
          c.requester_id === user.id ? c.recipient_id : c.requester_id
        );
      }
    }

    return {
      userId: user?.id ?? null,
      myName:
        myProfileRes.data?.display_name ||
        user?.email?.split("@")[0] ||
        "Creator",
      connectedIds: partnerSet,
      spotlights:
        (spotlightsRes.data as unknown as YouthSpotlight[] | null) ?? [],
      cheers: (cheersRes.data as YouthCheer[] | null) ?? [],
      posts: finalPosts,
      nodes: (nodesRes.data as NodeOption[] | null) ?? [],
      hasV11: !spotlightsRes.error && !cheersRes.error,
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchHubData().then((res) => {
      if (cancelled) return;
      setCurrentUserId(res.userId);
      setCreatorName((prev) => prev || res.myName);
      setConnectedIds(res.connectedIds);
      setSpotlights(res.spotlights);
      setCheers(res.cheers);
      setYouthPosts(res.posts);
      setNodes(res.nodes);
      setV11Ready(res.hasV11);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchHubData]);

  useEffect(() => {
    if (!v11Ready) return;

    const channel = supabase
      .channel("youth-hub-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "youth_spotlights" },
        () => {
          void fetchHubData().then((res) => {
            if (res.hasV11) setSpotlights(res.spotlights);
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "youth_cheers" },
        () => {
          void fetchHubData().then((res) => {
            if (res.hasV11) setCheers(res.cheers);
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, v11Ready, fetchHubData]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startVoiceSample = async () => {
    setFeedback(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setFeedback("Microphone recording is not supported in this browser.");
      return;
    }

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
        const rawBlob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        let finalBlob: Blob = rawBlob;
        let finalName = "music-sample.webm";
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          const ctx = new AudioCtx();
          const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
          finalBlob = audioBufferToWavBlob(decoded);
          finalName = "music-sample.wav";
          await ctx.close();
        } catch {
          // Keep native MediaRecorder blob
        }
        setMediaFile(new File([finalBlob], finalName, { type: finalBlob.type }));
      };

      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Could not access microphone."
      );
    }
  };

  const stopVoiceSample = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const startEditSpotlight = (item: YouthSpotlight) => {
    setFeedback(null);
    setEditingSpotlightId(item.id);
    setCreatorName(item.creator_name);
    setLinkMyProfile(Boolean(item.profile_id === currentUserId));
    setSpotlightType(item.spotlight_type);
    setSkillGuild(item.skill_guild);
    setHeadline(item.headline);
    setBio(item.bio);
    setExternalUrl(item.external_url || "");
    setLineageNodeId(item.lineage_node_id || "");
    setExistingMediaUrl(item.media_url);
    setExistingMediaType(item.media_type);
    setMediaFile(null);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const resetSpotlightForm = () => {
    setEditingSpotlightId(null);
    setExistingMediaUrl(null);
    setExistingMediaType(null);
    setHeadline("");
    setBio("");
    setExternalUrl("");
    setLineageNodeId("");
    setMediaFile(null);
    setShowForm(false);
  };

  const handleSubmitSpotlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !creatorName.trim() || !headline.trim() || !bio.trim()) {
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    let mediaUrl: string | null = editingSpotlightId ? existingMediaUrl : null;
    let mediaType: string | null = editingSpotlightId ? existingMediaType : null;
    if (mediaFile) {
      try {
        const uploaded = await uploadChatAttachment(
          supabase,
          currentUserId,
          mediaFile,
          "community-media"
        );
        mediaUrl = uploaded.attachment_url;
        mediaType = uploaded.attachment_type;
      } catch (err) {
        setFeedback(
          err instanceof Error ? err.message : "Media upload failed."
        );
        setSubmitting(false);
        return;
      }
    }

    const cleanExternal =
      externalUrl.trim() && /^https?:\/\//i.test(externalUrl.trim())
        ? externalUrl.trim()
        : externalUrl.trim()
          ? `https://${externalUrl.trim()}`
          : null;

    const payload = {
      profile_id: linkMyProfile ? currentUserId : null,
      creator_name: creatorName.trim(),
      spotlight_type: spotlightType,
      skill_guild: skillGuild,
      headline: headline.trim(),
      bio: bio.trim(),
      media_url: mediaUrl,
      media_type: mediaType,
      external_url: cleanExternal,
      lineage_node_id: lineageNodeId || null,
    };

    const { error } = editingSpotlightId
      ? await supabase
          .from("youth_spotlights")
          .update(payload)
          .eq("id", editingSpotlightId)
      : await supabase
          .from("youth_spotlights")
          .insert({ ...payload, submitted_by: currentUserId });

    if (error) {
      setFeedback(`Could not save spotlight: ${error.message}`);
    } else {
      const wasEdit = Boolean(editingSpotlightId);
      resetSpotlightForm();
      setFeedback(
        wasEdit
          ? "Spotlight updated!"
          : "Published to the Youth & Creators Hub!"
      );
      const refreshed = await fetchHubData();
      setSpotlights(refreshed.spotlights);
    }

    setSubmitting(false);
  };

  const handleToggleCheer = async (spotlightId: string) => {
    if (!currentUserId) {
      setFeedback("Sign in to boost and support creators!");
      return;
    }

    const existing = cheers.find(
      (c) => c.spotlight_id === spotlightId && c.profile_id === currentUserId
    );
    if (existing) {
      const { error } = await supabase
        .from("youth_cheers")
        .delete()
        .eq("id", existing.id);
      if (!error) {
        setCheers((prev) => prev.filter((c) => c.id !== existing.id));
      }
    } else {
      const { data, error } = await supabase
        .from("youth_cheers")
        .insert({ spotlight_id: spotlightId, profile_id: currentUserId })
        .select("*")
        .single();
      if (!error && data) {
        setCheers((prev) => [...prev, data as YouthCheer]);
      }
    }
  };

  const handleDeleteSpotlight = async (id: string) => {
    const { error } = await supabase
      .from("youth_spotlights")
      .delete()
      .eq("id", id);
    if (!error) {
      setSpotlights((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const filteredSpotlights = useMemo(() => {
    const q = search.trim().toLowerCase();
    return spotlights
      .filter((item) => {
        if (typeFilter !== "all" && item.spotlight_type !== typeFilter) {
          return false;
        }
        if (guildFilter !== "all" && item.skill_guild !== guildFilter) {
          return false;
        }
        if (!q) return true;
        return (
          item.creator_name.toLowerCase().includes(q) ||
          item.headline.toLowerCase().includes(q) ||
          item.bio.toLowerCase().includes(q) ||
          item.skill_guild.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
        const aCheers = cheers.filter((c) => c.spotlight_id === a.id).length;
        const bCheers = cheers.filter((c) => c.spotlight_id === b.id).length;
        if (bCheers !== aCheers) return bCheers - aCheers;
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      });
  }, [spotlights, cheers, typeFilter, guildFilter, search]);

  const musicSpotlights = useMemo(
    () =>
      spotlights.filter(
        (s) =>
          s.spotlight_type === "musician" ||
          s.spotlight_type === "creator" ||
          s.skill_guild === "Music & Audio" ||
          s.skill_guild === "Content & Film" ||
          s.media_type === "audio" ||
          s.media_type === "video" ||
          Boolean(s.external_url)
      ),
    [spotlights]
  );

  const musicPosts = useMemo(
    () =>
      youthPosts.filter(
        (p) =>
          p.post_type === "music_creative" ||
          p.media_type === "audio" ||
          p.media_type === "video" ||
          Boolean(p.promo_url)
      ),
    [youthPosts]
  );

  const winAndPromoPosts = useMemo(
    () =>
      youthPosts.filter((p) =>
        ["win", "promo", "help_offer", "celebration"].includes(
          p.post_type || ""
        )
      ),
    [youthPosts]
  );

  return (
    <div className="min-h-screen bg-[#fcfaf5] pb-20">
      {/* Vibrant Hero */}
      <div className="bg-gradient-to-br from-gray-900 via-slate-900 to-indigo-950 text-white py-14 px-6 border-b-4 border-amber-400">
        <div className="max-w-6xl mx-auto flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 border border-amber-400/40 px-3 py-1 text-xs font-bold uppercase tracking-widest text-amber-300">
              <span>🔥</span>
              <span>Iwhuruohna Youth, Creators &amp; Rising Icons</span>
            </span>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
              Youth &amp; Creators Hub
            </h1>
            <p className="text-sm sm:text-base text-gray-300 leading-relaxed">
              Celebrating Ikwerre icons, celebs, musicians, tech builders, and
              high-income skills. Drop your craft, cheer each other on, find
              mentors, and grow together across homeland and diaspora.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {currentUserId ? (
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="rounded-xl bg-amber-400 text-gray-950 px-5 py-2.5 text-sm font-bold hover:bg-amber-300 transition-colors"
              >
                {showForm
                  ? "Close Form"
                  : "+ Showcase Talent / Nominate Celeb"}
              </button>
            ) : (
              <Link
                href="/auth"
                className="rounded-xl bg-amber-400 text-gray-950 px-5 py-2.5 text-sm font-bold hover:bg-amber-300"
              >
                Sign In to Showcase &rarr;
              </Link>
            )}
            <Link
              href="/opportunities"
              className="rounded-xl border border-white/25 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
            >
              Mentorship &amp; Jobs &rarr;
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {!v11Ready && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
            Run <code>supabase/v11_youth_hub.sql</code> in a blank Supabase SQL
            Editor tab to enable Celeb/Creator Spotlights and Boost Cheers.
            Town Square Music &amp; Wins tabs already display live posts below!
          </div>
        )}

        {feedback && (
          <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-sm font-medium text-blue-900">
            {feedback}
          </div>
        )}

        {/* Submit / Nominate Form */}
        {showForm && currentUserId && v11Ready && (
          <form
            onSubmit={handleSubmitSpotlight}
            className="bg-white rounded-2xl border border-amber-200 p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-900">
                {editingSpotlightId
                  ? "Edit Your Spotlight"
                  : "Showcase Your Skill / Music or Nominate an Iwhuruohna Star"}
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={linkMyProfile}
                  onChange={(e) => setLinkMyProfile(e.target.checked)}
                  className="rounded border-gray-300"
                />
                This is my own profile (let members DM / Call me)
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Creator / Artist / Celeb Name *
                </label>
                <input
                  type="text"
                  required
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  placeholder="Name or Stage Name"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Category *
                </label>
                <select
                  value={spotlightType}
                  onChange={(e) =>
                    setSpotlightType(
                      e.target.value as YouthSpotlight["spotlight_type"]
                    )
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
                >
                  {SPOTLIGHT_TYPES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Skill / Creative Guild *
                </label>
                <select
                  value={skillGuild}
                  onChange={(e) => setSkillGuild(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
                >
                  {SKILL_GUILDS.map((g) => (
                    <option key={g.name} value={g.name}>
                      {g.icon} {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Headline / What You Build or Perform *
                </label>
                <input
                  type="text"
                  required
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="e.g. Full-Stack Engineer & AI Mentor / Afrobeats & Ikwerre Fusion Artist"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Community / Roots (Optional)
                </label>
                <select
                  value={lineageNodeId}
                  onChange={(e) => setLineageNodeId(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
                >
                  <option value="">All Iwhuruohna</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Story, Services, or Music Bio *
              </label>
              <textarea
                required
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell kinsfolk what you do, achievements, services people can book, or links to support..."
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Music, YouTube, Portfolio or Store Link (Optional)
                </label>
                <input
                  type="text"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://youtube.com/... or https://spotify.com/..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-gray-700">
                  Upload Flyer / Photo / Video / Audio Track
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100">
                    📎 Pick Media
                    <input
                      type="file"
                      accept="image/*,video/*,audio/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        if (f) setMediaFile(f);
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                  </label>
                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={startVoiceSample}
                      className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                    >
                      🎙 Record Clip
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopVoiceSample}
                      className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white animate-pulse"
                    >
                      Stop ({recordSeconds}s)
                    </button>
                  )}
                  {mediaFile && (
                    <span className="text-xs text-blue-700 truncate max-w-[180px]">
                      {mediaFile.name} ({formatFileSize(mediaFile.size)})
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={resetSpotlightForm}
                className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-gray-900 px-6 py-2 text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {submitting
                  ? "Saving..."
                  : editingSpotlightId
                    ? "Save Changes"
                    : "Publish Spotlight"}
              </button>
            </div>
          </form>
        )}

        {/* Hub Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 pb-3">
          <div className="inline-flex flex-wrap gap-1.5 bg-gray-100 p-1 rounded-xl text-xs font-bold">
            {[
              {
                id: "spotlights" as const,
                label: `🌟 Celebs & Creators (${spotlights.length})`,
              },
              {
                id: "music" as const,
                label: `🎵 Music & Stage (${musicSpotlights.length + musicPosts.length})`,
              },
              { id: "guilds" as const, label: "💻 High-Income Skill Guilds" },
              {
                id: "wins" as const,
                label: `🏆 Weekly Wins & Promos (${winAndPromoPosts.length})`,
              },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 rounded-lg transition-colors ${
                  activeTab === t.id
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <Link
            href="/feed"
            className="text-xs font-bold text-blue-700 hover:underline"
          >
            Drop a Win or Song in Town Square &rarr;
          </Link>
        </div>

        {/* Tab 1: Celebs, Icons & Creators */}
        {activeTab === "spotlights" && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search artists, celebs, skills, or names..."
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
              />
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
              >
                <option value="all">All Roles</option>
                {SPOTLIGHT_TYPES.map((st) => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </select>
              <select
                value={guildFilter}
                onChange={(e) => setGuildFilter(e.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
              >
                <option value="all">All Skill Guilds</option>
                {SKILL_GUILDS.map((g) => (
                  <option key={g.name} value={g.name}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            {loading ? (
              <p className="text-center text-sm text-gray-500 py-10">
                Loading Youth &amp; Creators Hub...
              </p>
            ) : filteredSpotlights.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-12 text-center space-y-3">
                <h2 className="text-lg font-bold text-gray-900">
                  Be the first creator, celeb, or skill leader featured here!
                </h2>
                <p className="text-sm text-gray-600 max-w-md mx-auto">
                  Showcase your music, business, tech skills, or nominate an
                  inspiring Iwhuruohna star so the community can support you.
                </p>
                {currentUserId && v11Ready && (
                  <button
                    type="button"
                    onClick={() => setShowForm(true)}
                    className="rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-gray-800"
                  >
                    + Add First Spotlight
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredSpotlights.map((item) => {
                  const prof = unwrapRelation(item.profiles);
                  const node = unwrapRelation(item.lineage_nodes);
                  const cheerCount = cheers.filter(
                    (c) => c.spotlight_id === item.id
                  ).length;
                  const iCheered = cheers.some(
                    (c) =>
                      c.spotlight_id === item.id &&
                      c.profile_id === currentUserId
                  );
                  const embed = getEmbedUrl(item.external_url);
                  const isConnected =
                    item.profile_id && connectedIds.has(item.profile_id);
                  const typeLabel =
                    SPOTLIGHT_TYPES.find((t) => t.value === item.spotlight_type)
                      ?.label || item.spotlight_type;

                  return (
                    <div
                      key={item.id}
                      className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <MemberAvatar
                              src={prof?.avatar_url}
                              name={item.creator_name}
                              sizeClass="w-11 h-11 text-sm"
                            />
                            <div className="min-w-0">
                              <h3 className="font-extrabold text-gray-900 truncate">
                                {item.creator_name}
                              </h3>
                              <p className="text-[11px] text-gray-500 truncate">
                                {prof?.is_diaspora ? "Diaspora" : "Homeland"}
                                {node?.name ? ` • ${node.name}` : ""}
                              </p>
                            </div>
                          </div>

                          {(currentUserId === item.submitted_by ||
                            currentUserId === item.profile_id) && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditSpotlight(item)}
                                className="text-[11px] font-semibold text-blue-700 hover:underline"
                              >
                                Edit
                              </button>
                              {currentUserId === item.submitted_by && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeleteSpotlight(item.id)
                                  }
                                  className="text-[11px] text-gray-400 hover:text-red-600"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                            {typeLabel}
                          </span>
                          <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                            {item.skill_guild}
                          </span>
                        </div>

                        <div>
                          <p className="text-sm font-bold text-gray-900">
                            {item.headline}
                          </p>
                          <p className="text-xs text-gray-600 mt-1 line-clamp-3 leading-relaxed">
                            {item.bio}
                          </p>
                        </div>

                        {item.media_url && (
                          <ChatAttachmentPreview
                            url={item.media_url}
                            name={item.creator_name}
                            type={item.media_type}
                            mine={false}
                          />
                        )}

                        {embed?.type === "iframe" && (
                          <div className="aspect-video w-full rounded-xl overflow-hidden border border-gray-200 bg-black">
                            <iframe
                              src={embed.url}
                              title={item.creator_name}
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                              className="w-full h-full border-0"
                            />
                          </div>
                        )}

                        {embed?.type === "external" && (
                          <a
                            href={embed.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:underline"
                          >
                            🔗 Support / Listen / Portfolio ↗
                          </a>
                        )}
                      </div>

                      <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleCheer(item.id)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border transition-colors ${
                            iCheered
                              ? "bg-amber-100 border-amber-400 text-amber-950"
                              : "bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100"
                          }`}
                        >
                          <span>🔥</span>
                          <span>Boost</span>
                          <span>{cheerCount}</span>
                        </button>

                        {item.profile_id && item.profile_id !== currentUserId && (
                          <div className="flex items-center gap-1.5">
                            {isConnected ? (
                              <>
                                <Link
                                  href={`/messages?with=${item.profile_id}`}
                                  className="rounded-lg bg-blue-600 text-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-blue-700"
                                >
                                  💬 DM
                                </Link>
                                <button
                                  type="button"
                                  disabled={callActive}
                                  onClick={() =>
                                    void startCall({
                                      partnerId: item.profile_id!,
                                      partnerName: item.creator_name,
                                      partnerAvatar: prof?.avatar_url,
                                      mode: "audio",
                                    })
                                  }
                                  className="rounded-lg border border-gray-200 px-2 py-1.5 text-[11px] hover:bg-gray-50 disabled:opacity-40"
                                  title="Call Creator"
                                >
                                  📞
                                </button>
                              </>
                            ) : (
                              <Link
                                href="/connect"
                                className="rounded-lg border border-blue-200 text-blue-700 px-3 py-1.5 text-[11px] font-semibold hover:bg-blue-50"
                              >
                                Connect &rarr;
                              </Link>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Music & Video Stage */}
        {activeTab === "music" && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  Ogbaki Sound &amp; Video Stage
                </h2>
                <p className="text-xs text-gray-600">
                  Playable tracks, freestyles, music videos, and creative drops
                  shared by Iwhuruohna talents.
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                {currentUserId && v11Ready && (
                  <button
                    type="button"
                    onClick={() => {
                      setSpotlightType("musician");
                      setSkillGuild("Music & Audio");
                      setShowForm(true);
                    }}
                    className="rounded-xl bg-gray-900 text-white px-4 py-2 text-xs font-bold hover:bg-gray-800"
                  >
                    + Drop Track / Video
                  </button>
                )}
                <Link
                  href="/feed"
                  className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                >
                  Open Town Square &rarr;
                </Link>
              </div>
            </div>

            {musicSpotlights.length === 0 && musicPosts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">
                No tracks or video drops yet — upload a song, beat, or YouTube
                link to start the stage!
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {musicSpotlights.map((item) => {
                  const embed = getEmbedUrl(item.external_url);
                  return (
                    <div
                      key={`ms-${item.id}`}
                      className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-purple-700 uppercase">
                          🎵 {item.creator_name}
                        </span>
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-700 font-semibold">
                          {item.skill_guild}
                        </span>
                      </div>
                      <h3 className="text-base font-extrabold text-gray-900">
                        {item.headline}
                      </h3>
                      {item.media_url && (
                        <ChatAttachmentPreview
                          url={item.media_url}
                          name={item.creator_name}
                          type={item.media_type}
                          mine={false}
                        />
                      )}
                      {embed?.type === "iframe" && (
                        <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                          <iframe
                            src={embed.url}
                            title={item.headline}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="w-full h-full border-0"
                          />
                        </div>
                      )}
                      {embed?.type === "external" && (
                        <a
                          href={embed.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-xs font-bold text-blue-700 hover:underline"
                        >
                          Stream / Listen Externally ↗
                        </a>
                      )}
                    </div>
                  );
                })}

                {musicPosts.map((post) => {
                  const author = unwrapRelation(post.profiles);
                  const embed = getEmbedUrl(post.promo_url);
                  return (
                    <div
                      key={`mp-${post.id}`}
                      className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-blue-700">
                          {author?.display_name || "Community Creator"}
                        </span>
                        <span className="text-[11px] text-gray-400">
                          {new Date(post.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      {post.title && (
                        <h3 className="text-base font-bold text-gray-900">
                          {post.title}
                        </h3>
                      )}
                      <p className="text-xs text-gray-700 line-clamp-2">
                        {post.content}
                      </p>
                      {post.media_url && (
                        <ChatAttachmentPreview
                          url={post.media_url}
                          name={post.media_name}
                          type={post.media_type}
                          mine={false}
                        />
                      )}
                      {embed?.type === "iframe" && (
                        <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                          <iframe
                            src={embed.url}
                            title={post.title || "Creative Post"}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="w-full h-full border-0"
                          />
                        </div>
                      )}
                      {embed?.type === "external" && (
                        <a
                          href={embed.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-xs font-bold text-blue-700 hover:underline"
                        >
                          Open Track / Media Link ↗
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: High-Income Skill Guilds */}
        {activeTab === "guilds" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {SKILL_GUILDS.map((guild) => {
              const memberCount = spotlights.filter(
                (s) => s.skill_guild === guild.name
              ).length;
              const postCount = youthPosts.filter(
                (p) => p.skill_tag === guild.name
              ).length;

              return (
                <div
                  key={guild.name}
                  className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <span className="text-3xl block">{guild.icon}</span>
                    <h3 className="text-lg font-extrabold text-gray-900">
                      {guild.name}
                    </h3>
                    <p className="text-xs text-gray-600 leading-relaxed">
                      {guild.summary}
                    </p>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-gray-100">
                    <p className="text-[11px] font-semibold text-gray-500">
                      {memberCount} featured leader
                      {memberCount === 1 ? "" : "s"} &bull; {postCount} feed
                      drop{postCount === 1 ? "" : "s"}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setGuildFilter(guild.name);
                          setActiveTab("spotlights");
                        }}
                        className="flex-1 rounded-lg bg-gray-900 text-white py-2 text-xs font-bold hover:bg-gray-800"
                      >
                        Explore Guild
                      </button>
                      {currentUserId && v11Ready && (
                        <button
                          type="button"
                          onClick={() => {
                            setSkillGuild(guild.name);
                            setSpotlightType("skill_leader");
                            setShowForm(true);
                          }}
                          className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                        >
                          Join
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 4: Weekly Wins & Promos */}
        {activeTab === "wins" && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-gray-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  Community Growth, Wins &amp; Skill Promos
                </h2>
                <p className="text-xs text-gray-600">
                  Every milestone matters — celebrate progress, support youth
                  hustles, and answer help requests in Town Square.
                </p>
              </div>
              <Link
                href="/feed"
                className="shrink-0 rounded-xl bg-blue-600 text-white px-4 py-2 text-xs font-bold hover:bg-blue-700"
              >
                + Share Win or Promo in Feed
              </Link>
            </div>

            {winAndPromoPosts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">
                No wins or promos posted yet. Be the first to celebrate a win or
                promote your craft on Town Square!
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {winAndPromoPosts.map((post) => {
                  const author = unwrapRelation(post.profiles);
                  return (
                    <Link
                      key={post.id}
                      href="/feed"
                      className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs hover:border-blue-300 transition-colors space-y-2.5 block"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MemberAvatar
                            src={author?.avatar_url}
                            name={author?.display_name}
                            sizeClass="w-8 h-8 text-xs"
                          />
                          <span className="text-sm font-bold text-gray-900 truncate">
                            {author?.display_name || "Member"}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                          {(post.post_type || "win").replace(/_/g, " ")}
                        </span>
                      </div>
                      {post.title && (
                        <h3 className="text-base font-bold text-gray-900">
                          {post.title}
                        </h3>
                      )}
                      <p className="text-xs text-gray-700 line-clamp-3">
                        {post.content}
                      </p>
                      {post.skill_tag && (
                        <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          {post.skill_tag}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
