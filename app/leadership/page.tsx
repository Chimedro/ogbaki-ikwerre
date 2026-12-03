"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { checkIsReviewer } from "@/lib/auth/roles";
import {
  unwrapRelation,
  type Organization,
  type Person,
  type Position,
} from "@/types/database";

type PersonOption = Pick<Person, "id" | "full_name">;
type OrgOption = Pick<Organization, "id" | "name">;

const TRADITIONAL_TYPES = new Set([
  "traditional_ruler",
  "ojhor",
  "council_chief",
]);

export default function LeadershipPage() {
  const [positions, setPositions] = useState<Position[]>([]);
  const [people, setPeople] = useState<PersonOption[]>([]);
  const [organizations, setOrganizations] = useState<OrgOption[]>([]);
  const [isReviewer, setIsReviewer] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // Filters
  const [statusTab, setStatusTab] = useState<"current" | "historical">(
    "current",
  );
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | "traditional" | "administrative"
  >("all");

  // Form State
  const [title, setTitle] = useState("");
  const [positionType, setPositionType] = useState("executive");
  const [personId, setPersonId] = useState("");
  const [orgId, setOrgId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [description, setDescription] = useState("");

  const fetchLeadershipData = useCallback(async () => {
    const supabase = createClient();
    const [
      {
        data: { user },
      },
      { data: posData },
      { data: peopleData },
      { data: orgData },
    ] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from("positions")
        .select(
          "*, people(id, full_name), organizations(name, lineage_nodes(name))",
        )
        .order("created_at", { ascending: false }),
      supabase.from("people").select("id, full_name").order("full_name"),
      supabase.from("organizations").select("id, name").order("name"),
    ]);

    const reviewer = user ? await checkIsReviewer(supabase, user.id) : false;

    return {
      isReviewer: reviewer,
      positions: (posData as Position[] | null) ?? null,
      people: (peopleData as PersonOption[] | null) ?? null,
      organizations: (orgData as OrgOption[] | null) ?? null,
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchLeadershipData().then((data) => {
      if (cancelled) return;
      setIsReviewer(data.isReviewer);
      if (data.positions) setPositions(data.positions);
      if (data.people) setPeople(data.people);
      if (data.organizations) setOrganizations(data.organizations);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchLeadershipData]);

  const filteredPositions = useMemo(() => {
    return positions.filter((pos) => {
      const isCurrent = pos.is_active !== false;
      if (statusTab === "current" && !isCurrent) return false;
      if (statusTab === "historical" && isCurrent) return false;

      const cat =
        pos.authority_category ||
        (TRADITIONAL_TYPES.has(pos.position_type)
          ? "traditional"
          : "administrative");
      if (categoryFilter !== "all" && cat !== categoryFilter) return false;

      return true;
    });
  }, [positions, statusTab, categoryFilter]);

  const handleAssignPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setMessage("Error: You must be logged in to assign a title.");
      setLoading(false);
      return;
    }

    const authorityCategory = TRADITIONAL_TYPES.has(positionType)
      ? "traditional"
      : "administrative";

    const { error } = await supabase.from("positions").insert({
      title: title.trim(),
      position_type: positionType,
      authority_category: authorityCategory,
      person_id: personId,
      organization_id: orgId,
      start_date: startDate || null,
      description: description.trim() || null,
      is_active: true,
    });

    setLoading(false);
    if (error) {
      setMessage("Error: " + error.message);
    } else {
      setMessage("Title recorded in the leadership registry!");
      setTitle("");
      setPersonId("");
      setOrgId("");
      setStartDate("");
      setDescription("");
      setPositionType("executive");
      const data = await fetchLeadershipData();
      if (data.positions) setPositions(data.positions);
    }
  };

  const handleEndTerm = async (pos: Position) => {
    setLoading(true);
    setMessage("");
    const supabase = createClient();
    const today = new Date().toISOString().split("T")[0];

    const { error } = await supabase
      .from("positions")
      .update({
        is_active: false,
        end_date: today,
      })
      .eq("id", pos.id);

    setLoading(false);
    if (error) {
      setMessage("Error archiving term: " + error.message);
      return;
    }

    setMessage(`Moved "${pos.title}" record to Historical Leadership Archive.`);
    const data = await fetchLeadershipData();
    if (data.positions) setPositions(data.positions);
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            Leadership &amp; Traditional Authority
          </h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            Custodians of tradition (Kings, Ojhors, Chiefs) and elected
            community administrators across Iwhuruohna—preserving both current
            and historical officeholders.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          <div className="lg:col-span-1">
            <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm sticky top-24">
              <h2 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">
                Record Title / Office
              </h2>

              {message && (
                <div
                  className={`p-3 mb-4 rounded-md text-sm font-medium ${message.includes("Error") ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"}`}
                >
                  {message}
                </div>
              )}

              <form onSubmit={handleAssignPosition} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Official Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Ojhor of Worlu, Eze, Chairman"
                    className="w-full px-3 py-2 mt-1 border rounded-md text-black"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Position Type
                  </label>
                  <select
                    value={positionType}
                    onChange={(e) => setPositionType(e.target.value)}
                    className="w-full px-3 py-2 mt-1 border rounded-md text-black"
                    required
                  >
                    <optgroup label="Traditional Authority">
                      <option value="traditional_ruler">
                        Traditional Ruler (Eze / King)
                      </option>
                      <option value="ojhor">
                        Ojhor (Custodian of Tradition)
                      </option>
                      <option value="council_chief">Council Chief</option>
                    </optgroup>
                    <optgroup label="Community Administration">
                      <option value="executive">Chairman / Executive</option>
                      <option value="secretary">Secretary</option>
                      <option value="treasurer">Treasurer</option>
                      <option value="youth_leader">Youth Leader</option>
                      <option value="womens_leader">Women&apos;s Leader</option>
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Leader (Person)
                  </label>
                  <select
                    value={personId}
                    onChange={(e) => setPersonId(e.target.value)}
                    className="w-full px-3 py-2 mt-1 border rounded-md text-black"
                    required
                  >
                    <option value="" disabled>
                      Select a person...
                    </option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Governing Body
                  </label>
                  <select
                    value={orgId}
                    onChange={(e) => setOrgId(e.target.value)}
                    className="w-full px-3 py-2 mt-1 border rounded-md text-black"
                    required
                  >
                    <option value="" disabled>
                      Select an organization...
                    </option>
                    {organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Term Start Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 mt-1 border rounded-md text-black"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Notes / Responsibilities (Optional)
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2 bg-gray-900 text-white rounded-md hover:bg-gray-800 transition-colors disabled:opacity-50"
                >
                  {loading ? "Recording..." : "Record Position"}
                </button>
              </form>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-6">
            <div className="flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center border-b pb-4">
              <div className="inline-flex bg-gray-200 p-1 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setStatusTab("current")}
                  className={`px-3 py-1.5 rounded-md transition-colors ${
                    statusTab === "current"
                      ? "bg-white text-gray-900 shadow-sm"
                      : "text-gray-700"
                  }`}
                >
                  Current Officeholders
                </button>
                <button
                  type="button"
                  onClick={() => setStatusTab("historical")}
                  className={`px-3 py-1.5 rounded-md transition-colors ${
                    statusTab === "historical"
                      ? "bg-white text-gray-900 shadow-sm"
                      : "text-gray-700"
                  }`}
                >
                  Historical Archive
                </button>
              </div>

              <select
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(
                    e.target.value as "all" | "traditional" | "administrative",
                  )
                }
                className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-semibold text-black bg-white"
              >
                <option value="all">All Authorities</option>
                <option value="traditional">Traditional Authority</option>
                <option value="administrative">Community Administration</option>
              </select>
            </div>

            {filteredPositions.length === 0 ? (
              <div className="bg-white p-12 text-center rounded-xl border border-gray-200">
                <p className="text-gray-500">
                  No {statusTab} leadership records found for this filter.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {filteredPositions.map((pos) => {
                  const leader = unwrapRelation(pos.people);
                  const org = unwrapRelation(pos.organizations);
                  const node = unwrapRelation(org?.lineage_nodes);
                  const isTraditional =
                    pos.authority_category === "traditional" ||
                    TRADITIONAL_TYPES.has(pos.position_type);

                  return (
                    <div
                      key={pos.id}
                      className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm flex items-start gap-4 hover:shadow-md transition-shadow"
                    >
                      <div
                        className={`w-12 h-12 rounded-full flex-shrink-0 flex items-center justify-center font-bold text-xl border-2 ${
                          isTraditional
                            ? "bg-amber-900 text-amber-100 border-amber-300"
                            : "bg-blue-900 text-blue-100 border-blue-200"
                        }`}
                      >
                        {leader?.full_name?.charAt(0) || "L"}
                      </div>

                      <div className="flex-1 min-w-0">
                        <h3 className="text-lg font-bold text-gray-900 leading-tight mb-1">
                          {leader?.full_name}
                        </h3>
                        <p className="text-blue-700 font-medium text-sm mb-1">
                          {pos.title}
                        </p>

                        <div className="flex flex-wrap gap-1.5 mb-2">
                          <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-[10px] font-bold uppercase tracking-wider">
                            {pos.position_type.replace(/_/g, " ")}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                              isTraditional
                                ? "bg-amber-50 text-amber-800"
                                : "bg-blue-50 text-blue-800"
                            }`}
                          >
                            {isTraditional ? "Traditional" : "Administrative"}
                          </span>
                        </div>

                        <div className="text-xs text-gray-500 space-y-1">
                          <p className="uppercase tracking-wide font-semibold text-gray-600">
                            {org?.name}
                          </p>
                          {node?.name && <p>📍 {node.name}</p>}
                          {(pos.start_date || pos.end_date) && (
                            <p className="text-gray-400">
                              Term:{" "}
                              {pos.start_date
                                ? new Date(pos.start_date).getFullYear()
                                : "—"}{" "}
                              –{" "}
                              {pos.end_date
                                ? new Date(pos.end_date).getFullYear()
                                : "Present"}
                            </p>
                          )}
                        </div>

                        {pos.description && (
                          <p className="text-xs text-gray-600 mt-2 line-clamp-2">
                            {pos.description}
                          </p>
                        )}

                        <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                          {leader?.id && (
                            <Link
                              href={`/people/${leader.id}`}
                              className="text-xs font-medium text-blue-600 hover:underline"
                            >
                              View Biography &rarr;
                            </Link>
                          )}
                          {isReviewer && pos.is_active !== false && (
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => handleEndTerm(pos)}
                              className="text-[11px] font-semibold text-gray-600 hover:text-red-700"
                            >
                              End Term
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
