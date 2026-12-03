"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type { LineageNode } from "@/types/database";

function TreeBranch({
  node,
  allNodes,
  depth = 0,
}: {
  node: LineageNode;
  allNodes: LineageNode[];
  depth?: number;
}) {
  const children = allNodes.filter((n) => n.parent_id === node.id);
  const [expanded, setExpanded] = useState(depth < 2);

  return (
    <div className="ml-4 sm:ml-6 mt-3 border-l-2 border-gray-200 pl-4">
      <div className="flex flex-wrap items-center gap-2.5">
        {children.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="w-5 h-5 rounded bg-gray-200 text-gray-700 text-xs font-bold flex items-center justify-center hover:bg-gray-300"
            aria-label={expanded ? "Collapse branch" : "Expand branch"}
          >
            {expanded ? "−" : "+"}
          </button>
        )}
        <Link
          href={`/explore/${node.slug}`}
          className="font-semibold text-gray-900 text-lg hover:text-blue-700 hover:underline transition-colors"
        >
          {node.name}
        </Link>
        <span className="text-xs px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md font-medium tracking-wide uppercase">
          {node.node_type.replace(/_/g, " ")}
        </span>
        {children.length > 0 && (
          <span className="text-xs text-gray-400">
            ({children.length} {children.length === 1 ? "branch" : "branches"})
          </span>
        )}
      </div>

      {expanded && children.length > 0 && (
        <div className="mt-2">
          {children.map((child) => (
            <TreeBranch
              key={child.id}
              node={child}
              allNodes={allNodes}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function getAncestorChain(
  node: LineageNode,
  nodeMap: Map<string, LineageNode>,
): LineageNode[] {
  const path: LineageNode[] = [];
  const visited = new Set<string>();
  let current: LineageNode | undefined = node;

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    path.unshift(current);
    current = current.parent_id ? nodeMap.get(current.parent_id) : undefined;
  }
  return path;
}

export default function KnowledgeMapExplorer({
  nodes,
}: {
  nodes: LineageNode[];
}) {
  const [viewMode, setViewMode] = useState<"stepper" | "tree">("stepper");
  const [search, setSearch] = useState("");
  const rootNodes = useMemo(
    () => nodes.filter((n) => n.parent_id === null),
    [nodes],
  );
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(
    rootNodes[0]?.id ?? null,
  );

  const nodeMap = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes],
  );

  const focusedNode = focusedNodeId ? nodeMap.get(focusedNodeId) ?? null : null;
  const focusedPath = useMemo(
    () => (focusedNode ? getAncestorChain(focusedNode, nodeMap) : []),
    [focusedNode, nodeMap],
  );
  const focusedChildren = useMemo(
    () =>
      focusedNode
        ? nodes.filter((n) => n.parent_id === focusedNode.id)
        : rootNodes,
    [focusedNode, nodes, rootNodes],
  );

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return nodes.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.node_type.toLowerCase().includes(q),
    );
  }, [nodes, search]);

  return (
    <div className="space-y-8">
      {/* Controls: Search + View Mode Switcher */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-stretch sm:items-center">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter communities, clans, kitchens (e.g., Eliozu, Worlu)..."
          className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg text-sm text-black focus:ring-2 focus:ring-blue-500 outline-none"
        />
        <div className="inline-flex bg-gray-100 p-1 rounded-lg text-xs font-semibold">
          <button
            type="button"
            onClick={() => setViewMode("stepper")}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              viewMode === "stepper"
                ? "bg-white text-gray-900 shadow-sm"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Interactive Map
          </button>
          <button
            type="button"
            onClick={() => setViewMode("tree")}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              viewMode === "tree"
                ? "bg-white text-gray-900 shadow-sm"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Full Tree
          </button>
        </div>
      </div>

      {/* Search Matches */}
      {search.trim() ? (
        <div className="bg-gray-50 p-6 rounded-xl border border-gray-200 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
            Matching Branches ({searchResults.length})
          </p>
          {searchResults.length === 0 ? (
            <p className="text-sm text-gray-500 italic">
              No lineage nodes match &ldquo;{search}&rdquo;.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {searchResults.map((node) => {
                const chain = getAncestorChain(node, nodeMap);
                return (
                  <div
                    key={node.id}
                    className="p-4 bg-white rounded-xl border border-gray-200 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/explore/${node.slug}`}
                          className="font-bold text-gray-900 hover:text-blue-700 hover:underline"
                        >
                          {node.name}
                        </Link>
                        <span className="text-[10px] px-2 py-0.5 bg-blue-50 text-blue-700 rounded uppercase font-semibold">
                          {node.node_type.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        {chain.map((c) => c.name).join(" → ")}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 pt-2 border-t border-gray-100 text-xs font-medium">
                      <Link
                        href={`/explore/${node.slug}`}
                        className="text-blue-600 hover:underline"
                      >
                        Open Hub &rarr;
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusedNodeId(node.id);
                          setSearch("");
                          setViewMode("stepper");
                        }}
                        className="text-gray-600 hover:text-gray-900"
                      >
                        Inspect Branches
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : viewMode === "stepper" ? (
        <div className="bg-gray-50 p-6 md:p-8 rounded-xl border border-gray-200 space-y-6">
          {/* Ancestral Breadcrumb Trail */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            {focusedPath.map((step, index) => (
              <div key={step.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFocusedNodeId(step.id)}
                  className={`px-3 py-1.5 rounded-lg transition-colors ${
                    step.id === focusedNode?.id
                      ? "bg-blue-600 text-white"
                      : "bg-white border border-gray-200 text-gray-700 hover:border-blue-400"
                  }`}
                >
                  {step.name}
                </button>
                {index < focusedPath.length - 1 && (
                  <span className="text-gray-400">&rarr;</span>
                )}
              </div>
            ))}
          </div>

          {/* Currently Focused Node Summary */}
          {focusedNode && (
            <div className="bg-white p-6 rounded-xl border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-blue-600">
                  {focusedNode.node_type.replace(/_/g, " ")}
                </span>
                <h2 className="text-2xl font-bold text-gray-900 mt-0.5">
                  {focusedNode.name}
                </h2>
                {focusedNode.description && (
                  <p className="text-sm text-gray-600 mt-1">
                    {focusedNode.description}
                  </p>
                )}
              </div>
              <Link
                href={`/explore/${focusedNode.slug}`}
                className="px-5 py-2.5 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-gray-800 transition-colors flex-shrink-0 text-center"
              >
                Visit {focusedNode.name} Hub &rarr;
              </Link>
            </div>
          )}

          {/* Direct Child Branches */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500 mb-3">
              {focusedNode
                ? `Branches under ${focusedNode.name} (${focusedChildren.length})`
                : "Root Branches"}
            </h3>

            {focusedChildren.length === 0 ? (
              <div className="p-6 bg-white rounded-xl border border-gray-200 text-sm text-gray-600">
                No deeper sub-branches are documented under{" "}
                <span className="font-semibold">{focusedNode?.name}</span> yet.{" "}
                {focusedNode && (
                  <Link
                    href={`/explore/${focusedNode.slug}`}
                    className="text-blue-600 font-medium hover:underline"
                  >
                    View people, stories &amp; artifacts for {focusedNode.name}{" "}
                    &rarr;
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {focusedChildren.map((child) => {
                  const subCount = nodes.filter(
                    (n) => n.parent_id === child.id,
                  ).length;
                  return (
                    <div
                      key={child.id}
                      className="p-5 bg-white rounded-xl border border-gray-200 hover:border-blue-400 transition-all flex flex-col justify-between gap-4"
                    >
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                          {child.node_type.replace(/_/g, " ")}
                        </span>
                        <h4 className="text-lg font-bold text-gray-900 mt-2">
                          {child.name}
                        </h4>
                        <p className="text-xs text-gray-500 mt-1">
                          {subCount > 0
                            ? `${subCount} documented sub-${subCount === 1 ? "branch" : "branches"}`
                            : "Community / family unit"}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-gray-100 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setFocusedNodeId(child.id)}
                          className="text-blue-600 hover:underline"
                        >
                          {subCount > 0 ? "Explore Inside →" : "Focus Node →"}
                        </button>
                        <Link
                          href={`/explore/${child.slug}`}
                          className="text-gray-600 hover:text-gray-900"
                        >
                          Open Hub
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-gray-50 p-6 md:p-8 rounded-xl border border-gray-200">
          {rootNodes.length === 0 ? (
            <p className="text-sm text-gray-500 italic">
              No lineage nodes recorded yet.
            </p>
          ) : (
            rootNodes.map((root) => (
              <TreeBranch key={root.id} node={root} allNodes={nodes} />
            ))
          )}
        </div>
      )}
    </div>
  );
}
