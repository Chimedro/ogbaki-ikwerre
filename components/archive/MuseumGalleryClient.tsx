"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import ArtifactThumbnail from "@/components/museum/ArtifactThumbnail";
import { unwrapRelation, type Artifact } from "@/types/database";

const TYPE_LABELS: Record<string, string> = {
  photograph: "Photograph",
  cultural_object: "Cultural Object",
  video: "Video History",
  audio: "Audio Archive",
  document: "Document",
};

export default function MuseumGalleryClient({
  artifacts,
}: {
  artifacts: Artifact[];
}) {
  const [search, setSearch] = useState("");
  const [selectedCommunity, setSelectedCommunity] = useState("");
  const [selectedType, setSelectedType] = useState("");

  const communities = useMemo(() => {
    const names = new Set<string>();
    artifacts.forEach((a) => {
      const node = unwrapRelation(a.lineage_nodes);
      if (node?.name) names.add(node.name);
    });
    return Array.from(names).sort();
  }, [artifacts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return artifacts.filter((artifact) => {
      const node = unwrapRelation(artifact.lineage_nodes);
      const artType = artifact.artifact_type || "photograph";
      if (selectedCommunity && node?.name !== selectedCommunity) return false;
      if (selectedType && artType !== selectedType) return false;
      if (!q) return true;
      return (
        artifact.title.toLowerCase().includes(q) ||
        (artifact.description || "").toLowerCase().includes(q) ||
        (artifact.era_label || "").toLowerCase().includes(q) ||
        (artifact.location_label || "").toLowerCase().includes(q) ||
        (node?.name || "").toLowerCase().includes(q)
      );
    });
  }, [artifacts, search, selectedCommunity, selectedType]);

  return (
    <div className="space-y-8">
      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row gap-4 bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search photographs, videos, eras, locations..."
          className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm text-black focus:ring-2 focus:ring-blue-500 outline-none"
        />
        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white"
        >
          <option value="">All Media Formats</option>
          {Object.entries(TYPE_LABELS).map(([val, label]) => (
            <option key={val} value={val}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={selectedCommunity}
          onChange={(e) => setSelectedCommunity(e.target.value)}
          className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white"
        >
          <option value="">All Communities</option>
          {communities.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center p-12 bg-white rounded-xl border border-gray-200 shadow-sm">
          <p className="text-gray-500 text-lg">
            {artifacts.length === 0
              ? "The archive is currently empty."
              : "No museum items match your filter."}
          </p>
          {artifacts.length === 0 && (
            <>
              <p className="text-gray-400 mt-2 mb-6">
                Be the first to preserve a piece of our history.
              </p>
              <Link
                href="/museum/upload"
                className="px-6 py-2 text-white bg-blue-600 rounded-md hover:bg-blue-700"
              >
                Upload an Artifact
              </Link>
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filtered.map((artifact) => {
            const node = unwrapRelation(artifact.lineage_nodes);
            const artType = artifact.artifact_type || "photograph";

            return (
              <Link
                href={`/museum/${artifact.id}`}
                key={artifact.id}
                className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm hover:shadow-md hover:border-blue-300 transition-all flex flex-col group"
              >
                {/* Media Thumbnail */}
                <div className="relative">
                  <ArtifactThumbnail artifact={artifact} className="h-56 w-full" />

                  <span className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-black/70 text-white text-[10px] font-semibold uppercase tracking-wider">
                    {TYPE_LABELS[artType] ?? artType}
                  </span>

                  {artifact.status && artifact.status !== "published" && (
                    <span
                      className={`absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shadow ${
                        artifact.status === "rejected"
                          ? "bg-red-600 text-white"
                          : "bg-yellow-500 text-gray-950"
                      }`}
                    >
                      {artifact.status === "pending"
                        ? "Pending Review"
                        : artifact.status}
                    </span>
                  )}
                </div>

                {/* Artifact Details */}
                <div className="p-5 flex flex-col flex-grow">
                  <h2 className="text-xl font-bold text-gray-900 group-hover:text-blue-700 line-clamp-1 mb-2">
                    {artifact.title}
                  </h2>

                  <div className="flex flex-wrap gap-2 mb-3">
                    {node && (
                      <span className="inline-block px-2.5 py-0.5 bg-blue-50 border border-blue-100 text-blue-800 text-xs font-semibold rounded-full">
                        {node.name}
                      </span>
                    )}
                    {artifact.era_label && (
                      <span className="inline-block px-2.5 py-0.5 bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold rounded-full">
                        {artifact.era_label}
                      </span>
                    )}
                    {artifact.visibility && artifact.visibility !== "public" && (
                      <span className="inline-block px-2.5 py-0.5 bg-purple-50 border border-purple-200 text-purple-800 text-xs font-semibold rounded-full">
                        {artifact.visibility === "community"
                          ? "Community Only"
                          : "Members Only"}
                      </span>
                    )}
                  </div>

                  {artifact.description && (
                    <p className="text-gray-600 text-sm line-clamp-3 mb-4">
                      {artifact.description}
                    </p>
                  )}

                  <div className="mt-auto pt-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-400">
                    <span>
                      {artifact.location_label ||
                        new Date(artifact.created_at).toLocaleDateString()}
                    </span>
                    <span className="text-blue-600 font-semibold">
                      Inspect &rarr;
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
