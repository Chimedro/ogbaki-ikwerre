"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  unwrapRelation,
  type Contribution,
  type ProjectUpdate,
} from "@/types/database";

interface ProjectDetailClientProps {
  projectId: string;
  organizationId: string;
  projectTitle: string;
  collectedAmount: number;
  userId: string | null;
  isReviewer: boolean;
  initialUpdates: ProjectUpdate[];
  initialContributions: Contribution[];
}

export default function ProjectDetailClient({
  projectId,
  organizationId,
  projectTitle,
  collectedAmount,
  userId,
  isReviewer,
  initialUpdates,
  initialContributions,
}: ProjectDetailClientProps) {
  const router = useRouter();
  const [updateTitle, setUpdateTitle] = useState("");
  const [updateContent, setUpdateContent] = useState("");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState(`Support for ${projectTitle}`);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const handlePostUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !updateTitle.trim() || !updateContent.trim()) return;
    setBusy(true);
    setMessage("");
    const supabase = createClient();

    const { error } = await supabase.from("project_updates").insert({
      project_id: projectId,
      title: updateTitle.trim(),
      content: updateContent.trim(),
      author_id: userId,
    });

    setBusy(false);
    if (error) {
      setMessage("Error posting update: " + error.message);
      return;
    }
    setUpdateTitle("");
    setUpdateContent("");
    setMessage("Project update published!");
    router.refresh();
  };

  const handlePledgeContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    const numericAmount = parseFloat(amount);
    if (Number.isNaN(numericAmount) || numericAmount <= 0) {
      setMessage("Error: Please enter a valid contribution amount.");
      return;
    }

    setBusy(true);
    setMessage("");
    const supabase = createClient();

    const { data: myPerson } = await supabase
      .from("people")
      .select("id")
      .eq("profile_id", userId)
      .maybeSingle();

    const { error } = await supabase.from("contributions").insert({
      project_id: projectId,
      organization_id: organizationId,
      member_profile_id: userId,
      member_person_id: myPerson?.id ?? null,
      amount: numericAmount,
      purpose: purpose.trim() || projectTitle,
      status: "pledged",
      recorded_by: userId,
    });

    setBusy(false);
    if (error) {
      setMessage("Error recording pledge: " + error.message);
      return;
    }
    setAmount("");
    setMessage(
      "Your contribution pledge has been recorded privately under your account.",
    );
    router.refresh();
  };

  const handleMarkPaid = async (contrib: Contribution) => {
    setBusy(true);
    setMessage("");
    const supabase = createClient();

    const { error: updateContribErr } = await supabase
      .from("contributions")
      .update({ status: "paid" })
      .eq("id", contrib.id);

    if (updateContribErr) {
      setBusy(false);
      setMessage("Error updating contribution: " + updateContribErr.message);
      return;
    }

    const { error: updateProjErr } = await supabase
      .from("projects")
      .update({ collected_amount: collectedAmount + Number(contrib.amount) })
      .eq("id", projectId);

    setBusy(false);
    if (updateProjErr) {
      setMessage("Error updating project total: " + updateProjErr.message);
      return;
    }

    setMessage("Contribution marked as paid and project total updated!");
    router.refresh();
  };

  return (
    <div className="space-y-8">
      {message && (
        <div
          className={`p-3 rounded-lg text-sm font-medium ${
            message.includes("Error")
              ? "bg-red-50 text-red-700"
              : "bg-green-50 text-green-800"
          }`}
        >
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Progress Updates */}
        <div className="lg:col-span-2 space-y-6">
          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-5">
            <h2 className="text-xl font-bold text-gray-900 border-b pb-2">
              Project Progress Updates
            </h2>

            {initialUpdates.length === 0 ? (
              <p className="text-sm text-gray-500 italic">
                No progress updates posted yet.
              </p>
            ) : (
              <div className="space-y-4">
                {initialUpdates.map((upd) => {
                  const author = unwrapRelation(upd.profiles);
                  return (
                    <div
                      key={upd.id}
                      className="p-4 bg-gray-50 rounded-lg border border-gray-100 space-y-2"
                    >
                      <div className="flex justify-between items-center gap-2">
                        <h3 className="font-bold text-gray-900">{upd.title}</h3>
                        <span className="text-xs text-gray-400">
                          {new Date(upd.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm text-gray-700 whitespace-pre-wrap">
                        {upd.content}
                      </p>
                      <p className="text-xs text-gray-500">
                        Posted by {author?.display_name || "Project Organizer"}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {isReviewer && (
              <form
                onSubmit={handlePostUpdate}
                className="pt-4 border-t border-gray-100 space-y-3"
              >
                <p className="text-xs font-bold uppercase text-gray-500">
                  Post Progress Update
                </p>
                <input
                  type="text"
                  value={updateTitle}
                  onChange={(e) => setUpdateTitle(e.target.value)}
                  placeholder="Update headline"
                  className="w-full px-3 py-2 border rounded-md text-sm text-black"
                  required
                />
                <textarea
                  value={updateContent}
                  onChange={(e) => setUpdateContent(e.target.value)}
                  rows={3}
                  placeholder="Share milestone details..."
                  className="w-full px-3 py-2 border rounded-md text-sm text-black"
                  required
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-gray-900 text-white text-xs font-semibold rounded-md hover:bg-gray-800 disabled:opacity-50"
                >
                  Publish Update
                </button>
              </form>
            )}
          </section>
        </div>

        {/* Right: Private Contributions & Pledges */}
        <div className="space-y-6">
          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
              Support &amp; Contributions
            </h2>
            <p className="text-xs text-gray-500">
              Individual contribution records are private—only you and
              authorized treasurers/administrators can view them.
            </p>

            {!userId ? (
              <Link
                href="/auth"
                className="block w-full text-center py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700"
              >
                Sign In to Pledge Support
              </Link>
            ) : (
              <form onSubmit={handlePledgeContribution} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase">
                    Amount (₦)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="e.g., 10000"
                    className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase">
                    Purpose / Note
                  </label>
                  <input
                    type="text"
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 bg-green-700 text-white text-sm font-semibold rounded-lg hover:bg-green-800 disabled:opacity-50"
                >
                  Record Contribution Pledge
                </button>
              </form>
            )}

            {userId && (
              <div className="pt-4 border-t border-gray-100 space-y-2">
                <p className="text-xs font-bold uppercase text-gray-500">
                  {isReviewer
                    ? `Project Contribution Ledger (${initialContributions.length})`
                    : `Your Contribution History (${initialContributions.length})`}
                </p>
                {initialContributions.length === 0 ? (
                  <p className="text-xs text-gray-400 italic">
                    No contribution records yet.
                  </p>
                ) : (
                  <ul className="space-y-2 max-h-72 overflow-y-auto">
                    {initialContributions.map((c) => {
                      const member = unwrapRelation(c.profiles);
                      return (
                        <li
                          key={c.id}
                          className="p-2.5 bg-gray-50 rounded-lg border border-gray-100 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-gray-900">
                              ₦{Number(c.amount).toLocaleString()}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full uppercase font-bold text-[10px] ${
                                c.status === "paid"
                                  ? "bg-green-100 text-green-800"
                                  : c.status === "outstanding"
                                    ? "bg-red-100 text-red-800"
                                    : "bg-yellow-100 text-yellow-800"
                              }`}
                            >
                              {c.status}
                            </span>
                          </div>
                          {isReviewer && member?.display_name && (
                            <p className="text-gray-600">
                              Member: {member.display_name}
                            </p>
                          )}
                          <p className="text-gray-500">{c.purpose}</p>
                          {isReviewer && c.status !== "paid" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleMarkPaid(c)}
                              className="mt-1 px-2.5 py-1 bg-green-600 text-white rounded text-[10px] font-semibold hover:bg-green-700"
                            >
                              Mark Paid
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
