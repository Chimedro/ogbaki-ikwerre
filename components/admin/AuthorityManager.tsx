"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { unwrapRelation, type LineageNode, type Profile } from "@/types/database";

interface AuthorityRoleRow {
  id: string;
  name: string;
  description: string | null;
}

interface AuthorityAssignmentRow {
  id: string;
  profile_id: string | null;
  role_id: string;
  lineage_node_id: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  profiles?:
    | { display_name: string | null; username: string | null }
    | { display_name: string | null; username: string | null }[]
    | null;
  authority_roles?:
    | { name: string; description: string | null }
    | { name: string; description: string | null }[]
    | null;
  lineage_nodes?:
    | { name: string; node_type: string }
    | { name: string; node_type: string }[]
    | null;
}

interface AuthorityManagerProps {
  nodes: LineageNode[];
}

export default function AuthorityManager({ nodes }: AuthorityManagerProps) {
  const supabase = useMemo(() => createClient(), []);
  const [roles, setRoles] = useState<AuthorityRoleRow[]>([]);
  const [members, setMembers] = useState<
    Pick<Profile, "id" | "display_name" | "username" | "role">[]
  >([]);
  const [assignments, setAssignments] = useState<AuthorityAssignmentRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedProfileId, setSelectedProfileId] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchAuthorityData = useCallback(async () => {
    const [{ data: roleData }, { data: profData }, { data: assignData }] =
      await Promise.all([
        supabase.from("authority_roles").select("*").order("name"),
        supabase
          .from("profiles")
          .select("id, display_name, username, role")
          .order("display_name"),
        supabase
          .from("authority_assignments")
          .select(
            "*, profiles(display_name, username), authority_roles(name, description), lineage_nodes(name, node_type)"
          )
          .order("created_at", { ascending: false }),
      ]);

    return {
      roles: (roleData as AuthorityRoleRow[] | null) ?? [],
      members:
        (profData as
          | Pick<Profile, "id" | "display_name" | "username" | "role">[]
          | null) ?? [],
      assignments: (assignData as AuthorityAssignmentRow[] | null) ?? [],
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchAuthorityData().then((res) => {
      if (cancelled) return;
      setRoles(res.roles);
      setMembers(res.members);
      setAssignments(res.assignments);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchAuthorityData]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfileId || !selectedRoleId || !selectedNodeId) return;
    setSubmitting(true);
    setFeedback(null);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const { error } = await supabase.from("authority_assignments").insert({
      profile_id: selectedProfileId,
      role_id: selectedRoleId,
      lineage_node_id: selectedNodeId,
      status: "active",
      start_date: new Date().toISOString().split("T")[0],
    });

    if (error) {
      setFeedback(`Error assigning authority: ${error.message}`);
      setSubmitting(false);
      return;
    }

    const roleObj = roles.find((r) => r.id === selectedRoleId);
    const nodeObj = nodes.find((n) => n.id === selectedNodeId);
    const memberObj = members.find((m) => m.id === selectedProfileId);

    if (user) {
      await supabase.from("notifications").insert({
        recipient_id: selectedProfileId,
        actor_id: user.id,
        type: "authority_assigned",
        title: `Appointed as ${roleObj?.name || "Steward"}`,
        body: `You have been granted stewardship authority for ${
          nodeObj?.name || "your community"
        }.`,
        link_url: "/admin",
      });
    }

    setSelectedProfileId("");
    setSelectedRoleId("");
    setSelectedNodeId("");
    setSubmitting(false);
    setFeedback(
      `Assigned ${memberObj?.display_name || "member"} as ${
        roleObj?.name || "Steward"
      } for ${nodeObj?.name || "selected branch"}.`
    );

    const refreshed = await fetchAuthorityData();
    setAssignments(refreshed.assignments);
  };

  const handleToggleStatus = async (assignment: AuthorityAssignmentRow) => {
    setBusyId(assignment.id);
    setFeedback(null);
    const isActive = assignment.status === "active";
    const { error } = await supabase
      .from("authority_assignments")
      .update({
        status: isActive ? "inactive" : "active",
        end_date: isActive ? new Date().toISOString().split("T")[0] : null,
      })
      .eq("id", assignment.id);

    setBusyId(null);
    if (error) {
      setFeedback(`Error updating assignment: ${error.message}`);
    } else {
      const refreshed = await fetchAuthorityData();
      setAssignments(refreshed.assignments);
    }
  };

  const activeAssignments = assignments.filter((a) => a.status === "active");
  const pastAssignments = assignments.filter((a) => a.status !== "active");

  return (
    <div className="space-y-8">
      <form
        onSubmit={handleAssign}
        className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4"
      >
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            Appoint Elder, Family Head, or Curator
          </h2>
          <p className="text-sm text-gray-600 mt-1">
            Delegate lineage claim review, museum curation, and governance tools
            for specific branches without editing database tables manually.
          </p>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-lg text-sm font-medium ${
              feedback.includes("Error")
                ? "bg-red-50 text-red-800"
                : "bg-green-50 text-green-800"
            }`}
          >
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase text-gray-600 mb-1">
              Member *
            </label>
            <select
              value={selectedProfileId}
              onChange={(e) => setSelectedProfileId(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
            >
              <option value="">Select registered member...</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name || m.username || m.id.slice(0, 8)}
                  {m.username ? ` (@${m.username})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-gray-600 mb-1">
              Authority Role *
            </label>
            <select
              value={selectedRoleId}
              onChange={(e) => setSelectedRoleId(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
            >
              <option value="">Select authority role...</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-gray-600 mb-1">
              Scoped Community / Lineage *
            </label>
            <select
              value={selectedNodeId}
              onChange={(e) => setSelectedNodeId(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
            >
              <option value="">Select branch...</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.node_type.replace(/_/g, " ")})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-gray-900 px-5 py-2 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {submitting ? "Appointing..." : "Grant Authority"}
          </button>
        </div>
      </form>

      {/* Active Stewards */}
      <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
        <h3 className="text-lg font-bold text-gray-900 border-b pb-2">
          Active Delegated Stewards ({activeAssignments.length})
        </h3>
        {loading ? (
          <p className="text-sm text-gray-500">Loading appointments...</p>
        ) : activeAssignments.length === 0 ? (
          <p className="text-sm text-gray-500 italic">
            No scoped authority assignments yet.
          </p>
        ) : (
          <div className="divide-y divide-gray-100">
            {activeAssignments.map((a) => {
              const prof = unwrapRelation(a.profiles);
              const role = unwrapRelation(a.authority_roles);
              const node = unwrapRelation(a.lineage_nodes);
              return (
                <div
                  key={a.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-gray-900">
                        {prof?.display_name || prof?.username || "Member"}
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                        {role?.name || "Steward"}
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 font-medium">
                        {node?.name || "Community"}
                      </span>
                    </div>
                    {a.start_date && (
                      <p className="text-xs text-gray-400 mt-1">
                        Appointed: {a.start_date}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busyId === a.id}
                    onClick={() => handleToggleStatus(a)}
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 self-start sm:self-center"
                  >
                    Revoke Role
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {pastAssignments.length > 0 && (
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500 border-b pb-2">
            Past / Revoked Appointments ({pastAssignments.length})
          </h3>
          <div className="divide-y divide-gray-100 text-sm">
            {pastAssignments.map((a) => {
              const prof = unwrapRelation(a.profiles);
              const role = unwrapRelation(a.authority_roles);
              const node = unwrapRelation(a.lineage_nodes);
              return (
                <div
                  key={a.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-gray-600"
                >
                  <span>
                    <strong>
                      {prof?.display_name || prof?.username || "Member"}
                    </strong>{" "}
                    — {role?.name} ({node?.name})
                    {a.end_date ? ` • Ended ${a.end_date}` : ""}
                  </span>
                  <button
                    type="button"
                    disabled={busyId === a.id}
                    onClick={() => handleToggleStatus(a)}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Reactivate
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
