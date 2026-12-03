"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { checkIsReviewer } from "@/lib/auth/roles";
import type { LineageNode, Organization } from "@/types/database";

type NodeOption = Pick<LineageNode, "id" | "name">;
type OrgOption = Pick<Organization, "id" | "name">;

export default function GovernanceAdminPage() {
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [organizations, setOrganizations] = useState<OrgOption[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // Org State
  const [orgName, setOrgName] = useState("");
  const [orgNodeId, setOrgNodeId] = useState("");
  const [orgType, setOrgType] = useState("community_meeting");
  const [activityStatus, setActivityStatus] = useState("active");
  const [orgDescription, setOrgDescription] = useState("");

  // Meeting State
  const [meetOrgId, setMeetOrgId] = useState("");
  const [meetTitle, setMeetTitle] = useState("");
  const [meetDate, setMeetDate] = useState("");
  const [meetLocation, setMeetLocation] = useState("");
  const [meetingType, setMeetingType] = useState("general_meeting");
  const [hostName, setHostName] = useState("");
  const [chairpersonName, setChairpersonName] = useState("");
  const [meetDesc, setMeetDesc] = useState("");

  // Project State
  const [projOrgId, setProjOrgId] = useState("");
  const [projTitle, setProjTitle] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projTarget, setProjTarget] = useState("");
  const [projectCategory, setProjectCategory] = useState("community_development");

  const fetchGovernanceData = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        isAuthenticated: false,
        isAuthorized: false,
        nodes: null as NodeOption[] | null,
        organizations: null as OrgOption[] | null,
      };
    }

    const authorized = await checkIsReviewer(supabase, user.id);
    if (!authorized) {
      return {
        isAuthenticated: true,
        isAuthorized: false,
        nodes: null,
        organizations: null,
      };
    }

    const [{ data: nodeData }, { data: orgData }] = await Promise.all([
      supabase.from("lineage_nodes").select("id, name").order("name"),
      supabase.from("organizations").select("id, name").order("name"),
    ]);

    return {
      isAuthenticated: true,
      isAuthorized: true,
      nodes: (nodeData as NodeOption[] | null) ?? null,
      organizations: (orgData as OrgOption[] | null) ?? null,
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchGovernanceData().then((data) => {
      if (cancelled) return;
      setIsAuthenticated(data.isAuthenticated);
      setIsAuthorized(data.isAuthorized);
      if (data.nodes) setNodes(data.nodes);
      if (data.organizations) setOrganizations(data.organizations);
      setInitializing(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchGovernanceData]);

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    const supabase = createClient();
    const { error } = await supabase.from("organizations").insert({
      name: orgName.trim(),
      org_type: orgType,
      activity_status: activityStatus,
      description: orgDescription.trim() || null,
      lineage_node_id: orgNodeId,
    });
    setLoading(false);
    if (error) setMessage("Error: " + error.message);
    else {
      setMessage("Organization created successfully!");
      setOrgName("");
      setOrgNodeId("");
      setOrgType("community_meeting");
      setActivityStatus("active");
      setOrgDescription("");
      const data = await fetchGovernanceData();
      if (data.organizations) setOrganizations(data.organizations);
    }
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    const parsedDate = new Date(meetDate);
    if (Number.isNaN(parsedDate.getTime())) {
      setMessage("Error: Please enter a valid meeting date and time.");
      setLoading(false);
      return;
    }

    const supabase = createClient();
    const { error } = await supabase.from("meetings").insert({
      organization_id: meetOrgId,
      title: meetTitle.trim(),
      meeting_date: parsedDate.toISOString(),
      location: meetLocation.trim() || null,
      meeting_type: meetingType,
      host_name: hostName.trim() || null,
      chairperson_name: chairpersonName.trim() || null,
      description: meetDesc.trim() || null,
      status: "scheduled",
    });
    setLoading(false);
    if (error) setMessage("Error: " + error.message);
    else {
      setMessage("Meeting scheduled successfully!");
      setMeetTitle("");
      setMeetDate("");
      setMeetLocation("");
      setMeetingType("general_meeting");
      setHostName("");
      setChairpersonName("");
      setMeetDesc("");
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    const supabase = createClient();
    const { error } = await supabase.from("projects").insert({
      organization_id: projOrgId,
      title: projTitle.trim(),
      description: projDesc.trim(),
      project_category: projectCategory,
      target_amount: projTarget ? parseFloat(projTarget) : null,
      status: "active",
    });
    setLoading(false);
    if (error) setMessage("Error: " + error.message);
    else {
      setMessage("Project launched successfully!");
      setProjTitle("");
      setProjDesc("");
      setProjTarget("");
      setProjectCategory("community_development");
    }
  };

  if (initializing) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
        Loading governance workspace...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-xl border border-gray-200 shadow-sm text-center space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Governance Administration
          </h1>
          <p className="text-sm text-gray-600">
            Sign in with an authorized account to manage community bodies,
            meetings, and projects.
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
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-xl border border-red-200 shadow-sm text-center space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Administrator Access Required
          </h1>
          <p className="text-sm text-gray-600">
            This governance workspace is restricted to authorized Ogbaki
            administrators.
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

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-6">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              Governance & Community Life
            </h1>
            <p className="text-gray-600 mt-1">
              Establish organizations, schedule assemblies with hosts and chairs,
              and launch community development projects.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
            <Link
              href="/organizations"
              className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            >
              Organizations
            </Link>
            <Link
              href="/meetings"
              className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            >
              Meetings Hall
            </Link>
            <Link
              href="/leadership"
              className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            >
              Leadership
            </Link>
            <Link
              href="/projects"
              className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            >
              Projects
            </Link>
            <Link
              href="/admin"
              className="px-3 py-1.5 rounded-lg bg-gray-900 text-white hover:bg-gray-800"
            >
              Back to Admin
            </Link>
          </div>
        </div>

        {message && (
          <div
            className={`p-4 rounded-md text-sm font-medium ${
              message.includes("Error")
                ? "bg-red-50 text-red-800"
                : "bg-green-50 text-green-800"
            }`}
          >
            {message}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Create Organization */}
          <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
            <h2 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">
              1. Establish Body
            </h2>
            <form onSubmit={handleCreateOrg} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Organization Name *
                </label>
                <input
                  type="text"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g., Worlu Family Meeting"
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Link to Community Node *
                </label>
                <select
                  value={orgNodeId}
                  onChange={(e) => setOrgNodeId(e.target.value)}
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm bg-white"
                  required
                >
                  <option value="" disabled>
                    Select a node...
                  </option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Body Type
                  </label>
                  <select
                    value={orgType}
                    onChange={(e) => setOrgType(e.target.value)}
                    className="w-full px-2.5 py-2 mt-1 border rounded-md text-black text-sm bg-white"
                  >
                    <option value="community_meeting">Community Meeting</option>
                    <option value="council">Traditional Council</option>
                    <option value="women">Women&apos;s Wing</option>
                    <option value="youth">Youth Body</option>
                    <option value="cultural">Cultural Society</option>
                    <option value="association">Diaspora / Association</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Activity Status
                  </label>
                  <select
                    value={activityStatus}
                    onChange={(e) => setActivityStatus(e.target.value)}
                    className="w-full px-2.5 py-2 mt-1 border rounded-md text-black text-sm bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="reviving">Reviving</option>
                    <option value="occasional">Occasional</option>
                    <option value="irregular">Irregular</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Mandate & Description
                </label>
                <textarea
                  value={orgDescription}
                  onChange={(e) => setOrgDescription(e.target.value)}
                  rows={2}
                  placeholder="Purpose, gathering schedule, or membership scope..."
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !orgName.trim() || !orgNodeId}
                className="w-full py-2.5 bg-gray-900 text-white text-sm font-semibold rounded-md hover:bg-gray-800 disabled:opacity-50"
              >
                Create Body
              </button>
            </form>
          </div>

          {/* Schedule Meeting */}
          <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
            <h2 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">
              2. Schedule Meeting
            </h2>
            <form onSubmit={handleCreateMeeting} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Hosting Organization *
                </label>
                <select
                  value={meetOrgId}
                  onChange={(e) => setMeetOrgId(e.target.value)}
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm bg-white"
                  required
                >
                  <option value="" disabled>
                    Select an organization...
                  </option>
                  {organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Meeting Title *
                </label>
                <input
                  type="text"
                  value={meetTitle}
                  onChange={(e) => setMeetTitle(e.target.value)}
                  placeholder="e.g., End of Year Gathering"
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Meeting Type
                  </label>
                  <select
                    value={meetingType}
                    onChange={(e) => setMeetingType(e.target.value)}
                    className="w-full px-2.5 py-2 mt-1 border rounded-md text-black text-sm bg-white"
                  >
                    <option value="general_meeting">General Meeting</option>
                    <option value="representative_meeting">
                      Representative Meeting
                    </option>
                    <option value="council_meeting">Council of Chiefs</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Date & Time *
                  </label>
                  <input
                    type="datetime-local"
                    value={meetDate}
                    onChange={(e) => setMeetDate(e.target.value)}
                    className="w-full px-2.5 py-2 mt-1 border rounded-md text-black text-sm"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Rotating Host
                  </label>
                  <input
                    type="text"
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder="e.g., Chief Worlu Family"
                    className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Chairperson
                  </label>
                  <input
                    type="text"
                    value={chairpersonName}
                    onChange={(e) => setChairpersonName(e.target.value)}
                    placeholder="Presiding Chair"
                    className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Location
                </label>
                <input
                  type="text"
                  value={meetLocation}
                  onChange={(e) => setMeetLocation(e.target.value)}
                  placeholder="e.g., Ogbaki Town Hall"
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Notes / Focus
                </label>
                <textarea
                  value={meetDesc}
                  onChange={(e) => setMeetDesc(e.target.value)}
                  rows={2}
                  placeholder="Brief focus or attendance instructions..."
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !meetOrgId}
                className="w-full py-2.5 bg-green-700 text-white text-sm font-semibold rounded-md hover:bg-green-800 disabled:opacity-50"
              >
                Schedule Meeting
              </button>
            </form>
          </div>

          {/* Launch Project */}
          <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
            <h2 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">
              3. Launch Project
            </h2>
            <form onSubmit={handleCreateProject} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Sponsoring Organization *
                </label>
                <select
                  value={projOrgId}
                  onChange={(e) => setProjOrgId(e.target.value)}
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm bg-white"
                  required
                >
                  <option value="" disabled>
                    Select an organization...
                  </option>
                  {organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Project Title *
                </label>
                <input
                  type="text"
                  value={projTitle}
                  onChange={(e) => setProjTitle(e.target.value)}
                  placeholder="e.g., Preserve Our Fathers Archive"
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Category
                </label>
                <select
                  value={projectCategory}
                  onChange={(e) => setProjectCategory(e.target.value)}
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm bg-white"
                >
                  <option value="community_development">
                    Community Development
                  </option>
                  <option value="heritage_preservation">
                    Heritage &amp; Ancestor Archive
                  </option>
                  <option value="youth_education">
                    Youth &amp; Education Fund
                  </option>
                  <option value="welfare">Welfare &amp; Support</option>
                  <option value="language">Language Preservation</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Description *
                </label>
                <textarea
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Funding Target (₦)
                </label>
                <input
                  type="number"
                  value={projTarget}
                  onChange={(e) => setProjTarget(e.target.value)}
                  placeholder="e.g., 500000"
                  className="w-full px-3 py-2 mt-1 border rounded-md text-black text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !projOrgId}
                className="w-full py-2.5 bg-orange-600 text-white text-sm font-semibold rounded-md hover:bg-orange-700 disabled:opacity-50"
              >
                Launch Project
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
