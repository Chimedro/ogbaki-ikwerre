"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  unwrapRelation,
  type Business,
  type LineageNode,
} from "@/types/database";

type NodeOption = Pick<LineageNode, "id" | "name">;

export default function MarketplacePage() {
  const supabase = useMemo(() => createClient(), []);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [nodeFilter, setNodeFilter] = useState("all");
  const [presenceFilter, setPresenceFilter] = useState<
    "all" | "homeland" | "diaspora"
  >("all");

  // Form State
  const [name, setName] = useState("");
  const [businessType, setBusinessType] = useState("professional");
  const [description, setDescription] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [website, setWebsite] = useState("");
  const [location, setLocation] = useState("");
  const [isDiaspora, setIsDiaspora] = useState(false);
  const [nodeId, setNodeId] = useState("");

  const fetchMarketplaceData = useCallback(async () => {
    const [{ data: authData }, { data: bizData }, { data: nodeData }] =
      await Promise.all([
        supabase.auth.getUser(),
        supabase
          .from("businesses")
          .select("*, profiles(display_name), lineage_nodes(name)")
          .order("created_at", { ascending: false }),
        supabase.from("lineage_nodes").select("id, name").order("name"),
      ]);

    return {
      userId: authData.user?.id ?? null,
      businesses: (bizData as Business[] | null) ?? [],
      nodes: (nodeData as NodeOption[] | null) ?? [],
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchMarketplaceData().then((data) => {
      if (cancelled) return;
      setCurrentUserId(data.userId);
      setBusinesses(data.businesses);
      setNodes(data.nodes);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchMarketplaceData]);

  const handleRegisterBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    if (!currentUserId) {
      setMessage("Error: You must be logged in to list a business.");
      setLoading(false);
      return;
    }

    const { error } = await supabase.from("businesses").insert({
      name: name.trim(),
      business_type: businessType,
      description: description.trim(),
      contact_info: contactInfo.trim(),
      website: website.trim() || null,
      location: location.trim(),
      is_diaspora: isDiaspora,
      lineage_node_id: nodeId || null,
      owner_id: currentUserId,
    });

    setLoading(false);
    if (error) {
      setMessage("Error: " + error.message);
    } else {
      setMessage("Business listed successfully!");
      setName("");
      setDescription("");
      setContactInfo("");
      setWebsite("");
      setLocation("");
      setIsDiaspora(false);
      setNodeId("");
      const data = await fetchMarketplaceData();
      setBusinesses(data.businesses);
    }
  };

  const filtered = businesses.filter((biz) => {
    if (typeFilter !== "all" && biz.business_type !== typeFilter) return false;
    if (nodeFilter !== "all") {
      if (nodeFilter === "general" && biz.lineage_node_id !== null) {
        return false;
      }
      if (nodeFilter !== "general" && biz.lineage_node_id !== nodeFilter) {
        return false;
      }
    }
    if (presenceFilter === "diaspora" && !biz.is_diaspora) return false;
    if (presenceFilter === "homeland" && biz.is_diaspora) return false;

    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      biz.name.toLowerCase().includes(q) ||
      biz.description.toLowerCase().includes(q) ||
      biz.location.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-12">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700 mb-2">
            Ikwerre Enterprise &amp; Trade Network
          </p>
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            Business &amp; Marketplace
          </h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            Discover and patronize Iwhuruohna artisans, professionals, farms,
            and diaspora-owned enterprises.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
          {/* Left Column: Register Business Form */}
          <div className="lg:col-span-1">
            <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs sticky top-24">
              <h2 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">
                List Your Business
              </h2>

              {message && (
                <div
                  className={`p-3 mb-4 rounded-md text-sm font-medium ${
                    message.includes("Error")
                      ? "bg-red-50 text-red-800"
                      : "bg-green-50 text-green-800"
                  }`}
                >
                  {message}
                </div>
              )}

              <form onSubmit={handleRegisterBusiness} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Business Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Eliozu Construction Co."
                    className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Category
                    </label>
                    <select
                      value={businessType}
                      onChange={(e) => setBusinessType(e.target.value)}
                      className="w-full px-2.5 py-2 mt-1 border rounded-lg text-black text-sm bg-white"
                    >
                      <option value="artisan">Artisan / Trade</option>
                      <option value="professional">Professional Service</option>
                      <option value="creative">Creative / Arts</option>
                      <option value="farmer">Agriculture / Farming</option>
                      <option value="restaurant">Restaurant / Food</option>
                      <option value="retail">Retail / Shop</option>
                      <option value="technology">Technology / Digital</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Community Link
                    </label>
                    <select
                      value={nodeId}
                      onChange={(e) => setNodeId(e.target.value)}
                      className="w-full px-2.5 py-2 mt-1 border rounded-lg text-black text-sm bg-white"
                    >
                      <option value="">General Iwhuruohna</option>
                      {nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Location / City *
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g., Port Harcourt or London, UK"
                    className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                    required
                  />
                </div>

                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={isDiaspora}
                    onChange={(e) => setIsDiaspora(e.target.checked)}
                    className="rounded border-gray-300"
                  />
                  Ikwerre Diaspora-owned business
                </label>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Contact Information *
                  </label>
                  <input
                    type="text"
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="Phone or Email"
                    className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Website (Optional)
                  </label>
                  <input
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Products / Services *
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    placeholder="What do you offer?"
                    className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                >
                  {loading ? "Listing..." : "List Business"}
                </button>
              </form>
            </div>
          </div>

          {/* Right Column: Filterable Directory */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search business or city..."
                className="sm:col-span-2 md:col-span-1 rounded-xl border border-gray-300 px-3 py-2 text-sm text-black"
              />
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-black bg-white"
              >
                <option value="all">All Categories</option>
                <option value="artisan">Artisan / Trade</option>
                <option value="professional">Professional</option>
                <option value="creative">Creative / Arts</option>
                <option value="farmer">Agriculture</option>
                <option value="restaurant">Food &amp; Catering</option>
                <option value="retail">Retail</option>
                <option value="technology">Technology</option>
              </select>
              <select
                value={nodeFilter}
                onChange={(e) => setNodeFilter(e.target.value)}
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-black bg-white"
              >
                <option value="all">All Communities</option>
                <option value="general">General Iwhuruohna</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
              <select
                value={presenceFilter}
                onChange={(e) =>
                  setPresenceFilter(
                    e.target.value as "all" | "homeland" | "diaspora"
                  )
                }
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-black bg-white"
              >
                <option value="all">Homeland &amp; Diaspora</option>
                <option value="homeland">Homeland Based</option>
                <option value="diaspora">Diaspora Owned</option>
              </select>
            </div>

            {filtered.length === 0 ? (
              <div className="bg-white p-12 text-center rounded-2xl border border-gray-200">
                <p className="text-gray-500">
                  No businesses match your current filters.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {filtered.map((biz) => {
                  const node = unwrapRelation(biz.lineage_nodes);
                  const owner = unwrapRelation(biz.profiles);
                  return (
                    <div
                      key={biz.id}
                      className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs hover:shadow-md transition-shadow flex flex-col h-full"
                    >
                      <div className="flex justify-between items-start gap-2 mb-3">
                        <h3 className="text-xl font-bold text-gray-900 line-clamp-1">
                          {biz.name}
                        </h3>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {biz.is_diaspora && (
                            <span className="px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded-md text-[10px] font-bold uppercase">
                              Diaspora
                            </span>
                          )}
                          <span className="px-2 py-1 bg-gray-100 text-gray-600 rounded-md text-[11px] font-bold uppercase tracking-wider">
                            {biz.business_type}
                          </span>
                        </div>
                      </div>

                      <p className="text-sm text-gray-600 mb-4 flex-grow line-clamp-3">
                        {biz.description}
                      </p>

                      <div className="space-y-1.5 mt-auto pt-4 border-t border-gray-100 text-sm">
                        <p className="flex items-center gap-2 text-gray-700">
                          <span>📍</span> {biz.location}
                        </p>
                        <p className="flex items-center gap-2 text-gray-700">
                          <span>📞</span> {biz.contact_info}
                        </p>
                        {biz.website && (
                          <p className="truncate">
                            <a
                              href={biz.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-700 hover:underline text-xs font-semibold"
                            >
                              🌐 Visit Website &rarr;
                            </a>
                          </p>
                        )}
                        <div className="flex items-center justify-between pt-2 text-xs text-gray-500">
                          <span>
                            {node?.name
                              ? `🌍 ${node.name}`
                              : "General Iwhuruohna"}
                          </span>
                          {owner?.display_name && (
                            <span>By {owner.display_name}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
