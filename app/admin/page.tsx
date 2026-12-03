"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import KnowledgeMapManager from "@/components/admin/KnowledgeMapManager";
import AuthorityManager from "@/components/admin/AuthorityManager";
import CorrectionsManager from "@/components/admin/CorrectionsManager";
import ArtifactThumbnail from "@/components/museum/ArtifactThumbnail";
import { checkIsReviewer } from "@/lib/auth/roles";
import {
  unwrapRelation,
  type Artifact,
  type LineageClaim,
  type LineageNode,
} from "@/types/database";

type ClaimWithDetails = LineageClaim & {
  reason?: string | null;
};

export default function AdminDashboard() {
  const [claims, setClaims] = useState<ClaimWithDetails[]>([]);
  const [pendingArtifacts, setPendingArtifacts] = useState<Artifact[]>([]);
  const [lineageNodes, setLineageNodes] = useState<LineageNode[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [pendingCorrectionsCount, setPendingCorrectionsCount] = useState(0);
  const [activeTab, setActiveTab] = useState<
    "pending" | "museum" | "corrections" | "map" | "authority" | "history"
  >("pending");
  const [message, setMessage] = useState("");

  const fetchAdminData = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        isAuthenticated: false,
        isAuthorized: false,
        claims: null as ClaimWithDetails[] | null,
        artifacts: null as Artifact[] | null,
        nodes: null as LineageNode[] | null,
        error: null,
      };
    }

    const authorized = await checkIsReviewer(supabase, user.id);
    if (!authorized) {
      return {
        isAuthenticated: true,
        isAuthorized: false,
        claims: null,
        artifacts: null,
        nodes: null,
        error: null,
      };
    }

    const [
      { data: claimData, error: claimError },
      { data: artifactData },
      { data: nodeData },
      corrRes,
    ] = await Promise.all([
      supabase
        .from("lineage_claims")
        .select(
          `
          *,
          people ( full_name ),
          lineage_nodes ( name, node_type )
        `,
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("artifacts")
        .select(
          "id, title, description, artifact_type, file_url, external_media_url, lineage_node_id, submitted_by, status, created_at, lineage_nodes(name, node_type), profiles(display_name)",
        )
        .eq("status", "pending")
        .order("created_at", { ascending: true }),
      supabase
        .from("lineage_nodes")
        .select("*")
        .order("name", { ascending: true }),
      supabase
        .from("record_corrections")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
    ]);

    return {
      isAuthenticated: true,
      isAuthorized: true,
      claims: (claimData as ClaimWithDetails[] | null) ?? null,
      artifacts: (artifactData as Artifact[] | null) ?? null,
      nodes: (nodeData as LineageNode[] | null) ?? null,
      correctionsCount: corrRes.count ?? 0,
      error: claimError,
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchAdminData().then(
      ({
        isAuthenticated: authed,
        isAuthorized: authorized,
        claims: list,
        artifacts,
        nodes,
        correctionsCount,
        error,
      }) => {
        if (cancelled) return;
        setIsAuthenticated(authed);
        setIsAuthorized(authorized);
        if (error) {
          setMessage("Error loading claims: " + error.message);
        } else {
          if (list) setClaims(list);
          if (artifacts) setPendingArtifacts(artifacts);
          if (nodes) setLineageNodes(nodes);
          if (typeof correctionsCount === "number") {
            setPendingCorrectionsCount(correctionsCount);
          }
        }
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fetchAdminData]);

  const pendingClaims = useMemo(
    () =>
      claims.filter(
        (c) =>
          c.status === "pending" ||
          c.status === "under_review" ||
          c.status === "needs_more_information",
      ),
    [claims],
  );

  const reviewedClaims = useMemo(
    () =>
      claims.filter(
        (c) =>
          c.status === "verified" ||
          c.status === "approved" ||
          c.status === "rejected",
      ),
    [claims],
  );

  const handleDecision = async (
    claim: ClaimWithDetails,
    nextStatus: "verified" | "needs_more_information" | "rejected",
  ) => {
    setProcessingId(claim.id);
    setMessage("Saving review decision...");
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setMessage("Error: Authentication required.");
      setProcessingId(null);
      return;
    }

    const { error: updateError } = await supabase
      .from("lineage_claims")
      .update({ status: nextStatus })
      .eq("id", claim.id);

    if (updateError) {
      setMessage("Error updating claim: " + updateError.message);
      setProcessingId(null);
      return;
    }

    if (nextStatus === "verified") {
      const { error: insertError } = await supabase
        .from("person_lineage_memberships")
        .insert({
          person_id: claim.person_id,
          lineage_node_id: claim.lineage_node_id,
          membership_type: "direct_member",
          status: "verified",
        });

      if (insertError) {
        setMessage("Error creating membership: " + insertError.message);
        setProcessingId(null);
        return;
      }
    }

    const note = notesById[claim.id] || "";
    await supabase
      .from("lineage_claims")
      .update({
        reason: note.trim() || null,
        verified_by: user.id,
        verified_at: new Date().toISOString(),
      })
      .eq("id", claim.id);

    const person = unwrapRelation(claim.people);
    const node = unwrapRelation(claim.lineage_nodes);
    const label = person?.full_name || "Member";

    if (claim.submitted_by) {
      await supabase.from("notifications").insert({
        recipient_id: claim.submitted_by,
        actor_id: user.id,
        type: "claim_update",
        title:
          nextStatus === "verified"
            ? `Lineage Claim Verified: ${node?.name || "Your Roots"}`
            : nextStatus === "needs_more_information"
              ? `More Info Needed for ${node?.name || "Lineage Claim"}`
              : `Lineage Claim Update: ${node?.name || "Claim"}`,
        body:
          note.trim() ||
          (nextStatus === "verified"
            ? `${label} has been verified as a member of ${node?.name || "your branch"}.`
            : `Please review the curator update on your submission.`),
        link_url: nextStatus === "verified" ? "/roots/my-lineage" : "/roots",
      });
    }

    setMessage(
      nextStatus === "verified"
        ? `Success! ${label} is officially verified.`
        : nextStatus === "needs_more_information"
          ? `Requested additional information for ${label}.`
          : `Claim for ${label} has been rejected.`,
    );
    setProcessingId(null);

    const refreshed = await fetchAdminData();
    if (refreshed.claims) setClaims(refreshed.claims);
    if (refreshed.artifacts) setPendingArtifacts(refreshed.artifacts);
  };

  const handleArtifactDecision = async (
    artifact: Artifact,
    nextStatus: "published" | "rejected",
  ) => {
    setProcessingId(artifact.id);
    setMessage("Updating museum submission...");
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const { error } = await supabase
      .from("artifacts")
      .update({ status: nextStatus })
      .eq("id", artifact.id);

    if (error) {
      setMessage("Error updating artifact: " + error.message);
      setProcessingId(null);
      return;
    }

    if (user && artifact.submitted_by) {
      await supabase.from("notifications").insert({
        recipient_id: artifact.submitted_by,
        actor_id: user.id,
        type: "museum_review",
        title:
          nextStatus === "published"
            ? `Museum Item Published: ${artifact.title}`
            : `Museum Submission Not Approved: ${artifact.title}`,
        body:
          nextStatus === "published"
            ? "Your Living Museum submission is now visible according to your chosen privacy setting."
            : "A curator reviewed your submission and marked it not published.",
        link_url: nextStatus === "published" ? `/museum/${artifact.id}` : "/profile",
      });
    }

    setMessage(
      nextStatus === "published"
        ? `Published "${artifact.title}" to the Living Museum.`
        : `Rejected submission "${artifact.title}".`,
    );
    setProcessingId(null);

    const refreshed = await fetchAdminData();
    if (refreshed.artifacts) setPendingArtifacts(refreshed.artifacts);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 text-gray-700">
        Loading verification queue...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-xl border border-gray-200 shadow-sm text-center space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Community Administration
          </h1>
          <p className="text-sm text-gray-600">
            Authorized community reviewers must sign in to review lineage
            claims and museum submissions.
          </p>
          <Link
            href="/auth"
            className="inline-block px-6 py-2.5 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-gray-800"
          >
            Log In
          </Link>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-xl border border-red-200 shadow-sm text-center space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Reviewer Access Required
          </h1>
          <p className="text-sm text-gray-600">
            This workspace is restricted to authorized Ogbaki administrators,
            curators, and recognized lineage authorities.
          </p>
          <Link
            href="/"
            className="inline-block px-6 py-2.5 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-gray-800"
          >
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  const displayedClaims =
    activeTab === "pending" ? pendingClaims : reviewedClaims;

  return (
    <div className="flex min-h-screen flex-col items-center py-12 px-4 bg-gray-50">
      <div className="w-full max-w-4xl p-8 bg-white rounded-xl shadow-md border border-gray-100 space-y-6">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 border-b pb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              Lineage Verification &amp; Museum Curation
            </h1>
            <p className="text-gray-600 mt-1">
              Review lineage claims, request additional context, and curate
              museum submissions.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/admin/governance"
              className="text-sm font-medium text-gray-700 hover:text-gray-900"
            >
              Governance &rarr;
            </Link>
            <Link
              href="/"
              className="text-sm font-medium text-blue-600 hover:text-blue-800"
            >
              &larr; Home
            </Link>
          </div>
        </div>

        {message && (
          <div
            className={`p-4 rounded-md text-sm font-medium ${
              message.includes("Error")
                ? "bg-red-50 text-red-800"
                : "bg-blue-50 text-blue-800"
            }`}
          >
            {message}
          </div>
        )}

        {/* Queue Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3 text-sm font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("pending")}
            className={`px-4 py-2 rounded-lg transition-colors ${
              activeTab === "pending"
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            Lineage Claims ({pendingClaims.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("museum")}
            className={`px-4 py-2 rounded-lg transition-colors ${
              activeTab === "museum"
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            Museum Review ({pendingArtifacts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("corrections")}
            className={`px-4 py-2 rounded-lg transition-colors ${
              activeTab === "corrections"
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            Corrections ({pendingCorrectionsCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("map")}
            className={`px-4 py-2 rounded-lg transition-colors ${
              activeTab === "map"
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            Knowledge Map ({lineageNodes.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("authority")}
            className={`px-4 py-2 rounded-lg transition-colors ${
              activeTab === "authority"
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            Authority &amp; Roles
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`px-4 py-2 rounded-lg transition-colors ${
              activeTab === "history"
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            Reviewed History ({reviewedClaims.length})
          </button>
        </div>

        {activeTab === "map" ? (
          <KnowledgeMapManager
            nodes={lineageNodes}
            onSaved={async () => {
              const refreshed = await fetchAdminData();
              if (refreshed.nodes) setLineageNodes(refreshed.nodes);
            }}
          />
        ) : activeTab === "authority" ? (
          <AuthorityManager nodes={lineageNodes} />
        ) : activeTab === "corrections" ? (
          <CorrectionsManager
            onPendingCountChange={(c) => setPendingCorrectionsCount(c)}
          />
        ) : activeTab === "museum" ? (
          pendingArtifacts.length === 0 ? (
            <div className="text-center p-8 bg-gray-50 rounded-lg border border-gray-200">
              <p className="text-gray-600">
                No museum submissions waiting for review.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {pendingArtifacts.map((artifact) => {
                const node = unwrapRelation(artifact.lineage_nodes);
                const contributor = unwrapRelation(artifact.profiles);
                const isBusy = processingId === artifact.id;

                return (
                  <div
                    key={artifact.id}
                    className="p-4 bg-white border border-gray-200 rounded-lg shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center"
                  >
                    <ArtifactThumbnail
                      artifact={artifact}
                      className="w-24 h-24 rounded-lg flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-gray-900">
                        {artifact.title}
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {node?.name} • Submitted by{" "}
                        {contributor?.display_name || "Community Member"}
                      </p>
                      {artifact.description && (
                        <p className="text-sm text-gray-600 mt-2 line-clamp-2">
                          {artifact.description}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2 flex-shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleArtifactDecision(artifact, "published")
                        }
                        className="px-4 py-2 text-xs font-semibold text-white bg-green-600 rounded-md hover:bg-green-700 disabled:opacity-50"
                      >
                        Publish
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleArtifactDecision(artifact, "rejected")
                        }
                        className="px-4 py-2 text-xs font-semibold text-red-600 bg-red-50 rounded-md hover:bg-red-100 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : displayedClaims.length === 0 ? (
          <div className="text-center p-8 bg-gray-50 rounded-lg border border-gray-200">
            <p className="text-gray-600">
              {activeTab === "pending"
                ? "No pending claims to review."
                : "No reviewed claims recorded yet."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {displayedClaims.map((claim) => {
              const person = unwrapRelation(claim.people);
              const node = unwrapRelation(claim.lineage_nodes);
              const isBusy = processingId === claim.id;

              return (
                <div
                  key={claim.id}
                  className="p-5 bg-white border border-gray-200 rounded-lg shadow-sm space-y-4"
                >
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-lg text-gray-900">
                          {person?.full_name}
                        </p>
                        <span className="text-[10px] px-2 py-0.5 rounded-full uppercase font-bold bg-gray-100 text-gray-700">
                          {claim.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 mt-1">
                        Requested Connection:{" "}
                        <span className="font-semibold text-gray-800">
                          {node?.name}
                        </span>{" "}
                        ({node?.node_type?.replace(/_/g, " ")})
                      </p>
                      {claim.reason && (
                        <p className="text-xs text-gray-600 mt-1 italic">
                          Note: {claim.reason}
                        </p>
                      )}
                      <p className="text-xs text-gray-400 mt-2">
                        Submitted:{" "}
                        {new Date(claim.created_at).toLocaleDateString()}
                      </p>
                    </div>

                    {activeTab === "pending" && (
                      <div className="flex flex-wrap gap-2 w-full md:w-auto">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDecision(claim, "verified")}
                          className="px-4 py-2 text-xs font-semibold text-white bg-green-600 rounded-md hover:bg-green-700 disabled:opacity-50 transition-colors"
                        >
                          Approve &amp; Verify
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleDecision(claim, "needs_more_information")
                          }
                          className="px-4 py-2 text-xs font-semibold text-orange-700 bg-orange-50 rounded-md hover:bg-orange-100 disabled:opacity-50 transition-colors"
                        >
                          Request More Info
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDecision(claim, "rejected")}
                          className="px-4 py-2 text-xs font-semibold text-red-600 bg-red-50 rounded-md hover:bg-red-100 disabled:opacity-50 transition-colors"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>

                  {activeTab === "pending" && (
                    <input
                      type="text"
                      value={notesById[claim.id] || ""}
                      onChange={(e) =>
                        setNotesById((prev) => ({
                          ...prev,
                          [claim.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional verification note / witness or source context..."
                      className="w-full px-3 py-2 text-xs border border-gray-200 rounded-md text-black bg-gray-50"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
