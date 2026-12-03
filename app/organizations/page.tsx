"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  unwrapRelation,
  type Organization,
  type OrganizationMembership,
} from "@/types/database";

const ACTIVITY_BADGE: Record<string, string> = {
  active: "bg-green-100 text-green-800",
  reviving: "bg-blue-100 text-blue-800",
  occasional: "bg-yellow-100 text-yellow-800",
  irregular: "bg-orange-100 text-orange-800",
  inactive: "bg-gray-100 text-gray-600",
};

export default function OrganizationsPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [memberships, setMemberships] = useState<OrganizationMembership[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const fetchOrgData = useCallback(async () => {
    const supabase = createClient();
    const [
      {
        data: { user },
      },
      { data: orgData },
      { data: memData },
    ] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from("organizations")
        .select("*, lineage_nodes(name, slug)")
        .order("name", { ascending: true }),
      supabase.from("organization_memberships").select("*"),
    ]);

    return {
      userId: user?.id ?? null,
      organizations: (orgData as Organization[] | null) ?? [],
      memberships: (memData as OrganizationMembership[] | null) ?? [],
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchOrgData().then((res) => {
      if (cancelled) return;
      setUserId(res.userId);
      setOrganizations(res.organizations);
      setMemberships(res.memberships);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchOrgData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return organizations.filter((org) => {
      const activity = org.activity_status || "active";
      if (statusFilter && activity !== statusFilter) return false;
      if (!q) return true;
      const node = unwrapRelation(org.lineage_nodes);
      return (
        org.name.toLowerCase().includes(q) ||
        (org.description || "").toLowerCase().includes(q) ||
        (node?.name || "").toLowerCase().includes(q)
      );
    });
  }, [organizations, search, statusFilter]);

  const handleToggleMembership = async (orgId: string, isMember: boolean) => {
    if (!userId) {
      setMessage("Please log in to join a community organization.");
      return;
    }

    setBusyId(orgId);
    setMessage("");
    const supabase = createClient();

    if (isMember) {
      const { error } = await supabase
        .from("organization_memberships")
        .delete()
        .eq("organization_id", orgId)
        .eq("profile_id", userId);
      if (error) setMessage("Error: " + error.message);
    } else {
      const { data: myPerson } = await supabase
        .from("people")
        .select("id")
        .eq("profile_id", userId)
        .maybeSingle();

      const { error } = await supabase.from("organization_memberships").insert({
        organization_id: orgId,
        profile_id: userId,
        person_id: myPerson?.id ?? null,
        role: "member",
        status: "active",
      });
      if (error) setMessage("Error: " + error.message);
    }

    setBusyId(null);
    const refreshed = await fetchOrgData();
    setMemberships(refreshed.memberships);
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-6">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold text-gray-900">
              Community Organizations
            </h1>
            <p className="text-gray-600 mt-2 max-w-2xl">
              Family meetings, kitchen gatherings, councils, youth groups, and
              development unions across Iwhuruohna.
            </p>
          </div>
          <div className="flex gap-3">
            <Link
              href="/meetings"
              className="px-4 py-2 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-gray-800"
            >
              View Meetings Hall
            </Link>
            <Link
              href="/admin/governance"
              className="px-4 py-2 border border-gray-300 bg-white text-gray-800 text-sm font-semibold rounded-lg hover:bg-gray-50"
            >
              Manage Bodies
            </Link>
          </div>
        </div>

        {message && (
          <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm font-medium">
            {message}
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-4 bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search organizations or communities..."
            className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm text-black"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white"
          >
            <option value="">All Activity States</option>
            <option value="active">Active</option>
            <option value="reviving">Reviving</option>
            <option value="occasional">Occasional</option>
            <option value="irregular">Irregular</option>
            <option value="inactive">Currently Inactive</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white p-12 rounded-xl border border-gray-200 text-center text-gray-500">
            No community organizations match your search.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((org) => {
              const node = unwrapRelation(org.lineage_nodes);
              const activity = org.activity_status || "active";
              const orgMembers = memberships.filter(
                (m) => m.organization_id === org.id,
              );
              const isMember = Boolean(
                userId && orgMembers.some((m) => m.profile_id === userId),
              );

              return (
                <div
                  key={org.id}
                  className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded">
                        {org.org_type.replace(/_/g, " ")}
                      </span>
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                          ACTIVITY_BADGE[activity] || ACTIVITY_BADGE.active
                        }`}
                      >
                        {activity}
                      </span>
                    </div>

                    <h2 className="text-xl font-bold text-gray-900">
                      {org.name}
                    </h2>

                    {node?.name && node?.slug && (
                      <Link
                        href={`/explore/${node.slug}`}
                        className="text-xs font-medium text-blue-600 hover:underline inline-block"
                      >
                        📍 {node.name}
                      </Link>
                    )}

                    {org.description && (
                      <p className="text-sm text-gray-600 line-clamp-3">
                        {org.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-2">
                    <span className="text-xs text-gray-500 font-medium">
                      {orgMembers.length}{" "}
                      {orgMembers.length === 1 ? "member" : "members"}
                    </span>
                    <div className="flex items-center gap-2">
                      {isMember && (
                        <Link
                          href={`/messages?group=${org.id}`}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                        >
                          💬 Chat
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={busyId === org.id}
                        onClick={() => handleToggleMembership(org.id, isMember)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                          isMember
                            ? "bg-green-50 text-green-800 border border-green-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200"
                            : "bg-gray-900 text-white hover:bg-gray-800"
                        }`}
                      >
                        {isMember ? "Member ✓" : "Join Body"}
                      </button>
                    </div>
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
