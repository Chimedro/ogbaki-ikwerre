"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { checkIsReviewer } from "@/lib/auth/roles";
import { normalizeAudioForUpload } from "@/lib/audio/audioUtils";
import type { LineageNode } from "@/types/database";

type NodeOption = Pick<LineageNode, "id" | "name" | "node_type">;

export default function UploadArtifactPage() {
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [isCurator, setIsCurator] = useState(false);
  const [initializing, setInitializing] = useState(true);

  const [title, setTitle] = useState("");
  const [artifactType, setArtifactType] = useState("photograph");
  const [description, setDescription] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [eraLabel, setEraLabel] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [rightsHolder, setRightsHolder] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [externalMediaUrl, setExternalMediaUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      const supabase = createClient();
      const [
        {
          data: { user },
        },
        { data },
      ] = await Promise.all([
        supabase.auth.getUser(),
        supabase
          .from("lineage_nodes")
          .select("id, name, node_type")
          .order("name", { ascending: true }),
      ]);

      const curatorStatus = user ? await checkIsReviewer(supabase, user.id) : false;

      const requestedType =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("type")
          : null;
      const validTypes = [
        "photograph",
        "cultural_object",
        "video",
        "audio",
        "document",
      ];

      if (cancelled) return;
      setIsAuthenticated(Boolean(user));
      setIsCurator(curatorStatus);
      if (requestedType && validTypes.includes(requestedType)) {
        setArtifactType(requestedType);
      }
      if (data) setNodes(data as NodeOption[]);
      setInitializing(false);
    }
    loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNodeId || (!file && !externalMediaUrl.trim())) return;

    setLoading(true);
    setMessage("Preserving item in the Living Museum...");

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("You must be logged in to upload artifacts.");

      let publicUrl: string | null = null;
      if (file) {
        if (artifactType === "audio" || file.type.startsWith("audio/")) {
          const normalized = await normalizeAudioForUpload(file, file.name);
          const fileName = `${user.id}/${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 8)}.${normalized.ext}`;
          const { error: uploadError } = await supabase.storage
            .from("audio")
            .upload(fileName, normalized.blob, {
              contentType: normalized.contentType,
              upsert: false,
            });
          if (uploadError) throw uploadError;
          publicUrl = supabase.storage
            .from("audio")
            .getPublicUrl(fileName).data.publicUrl;
        } else {
          const parts = file.name.split(".");
          const fileExt = parts.length > 1 ? parts.pop() : "bin";
          const fileName = `${user.id}-${Math.random()
            .toString(36)
            .substring(2)}.${fileExt}`;

          const { error: uploadError } = await supabase.storage
            .from("artifacts")
            .upload(fileName, file, {
              contentType: file.type || undefined,
            });
          if (uploadError) throw uploadError;
          publicUrl = supabase.storage
            .from("artifacts")
            .getPublicUrl(fileName).data.publicUrl;
        }
      }

      const nextStatus = isCurator ? "published" : "pending";
      const { error: dbError } = await supabase.from("artifacts").insert({
        title: title.trim(),
        artifact_type: artifactType,
        description: description.trim() || null,
        file_url: publicUrl || externalMediaUrl.trim(),
        external_media_url: externalMediaUrl.trim() || null,
        era_label: eraLabel.trim() || null,
        location_label: locationLabel.trim() || null,
        rights_holder: rightsHolder.trim() || null,
        visibility,
        lineage_node_id: selectedNodeId,
        submitted_by: user.id,
        status: nextStatus,
      });

      if (dbError) throw dbError;

      setMessage(
        isCurator
          ? "Success! Item published directly to the Living Museum."
          : "Success! Item submitted for curator review before public display."
      );
      setTitle("");
      setArtifactType("photograph");
      setDescription("");
      setEraLabel("");
      setLocationLabel("");
      setRightsHolder("");
      setVisibility("public");
      setExternalMediaUrl("");
      setFile(null);
      setSelectedNodeId("");

      const fileInput = document.getElementById(
        "file-upload"
      ) as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";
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
        Loading museum uploader...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center py-12 px-4 bg-[#fcfaf5]">
      <div className="w-full max-w-2xl p-8 bg-white rounded-2xl shadow-sm border border-gray-200">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-2xl font-bold text-gray-900">
            Add to the Living Museum
          </h1>
          <Link href="/museum" className="text-sm text-blue-600 hover:underline">
            &larr; Museum
          </Link>
        </div>

        <p className="text-gray-600 text-sm mb-6">
          Preserve photographs, cultural objects, video histories, audio
          recordings, and historical documents. Unknown dates or details can be
          left blank.{" "}
          {!isCurator &&
            isAuthenticated &&
            "Submissions are reviewed by a curator before appearing publicly."}
        </p>

        {!isAuthenticated ? (
          <div className="p-5 bg-blue-50 border border-blue-100 rounded-xl text-center space-y-3">
            <p className="text-sm text-blue-900 font-medium">
              Sign in to contribute items to the Living Museum.
            </p>
            <Link
              href="/auth"
              className="inline-block px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700"
            >
              Log In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                What are you preserving?
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { id: "photograph", label: "Photo" },
                  { id: "video", label: "▶ Video" },
                  { id: "audio", label: "🎙 Audio" },
                  { id: "cultural_object", label: "Object" },
                  { id: "document", label: "Document" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setArtifactType(opt.id)}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      artifactType === opt.id
                        ? "bg-gray-900 border-gray-900 text-white"
                        : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700">
                Item Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  artifactType === "video"
                    ? "e.g., Iri Ji Cultural Dance at Eliozu"
                    : "e.g., Old Meeting at Rumu Adiele"
                }
                className="w-full px-3.5 py-2 mt-1 border rounded-lg text-black text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700">
                Description / Cultural Context
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Share people shown, occasion, or significance..."
                rows={3}
                className="w-full px-3.5 py-2 mt-1 border rounded-lg text-black text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Connect to Lineage *
                </label>
                <select
                  value={selectedNodeId}
                  onChange={(e) => setSelectedNodeId(e.target.value)}
                  className="w-full px-3.5 py-2 mt-1 border rounded-lg text-black text-sm bg-white"
                  required
                >
                  <option value="" disabled>
                    Select community or family...
                  </option>
                  {nodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.name} ({node.node_type.replace(/_/g, " ")})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Approximate Era / Year (Optional)
                </label>
                <input
                  type="text"
                  value={eraLabel}
                  onChange={(e) => setEraLabel(e.target.value)}
                  placeholder="e.g., 1968 or Pre-1950"
                  className="w-full px-3.5 py-2 mt-1 border rounded-lg text-black text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Location (Optional)
                </label>
                <input
                  type="text"
                  value={locationLabel}
                  onChange={(e) => setLocationLabel(e.target.value)}
                  placeholder="e.g., Eliozu Town Square"
                  className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Family / Rights Holder
                </label>
                <input
                  type="text"
                  value={rightsHolder}
                  onChange={(e) => setRightsHolder(e.target.value)}
                  placeholder="e.g., Worlu Family Archive"
                  className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Visibility
                </label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm bg-white"
                >
                  <option value="public">Public Archive</option>
                  <option value="members">Ogbaki Members</option>
                  <option value="community">Community Only</option>
                </select>
              </div>
            </div>

            {artifactType === "video" && (
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Video URL (YouTube / Vimeo link, or upload a video file below)
                </label>
                <input
                  type="url"
                  value={externalMediaUrl}
                  onChange={(e) => setExternalMediaUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=..."
                  className="w-full px-3.5 py-2 mt-1 border rounded-lg text-black text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700">
                {artifactType === "video"
                  ? "Upload Video File (MP4 / WebM / MOV, or paste YouTube/Vimeo link above)"
                  : artifactType === "audio"
                    ? "Upload Audio File (MP3 / WAV / M4A / AIFF) *"
                    : "Upload Media File *"}
              </label>
              <input
                id="file-upload"
                type="file"
                accept={
                  artifactType === "video"
                    ? "video/*"
                    : artifactType === "audio"
                      ? "audio/*"
                      : artifactType === "document"
                        ? ".pdf,image/*"
                        : "image/*,video/*,audio/*,.pdf"
                }
                onChange={handleFileChange}
                className="w-full px-3.5 py-2 mt-1 border rounded-lg text-sm text-gray-700 file:mr-4 file:py-1.5 file:px-4 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200"
                required={!externalMediaUrl.trim()}
              />
            </div>

            {message && (
              <p
                className={`text-sm text-center font-medium ${
                  message.includes("Error") ? "text-red-600" : "text-green-600"
                }`}
              >
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={
                loading ||
                !title.trim() ||
                !selectedNodeId ||
                (!file && !externalMediaUrl.trim())
              }
              className="w-full px-4 py-2.5 text-white bg-gray-900 font-semibold rounded-lg hover:bg-gray-800 disabled:opacity-50 transition-colors"
            >
              {loading
                ? "Uploading..."
                : isCurator
                  ? "Publish to Living Museum"
                  : "Submit for Curator Review"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
