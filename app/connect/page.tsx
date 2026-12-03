"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import MemberAvatar from "@/components/ui/MemberAvatar";
import { useCall } from "@/components/calls/CallProvider";
import {
  unwrapRelation,
  type MemberConnection,
  type Profile,
} from "@/types/database";

interface PersonLineageRow {
  profile_id: string | null;
  id: string;
  full_name: string;
  person_lineage_memberships:
    | {
        lineage_nodes:
          | { name: string; slug: string }
          | { name: string; slug: string }[]
          | null;
      }[]
    | null;
}

interface MemberLineageSummary {
  personId: string;
  branches: { name: string; slug: string }[];
}

export default function ConnectDirectoryPage() {
  const supabase = useMemo(() => createClient(), []);
  const { startCall, callActive } = useCall();
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [myDisplayName, setMyDisplayName] = useState("A community member");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [connections, setConnections] = useState<MemberConnection[]>([]);
  const [lineageByProfile, setLineageByProfile] = useState<
    Record<string, MemberLineageSummary>
  >({});
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<"discover" | "connected" | "requests">(
    "discover"
  );
  const [search, setSearch] = useState("");
  const [locationFilter, setLocationFilter] = useState<
    "all" | "diaspora" | "homeland"
  >("all");

  const [noteTargetId, setNoteTargetId] = useState<string | null>(null);
  const [relationshipNote, setRelationshipNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchNetworkData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const [richProfileRes, { data: peopleData }, connRes] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, display_name, username, avatar_url, bio, role, current_location, is_diaspora, profession, is_mentor, mentor_topics"
        )
        .order("display_name", { ascending: true }),
      supabase
        .from("people")
        .select(
          "id, full_name, profile_id, person_lineage_memberships(lineage_nodes(name, slug))"
        )
        .not("profile_id", "is", null),
      user
        ? supabase
            .from("member_connections")
            .select("*")
            .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`)
        : Promise.resolve({ data: [] as MemberConnection[] }),
    ]);

    let profileData = richProfileRes.data;
    if (richProfileRes.error) {
      const { data: fallbackProfiles } = await supabase
        .from("profiles")
        .select(
          "id, display_name, username, avatar_url, bio, role, current_location, is_diaspora, profession"
        )
        .order("display_name", { ascending: true });
      profileData = fallbackProfiles as typeof profileData;
    }

    const lineageMap: Record<string, MemberLineageSummary> = {};
    ((peopleData as PersonLineageRow[] | null) ?? []).forEach((person) => {
      if (!person.profile_id) return;
      const branches = (person.person_lineage_memberships ?? [])
        .map((m) => unwrapRelation(m.lineage_nodes))
        .filter((n): n is { name: string; slug: string } => Boolean(n));
      lineageMap[person.profile_id] = {
        personId: person.id,
        branches,
      };
    });

    const profileList = (profileData as Profile[] | null) ?? [];
    const me = user ? profileList.find((p) => p.id === user.id) : null;

    return {
      userId: user?.id ?? null,
      myName: me?.display_name || user?.email?.split("@")[0] || "A community member",
      profiles: profileList,
      connections: (connRes.data as MemberConnection[] | null) ?? [],
      lineageMap,
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchNetworkData().then((data) => {
      if (cancelled) return;
      setCurrentUserId(data.userId);
      setMyDisplayName(data.myName);
      setProfiles(data.profiles);
      setConnections(data.connections);
      setLineageByProfile(data.lineageMap);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchNetworkData]);

  const reload = async () => {
    const data = await fetchNetworkData();
    setCurrentUserId(data.userId);
    setMyDisplayName(data.myName);
    setProfiles(data.profiles);
    setConnections(data.connections);
    setLineageByProfile(data.lineageMap);
  };

  const getConnectionWith = (otherProfileId: string) => {
    if (!currentUserId) return null;
    return (
      connections.find(
        (c) =>
          (c.requester_id === currentUserId &&
            c.recipient_id === otherProfileId) ||
          (c.recipient_id === currentUserId &&
            c.requester_id === otherProfileId)
      ) ?? null
    );
  };

  const handleSendRequest = async (recipientId: string) => {
    if (!currentUserId) return;
    setBusyId(recipientId);
    setFeedback(null);

    const { error } = await supabase.from("member_connections").insert({
      requester_id: currentUserId,
      recipient_id: recipientId,
      status: "pending",
      relationship_note: relationshipNote.trim() || null,
    });

    if (error) {
      setFeedback(`Could not send request: ${error.message}`);
    } else {
      await supabase.from("notifications").insert({
        recipient_id: recipientId,
        actor_id: currentUserId,
        type: "connection_request",
        title: `${myDisplayName} sent you a connection request`,
        body: relationshipNote.trim() || "Connect to grow your Iwhuruohna network.",
        link_url: "/connect",
      });
      setNoteTargetId(null);
      setRelationshipNote("");
      setFeedback("Connection request sent.");
      await reload();
    }
    setBusyId(null);
  };

  const handleRespond = async (
    conn: MemberConnection,
    status: "accepted" | "declined"
  ) => {
    if (!currentUserId) return;
    setBusyId(conn.id);
    setFeedback(null);

    const { error } = await supabase
      .from("member_connections")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", conn.id);

    if (error) {
      setFeedback(`Could not update connection: ${error.message}`);
    } else {
      if (status === "accepted") {
        await supabase.from("notifications").insert({
          recipient_id: conn.requester_id,
          actor_id: currentUserId,
          type: "connection_accepted",
          title: `${myDisplayName} accepted your connection request`,
          body: "You are now connected in the Iwhuruohna network.",
          link_url: "/connect",
        });
      }
      setFeedback(
        status === "accepted"
          ? "Connection accepted."
          : "Connection request declined."
      );
      await reload();
    }
    setBusyId(null);
  };

  const handleRemoveConnection = async (connId: string) => {
    setBusyId(connId);
    setFeedback(null);
    const { error } = await supabase
      .from("member_connections")
      .delete()
      .eq("id", connId);
    if (error) {
      setFeedback(`Could not remove connection: ${error.message}`);
    } else {
      await reload();
    }
    setBusyId(null);
  };

  const incomingRequests = connections.filter(
    (c) => c.recipient_id === currentUserId && c.status === "pending"
  );
  const outgoingRequests = connections.filter(
    (c) => c.requester_id === currentUserId && c.status === "pending"
  );
  const acceptedConnections = connections.filter((c) => c.status === "accepted");

  const connectedProfileIds = new Set(
    acceptedConnections.map((c) =>
      c.requester_id === currentUserId ? c.recipient_id : c.requester_id
    )
  );

  const otherProfiles = profiles.filter((p) => p.id !== currentUserId);

  const visibleProfiles = otherProfiles.filter((p) => {
    if (tab === "connected" && !connectedProfileIds.has(p.id)) return false;

    if (locationFilter === "diaspora" && !p.is_diaspora) return false;
    if (locationFilter === "homeland" && p.is_diaspora) return false;

    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const branches = lineageByProfile[p.id]?.branches ?? [];
    return (
      (p.display_name || "").toLowerCase().includes(q) ||
      (p.username || "").toLowerCase().includes(q) ||
      (p.profession || "").toLowerCase().includes(q) ||
      (p.current_location || "").toLowerCase().includes(q) ||
      branches.some((b) => b.name.toLowerCase().includes(q))
    );
  });

  const diasporaCount = otherProfiles.filter((p) => p.is_diaspora).length;

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
              Kinsfolk &amp; Diaspora Bridge
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900">
              Iwhuruohna Member Network
            </h1>
            <p className="mt-2 text-gray-600 max-w-2xl">
              Discover brothers and sisters across homeland communities and the
              diaspora, connect by lineage or profession, and build lasting ties.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/messages"
              className="rounded-xl border border-blue-300 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-800 hover:bg-blue-100"
            >
              Messages
            </Link>
            <Link
              href="/feed"
              className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
            >
              Town Square Feed
            </Link>
            <Link
              href="/profile"
              className="rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
            >
              Update My Presence
            </Link>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-2xl font-extrabold text-gray-900">
              {otherProfiles.length}
            </div>
            <div className="text-xs text-gray-500">Community Members</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-2xl font-extrabold text-indigo-700">
              {diasporaCount}
            </div>
            <div className="text-xs text-gray-500">In the Diaspora</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-2xl font-extrabold text-green-700">
              {acceptedConnections.length}
            </div>
            <div className="text-xs text-gray-500">My Connections</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-2xl font-extrabold text-amber-700">
              {incomingRequests.length}
            </div>
            <div className="text-xs text-gray-500">Pending Requests</div>
          </div>
        </div>

        {feedback && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            {feedback}
          </div>
        )}

        {/* Controls */}
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="inline-flex bg-gray-100 p-1 rounded-xl text-sm font-semibold">
            <button
              type="button"
              onClick={() => setTab("discover")}
              className={`px-4 py-2 rounded-lg transition-colors ${
                tab === "discover"
                  ? "bg-white text-gray-900 shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Discover ({otherProfiles.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("connected")}
              className={`px-4 py-2 rounded-lg transition-colors ${
                tab === "connected"
                  ? "bg-white text-gray-900 shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Connected ({acceptedConnections.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("requests")}
              className={`px-4 py-2 rounded-lg transition-colors ${
                tab === "requests"
                  ? "bg-white text-gray-900 shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Requests ({incomingRequests.length + outgoingRequests.length})
            </button>
          </div>

          {tab !== "requests" && (
            <div className="flex flex-col sm:flex-row gap-3 flex-1 lg:max-w-xl">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, lineage branch, profession, city..."
                className="flex-1 rounded-xl border border-gray-300 px-3.5 py-2 text-sm text-black focus:border-blue-600 focus:outline-none"
              />
              <select
                value={locationFilter}
                onChange={(e) =>
                  setLocationFilter(
                    e.target.value as "all" | "diaspora" | "homeland"
                  )
                }
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white text-black focus:border-blue-600 focus:outline-none"
              >
                <option value="all">Homeland &amp; Diaspora</option>
                <option value="homeland">Homeland / Rivers State</option>
                <option value="diaspora">Diaspora Network</option>
              </select>
            </div>
          )}
        </div>

        {loading ? (
          <div className="py-16 text-center text-gray-500">
            Loading community network...
          </div>
        ) : tab === "requests" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
              <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
                Incoming Requests ({incomingRequests.length})
              </h2>
              {!currentUserId ? (
                <p className="text-sm text-gray-500">
                  <Link href="/auth" className="text-blue-600 underline">
                    Sign in
                  </Link>{" "}
                  to manage connection requests.
                </p>
              ) : incomingRequests.length === 0 ? (
                <p className="text-sm text-gray-500 italic">
                  No pending incoming connection requests.
                </p>
              ) : (
                incomingRequests.map((req) => {
                  const person = profiles.find((p) => p.id === req.requester_id);
                  return (
                    <div
                      key={req.id}
                      className="p-4 rounded-xl bg-gray-50 border border-gray-100 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <MemberAvatar
                            src={person?.avatar_url}
                            name={person?.display_name || person?.username}
                            sizeClass="w-10 h-10 text-sm"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-gray-900 truncate">
                              {person?.display_name || "Community Member"}
                            </p>
                            {person?.current_location && (
                              <p className="text-xs text-gray-500">
                                {person.current_location}
                              </p>
                            )}
                          </div>
                        </div>
                        {person?.is_diaspora && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-medium">
                            Diaspora
                          </span>
                        )}
                      </div>
                      {req.relationship_note && (
                        <p className="text-xs text-gray-600 italic">
                          &ldquo;{req.relationship_note}&rdquo;
                        </p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => handleRespond(req, "accepted")}
                          className="flex-1 rounded-lg bg-green-700 py-1.5 text-xs font-semibold text-white hover:bg-green-800 disabled:opacity-50"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => handleRespond(req, "declined")}
                          className="flex-1 rounded-lg border border-gray-300 bg-white py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
              <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
                Sent Requests ({outgoingRequests.length})
              </h2>
              {outgoingRequests.length === 0 ? (
                <p className="text-sm text-gray-500 italic">
                  No pending outgoing requests.
                </p>
              ) : (
                outgoingRequests.map((req) => {
                  const person = profiles.find((p) => p.id === req.recipient_id);
                  return (
                    <div
                      key={req.id}
                      className="p-4 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MemberAvatar
                          src={person?.avatar_url}
                          name={person?.display_name || person?.username}
                          sizeClass="w-9 h-9 text-xs"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 truncate">
                            {person?.display_name || "Community Member"}
                          </p>
                          <p className="text-xs text-gray-500">Awaiting response</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleRemoveConnection(req.id)}
                        className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100"
                      >
                        Cancel
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : visibleProfiles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <p className="font-semibold text-gray-700">
              No community members match your filter.
            </p>
            <p className="text-sm text-gray-500 mt-1">
              {tab === "connected"
                ? "Switch to Discover to connect with kinsfolk across Iwhuruohna."
                : "Try clearing your search filter."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {visibleProfiles.map((member) => {
              const summary = lineageByProfile[member.id];
              const conn = getConnectionWith(member.id);
              const isIncomingPending =
                conn?.status === "pending" && conn.recipient_id === currentUserId;
              const isOutgoingPending =
                conn?.status === "pending" && conn.requester_id === currentUserId;

              return (
                <div
                  key={member.id}
                  className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex items-center gap-3">
                        <MemberAvatar
                          src={member.avatar_url}
                          name={member.display_name || member.username}
                          sizeClass="w-11 h-11 text-sm"
                        />
                        <div className="min-w-0">
                          <h3 className="font-bold text-gray-900 truncate">
                            {member.display_name || "Iwhuruohna Member"}
                          </h3>
                          {member.username && (
                            <p className="text-xs text-gray-500">
                              @{member.username}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                            member.is_diaspora
                              ? "bg-indigo-100 text-indigo-800"
                              : "bg-green-100 text-green-800"
                          }`}
                        >
                          {member.is_diaspora ? "Diaspora" : "Homeland"}
                        </span>
                        {member.is_mentor && (
                          <Link
                            href="/opportunities"
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 hover:bg-purple-200"
                          >
                            🧭 Mentor
                          </Link>
                        )}
                      </div>
                    </div>

                    {(member.profession || member.current_location) && (
                      <div className="text-xs text-gray-600 space-y-1 mb-3">
                        {member.profession && <p>💼 {member.profession}</p>}
                        {member.current_location && (
                          <p>📍 {member.current_location}</p>
                        )}
                      </div>
                    )}

                    {member.bio && (
                      <p className="text-sm text-gray-600 line-clamp-2 mb-3">
                        {member.bio}
                      </p>
                    )}

                    {summary && summary.branches.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {summary.branches.slice(0, 3).map((b) => (
                          <Link
                            key={b.slug}
                            href={`/explore/${b.slug}`}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100"
                          >
                            {b.name}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-gray-100 space-y-2">
                    {summary?.personId && (
                      <Link
                        href={`/people/${summary.personId}`}
                        className="block text-xs font-semibold text-blue-700 hover:underline"
                      >
                        View Cultural Bio &rarr;
                      </Link>
                    )}

                    {!currentUserId ? (
                      <Link
                        href="/auth"
                        className="block w-full text-center rounded-lg border border-gray-300 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        Sign in to Connect
                      </Link>
                    ) : conn?.status === "accepted" ? (
                      <div className="flex items-center justify-between gap-1.5">
                        <Link
                          href={`/messages?with=${member.id}`}
                          className="flex-1 text-center rounded-lg bg-blue-600 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          💬 Message
                        </Link>
                        <button
                          type="button"
                          disabled={callActive}
                          onClick={() =>
                            void startCall({
                              partnerId: member.id,
                              partnerName:
                                member.display_name ||
                                member.username ||
                                "Connected Member",
                              partnerAvatar: member.avatar_url,
                              mode: "audio",
                            })
                          }
                          title="End-to-End Encrypted Audio Call"
                          className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                        >
                          📞
                        </button>
                        <button
                          type="button"
                          disabled={callActive}
                          onClick={() =>
                            void startCall({
                              partnerId: member.id,
                              partnerName:
                                member.display_name ||
                                member.username ||
                                "Connected Member",
                              partnerAvatar: member.avatar_url,
                              mode: "video",
                            })
                          }
                          title="End-to-End Encrypted Video Call"
                          className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-40"
                        >
                          📹
                        </button>
                        <button
                          type="button"
                          disabled={busyId === conn.id}
                          onClick={() => handleRemoveConnection(conn.id)}
                          className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-500 hover:text-red-600"
                        >
                          Remove
                        </button>
                      </div>
                    ) : isIncomingPending && conn ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === conn.id}
                          onClick={() => handleRespond(conn, "accepted")}
                          className="flex-1 rounded-lg bg-green-700 py-1.5 text-xs font-semibold text-white hover:bg-green-800"
                        >
                          Accept Request
                        </button>
                        <button
                          type="button"
                          disabled={busyId === conn.id}
                          onClick={() => handleRespond(conn, "declined")}
                          className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                        >
                          Decline
                        </button>
                      </div>
                    ) : isOutgoingPending && conn ? (
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-amber-700">
                          Request Pending
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveConnection(conn.id)}
                          className="text-xs text-gray-500 hover:text-red-600"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : noteTargetId === member.id ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={relationshipNote}
                          onChange={(e) => setRelationshipNote(e.target.value)}
                          placeholder="Note (e.g., Cousin from Worlu)..."
                          className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs text-black"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === member.id}
                            onClick={() => handleSendRequest(member.id)}
                            className="flex-1 rounded-lg bg-blue-700 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                          >
                            {busyId === member.id ? "Sending..." : "Send"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNoteTargetId(null);
                              setRelationshipNote("");
                            }}
                            className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-gray-600"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setNoteTargetId(member.id)}
                        className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                      >
                        + Connect
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
