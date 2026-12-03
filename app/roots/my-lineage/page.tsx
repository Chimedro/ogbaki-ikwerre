"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import FamilyTreeCanvas from "@/components/lineage/FamilyTreeCanvas";
import {
  unwrapRelation,
  type LineageClaim,
  type LineageNode,
  type Person,
  type PersonRelationship,
  type Relation,
} from "@/types/database";

interface VerifiedPath {
  personId: string;
  personName: string;
  familyChain: Pick<Person, "id" | "full_name">[];
  nodes: LineageNode[];
  siblingBranches: LineageNode[];
}

interface VerifiedMembershipRow {
  id: string;
  person_id: string;
  lineage_node_id: string;
  people: Relation<{ id: string; full_name: string; created_by: string | null }>;
}

export default function MyLineagePage() {
  const [claims, setClaims] = useState<LineageClaim[]>([]);
  const [verifiedPaths, setVerifiedPaths] = useState<VerifiedPath[]>([]);
  const [primaryPersonId, setPrimaryPersonId] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        if (!cancelled) {
          setIsAuthenticated(false);
          setLoading(false);
        }
        return;
      }

      const [
        { data: claimsData },
        { data: allNodes },
        { data: memberships },
        { data: userRels },
        { data: myPerson },
      ] = await Promise.all([
        supabase
          .from("lineage_claims")
          .select(
            "id, person_id, lineage_node_id, submitted_by, status, created_at, people(full_name), lineage_nodes(name, node_type)",
          )
          .eq("submitted_by", user.id)
          .order("created_at", { ascending: false }),
        supabase.from("lineage_nodes").select("*"),
        supabase
          .from("person_lineage_memberships")
          .select(
            `
            id,
            person_id,
            lineage_node_id,
            people!inner ( id, full_name, created_by )
          `,
          )
          .eq("status", "verified")
          .eq("people.created_by", user.id),
        supabase
          .from("person_relationships")
          .select(
            `
            id,
            person_id,
            related_person_id,
            relationship_type,
            person:people!person_relationships_person_id_fkey ( id, full_name ),
            relative:people!person_relationships_related_person_id_fkey ( id, full_name )
          `,
          )
          .eq("created_by", user.id),
        supabase
          .from("people")
          .select("id, full_name")
          .eq("profile_id", user.id)
          .maybeSingle(),
      ]);

      if (cancelled) return;

      if (claimsData) setClaims(claimsData as LineageClaim[]);

      // Calculate upward cultural path + family connections + outward sibling branches
      if (memberships && allNodes) {
        const typedNodes = allNodes as LineageNode[];
        const typedMemberships = memberships as VerifiedMembershipRow[];
        const typedRels = (userRels || []) as PersonRelationship[];

        const paths: VerifiedPath[] = typedMemberships.map((membership) => {
          const person = unwrapRelation(membership.people);
          const currentPath: LineageNode[] = [];
          const visited = new Set<string>();
          let currentNode = typedNodes.find(
            (n) => n.id === membership.lineage_node_id,
          );

          while (currentNode && !visited.has(currentNode.id)) {
            visited.add(currentNode.id);
            currentPath.unshift(currentNode);
            currentNode = typedNodes.find(
              (n) => n.id === currentNode?.parent_id,
            );
          }

          // Outward sibling branches at the verified node's level (e.g. the 5 Kitchens)
          const directNode = currentPath[currentPath.length - 1];
          const siblingBranches = directNode?.parent_id
            ? typedNodes.filter(
                (n) =>
                  n.parent_id === directNode.parent_id &&
                  n.id !== directNode.id,
              )
            : [];

          // Trace downward/personal family chain ending at this verified person
          const familyChain: Pick<Person, "id" | "full_name">[] = [];
          if (myPerson && person) {
            const linksToPerson = typedRels.filter(
              (r) =>
                r.related_person_id === person.id &&
                r.relationship_type === "father",
            );
            if (linksToPerson.length > 0) {
              const child = unwrapRelation(linksToPerson[0].person);
              if (child) {
                familyChain.push(child);
              }
            }
          }

          return {
            personId: person?.id || membership.person_id,
            personName: person?.full_name || "Family Member",
            familyChain,
            nodes: currentPath,
            siblingBranches,
          };
        });
        setVerifiedPaths(paths);
        setPrimaryPersonId(myPerson?.id ?? paths[0]?.personId ?? null);
      } else if (myPerson?.id) {
        setPrimaryPersonId(myPerson.id);
      }

      setLoading(false);
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 text-gray-900">
        Loading your roots...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-xl shadow-sm border border-gray-200 text-center space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">My Lineage Road</h1>
          <p className="text-gray-600 text-sm">
            Sign in to view your verified cultural roots and submitted lineage
            claims.
          </p>
          <Link
            href="/auth"
            className="inline-block px-6 py-2.5 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            Log In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center py-12 px-4 bg-gray-50">
      <div className="w-full max-w-3xl p-8 bg-white rounded-xl shadow-md border border-gray-100">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8 border-b pb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              My Lineage Road
            </h1>
            <p className="text-gray-600 mt-2">
              Your personal and ancestral path connecting you to Iwhuruohna.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/roots"
              className="px-4 py-2 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800"
            >
              Submit Claim
            </Link>
            <Link
              href="/explore"
              className="text-sm font-medium text-blue-600 hover:text-blue-800"
            >
              Knowledge Map
            </Link>
          </div>
        </div>

        {/* VERIFIED PATHS SECTION */}
        <div className="mb-12">
          <h2 className="text-xl font-semibold text-gray-900 mb-6 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-green-500"></span>
            Verified Cultural Roots
          </h2>

          {verifiedPaths.length === 0 ? (
            <div className="p-6 bg-gray-50 rounded-xl border border-gray-200 text-sm text-gray-600">
              No verified lineage connections yet.{" "}
              <Link href="/roots" className="text-blue-600 font-semibold hover:underline">
                Trace your roots &rarr;
              </Link>
            </div>
          ) : (
            <div className="space-y-8">
              {verifiedPaths.map((path, index) => (
                <div
                  key={`${path.personId}-${index}`}
                  className="p-6 bg-gray-50 border border-gray-200 rounded-xl space-y-6"
                >
                  <div className="flex items-center justify-between border-b pb-2">
                    <h3 className="text-lg font-bold text-gray-900">
                      Lineage for:{" "}
                      <Link
                        href={`/people/${path.personId}`}
                        className="text-blue-700 hover:underline"
                      >
                        {path.personName}
                      </Link>
                    </h3>
                    <span className="text-xs px-2.5 py-0.5 bg-green-100 text-green-800 font-semibold rounded-full">
                      Verified
                    </span>
                  </div>

                  {/* Upward Cultural Road */}
                  <div className="flex flex-col gap-2">
                    {path.nodes.map((node, i) => (
                      <div key={node.id} className="flex items-center gap-4">
                        <div className="flex flex-col items-center">
                          <div
                            className={`w-4 h-4 rounded-full ${
                              i === path.nodes.length - 1
                                ? "bg-blue-600 ring-4 ring-blue-100"
                                : "bg-gray-400"
                            }`}
                          ></div>
                          {(i !== path.nodes.length - 1 ||
                            path.familyChain.length > 0 ||
                            path.personName) && (
                            <div className="w-0.5 h-8 bg-gray-300 my-1"></div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 pb-6">
                          <Link
                            href={`/explore/${node.slug}`}
                            className={`text-lg hover:underline ${
                              i === path.nodes.length - 1
                                ? "font-bold text-blue-900"
                                : "font-medium text-gray-700"
                            }`}
                          >
                            {node.name}
                          </Link>
                          <span className="text-xs px-2 py-1 bg-gray-200 text-gray-700 rounded uppercase tracking-wider">
                            {node.node_type.replace(/_/g, " ")}
                          </span>
                        </div>
                      </div>
                    ))}

                    {/* Verified Person Node */}
                    <div className="flex items-center gap-4">
                      <div className="flex flex-col items-center">
                        <div className="w-4 h-4 rounded-full bg-green-600 ring-4 ring-green-100"></div>
                        {path.familyChain.length > 0 && (
                          <div className="w-0.5 h-8 bg-gray-300 my-1"></div>
                        )}
                      </div>
                      <div
                        className={`flex items-center gap-3 ${path.familyChain.length > 0 ? "pb-6" : ""}`}
                      >
                        <Link
                          href={`/people/${path.personId}`}
                          className="text-lg font-bold text-green-800 hover:underline"
                        >
                          {path.personName}
                        </Link>
                        <span className="text-xs px-2 py-1 bg-green-100 text-green-800 rounded uppercase tracking-wider">
                          Verified Member
                        </span>
                      </div>
                    </div>

                    {/* Linked Descendant / You */}
                    {path.familyChain.map((child) => (
                      <div key={child.id} className="flex items-center gap-4">
                        <div className="w-4 h-4 rounded-full bg-gray-900 ring-4 ring-gray-200"></div>
                        <div className="flex items-center gap-3">
                          <Link
                            href={`/people/${child.id}`}
                            className="text-lg font-bold text-gray-900 hover:underline"
                          >
                            {child.full_name}
                          </Link>
                          <span className="text-xs px-2 py-1 bg-gray-900 text-white rounded uppercase tracking-wider">
                            You / Child
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Outward Sibling Branches */}
                  {path.siblingBranches.length > 0 && (
                    <div className="pt-4 border-t border-gray-200">
                      <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
                        Sibling Branches Alongside{" "}
                        {path.nodes[path.nodes.length - 1]?.name}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {path.siblingBranches.map((sib) => (
                          <Link
                            key={sib.id}
                            href={`/explore/${sib.slug}`}
                            className="px-3 py-1 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 hover:border-blue-400 hover:text-blue-700"
                          >
                            {sib.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {primaryPersonId && (
          <div className="mb-12">
            <FamilyTreeCanvas
              rootPersonId={primaryPersonId}
              title="My Interactive Family Tree"
            />
          </div>
        )}

        {/* SUBMITTED CLAIMS SECTION */}
        <div>
          <h2 className="text-xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-yellow-500"></span>
            Submitted Claims
          </h2>
          {claims.length === 0 ? (
            <p className="text-gray-500 italic">
              No lineage claims submitted yet.{" "}
              <Link href="/roots" className="text-blue-600 hover:underline">
                Submit one now
              </Link>
              .
            </p>
          ) : (
            <div className="space-y-3">
              {claims.map((claim) => {
                const person = unwrapRelation(claim.people);
                const node = unwrapRelation(claim.lineage_nodes);
                const isVerified =
                  claim.status === "verified" || claim.status === "approved";

                return (
                  <div
                    key={claim.id}
                    className="p-4 bg-white border border-gray-200 rounded-lg flex justify-between items-center"
                  >
                    <div>
                      <p className="font-semibold text-gray-900">
                        {person?.full_name}
                      </p>
                      <p className="text-sm text-gray-600">
                        Claimed: {node?.name}
                      </p>
                    </div>
                    <span
                      className={`px-3 py-1 text-xs font-semibold rounded-full uppercase tracking-wider ${
                        isVerified
                          ? "bg-green-100 text-green-800"
                          : claim.status === "rejected"
                            ? "bg-red-100 text-red-800"
                            : claim.status === "needs_more_information"
                              ? "bg-orange-100 text-orange-800"
                              : "bg-yellow-100 text-yellow-800"
                      }`}
                    >
                      {claim.status.replace(/_/g, " ")}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
