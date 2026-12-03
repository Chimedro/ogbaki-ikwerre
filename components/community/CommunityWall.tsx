"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import MemberAvatar from "@/components/ui/MemberAvatar";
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
  type PostComment,
  type PostReaction,
  type WallPost,
} from "@/types/database";

const POST_TYPES = [
  { value: "discussion", label: "Discussion" },
  { value: "win", label: "Growth & Win 🏆" },
  { value: "music_creative", label: "Music & Creative 🎵" },
  { value: "promo", label: "Promote Skill / Hustle 🚀" },
  { value: "help_offer", label: "Need Help / Can Help 🤝" },
  { value: "diaspora_greeting", label: "Diaspora Greeting 🌍" },
  { value: "heritage_question", label: "Heritage Question" },
  { value: "celebration", label: "Celebration 🎉" },
  { value: "announcement", label: "Announcement" },
];

const SKILL_TAGS = [
  "Tech & AI",
  "Music & Audio",
  "Content & Film",
  "Design & Brand",
  "Business & Trade",
  "Health & Science",
  "Skilled Trades",
  "Culture & Arts",
];

const REACTIONS = [
  { type: "boost", label: "Boost", icon: "🔥" },
  { type: "respect", label: "Respect", icon: "🙏" },
  { type: "celebrate", label: "Celebrate", icon: "🎉" },
  { type: "wisdom", label: "Wisdom", icon: "💡" },
];

const QUICK_FILTERS = [
  { value: "all", label: "All Feed" },
  { value: "win", label: "🏆 Wins" },
  { value: "music_creative", label: "🎵 Music & Art" },
  { value: "promo", label: "🚀 Promos" },
  { value: "help_offer", label: "🤝 Help & Offers" },
];

type NodeOption = Pick<LineageNode, "id" | "name" | "slug">;

interface CommunityWallProps {
  nodeId?: string;
  heading?: string;
}

export default function CommunityWall({
  nodeId,
  heading = "Community Wall",
}: CommunityWallProps) {
  const supabase = useMemo(() => createClient(), []);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [myDisplayName, setMyDisplayName] = useState("A community member");
  const [connectedIds, setConnectedIds] = useState<Set<string>>(new Set());

  const [posts, setPosts] = useState<WallPost[]>([]);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [reactions, setReactions] = useState<PostReaction[]>([]);
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [v10Ready, setV10Ready] = useState(true);

  const [newTitle, setNewTitle] = useState("");
  const [newPostType, setNewPostType] = useState("discussion");
  const [targetNodeId, setTargetNodeId] = useState(nodeId || "");
  const [skillTag, setSkillTag] = useState("");
  const [promoUrl, setPromoUrl] = useState("");
  const [newPost, setNewPost] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const [filterNodeId, setFilterNodeId] = useState(nodeId || "all");
  const [filterType, setFilterType] = useState("all");
  const [filterSkill, setFilterSkill] = useState("all");
  const [sortMode, setSortMode] = useState<"latest" | "boosted">("latest");
  const [search, setSearch] = useState("");

  const [openCommentsFor, setOpenCommentsFor] = useState<
    Record<string, boolean>
  >({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>(
    {}
  );

  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  // Inline Post Edit & Safe Delete State
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPostType, setEditPostType] = useState("discussion");
  const [editSkillTag, setEditSkillTag] = useState("");
  const [editPromoUrl, setEditPromoUrl] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(
    null
  );

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  const fetchWallData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let richQuery = supabase
      .from("posts")
      .select(
        "id, lineage_node_id, author_id, title, post_type, content, media_url, media_type, media_name, promo_url, skill_tag, created_at, profiles(display_name, avatar_url, is_diaspora), lineage_nodes(name, slug)"
      )
      .order("created_at", { ascending: false });

    if (nodeId) {
      richQuery = richQuery.eq("lineage_node_id", nodeId);
    }

    let postsRes = await richQuery;
    let hasV10Cols = true;

    // Fallback gracefully if V10 SQL columns aren't added yet
    if (postsRes.error) {
      hasV10Cols = false;
      let fallbackQuery = supabase
        .from("posts")
        .select(
          "id, lineage_node_id, author_id, title, post_type, content, created_at, profiles(display_name, avatar_url, is_diaspora), lineage_nodes(name, slug)"
        )
        .order("created_at", { ascending: false });
      if (nodeId) {
        fallbackQuery = fallbackQuery.eq("lineage_node_id", nodeId);
      }
      postsRes = (await fallbackQuery) as typeof postsRes;
    }

    const [commentsRes, reactionsRes, nodesRes, myProfRes, connRes] =
      await Promise.all([
        supabase
          .from("post_comments")
          .select(
            "id, post_id, author_id, content, created_at, profiles(display_name, avatar_url)"
          )
          .order("created_at", { ascending: true }),
        supabase.from("post_reactions").select("*"),
        nodeId
          ? Promise.resolve({ data: [] as NodeOption[] })
          : supabase
              .from("lineage_nodes")
              .select("id, name, slug")
              .order("name"),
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

    const loadedPosts = (postsRes.data as WallPost[] | null) ?? [];
    const postIds = new Set(loadedPosts.map((p) => p.id));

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
        myProfRes.data?.display_name ||
        user?.email?.split("@")[0] ||
        "A community member",
      connectedIds: partnerSet,
      posts: loadedPosts,
      comments: ((commentsRes.data as PostComment[] | null) ?? []).filter((c) =>
        postIds.has(c.post_id)
      ),
      reactions: ((reactionsRes.data as PostReaction[] | null) ?? []).filter(
        (r) => postIds.has(r.post_id)
      ),
      nodes: (nodesRes.data as NodeOption[] | null) ?? [],
      hasV10Cols,
      error: postsRes.error,
    };
  }, [supabase, nodeId]);

  useEffect(() => {
    let cancelled = false;
    fetchWallData().then((res) => {
      if (cancelled) return;
      setCurrentUserId(res.userId);
      setMyDisplayName(res.myName);
      setConnectedIds(res.connectedIds);
      setV10Ready(res.hasV10Cols);
      if (res.error) {
        setErrorMessage("Could not load community wall posts.");
      } else {
        setPosts(res.posts);
        setComments(res.comments);
        setReactions(res.reactions);
        setNodes(res.nodes);
      }
      setInitializing(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchWallData]);

  // Realtime Town Square updates
  useEffect(() => {
    const channel = supabase
      .channel(`town-square-${nodeId || "all"}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "posts" },
        () => {
          void fetchWallData().then((res) => {
            if (!res.error) {
              setPosts(res.posts);
              setComments(res.comments);
              setReactions(res.reactions);
            }
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "post_reactions" },
        () => {
          void fetchWallData().then((res) => {
            if (!res.error) setReactions(res.reactions);
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "post_comments" },
        () => {
          void fetchWallData().then((res) => {
            if (!res.error) setComments(res.comments);
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, nodeId, fetchWallData]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const reload = async () => {
    const res = await fetchWallData();
    if (!res.error) {
      setPosts(res.posts);
      setComments(res.comments);
      setReactions(res.reactions);
      if (res.nodes.length) setNodes(res.nodes);
    }
  };

  const startAudioClip = async () => {
    setErrorMessage("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setErrorMessage("Microphone recording is not supported in this browser.");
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
        let finalName = "voice-or-freestyle.webm";
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          const ctx = new AudioCtx();
          const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
          finalBlob = audioBufferToWavBlob(decoded);
          finalName = "voice-or-freestyle.wav";
          await ctx.close();
        } catch {
          // Keep native recording format if AudioContext decode is unavailable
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
      setErrorMessage(
        err instanceof Error ? err.message : "Could not access microphone."
      );
    }
  };

  const stopAudioClip = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPost.trim() && !mediaFile) return;
    setLoading(true);
    setErrorMessage("");

    if (!currentUserId) {
      setErrorMessage("You must be logged in to post.");
      setLoading(false);
      return;
    }

    const effectiveNodeId = nodeId || (targetNodeId ? targetNodeId : null);
    let mediaUrl: string | null = null;
    let mediaType: string | null = null;
    let mediaName: string | null = null;

    if (mediaFile && v10Ready) {
      try {
        const uploaded = await uploadChatAttachment(
          supabase,
          currentUserId,
          mediaFile,
          "community-media"
        );
        mediaUrl = uploaded.attachment_url;
        mediaType = uploaded.attachment_type;
        mediaName = uploaded.attachment_name;
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to upload media."
        );
        setLoading(false);
        return;
      }
    }

    const normalizedPromo =
      promoUrl.trim() && /^https?:\/\//i.test(promoUrl.trim())
        ? promoUrl.trim()
        : promoUrl.trim()
          ? `https://${promoUrl.trim()}`
          : null;

    const payload: Record<string, string | null> = v10Ready
      ? {
          lineage_node_id: effectiveNodeId,
          author_id: currentUserId,
          title: newTitle.trim() || null,
          post_type: newPostType,
          content: newPost.trim() || mediaName || "Shared media",
          media_url: mediaUrl,
          media_type: mediaType,
          media_name: mediaName,
          promo_url: normalizedPromo,
          skill_tag: skillTag || null,
        }
      : {
          lineage_node_id: effectiveNodeId,
          author_id: currentUserId,
          title: newTitle.trim() || null,
          post_type: newPostType,
          content: newPost.trim(),
        };

    const { error } = await supabase.from("posts").insert(payload);

    setLoading(false);
    if (error) {
      setErrorMessage("Error posting update: " + error.message);
      return;
    }

    setNewTitle("");
    setNewPost("");
    setNewPostType("discussion");
    setSkillTag("");
    setPromoUrl("");
    setMediaFile(null);
    if (!nodeId) setTargetNodeId("");
    await reload();
  };

  const handleDeletePost = async (postId: string) => {
    const { error } = await supabase.from("posts").delete().eq("id", postId);
    if (error) {
      setErrorMessage(`Could not delete post: ${error.message}`);
    } else {
      setConfirmDeletePostId(null);
      if (editingPostId === postId) setEditingPostId(null);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    }
  };

  const startEditPost = (post: WallPost) => {
    setErrorMessage("");
    setConfirmDeletePostId(null);
    setEditingPostId(post.id);
    setEditTitle(post.title || "");
    setEditPostType(post.post_type || "discussion");
    setEditSkillTag(post.skill_tag || "");
    setEditPromoUrl(post.promo_url || "");
    setEditContent(post.content || "");
  };

  const handleSavePostEdit = async (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !editContent.trim()) return;
    setEditSaving(true);
    setErrorMessage("");

    const normalizedPromo =
      editPromoUrl.trim() && /^https?:\/\//i.test(editPromoUrl.trim())
        ? editPromoUrl.trim()
        : editPromoUrl.trim()
          ? `https://${editPromoUrl.trim()}`
          : null;

    const updatePayload: Record<string, string | null> = v10Ready
      ? {
          title: editTitle.trim() || null,
          post_type: editPostType,
          skill_tag: editSkillTag || null,
          promo_url: normalizedPromo,
          content: editContent.trim(),
        }
      : {
          title: editTitle.trim() || null,
          post_type: editPostType,
          content: editContent.trim(),
        };

    const { error } = await supabase
      .from("posts")
      .update(updatePayload)
      .eq("id", postId)
      .eq("author_id", currentUserId);

    setEditSaving(false);
    if (error) {
      setErrorMessage(`Could not update post: ${error.message}`);
      return;
    }

    setEditingPostId(null);
    await reload();
  };

  const handleToggleReaction = async (
    post: WallPost,
    reactionType: string
  ) => {
    if (!currentUserId) {
      setErrorMessage("Sign in to react to community posts.");
      return;
    }

    const existing = reactions.find(
      (r) => r.post_id === post.id && r.profile_id === currentUserId
    );

    if (existing && existing.reaction_type === reactionType) {
      const { error } = await supabase
        .from("post_reactions")
        .delete()
        .eq("id", existing.id);
      if (!error) {
        setReactions((prev) => prev.filter((r) => r.id !== existing.id));
      }
      return;
    }

    if (existing) {
      const { error } = await supabase
        .from("post_reactions")
        .update({ reaction_type: reactionType })
        .eq("id", existing.id);
      if (!error) {
        setReactions((prev) =>
          prev.map((r) =>
            r.id === existing.id ? { ...r, reaction_type: reactionType } : r
          )
        );
      }
      return;
    }

    const { data, error } = await supabase
      .from("post_reactions")
      .insert({
        post_id: post.id,
        profile_id: currentUserId,
        reaction_type: reactionType,
      })
      .select("*")
      .single();

    if (!error && data) {
      setReactions((prev) => [...prev, data as PostReaction]);
      if (post.author_id && post.author_id !== currentUserId) {
        await supabase.from("notifications").insert({
          recipient_id: post.author_id,
          actor_id: currentUserId,
          type: "post_reaction",
          title: `${myDisplayName} reacted (${reactionType}) to your post`,
          body: post.title || post.content.slice(0, 80),
          link_url: nodeId ? undefined : "/feed",
        });
      }
    }
  };

  const handleAddComment = async (post: WallPost, e: React.FormEvent) => {
    e.preventDefault();
    const text = (commentDrafts[post.id] || "").trim();
    if (!text) return;
    if (!currentUserId) {
      setErrorMessage("Sign in to comment on posts.");
      return;
    }

    const { data, error } = await supabase
      .from("post_comments")
      .insert({
        post_id: post.id,
        author_id: currentUserId,
        content: text,
      })
      .select(
        "id, post_id, author_id, content, created_at, profiles(display_name, avatar_url)"
      )
      .single();

    if (error) {
      setErrorMessage(`Could not add comment: ${error.message}`);
      return;
    }

    if (data) {
      setComments((prev) => [...prev, data as PostComment]);
      setCommentDrafts((prev) => ({ ...prev, [post.id]: "" }));
      setOpenCommentsFor((prev) => ({ ...prev, [post.id]: true }));
      if (post.author_id && post.author_id !== currentUserId) {
        await supabase.from("notifications").insert({
          recipient_id: post.author_id,
          actor_id: currentUserId,
          type: "post_comment",
          title: `${myDisplayName} commented on your post`,
          body: text.slice(0, 100),
          link_url: nodeId ? undefined : "/feed",
        });
      }
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    const { error } = await supabase
      .from("post_comments")
      .delete()
      .eq("id", commentId);
    if (!error) {
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    }
  };

  const visiblePosts = useMemo(() => {
    const filtered = posts.filter((p) => {
      if (!nodeId && filterNodeId !== "all") {
        if (filterNodeId === "general" && p.lineage_node_id !== null)
          return false;
        if (filterNodeId !== "general" && p.lineage_node_id !== filterNodeId) {
          return false;
        }
      }
      if (filterType !== "all" && (p.post_type || "discussion") !== filterType) {
        return false;
      }
      if (filterSkill !== "all" && (p.skill_tag || "") !== filterSkill) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (p.title || "").toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        (p.skill_tag || "").toLowerCase().includes(q)
      );
    });

    if (sortMode === "boosted") {
      return [...filtered].sort((a, b) => {
        const aBoost = reactions.filter((r) => r.post_id === a.id).length;
        const bBoost = reactions.filter((r) => r.post_id === b.id).length;
        if (bBoost !== aBoost) return bBoost - aBoost;
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      });
    }

    return filtered;
  }, [
    posts,
    nodeId,
    filterNodeId,
    filterType,
    filterSkill,
    search,
    sortMode,
    reactions,
  ]);

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-xs mt-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5 border-b pb-3">
        <h2 className="text-2xl font-bold text-gray-900">{heading}</h2>
        <span className="text-xs font-medium text-gray-500">
          {visiblePosts.length}{" "}
          {visiblePosts.length === 1 ? "post" : "posts"}
        </span>
      </div>

      {!v10Ready && (
        <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
          Run <code>supabase/v10_town_square_media.sql</code> in Supabase SQL
          Editor to enable photo, video, music clip uploads, promo links, and
          skill tags on posts.
        </div>
      )}

      {errorMessage && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm font-medium">
          {errorMessage}
        </div>
      )}

      {/* Rich Composer */}
      {currentUserId ? (
        <form
          onSubmit={handlePost}
          className="mb-7 rounded-2xl border border-gray-200 bg-gray-50/70 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Headline (e.g. Just dropped my new track! / My first client win)"
              className="sm:col-span-2 px-3 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white focus:border-blue-500 focus:outline-none"
            />
            <select
              value={newPostType}
              onChange={(e) => setNewPostType(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white focus:border-blue-500 focus:outline-none"
            >
              {POST_TYPES.map((pt) => (
                <option key={pt.value} value={pt.value}>
                  {pt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {!nodeId && (
              <select
                value={targetNodeId}
                onChange={(e) => setTargetNodeId(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white focus:border-blue-500 focus:outline-none"
              >
                <option value="">All Iwhuruohna (Town Square)</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            )}

            {v10Ready && (
              <>
                <select
                  value={skillTag}
                  onChange={(e) => setSkillTag(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="">Optional Skill / Guild Tag...</option>
                  {SKILL_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={promoUrl}
                  onChange={(e) => setPromoUrl(e.target.value)}
                  placeholder="YouTube, Spotify, store, or portfolio URL..."
                  className={`px-3 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white focus:border-blue-500 focus:outline-none ${
                    nodeId ? "sm:col-span-2" : ""
                  }`}
                />
              </>
            )}
          </div>

          <textarea
            value={newPost}
            onChange={(e) => setNewPost(e.target.value)}
            placeholder="Share a win, drop music or a project flyer, ask for mentorship/help, or greet kinsfolk..."
            className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm text-black bg-white focus:border-blue-500 focus:outline-none"
            rows={3}
            required={!mediaFile}
          />

          {mediaFile && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-xs text-blue-900">
              <span className="truncate font-medium">
                Attached: {mediaFile.name} ({formatFileSize(mediaFile.size)})
              </span>
              <button
                type="button"
                onClick={() => setMediaFile(null)}
                className="font-bold text-red-600 hover:underline shrink-0"
              >
                Remove
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {v10Ready ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100">
                  🖼️ Photo / Video / Music
                  <input
                    type="file"
                    accept="image/*,video/*,audio/*,.pdf"
                    onChange={(e) => {
                      const picked = e.target.files?.[0] ?? null;
                      if (picked) setMediaFile(picked);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                </label>

                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startAudioClip}
                    className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                  >
                    🎙 Record Voice / Freestyle
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopAudioClip}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white animate-pulse"
                  >
                    Stop ({recordSeconds}s)
                  </button>
                )}
              </div>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={loading || (!newPost.trim() && !mediaFile)}
              className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {loading ? "Posting..." : "Post to Town Square"}
            </button>
          </div>
        </form>
      ) : (
        <div className="mb-7 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-gray-600">
            Sign in to share wins, music, promos, photos, or react with kinsfolk.
          </p>
          <Link
            href="/auth"
            className="shrink-0 rounded-lg bg-gray-900 px-4 py-2 text-xs font-semibold text-white hover:bg-gray-800"
          >
            Sign In
          </Link>
        </div>
      )}

      {/* Quick Youth & Category Pills + Sort */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap gap-1.5">
          {QUICK_FILTERS.map((qf) => (
            <button
              key={qf.value}
              type="button"
              onClick={() => setFilterType(qf.value)}
              className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${
                filterType === qf.value
                  ? "bg-gray-900 text-white border-gray-900"
                  : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
              }`}
            >
              {qf.label}
            </button>
          ))}
        </div>

        <div className="inline-flex bg-gray-100 p-1 rounded-lg text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSortMode("latest")}
            className={`px-3 py-1 rounded-md ${
              sortMode === "latest"
                ? "bg-white text-gray-900 shadow-xs"
                : "text-gray-600"
            }`}
          >
            Latest
          </button>
          <button
            type="button"
            onClick={() => setSortMode("boosted")}
            className={`px-3 py-1 rounded-md ${
              sortMode === "boosted"
                ? "bg-white text-gray-900 shadow-xs"
                : "text-gray-600"
            }`}
          >
            Most Boosted 🔥
          </button>
        </div>
      </div>

      {/* Feed Search & Secondary Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search posts, music, skills, or keywords..."
          className="flex-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-black"
        />
        <select
          value={filterSkill}
          onChange={(e) => setFilterSkill(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-black bg-white"
        >
          <option value="all">All Skills &amp; Guilds</option>
          {SKILL_TAGS.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
        {!nodeId && (
          <select
            value={filterNodeId}
            onChange={(e) => setFilterNodeId(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-black bg-white"
          >
            <option value="all">Every Community</option>
            <option value="general">General Iwhuruohna Only</option>
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Posts Feed */}
      <div className="space-y-5">
        {initializing ? (
          <p className="text-sm text-gray-500 py-8 text-center">
            Loading conversations...
          </p>
        ) : visiblePosts.length === 0 ? (
          <p className="text-sm text-gray-500 italic py-6 text-center">
            No posts match this view yet. Share the first win, song, or update above!
          </p>
        ) : (
          visiblePosts.map((post) => {
            const author = unwrapRelation(post.profiles);
            const postNode = unwrapRelation(post.lineage_nodes);
            const postComments = comments.filter((c) => c.post_id === post.id);
            const postReactions = reactions.filter(
              (r) => r.post_id === post.id
            );
            const myReaction = postReactions.find(
              (r) => r.profile_id === currentUserId
            )?.reaction_type;
            const commentsExpanded = Boolean(openCommentsFor[post.id]);
            const promoEmbed = getEmbedUrl(post.promo_url);
            const isConnectedToAuthor = connectedIds.has(post.author_id);

            return (
              <div
                key={post.id}
                className="p-5 bg-gray-50 rounded-2xl border border-gray-200 space-y-3"
              >
                <div className="flex flex-wrap justify-between items-start gap-2">
                  <div className="flex items-center gap-3">
                    <MemberAvatar
                      src={author?.avatar_url}
                      name={author?.display_name}
                      sizeClass="w-10 h-10 text-sm"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-gray-900">
                          {author?.display_name || "Community Member"}
                        </span>
                        {author?.is_diaspora && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-semibold">
                            Diaspora
                          </span>
                        )}
                        {post.post_type && (
                          <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold uppercase tracking-wide">
                            {post.post_type.replace(/_/g, " ")}
                          </span>
                        )}
                        {post.skill_tag && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                            {post.skill_tag}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-gray-500">
                        <span>
                          {new Date(post.created_at).toLocaleDateString()}
                        </span>
                        {!nodeId && postNode?.name && (
                          <Link
                            href={`/explore/${postNode.slug}`}
                            className="text-blue-700 hover:underline font-medium"
                          >
                            in {postNode.name}
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {currentUserId && post.author_id !== currentUserId && (
                      <Link
                        href={
                          isConnectedToAuthor
                            ? `/messages?with=${post.author_id}`
                            : "/connect"
                        }
                        className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        {isConnectedToAuthor ? "💬 Message" : "🤝 Connect"}
                      </Link>
                    )}
                    {currentUserId === post.author_id && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            editingPostId === post.id
                              ? setEditingPostId(null)
                              : startEditPost(post)
                          }
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          {editingPostId === post.id ? "Cancel Edit" : "Edit"}
                        </button>
                        {confirmDeletePostId === post.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeletePost(post.id)}
                              className="text-xs font-bold text-red-600 hover:underline"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePostId(null)}
                              className="text-xs text-gray-500 hover:text-gray-700"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePostId(post.id)}
                            className="text-xs text-gray-400 hover:text-red-600"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {editingPostId === post.id ? (
                  <form
                    onSubmit={(e) => void handleSavePostEdit(post.id, e)}
                    className="rounded-xl border border-blue-200 bg-white p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Headline (optional)"
                        className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm text-black"
                      />
                      <select
                        value={editPostType}
                        onChange={(e) => setEditPostType(e.target.value)}
                        className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm text-black bg-white"
                      >
                        {POST_TYPES.map((pt) => (
                          <option key={pt.value} value={pt.value}>
                            {pt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {v10Ready && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <select
                          value={editSkillTag}
                          onChange={(e) => setEditSkillTag(e.target.value)}
                          className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm text-black bg-white"
                        >
                          <option value="">No Skill / Guild Tag</option>
                          {SKILL_TAGS.map((tag) => (
                            <option key={tag} value={tag}>
                              {tag}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={editPromoUrl}
                          onChange={(e) => setEditPromoUrl(e.target.value)}
                          placeholder="Promo / Music / Link URL (optional)"
                          className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm text-black"
                        />
                      </div>
                    )}

                    <textarea
                      required
                      rows={3}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-black"
                    />

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingPostId(null)}
                        className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={editSaving || !editContent.trim()}
                        className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {editSaving ? "Saving..." : "Save Changes"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    {post.title && (
                      <h3 className="text-lg font-bold text-gray-900">
                        {post.title}
                      </h3>
                    )}

                    <p className="text-gray-800 whitespace-pre-wrap leading-relaxed text-sm sm:text-base">
                      {post.content}
                    </p>
                  </>
                )}

                {post.media_url && (
                  <div className="pt-1">
                    <ChatAttachmentPreview
                      url={post.media_url}
                      name={post.media_name}
                      type={post.media_type}
                      mine={false}
                    />
                  </div>
                )}

                {promoEmbed?.type === "iframe" && (
                  <div className="aspect-video w-full max-w-2xl rounded-xl overflow-hidden border border-gray-300 bg-black">
                    <iframe
                      src={promoEmbed.url}
                      title={post.title || "Embedded Media"}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  </div>
                )}

                {promoEmbed?.type === "external" && (
                  <a
                    href={promoEmbed.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
                  >
                    <span>🔗 Open Featured Link / Listen / Support</span>
                    <span>↗</span>
                  </a>
                )}

                {/* Reactions & Comments Toggle Bar */}
                <div className="pt-3 border-t border-gray-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {REACTIONS.map((rx) => {
                      const count = postReactions.filter(
                        (r) => r.reaction_type === rx.type
                      ).length;
                      const active = myReaction === rx.type;
                      return (
                        <button
                          key={rx.type}
                          type="button"
                          onClick={() => handleToggleReaction(post, rx.type)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${
                            active
                              ? "bg-amber-100 border-amber-300 text-amber-900"
                              : "bg-white border-gray-200 text-gray-700 hover:bg-gray-100"
                          }`}
                        >
                          <span>{rx.icon}</span>
                          <span>{rx.label}</span>
                          {count > 0 && (
                            <span className="text-[11px] font-bold">
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setOpenCommentsFor((prev) => ({
                        ...prev,
                        [post.id]: !commentsExpanded,
                      }))
                    }
                    className="text-xs font-semibold text-blue-700 hover:text-blue-900"
                  >
                    💬 {postComments.length}{" "}
                    {postComments.length === 1 ? "Comment" : "Comments"}
                  </button>
                </div>

                {/* Expandable Comments */}
                {commentsExpanded && (
                  <div className="pt-3 space-y-3 border-t border-gray-200/80">
                    {postComments.length === 0 ? (
                      <p className="text-xs text-gray-500 italic">
                        No replies yet. Drop encouragement or feedback below!
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {postComments.map((comment) => {
                          const cAuthor = unwrapRelation(comment.profiles);
                          return (
                            <div
                              key={comment.id}
                              className="rounded-lg bg-white border border-gray-200 px-3 py-2 text-sm flex items-start justify-between gap-2"
                            >
                              <div className="flex items-start gap-2.5">
                                <MemberAvatar
                                  src={cAuthor?.avatar_url}
                                  name={cAuthor?.display_name}
                                  sizeClass="w-7 h-7 text-xs mt-0.5"
                                />
                                <div>
                                  <div className="flex items-center gap-2 text-xs">
                                    <span className="font-bold text-gray-900">
                                      {cAuthor?.display_name || "Member"}
                                    </span>
                                    <span className="text-gray-400">
                                      {new Date(
                                        comment.created_at
                                      ).toLocaleDateString()}
                                    </span>
                                  </div>
                                  <p className="text-gray-700 mt-0.5 text-sm">
                                    {comment.content}
                                  </p>
                                </div>
                              </div>
                              {currentUserId === comment.author_id && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteComment(comment.id)
                                  }
                                  className="text-[11px] text-gray-400 hover:text-red-600 shrink-0"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {currentUserId && (
                      <form
                        onSubmit={(e) => handleAddComment(post, e)}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={commentDrafts[post.id] || ""}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({
                              ...prev,
                              [post.id]: e.target.value,
                            }))
                          }
                          placeholder="Write a supportive reply..."
                          className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-black"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-800"
                        >
                          Reply
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
