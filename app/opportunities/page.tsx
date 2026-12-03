"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import MemberAvatar from "@/components/ui/MemberAvatar";
import { useCall } from "@/components/calls/CallProvider";
import {
  unwrapRelation,
  type LineageNode,
  type Opportunity,
  type OpportunityRequest,
  type Profile,
} from "@/types/database";

type NodeOption = Pick<LineageNode, "id" | "name">;
type OppTab = "board" | "mentors" | "inbox";

const OPP_TYPES = [
  { value: "mentorship", label: "Mentorship" },
  { value: "can_help", label: "I Can Help / Skill Swap 🎁" },
  { value: "help_needed", label: "I Need Help / Support 🤝" },
  { value: "scholarship", label: "Scholarship / Grant" },
  { value: "job", label: "Job / Career" },
  { value: "training", label: "Skill Training / Bootcamp" },
  { value: "business", label: "Business Networking" },
];

const SKILL_GUILDS = [
  "Tech & AI",
  "Music & Audio",
  "Content & Film",
  "Design & Brand",
  "Business & Trade",
  "Health & Science",
  "Skilled Trades",
  "Culture & Arts",
];

function formatOppTypeBadge(oppType: string) {
  switch (oppType) {
    case "can_help":
      return {
        label: "Can Help 🎁",
        classes: "bg-emerald-100 text-emerald-800",
      };
    case "help_needed":
      return {
        label: "Needs Help 🤝",
        classes: "bg-rose-100 text-rose-800",
      };
    case "scholarship":
      return {
        label: "Scholarship",
        classes: "bg-orange-100 text-orange-800",
      };
    case "job":
      return { label: "Job / Career", classes: "bg-green-100 text-green-800" };
    case "mentorship":
      return { label: "Mentorship", classes: "bg-purple-100 text-purple-800" };
    default:
      return {
        label: oppType.replace(/_/g, " "),
        classes: "bg-blue-100 text-blue-800",
      };
  }
}

export default function YouthOpportunitiesPage() {
  const supabase = useMemo(() => createClient(), []);
  const { startCall, callActive } = useCall();

  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [mentors, setMentors] = useState<Profile[]>([]);
  const [requests, setRequests] = useState<OpportunityRequest[]>([]);
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [connectedIds, setConnectedIds] = useState<Set<string>>(new Set());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [myName, setMyName] = useState("A community member");
  const [v12Ready, setV12Ready] = useState(true);

  const [activeTab, setActiveTab] = useState<OppTab>("board");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [guildFilter, setGuildFilter] = useState("all");
  const [nodeFilter, setNodeFilter] = useState("all");
  const [remoteOnly, setRemoteOnly] = useState(false);

  // Post Form State
  const [title, setTitle] = useState("");
  const [oppType, setOppType] = useState("mentorship");
  const [skillGuild, setSkillGuild] = useState("");
  const [nodeId, setNodeId] = useState("");
  const [location, setLocation] = useState("");
  const [isRemote, setIsRemote] = useState(false);
  const [applicationUrl, setApplicationUrl] = useState("");
  const [description, setDescription] = useState("");

  // 1-Click Request / Apply Drawer State
  const [targetOppId, setTargetOppId] = useState<string | null>(null);
  const [targetMentorId, setTargetMentorId] = useState<string | null>(null);
  const [goalMessage, setGoalMessage] = useState("");
  const [sendingRequest, setSendingRequest] = useState(false);

  // Inbox Reply Drafts
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  const fetchOpportunitiesData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const [oppRes, nodeRes, mentorRes, connRes, myProfRes] = await Promise.all([
      supabase
        .from("opportunities")
        .select("*, profiles(display_name), lineage_nodes(name)")
        .order("created_at", { ascending: false }),
      supabase.from("lineage_nodes").select("id, name").order("name"),
      supabase
        .from("profiles")
        .select(
          "id, display_name, username, avatar_url, bio, current_location, is_diaspora, profession, is_mentor, mentor_topics, open_to_help"
        )
        .eq("is_mentor", true)
        .order("display_name", { ascending: true }),
      user
        ? supabase
            .from("member_connections")
            .select("requester_id, recipient_id")
            .eq("status", "accepted")
            .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`)
        : Promise.resolve({ data: [] }),
      user
        ? supabase
            .from("profiles")
            .select("display_name")
            .eq("id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    let hasV12 = !mentorRes.error;
    let loadedRequests: OpportunityRequest[] = [];

    if (user && hasV12) {
      const reqRes = await supabase
        .from("opportunity_requests")
        .select(
          "*, opportunities(id, title, opp_type), mentor:profiles!opportunity_requests_mentor_id_fkey(id, display_name, avatar_url), requester:profiles!opportunity_requests_requester_id_fkey(id, display_name, avatar_url)"
        )
        .or(`requester_id.eq.${user.id},mentor_id.eq.${user.id}`)
        .order("created_at", { ascending: false });
      if (reqRes.error) {
        hasV12 = false;
      } else {
        loadedRequests =
          (reqRes.data as unknown as OpportunityRequest[] | null) ?? [];
      }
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
        myProfRes.data?.display_name ||
        user?.email?.split("@")[0] ||
        "A community member",
      opportunities: (oppRes.data as Opportunity[] | null) ?? [],
      mentors: hasV12 ? ((mentorRes.data as Profile[] | null) ?? []) : [],
      requests: loadedRequests,
      nodes: (nodeRes.data as NodeOption[] | null) ?? [],
      connectedIds: partnerSet,
      hasV12,
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchOpportunitiesData().then((data) => {
      if (cancelled) return;
      setCurrentUserId(data.userId);
      setMyName(data.myName);
      setOpportunities(data.opportunities);
      setMentors(data.mentors);
      setRequests(data.requests);
      setNodes(data.nodes);
      setConnectedIds(data.connectedIds);
      setV12Ready(data.hasV12);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchOpportunitiesData]);

  useEffect(() => {
    if (!currentUserId || !v12Ready) return;

    const channel = supabase
      .channel(`opp-requests-${currentUserId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "opportunity_requests" },
        () => {
          void fetchOpportunitiesData().then((res) => {
            setRequests(res.requests);
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, currentUserId, v12Ready, fetchOpportunitiesData]);

  const reload = async () => {
    const data = await fetchOpportunitiesData();
    setCurrentUserId(data.userId);
    setMyName(data.myName);
    setOpportunities(data.opportunities);
    setMentors(data.mentors);
    setRequests(data.requests);
    setNodes(data.nodes);
    setConnectedIds(data.connectedIds);
    setV12Ready(data.hasV12);
  };

  const handlePostOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    if (!currentUserId) {
      setMessage("Error: You must be logged in to post an opportunity.");
      setLoading(false);
      return;
    }

    const basePayload: Record<string, string | boolean | null> = {
      title: title.trim(),
      opp_type: oppType,
      description: description.trim(),
      lineage_node_id: nodeId || null,
      location: location.trim() || null,
      is_remote: isRemote,
      application_url: applicationUrl.trim() || null,
      provider_id: currentUserId,
    };
    if (v12Ready) {
      basePayload.skill_guild = skillGuild || null;
    }

    const { error } = await supabase.from("opportunities").insert(basePayload);

    setLoading(false);
    if (error) {
      setMessage("Error: " + error.message);
    } else {
      setMessage("Posted to Youth & Opportunities!");
      setTitle("");
      setSkillGuild("");
      setDescription("");
      setNodeId("");
      setLocation("");
      setIsRemote(false);
      setApplicationUrl("");
      await reload();
    }
  };

  const handleToggleStatus = async (opp: Opportunity) => {
    const nextStatus = opp.status === "closed" ? "open" : "closed";
    const { error } = await supabase
      .from("opportunities")
      .update({ status: nextStatus })
      .eq("id", opp.id);
    if (!error) {
      setOpportunities((prev) =>
        prev.map((o) => (o.id === opp.id ? { ...o, status: nextStatus } : o))
      );
    }
  };

  const handleSendMatchRequest = async (
    e: React.FormEvent,
    opts: {
      opportunityId: string | null;
      mentorId: string;
      kind: OpportunityRequest["request_kind"];
      label: string;
    }
  ) => {
    e.preventDefault();
    if (!currentUserId || !goalMessage.trim()) return;
    setSendingRequest(true);
    setMessage("");

    const { error } = await supabase.from("opportunity_requests").insert({
      opportunity_id: opts.opportunityId,
      mentor_id: opts.mentorId,
      requester_id: currentUserId,
      request_kind: opts.kind,
      goal_message: goalMessage.trim(),
      status: "pending",
    });

    if (error) {
      setMessage("Error: " + error.message);
    } else {
      await supabase.from("notifications").insert({
        recipient_id: opts.mentorId,
        actor_id: currentUserId,
        type: "mentorship_request",
        title: `${myName} sent a ${opts.kind.replace(/_/g, " ")} request`,
        body: `${opts.label}: ${goalMessage.trim().slice(0, 80)}`,
        link_url: "/opportunities",
      });
      setGoalMessage("");
      setTargetOppId(null);
      setTargetMentorId(null);
      setMessage("Request sent! You can track responses in My Inbox.");
      await reload();
    }
    setSendingRequest(false);
  };

  const handleRespondToRequest = async (
    req: OpportunityRequest,
    nextStatus: OpportunityRequest["status"]
  ) => {
    if (!currentUserId) return;
    setBusyReqId(req.id);
    const replyText = (replyDrafts[req.id] || "").trim() || null;

    const { error } = await supabase
      .from("opportunity_requests")
      .update({
        status: nextStatus,
        mentor_reply: replyText ?? req.mentor_reply,
        updated_at: new Date().toISOString(),
      })
      .eq("id", req.id);

    if (!error) {
      await supabase.from("notifications").insert({
        recipient_id: req.requester_id,
        actor_id: currentUserId,
        type: "mentorship_update",
        title: `${myName} marked your request as ${nextStatus}`,
        body: replyText || "Open Opportunities Inbox to view details.",
        link_url: "/opportunities",
      });
      await reload();
    }
    setBusyReqId(null);
  };

  const incomingRequests = requests.filter(
    (r) => r.mentor_id === currentUserId
  );
  const outgoingRequests = requests.filter(
    (r) => r.requester_id === currentUserId
  );
  const pendingIncomingCount = incomingRequests.filter(
    (r) => r.status === "pending"
  ).length;

  const filtered = opportunities.filter((opp) => {
    if (typeFilter !== "all" && opp.opp_type !== typeFilter) return false;
    if (guildFilter !== "all" && (opp.skill_guild || "") !== guildFilter) {
      return false;
    }
    if (nodeFilter !== "all") {
      if (nodeFilter === "general" && opp.lineage_node_id !== null) {
        return false;
      }
      if (nodeFilter !== "general" && opp.lineage_node_id !== nodeFilter) {
        return false;
      }
    }
    if (remoteOnly && !opp.is_remote) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      opp.title.toLowerCase().includes(q) ||
      opp.description.toLowerCase().includes(q) ||
      (opp.location || "").toLowerCase().includes(q) ||
      (opp.skill_guild || "").toLowerCase().includes(q)
    );
  });

  const filteredMentors = mentors.filter((m) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (m.display_name || "").toLowerCase().includes(q) ||
      (m.profession || "").toLowerCase().includes(q) ||
      (m.mentor_topics || "").toLowerCase().includes(q) ||
      (m.open_to_help || "").toLowerCase().includes(q) ||
      (m.current_location || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-6">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
              Human Capital, Mentorship &amp; Mutual Support
            </p>
            <h1 className="text-4xl font-extrabold text-gray-900">
              Youth, Mentorship &amp; Help Board
            </h1>
            <p className="text-gray-600 mt-2 max-w-2xl">
              Find mentors across the homeland and diaspora, swap skills, get
              support, or offer opportunities that lift young Iwhuruohna lives.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link
              href="/youth"
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
            >
              🌟 Youth &amp; Creators Hub &rarr;
            </Link>
            <Link
              href="/profile"
              className="rounded-xl bg-gray-900 px-4 py-2 text-xs font-bold text-white hover:bg-gray-800"
            >
              Become a Mentor &rarr;
            </Link>
          </div>
        </div>

        {!v12Ready && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
            Run <code>supabase/v12_mentorship_and_badges.sql</code> in a blank
            Supabase SQL Editor tab to activate 1-click Mentorship Requests,
            Skill Guild tags, and the Mentor Directory.
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
          <div className="inline-flex flex-wrap gap-1 bg-gray-200/70 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab("board")}
              className={`px-4 py-2 rounded-lg transition-colors ${
                activeTab === "board"
                  ? "bg-white text-gray-900 shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              🎯 Opportunities &amp; Help Board ({opportunities.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("mentors")}
              className={`px-4 py-2 rounded-lg transition-colors ${
                activeTab === "mentors"
                  ? "bg-white text-gray-900 shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              🧭 Verified Mentors ({mentors.length})
            </button>
            {currentUserId && (
              <button
                type="button"
                onClick={() => setActiveTab("inbox")}
                className={`px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 ${
                  activeTab === "inbox"
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <span>📥 My Mentorship Inbox</span>
                {pendingIncomingCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-red-600 text-white text-[10px]">
                    {pendingIncomingCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {message && (
          <div
            className={`p-3.5 rounded-xl text-sm font-medium border ${
              message.includes("Error")
                ? "bg-red-50 text-red-800 border-red-200"
                : "bg-green-50 text-green-800 border-green-200"
            }`}
          >
            {message}
          </div>
        )}

        {/* TAB 1: Opportunities & Help Board */}
        {activeTab === "board" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
            {/* Left Column: Post Opportunity / Help Form */}
            <div className="lg:col-span-1">
              <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs sticky top-24">
                <h2 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">
                  Post Opportunity or Help
                </h2>

                <form onSubmit={handlePostOpportunity} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Title / Topic *
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Free Portfolio Review / Tech Apprenticeship"
                      className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Category
                      </label>
                      <select
                        value={oppType}
                        onChange={(e) => setOppType(e.target.value)}
                        className="w-full px-2.5 py-2 mt-1 border rounded-lg text-black text-sm bg-white"
                      >
                        {OPP_TYPES.map((ot) => (
                          <option key={ot.value} value={ot.value}>
                            {ot.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Skill Guild
                      </label>
                      <select
                        value={skillGuild}
                        onChange={(e) => setSkillGuild(e.target.value)}
                        className="w-full px-2.5 py-2 mt-1 border rounded-lg text-black text-sm bg-white"
                      >
                        <option value="">General</option>
                        {SKILL_GUILDS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Target Community
                      </label>
                      <select
                        value={nodeId}
                        onChange={(e) => setNodeId(e.target.value)}
                        className="w-full px-2.5 py-2 mt-1 border rounded-lg text-black text-sm bg-white"
                      >
                        <option value="">All Iwhuruohna</option>
                        {nodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Location
                      </label>
                      <input
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="e.g., Port Harcourt / UK"
                        className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={isRemote}
                      onChange={(e) => setIsRemote(e.target.checked)}
                      className="rounded border-gray-300"
                    />
                    Remote / Diaspora-accessible
                  </label>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      External Link (Optional)
                    </label>
                    <input
                      type="url"
                      value={applicationUrl}
                      onChange={(e) => setApplicationUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Details &amp; How Members Can Connect *
                    </label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={4}
                      placeholder="Describe mentorship scope, help offered, or support needed..."
                      className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                  >
                    {loading ? "Posting..." : "Publish to Board"}
                  </button>
                </form>
              </div>
            </div>

            {/* Right Column: Filterable Directory */}
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search title, skill, location..."
                    className="md:col-span-2 rounded-xl border border-gray-300 px-3.5 py-2 text-sm text-black"
                  />
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-black bg-white"
                  >
                    <option value="all">All Categories</option>
                    {OPP_TYPES.map((ot) => (
                      <option key={ot.value} value={ot.value}>
                        {ot.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={guildFilter}
                    onChange={(e) => setGuildFilter(e.target.value)}
                    className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-black bg-white"
                  >
                    <option value="all">All Guilds</option>
                    {SKILL_GUILDS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-600">
                    <input
                      type="checkbox"
                      checked={remoteOnly}
                      onChange={(e) => setRemoteOnly(e.target.checked)}
                      className="rounded border-gray-300"
                    />
                    Remote / Diaspora-accessible only
                  </label>
                  <select
                    value={nodeFilter}
                    onChange={(e) => setNodeFilter(e.target.value)}
                    className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs text-black bg-white"
                  >
                    <option value="all">All Communities</option>
                    <option value="general">General Iwhuruohna</option>
                    {nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {filtered.length === 0 ? (
                <div className="bg-white p-12 text-center rounded-2xl border border-gray-200">
                  <p className="text-gray-500">
                    No opportunities or help requests match your filter. Post
                    one on the left!
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {filtered.map((opp) => {
                    const node = unwrapRelation(opp.lineage_nodes);
                    const provider = unwrapRelation(opp.profiles);
                    const isClosed = opp.status === "closed";
                    const badge = formatOppTypeBadge(opp.opp_type);
                    const myExistingReq = outgoingRequests.find(
                      (r) => r.opportunity_id === opp.id
                    );
                    const requestKind: OpportunityRequest["request_kind"] =
                      opp.opp_type === "help_needed"
                        ? "help_offer"
                        : opp.opp_type === "mentorship" ||
                            opp.opp_type === "can_help"
                          ? "mentorship"
                          : "apply";

                    return (
                      <div
                        key={opp.id}
                        className={`bg-white p-6 rounded-2xl border shadow-xs transition-shadow space-y-3 ${
                          isClosed
                            ? "border-gray-200 opacity-75"
                            : "border-gray-200 hover:shadow-md"
                        }`}
                      >
                        <div className="flex flex-wrap justify-between items-start gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-xl font-bold text-gray-900">
                                {opp.title}
                              </h3>
                              {isClosed && (
                                <span className="text-xs px-2 py-0.5 rounded bg-gray-200 text-gray-700 font-semibold">
                                  Closed
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-gray-500 mt-1">
                              <span>
                                {node?.name
                                  ? `📍 ${node.name}`
                                  : "🌍 Open to all Iwhuruohna"}
                              </span>
                              {opp.skill_guild && (
                                <span className="text-amber-800 font-semibold">
                                  • {opp.skill_guild}
                                </span>
                              )}
                              {opp.location && <span>• {opp.location}</span>}
                              {opp.is_remote && (
                                <span className="text-indigo-700 font-semibold">
                                  • Remote OK
                                </span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">
                          {opp.description}
                        </p>

                        <div className="pt-4 border-t border-gray-100 flex flex-wrap justify-between items-center gap-3 text-xs">
                          <span className="font-medium text-gray-600">
                            Posted by{" "}
                            {provider?.display_name || "Community Member"} •{" "}
                            {new Date(opp.created_at).toLocaleDateString()}
                          </span>

                          <div className="flex flex-wrap items-center gap-2">
                            {opp.application_url && (
                              <a
                                href={opp.application_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                External Link ↗
                              </a>
                            )}

                            {currentUserId &&
                              currentUserId !== opp.provider_id &&
                              !isClosed &&
                              v12Ready &&
                              (myExistingReq ? (
                                <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 font-bold text-emerald-800 capitalize">
                                  Request: {myExistingReq.status}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTargetOppId(
                                      targetOppId === opp.id ? null : opp.id
                                    );
                                    setGoalMessage("");
                                  }}
                                  className="rounded-lg bg-gray-900 px-3.5 py-1.5 font-bold text-white hover:bg-gray-800"
                                >
                                  {opp.opp_type === "help_needed"
                                    ? "Offer to Help 🤝"
                                    : opp.opp_type === "mentorship" ||
                                        opp.opp_type === "can_help"
                                      ? "Request Mentorship"
                                      : "Apply / Connect"}
                                </button>
                              ))}

                            {currentUserId === opp.provider_id && (
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(opp)}
                                className="rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50"
                              >
                                {isClosed ? "Reopen" : "Mark Closed"}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Inline 1-Click Request Drawer */}
                        {targetOppId === opp.id && (
                          <form
                            onSubmit={(e) =>
                              void handleSendMatchRequest(e, {
                                opportunityId: opp.id,
                                mentorId: opp.provider_id,
                                kind: requestKind,
                                label: opp.title,
                              })
                            }
                            className="mt-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-2.5"
                          >
                            <p className="text-xs font-bold text-blue-950">
                              Send a quick introduction to{" "}
                              {provider?.display_name || "the provider"}:
                            </p>
                            <textarea
                              required
                              rows={2}
                              value={goalMessage}
                              onChange={(e) => setGoalMessage(e.target.value)}
                              placeholder="Share your goal, skill level, or how you'd like to help/learn..."
                              className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs text-black"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setTargetOppId(null)}
                                className="px-3 py-1.5 text-xs font-semibold text-gray-600"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={sendingRequest}
                                className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                              >
                                {sendingRequest ? "Sending..." : "Send Request"}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Verified Mentors Directory */}
        {activeTab === "mentors" && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search mentors by skill, profession, topic, or city..."
                className="flex-1 rounded-xl border border-gray-300 px-3.5 py-2 text-sm text-black"
              />
              <Link
                href="/profile"
                className="shrink-0 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800 text-center"
              >
                Toggle &ldquo;Open to Mentor&rdquo; on My Profile &rarr;
              </Link>
            </div>

            {filteredMentors.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-12 text-center space-y-3">
                <h2 className="text-lg font-bold text-gray-900">
                  No mentors listed yet
                </h2>
                <p className="text-sm text-gray-600 max-w-md mx-auto">
                  Experienced professionals and creatives can enable{" "}
                  <strong>Open to Mentor Youths</strong> in their Profile to
                  appear right here.
                </p>
                <Link
                  href="/profile"
                  className="inline-block rounded-xl bg-gray-900 px-5 py-2.5 text-xs font-bold text-white"
                >
                  Open My Profile &rarr;
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredMentors.map((mentor) => {
                  const isMe = mentor.id === currentUserId;
                  const isConnected = connectedIds.has(mentor.id);
                  const existingMentorReq = outgoingRequests.find(
                    (r) =>
                      r.mentor_id === mentor.id && r.opportunity_id === null
                  );

                  return (
                    <div
                      key={mentor.id}
                      className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center gap-3">
                          <MemberAvatar
                            src={mentor.avatar_url}
                            name={mentor.display_name || mentor.username}
                            sizeClass="w-12 h-12 text-base"
                          />
                          <div className="min-w-0">
                            <h3 className="font-extrabold text-gray-900 truncate">
                              {mentor.display_name || mentor.username}
                            </h3>
                            <p className="text-xs text-gray-500 truncate">
                              {mentor.profession || "Community Mentor"}
                              {" • "}
                              {mentor.is_diaspora ? "Diaspora" : "Homeland"}
                              {mentor.current_location
                                ? ` (${mentor.current_location})`
                                : ""}
                            </p>
                          </div>
                        </div>

                        {mentor.mentor_topics && (
                          <div className="rounded-xl bg-purple-50 border border-purple-200 px-3 py-2 text-xs text-purple-950">
                            <span className="font-bold">Mentors on: </span>
                            {mentor.mentor_topics}
                          </div>
                        )}

                        {mentor.open_to_help && (
                          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-950">
                            <span className="font-bold">Can help with: </span>
                            {mentor.open_to_help}
                          </div>
                        )}

                        {mentor.bio && (
                          <p className="text-xs text-gray-600 line-clamp-2">
                            {mentor.bio}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-gray-100 space-y-2">
                        {isMe ? (
                          <span className="block text-center text-xs font-semibold text-gray-500 py-1">
                            Your Mentor Card
                          </span>
                        ) : !currentUserId ? (
                          <Link
                            href="/auth"
                            className="block text-center rounded-xl bg-gray-900 py-2 text-xs font-bold text-white"
                          >
                            Sign in to Request Mentorship
                          </Link>
                        ) : (
                          <>
                            <div className="flex flex-wrap gap-2">
                              {existingMentorReq ? (
                                <span className="flex-1 text-center rounded-xl bg-emerald-50 border border-emerald-200 py-2 text-xs font-bold text-emerald-800 capitalize">
                                  Mentorship: {existingMentorReq.status}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTargetMentorId(
                                      targetMentorId === mentor.id
                                        ? null
                                        : mentor.id
                                    );
                                    setGoalMessage("");
                                  }}
                                  className="flex-1 rounded-xl bg-purple-700 py-2 text-xs font-bold text-white hover:bg-purple-800"
                                >
                                  Request Mentorship
                                </button>
                              )}
                              {isConnected && (
                                <>
                                  <Link
                                    href={`/messages?with=${mentor.id}`}
                                    className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700"
                                  >
                                    💬
                                  </Link>
                                  <button
                                    type="button"
                                    disabled={callActive}
                                    onClick={() =>
                                      void startCall({
                                        partnerId: mentor.id,
                                        partnerName:
                                          mentor.display_name ||
                                          mentor.username ||
                                          "Mentor",
                                        partnerAvatar: mentor.avatar_url,
                                        mode: "audio",
                                      })
                                    }
                                    className="rounded-xl border border-gray-200 px-3 py-2 text-xs hover:bg-gray-50 disabled:opacity-40"
                                  >
                                    📞
                                  </button>
                                </>
                              )}
                            </div>

                            {targetMentorId === mentor.id && (
                              <form
                                onSubmit={(e) =>
                                  void handleSendMatchRequest(e, {
                                    opportunityId: null,
                                    mentorId: mentor.id,
                                    kind: "mentorship",
                                    label: `Mentorship with ${mentor.display_name || "Mentor"}`,
                                  })
                                }
                                className="rounded-xl border border-purple-200 bg-purple-50/70 p-3 space-y-2"
                              >
                                <textarea
                                  required
                                  rows={2}
                                  value={goalMessage}
                                  onChange={(e) =>
                                    setGoalMessage(e.target.value)
                                  }
                                  placeholder="What skill or goal are you working on?"
                                  className="w-full rounded-lg border border-purple-200 bg-white px-2.5 py-1.5 text-xs text-black"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setTargetMentorId(null)}
                                    className="text-xs text-gray-600"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={sendingRequest}
                                    className="rounded-lg bg-purple-700 px-3 py-1 text-xs font-bold text-white"
                                  >
                                    {sendingRequest ? "Sending..." : "Send"}
                                  </button>
                                </div>
                              </form>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: My Mentorship & Help Inbox */}
        {activeTab === "inbox" && currentUserId && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
              <h2 className="text-lg font-extrabold text-gray-900 border-b pb-2">
                Incoming Requests ({incomingRequests.length})
              </h2>
              {incomingRequests.length === 0 ? (
                <p className="text-sm text-gray-500 py-4">
                  No incoming mentorship or help requests yet.
                </p>
              ) : (
                <div className="space-y-4">
                  {incomingRequests.map((req) => {
                    const sender = unwrapRelation(req.requester);
                    const opp = unwrapRelation(req.opportunities);
                    const isConnected = connectedIds.has(req.requester_id);
                    return (
                      <div
                        key={req.id}
                        className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MemberAvatar
                              src={sender?.avatar_url}
                              name={sender?.display_name || "Member"}
                              sizeClass="w-9 h-9 text-xs"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-gray-900 truncate">
                                {sender?.display_name || "Community Member"}
                              </p>
                              <p className="text-[11px] text-gray-500 truncate">
                                {opp?.title ||
                                  req.request_kind.replace(/_/g, " ")}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-white border border-gray-200 text-gray-700">
                            {req.status}
                          </span>
                        </div>

                        <p className="text-xs text-gray-800 bg-white rounded-lg border border-gray-200 p-2.5">
                          {req.goal_message}
                        </p>

                        <div className="space-y-2">
                          <input
                            type="text"
                            value={replyDrafts[req.id] ?? req.mentor_reply ?? ""}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({
                                ...prev,
                                [req.id]: e.target.value,
                              }))
                            }
                            placeholder="Optional reply note or meeting instructions..."
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-black"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            {req.status === "pending" && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyReqId === req.id}
                                  onClick={() =>
                                    void handleRespondToRequest(req, "accepted")
                                  }
                                  className="rounded-lg bg-green-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-green-800"
                                >
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  disabled={busyReqId === req.id}
                                  onClick={() =>
                                    void handleRespondToRequest(req, "declined")
                                  }
                                  className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700"
                                >
                                  Decline
                                </button>
                              </>
                            )}
                            {req.status === "accepted" && (
                              <button
                                type="button"
                                disabled={busyReqId === req.id}
                                onClick={() =>
                                  void handleRespondToRequest(req, "completed")
                                }
                                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                              >
                                Mark Completed 🏆
                              </button>
                            )}
                            <Link
                              href={
                                isConnected
                                  ? `/messages?with=${req.requester_id}`
                                  : "/connect"
                              }
                              className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700"
                            >
                              {isConnected ? "💬 Open Chat" : "Connect First →"}
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
              <h2 className="text-lg font-extrabold text-gray-900 border-b pb-2">
                Requests You Sent ({outgoingRequests.length})
              </h2>
              {outgoingRequests.length === 0 ? (
                <p className="text-sm text-gray-500 py-4">
                  You haven&apos;t requested mentorship or applied yet. Explore
                  the Board or Verified Mentors tab!
                </p>
              ) : (
                <div className="space-y-4">
                  {outgoingRequests.map((req) => {
                    const mentor = unwrapRelation(req.mentor);
                    const opp = unwrapRelation(req.opportunities);
                    const isConnected = connectedIds.has(req.mentor_id);
                    return (
                      <div
                        key={req.id}
                        className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MemberAvatar
                              src={mentor?.avatar_url}
                              name={mentor?.display_name || "Mentor"}
                              sizeClass="w-9 h-9 text-xs"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-gray-900 truncate">
                                {mentor?.display_name || "Community Provider"}
                              </p>
                              <p className="text-[11px] text-gray-500 truncate">
                                {opp?.title || "Direct Mentorship Request"}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                              req.status === "accepted" ||
                              req.status === "completed"
                                ? "bg-green-100 text-green-800 border-green-200"
                                : req.status === "declined"
                                  ? "bg-red-100 text-red-800 border-red-200"
                                  : "bg-amber-100 text-amber-800 border-amber-200"
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>

                        <p className="text-xs text-gray-700">
                          {req.goal_message}
                        </p>

                        {req.mentor_reply && (
                          <div className="rounded-lg bg-white border border-blue-200 px-3 py-2 text-xs text-blue-950">
                            <span className="font-bold">Reply: </span>
                            {req.mentor_reply}
                          </div>
                        )}

                        {req.status === "accepted" && (
                          <Link
                            href={
                              isConnected
                                ? `/messages?with=${req.mentor_id}`
                                : "/connect"
                            }
                            className="inline-block text-xs font-bold text-blue-700 hover:underline"
                          >
                            {isConnected
                              ? "💬 Message / Call Mentor →"
                              : "Connect to DM & Call →"}
                          </Link>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
