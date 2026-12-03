"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { LineageNode } from "@/types/database";

const NODE_TYPES = [
  { value: "nationality", label: "Nationality" },
  { value: "constituent_clan", label: "Constituent Clan" },
  { value: "sub_clan", label: "Sub-Clan" },
  { value: "territorial_cluster", label: "Territorial Cluster" },
  { value: "sub_cluster", label: "Sub-Cluster" },
  { value: "community", label: "Community / Town" },
  { value: "lineage_group", label: "Lineage Group / Branch" },
  { value: "family", label: "Family" },
  { value: "kitchen", label: "Kitchen" },
];

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export default function KnowledgeMapManager({
  nodes,
  onSaved,
}: {
  nodes: LineageNode[];
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [nodeType, setNodeType] = useState("kitchen");
  const [parentId, setParentId] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const nodeMap = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes],
  );

  const effectiveSlug = customSlug.trim() ? slugify(customSlug) : slugify(name);

  const handleAddNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !effectiveSlug) return;

    setSaving(true);
    setMessage("");

    const supabase = createClient();
    const { error } = await supabase.from("lineage_nodes").insert({
      name: name.trim(),
      slug: effectiveSlug,
      node_type: nodeType,
      parent_id: parentId || null,
      description: description.trim() || null,
    });

    setSaving(false);
    if (error) {
      setMessage("Error adding branch: " + error.message);
      return;
    }

    setMessage(`Added "${name.trim()}" to the Knowledge Map!`);
    setName("");
    setCustomSlug("");
    setDescription("");
    await onSaved();
  };

  return (
    <div className="space-y-8">
      <form
        onSubmit={handleAddNode}
        className="p-6 bg-gray-50 rounded-xl border border-gray-200 space-y-4"
      >
        <h2 className="text-lg font-bold text-gray-900">
          Add a New Branch to the Knowledge Map
        </h2>

        {message && (
          <div
            className={`p-3 rounded-md text-xs font-medium ${
              message.includes("Error")
                ? "bg-red-50 text-red-800"
                : "bg-green-50 text-green-800"
            }`}
          >
            {message}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase">
              Branch Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Kitchen Name or Community"
              className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase">
              Level / Node Type
            </label>
            <select
              value={nodeType}
              onChange={(e) => setNodeType(e.target.value)}
              className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
              required
            >
              {NODE_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase">
              Parent Branch
            </label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
            >
              <option value="">None (Top-Level Root)</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.node_type.replace(/_/g, " ")})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase">
              URL Slug (Auto-generated)
            </label>
            <input
              type="text"
              value={customSlug}
              onChange={(e) => setCustomSlug(e.target.value)}
              placeholder={effectiveSlug || "auto-from-name"}
              className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 uppercase">
            Description / History (Optional)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Brief historical or cultural context for this branch..."
            className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
          />
        </div>

        <button
          type="submit"
          disabled={saving || !name.trim() || !effectiveSlug}
          className="px-5 py-2 bg-gray-900 text-white text-sm font-semibold rounded-md hover:bg-gray-800 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Add Branch"}
        </button>
      </form>

      <div>
        <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500 mb-3">
          Existing Knowledge Map Nodes ({nodes.length})
        </h3>
        <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100 max-h-96 overflow-y-auto">
          {nodes.map((node) => {
            const parent = node.parent_id ? nodeMap.get(node.parent_id) : null;
            return (
              <div
                key={node.id}
                className="p-3.5 flex items-center justify-between gap-4 hover:bg-gray-50"
              >
                <div>
                  <p className="font-semibold text-sm text-gray-900">
                    {node.name}{" "}
                    <span className="text-[10px] ml-1.5 px-2 py-0.5 bg-blue-50 text-blue-700 rounded uppercase">
                      {node.node_type.replace(/_/g, " ")}
                    </span>
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {parent ? `Under ${parent.name}` : "Root node"} • /explore/
                    {node.slug}
                  </p>
                </div>
                <Link
                  href={`/explore/${node.slug}`}
                  className="text-xs font-semibold text-blue-600 hover:underline flex-shrink-0"
                >
                  View Hub &rarr;
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
