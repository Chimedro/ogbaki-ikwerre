"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { unwrapRelation, type Project } from "@/types/database";

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadProjects() {
      const supabase = createClient();
      const { data } = await supabase
        .from("projects")
        .select("*, organizations(name, lineage_nodes(name, slug))")
        .order("created_at", { ascending: false });

      if (!cancelled && data) setProjects(data as Project[]);
    }
    loadProjects();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (
        categoryFilter &&
        (p.project_category || "community_development") !== categoryFilter
      ) {
        return false;
      }
      if (statusFilter && (p.status || "active") !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [projects, categoryFilter, statusFilter]);

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-6">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold text-gray-900">
              Community &amp; Legacy Projects
            </h1>
            <p className="text-gray-600 mt-2 max-w-2xl">
              Preservation initiatives, infrastructure developments, youth
              scholarships, and community funds led by Iwhuruohna organizations.
            </p>
          </div>
          <Link
            href="/admin/governance"
            className="px-4 py-2 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-gray-800 text-center"
          >
            Launch Project
          </Link>
        </div>

        {/* Filters */}
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col sm:flex-row gap-4">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white"
          >
            <option value="">All Project Categories</option>
            <option value="community_development">Community Development</option>
            <option value="heritage_preservation">
              Heritage &amp; Ancestor Archive
            </option>
            <option value="youth_education">
              Youth &amp; Education Fund
            </option>
            <option value="welfare">Welfare &amp; Support</option>
            <option value="language">Language Preservation</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="planned">Planned</option>
            <option value="completed">Completed</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white p-12 text-center rounded-xl border border-gray-200">
            <p className="text-gray-500">
              No projects match your current filter.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {filtered.map((project) => {
              const org = unwrapRelation(project.organizations);
              const impactNode = unwrapRelation(org?.lineage_nodes);
              const target = project.target_amount ?? 0;
              const collected = project.collected_amount ?? 0;
              const percentFunded =
                target > 0
                  ? Math.min(100, Math.round((collected / target) * 100))
                  : 0;

              return (
                <div
                  key={project.id}
                  className="bg-white p-8 rounded-xl border border-gray-200 shadow-sm flex flex-col h-full"
                >
                  <div className="mb-4">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                        {org?.name}
                      </span>
                      <span className="text-[10px] px-2.5 py-0.5 bg-gray-100 text-gray-700 rounded-full font-bold uppercase">
                        {project.status || "active"}
                      </span>
                    </div>
                    <h2 className="text-2xl font-bold text-gray-900">
                      {project.title}
                    </h2>
                    <p className="text-xs text-gray-500 uppercase tracking-wide mt-1">
                      {(
                        project.project_category || "community_development"
                      ).replace(/_/g, " ")}
                    </p>
                    {impactNode?.name && (
                      <p className="text-sm text-gray-500 mt-1">
                        📍 Impact area: {impactNode.name}
                      </p>
                    )}
                  </div>

                  <p className="text-gray-700 mb-8 flex-grow whitespace-pre-wrap line-clamp-4">
                    {project.description}
                  </p>

                  {target > 0 && (
                    <div className="mt-auto pt-6 border-t border-gray-100">
                      <div className="flex justify-between items-end mb-2">
                        <span className="text-sm font-medium text-gray-500">
                          Funding Target
                        </span>
                        <span className="text-xl font-bold text-green-700">
                          ₦{target.toLocaleString()}
                        </span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2.5">
                        <div
                          className="bg-green-600 h-2.5 rounded-full transition-all"
                          style={{ width: `${percentFunded}%` }}
                        ></div>
                      </div>
                      <p className="text-xs text-gray-500 mt-2 text-right">
                        ₦{collected.toLocaleString()} raised ({percentFunded}%
                        Funded)
                      </p>
                    </div>
                  )}

                  <Link
                    href={`/projects/${project.id}`}
                    className="w-full mt-6 py-3 bg-gray-900 text-white text-center font-bold rounded-lg hover:bg-gray-800 transition-colors"
                  >
                    View Updates &amp; Contribute &rarr;
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
