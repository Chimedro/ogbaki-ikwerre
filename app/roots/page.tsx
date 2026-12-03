"use client";

import { useState, useEffect, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import type { LineageNode, Person } from "@/types/database";

type PersonMatch = Pick<Person, "id" | "full_name" | "biography">;

export default function FindMyRootsPage() {
  const [nodes, setNodes] = useState<LineageNode[]>([]);
  const [existingPeople, setExistingPeople] = useState<PersonMatch[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [initializing, setInitializing] = useState(true);

  // Lineage selection state (supports both guided drill-down & quick search)
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [nodeFilter, setNodeFilter] = useState("");

  // Family connection state
  const [fatherName, setFatherName] = useState("");
  const [selectedExistingFatherId, setSelectedExistingFatherId] = useState<
    string | null
  >(null);
  const [fatherStatus, setFatherStatus] = useState<
    "living" | "deceased" | "unavailable"
  >("living");
  const [grandfatherName, setGrandfatherName] = useState("");
  const [confirmingPerson, setConfirmingPerson] = useState("");
  const [claimNotes, setClaimNotes] = useState("");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadInitialData() {
      const supabase = createClient();
      const [
        {
          data: { user },
        },
        { data: nodeData },
        { data: peopleData },
      ] = await Promise.all([
        supabase.auth.getUser(),
        supabase
          .from("lineage_nodes")
          .select("*")
          .order("name", { ascending: true }),
        supabase
          .from("people")
          .select("id, full_name, biography")
          .order("full_name", { ascending: true }),
      ]);

      if (cancelled) return;
      setIsAuthenticated(Boolean(user));
      if (nodeData) setNodes(nodeData as LineageNode[]);
      if (peopleData) setExistingPeople(peopleData as PersonMatch[]);
      setInitializing(false);
    }
    loadInitialData();
    return () => {
      cancelled = true;
    };
  }, []);

  const nodeMap = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes],
  );

  // Build selected path upward from selectedNodeId
  const selectedPath = useMemo(() => {
    if (!selectedNodeId) return [];
    const path: LineageNode[] = [];
    const visited = new Set<string>();
    let current = nodeMap.get(selectedNodeId);
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      path.unshift(current);
      current = current.parent_id ? nodeMap.get(current.parent_id) : undefined;
    }
    return path;
  }, [selectedNodeId, nodeMap]);

  // Children of current selected node (or root nodes if nothing selected)
  const nextBranchOptions = useMemo(() => {
    if (!selectedNodeId) {
      return nodes.filter((n) => n.parent_id === null);
    }
    return nodes.filter((n) => n.parent_id === selectedNodeId);
  }, [nodes, selectedNodeId]);

  const filteredNodes = useMemo(() => {
    const q = nodeFilter.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.node_type.toLowerCase().includes(q),
    );
  }, [nodes, nodeFilter]);

  // Live duplicate check for father's name
  const matchingFathers = useMemo(() => {
    const q = fatherName.trim().toLowerCase();
    if (q.length < 2) return [];
    return existingPeople
      .filter((p) => p.full_name.toLowerCase().includes(q))
      .slice(0, 5);
  }, [fatherName, existingPeople]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("Processing your cultural record...");

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("You must be logged in.");

      const { data: profile } = await supabase
        .from("profiles")
        .select("id, display_name")
        .eq("id", user.id)
        .maybeSingle();

      // 1. Ensure the User has a 'people' record representing them
      let { data: myPerson } = await supabase
        .from("people")
        .select("id")
        .eq("profile_id", user.id)
        .maybeSingle();

      if (!myPerson) {
        const { data: newPerson, error: personError } = await supabase
          .from("people")
          .insert({
            full_name:
              profile?.display_name ||
              user.email?.split("@")[0] ||
              "Community Member",
            profile_id: user.id,
            created_by: user.id,
          })
          .select("id")
          .single();

        if (personError) throw personError;
        myPerson = newPerson;
      }

      // 2. Use existing matched person or create new 'people' record for Father
      let fatherId = selectedExistingFatherId;
      if (!fatherId) {
        const bioParts: string[] = [];
        if (grandfatherName.trim()) {
          bioParts.push(`Son of ${grandfatherName.trim()}.`);
        }
        if (claimNotes.trim()) {
          bioParts.push(claimNotes.trim());
        }

        const { data: fatherPerson, error: fatherError } = await supabase
          .from("people")
          .insert({
            full_name: fatherName.trim(),
            biography: bioParts.length > 0 ? bioParts.join(" ") : null,
            created_by: user.id,
          })
          .select("id")
          .single();

        if (fatherError) throw fatherError;
        fatherId = fatherPerson.id;
      }

      // 3. Create relationship (You -> father -> Father) if not already linked
      const { data: existingRel } = await supabase
        .from("person_relationships")
        .select("id")
        .eq("person_id", myPerson.id)
        .eq("related_person_id", fatherId)
        .eq("relationship_type", "father")
        .maybeSingle();

      if (!existingRel) {
        const { error: relError } = await supabase
          .from("person_relationships")
          .insert({
            person_id: myPerson.id,
            related_person_id: fatherId,
            relationship_type: "father",
            created_by: user.id,
          });
        if (relError) throw relError;
      }

      // 4. Optional Grandfather link (Father -> father -> Grandfather)
      if (grandfatherName.trim()) {
        const { data: grandPerson, error: grandError } = await supabase
          .from("people")
          .insert({
            full_name: grandfatherName.trim(),
            created_by: user.id,
          })
          .select("id")
          .single();

        if (!grandError && grandPerson) {
          await supabase.from("person_relationships").insert({
            person_id: fatherId,
            related_person_id: grandPerson.id,
            relationship_type: "father",
            created_by: user.id,
          });
        }
      }

      // 5. Submit the Lineage Claim for the Father
      const { data: createdClaim, error: claimError } = await supabase
        .from("lineage_claims")
        .insert({
          person_id: fatherId,
          lineage_node_id: selectedNodeId,
          submitted_by: user.id,
          status: "pending",
        })
        .select("id")
        .single();

      if (claimError) throw claimError;

      // Best-effort optional metadata update if reason/evidence columns exist
      if (
        createdClaim &&
        (claimNotes.trim() || confirmingPerson.trim() || fatherStatus !== "living")
      ) {
        await supabase
          .from("lineage_claims")
          .update({
            reason: claimNotes.trim() || null,
            evidence: {
              father_status: fatherStatus,
              grandfather_name: grandfatherName.trim() || null,
              confirming_person: confirmingPerson.trim() || null,
              notes: claimNotes.trim() || null,
            },
          })
          .eq("id", createdClaim.id);
      }

      setMessage(
        "Success! Your lineage claim has been submitted for verification.",
      );
      setFatherName("");
      setSelectedExistingFatherId(null);
      setGrandfatherName("");
      setConfirmingPerson("");
      setClaimNotes("");
      setSelectedNodeId("");
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : "An unexpected error occurred.";
      setMessage("Error: " + errorMessage);
    } finally {
      setLoading(false);
    }
  };

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 text-gray-600">
        Loading Find My Roots...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center py-12 px-4 bg-gray-50">
      <div className="w-full max-w-2xl p-6 md:p-10 bg-white rounded-2xl shadow-sm border border-gray-200">
        <div className="flex justify-between items-center mb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
              Guided Lineage Discovery
            </p>
            <h1 className="text-3xl font-bold text-gray-900 mt-1">
              Find My Roots
            </h1>
          </div>
          <Link
            href="/roots/my-lineage"
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            My Lineage &rarr;
          </Link>
        </div>

        <p className="text-gray-600 text-sm mb-8">
          You don&apos;t have to know every branch yet. Select the deepest
          community, lineage, or kitchen you know, then tell us about your
          father or grandfather.
        </p>

        {!isAuthenticated ? (
          <div className="p-6 bg-blue-50 border border-blue-100 rounded-xl text-center space-y-3">
            <h2 className="text-lg font-bold text-blue-900">
              Sign In to Claim Your Roots
            </h2>
            <p className="text-sm text-blue-800">
              Create your Ogbaki identity or log in so your lineage claim can be
              linked to your profile and verified by your community.
            </p>
            <Link
              href="/auth"
              className="inline-block px-6 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700"
            >
              Enter Homeland &rarr;
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-8">
            {/* Step 1: Guided Knowledge Map Drill-Down */}
            <div className="space-y-4 p-5 bg-gray-50 rounded-xl border border-gray-200">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wider text-gray-800">
                  Step 1 — What community or branch do you know?
                </h2>
                {selectedNodeId && (
                  <button
                    type="button"
                    onClick={() => setSelectedNodeId("")}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Reset Selection
                  </button>
                )}
              </div>

              {/* Guided Breadcrumb & Next Children */}
              {selectedPath.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {selectedPath.map((step, idx) => (
                    <div key={step.id} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedNodeId(step.id)}
                        className={`px-2.5 py-1 rounded-md font-semibold ${
                          step.id === selectedNodeId
                            ? "bg-blue-600 text-white"
                            : "bg-white border border-gray-200 text-gray-700 hover:border-blue-400"
                        }`}
                      >
                        {step.name}
                      </button>
                      {idx < selectedPath.length - 1 && (
                        <span className="text-gray-400">&rarr;</span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {nextBranchOptions.length > 0 && (
                <div>
                  <p className="text-xs text-gray-500 mb-2">
                    {selectedNodeId
                      ? "Go deeper if you know the sub-branch (optional):"
                      : "Start from the root or search directly below:"}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {nextBranchOptions.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => setSelectedNodeId(child.id)}
                        className="px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-medium text-gray-800 hover:border-blue-500 hover:text-blue-700 transition-colors"
                      >
                        {child.name}{" "}
                        <span className="text-gray-400">
                          ({child.node_type.replace(/_/g, " ")})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Direct Search + Select Fallback */}
              <div className="pt-3 border-t border-gray-200 space-y-2">
                <input
                  type="text"
                  value={nodeFilter}
                  onChange={(e) => setNodeFilter(e.target.value)}
                  placeholder="Or search directly (e.g., Eliozu, Worlu, Rumu Adiele)..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm text-black bg-white"
                />
                <select
                  value={selectedNodeId}
                  onChange={(e) => setSelectedNodeId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm text-black bg-white"
                  required
                >
                  <option value="" disabled>
                    Select the deepest branch you know...
                  </option>
                  {filteredNodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.name} ({node.node_type.replace(/_/g, " ")})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Step 2: Father & Family Information */}
            <div className="space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-gray-800">
                Step 2 — Family Connection
              </h2>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Father&apos;s Full Name
                </label>
                <input
                  type="text"
                  value={fatherName}
                  onChange={(e) => {
                    setFatherName(e.target.value);
                    setSelectedExistingFatherId(null);
                  }}
                  placeholder="e.g., Adim Worlu"
                  className="w-full px-4 py-2 mt-1 border rounded-md focus:ring-blue-500 focus:border-blue-500 text-black"
                  required
                />

                {/* Duplicate Prevention Matches */}
                {matchingFathers.length > 0 && !selectedExistingFatherId && (
                  <div className="mt-2 p-3 bg-blue-50 border border-blue-100 rounded-lg space-y-2">
                    <p className="text-xs font-semibold text-blue-900">
                      Matching people already in Ogbaki (select to avoid
                      duplicates):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {matchingFathers.map((person) => (
                        <button
                          key={person.id}
                          type="button"
                          onClick={() => {
                            setFatherName(person.full_name);
                            setSelectedExistingFatherId(person.id);
                          }}
                          className="px-3 py-1 bg-white border border-blue-200 rounded-md text-xs font-medium text-blue-800 hover:bg-blue-100"
                        >
                          Use: {person.full_name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {selectedExistingFatherId && (
                  <p className="text-xs text-green-700 mt-1 font-medium">
                    ✓ Linked to existing person record ({fatherName}).{" "}
                    <button
                      type="button"
                      onClick={() => setSelectedExistingFatherId(null)}
                      className="underline text-gray-600 ml-1"
                    >
                      Create new instead
                    </button>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Is your father available to confirm?
                </label>
                <select
                  value={fatherStatus}
                  onChange={(e) =>
                    setFatherStatus(
                      e.target.value as "living" | "deceased" | "unavailable",
                    )
                  }
                  className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black"
                >
                  <option value="living">Living &amp; available</option>
                  <option value="deceased">Deceased (No longer with us)</option>
                  <option value="unavailable">
                    Living far away / Not yet on Ogbaki
                  </option>
                </select>
                {fatherStatus !== "living" && (
                  <p className="text-xs text-gray-600 mt-1.5 bg-yellow-50 border border-yellow-100 p-2.5 rounded-md">
                    That&apos;s completely okay. Anyone from your lineage or
                    clan who knew your father or grandfather can confirm your
                    roots.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Grandfather&apos;s Full Name (Optional)
                </label>
                <input
                  type="text"
                  value={grandfatherName}
                  onChange={(e) => setGrandfatherName(e.target.value)}
                  placeholder="Helps elders verify your branch if known"
                  className="w-full px-4 py-2 mt-1 border rounded-md text-black"
                />
              </div>

              {fatherStatus !== "living" && (
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Relative or Elder Who Knew Your Father / Grandfather
                    (Optional)
                  </label>
                  <input
                    type="text"
                    value={confirmingPerson}
                    onChange={(e) => setConfirmingPerson(e.target.value)}
                    placeholder="e.g., Uncle, Elder, or Family Head name"
                    className="w-full px-4 py-2 mt-1 border rounded-md text-black"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Additional Lineage Notes (Optional)
                </label>
                <textarea
                  value={claimNotes}
                  onChange={(e) => setClaimNotes(e.target.value)}
                  rows={2}
                  placeholder="Share any known family details, compounds, or context..."
                  className="w-full px-4 py-2 mt-1 border rounded-md text-black text-sm"
                />
              </div>
            </div>

            {message && (
              <p
                className={`text-sm text-center font-medium p-3 rounded-lg ${
                  message.includes("Error")
                    ? "bg-red-50 text-red-700"
                    : "bg-green-50 text-green-700"
                }`}
              >
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || !fatherName.trim() || !selectedNodeId}
              className="w-full px-4 py-3 text-white font-semibold bg-gray-900 rounded-lg hover:bg-gray-800 disabled:opacity-50 transition-colors"
            >
              {loading ? "Submitting..." : "Submit Lineage Claim"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
