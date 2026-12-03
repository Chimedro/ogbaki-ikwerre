"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";

interface ProfileEditorProps {
  userId: string;
  userEmail: string;
  initialProfile: Profile | null;
  linkedPerson: { id: string; full_name: string } | null;
}

export default function ProfileEditor({
  userId,
  userEmail,
  initialProfile,
  linkedPerson,
}: ProfileEditorProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(!initialProfile);
  const [displayName, setDisplayName] = useState(
    initialProfile?.display_name || "",
  );
  const [username, setUsername] = useState(initialProfile?.username || "");
  const [bio, setBio] = useState(initialProfile?.bio || "");
  const [currentLocation, setCurrentLocation] = useState(
    initialProfile?.current_location || ""
  );
  const [profession, setProfession] = useState(
    initialProfile?.profession || ""
  );
  const [isDiaspora, setIsDiaspora] = useState(
    Boolean(initialProfile?.is_diaspora)
  );
  const [isMentor, setIsMentor] = useState(
    Boolean(initialProfile?.is_mentor)
  );
  const [mentorTopics, setMentorTopics] = useState(
    initialProfile?.mentor_topics || ""
  );
  const [openToHelp, setOpenToHelp] = useState(
    initialProfile?.open_to_help || ""
  );
  const [avatarUrl, setAvatarUrl] = useState(initialProfile?.avatar_url || "");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [linkingPerson, setLinkingPerson] = useState(false);
  const [message, setMessage] = useState("");

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");

    const supabase = createClient();
    let nextAvatarUrl = avatarUrl.trim() || null;

    if (avatarFile) {
      const parts = avatarFile.name.split(".");
      const fileExt = parts.length > 1 ? parts.pop() : "png";
      const fileName = `${userId}-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(fileName, avatarFile, { upsert: true });

      if (uploadError) {
        setSaving(false);
        setMessage("Error uploading photo: " + uploadError.message);
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("avatars").getPublicUrl(fileName);
      nextAvatarUrl = publicUrl;
      setAvatarUrl(publicUrl);
    }

    const cleanUsername = username.trim().toLowerCase().replace(/^@/, "");

    let { error } = await supabase.from("profiles").upsert({
      id: userId,
      display_name: displayName.trim() || null,
      username: cleanUsername || null,
      avatar_url: nextAvatarUrl,
      bio: bio.trim() || null,
      current_location: currentLocation.trim() || null,
      profession: profession.trim() || null,
      is_diaspora: isDiaspora,
      is_mentor: isMentor,
      mentor_topics: mentorTopics.trim() || null,
      open_to_help: openToHelp.trim() || null,
      updated_at: new Date().toISOString(),
    });

    // Fallback smoothly if V12 SQL columns are not added yet
    if (error && error.message.toLowerCase().includes("column")) {
      const retry = await supabase.from("profiles").upsert({
        id: userId,
        display_name: displayName.trim() || null,
        username: cleanUsername || null,
        avatar_url: nextAvatarUrl,
        bio: bio.trim() || null,
        current_location: currentLocation.trim() || null,
        profession: profession.trim() || null,
        is_diaspora: isDiaspora,
        updated_at: new Date().toISOString(),
      });
      error = retry.error;
    }

    setSaving(false);
    if (error) {
      setMessage("Error: " + error.message);
      return;
    }

    setAvatarFile(null);
    setMessage("Profile saved!");
    setEditing(false);
    router.refresh();
  };

  const handleCreateLinkedPerson = async () => {
    setLinkingPerson(true);
    setMessage("");

    const supabase = createClient();
    const nameToUse =
      displayName.trim() || userEmail.split("@")[0] || "Community Member";

    const { error } = await supabase.from("people").insert({
      full_name: nameToUse,
      biography: bio.trim() || null,
      profile_id: userId,
      created_by: userId,
    });

    setLinkingPerson(false);
    if (error) {
      setMessage("Error linking person record: " + error.message);
      return;
    }

    setMessage("Cultural person record created and linked to your account!");
    router.refresh();
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  return (
    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-5">
      <div className="flex items-center justify-between border-b pb-3">
        <h2 className="text-xl font-bold text-gray-900">Identity &amp; Account</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditing((prev) => !prev)}
            className="text-xs font-semibold px-3 py-1.5 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
          >
            {editing ? "Cancel" : "Edit Profile"}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="text-xs font-semibold px-3 py-1.5 rounded-md bg-red-50 text-red-700 hover:bg-red-100"
          >
            Sign Out
          </button>
        </div>
      </div>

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

      {editing ? (
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide">
              Profile Photo
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  setAvatarFile(e.target.files[0]);
                }
              }}
              className="w-full px-3 py-2 mt-1 border rounded-md text-xs text-gray-700 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:bg-gray-100 file:text-gray-700"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., Godspower Worlu"
              className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g., godspower"
              className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide">
              About Me
            </label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={3}
              placeholder="Share your connection to Iwhuruohna..."
              className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide">
                Current City / Country
              </label>
              <input
                type="text"
                value={currentLocation}
                onChange={(e) => setCurrentLocation(e.target.value)}
                placeholder="e.g., Port Harcourt or Houston, TX"
                className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide">
                Profession / Field
              </label>
              <input
                type="text"
                value={profession}
                onChange={(e) => setProfession(e.target.value)}
                placeholder="e.g., Civil Engineer, Educator"
                className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
            <input
              type="checkbox"
              checked={isDiaspora}
              onChange={(e) => setIsDiaspora(e.target.checked)}
              className="rounded border-gray-300"
            />
            I currently live in the Diaspora (outside Rivers State)
          </label>

          <div className="rounded-lg border border-purple-200 bg-purple-50/60 p-3 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-bold text-purple-950 cursor-pointer">
              <input
                type="checkbox"
                checked={isMentor}
                onChange={(e) => setIsMentor(e.target.checked)}
                className="rounded border-purple-300"
              />
              Open to Mentor Youths &amp; Appear in Mentors Directory
            </label>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700">
                Topics You Mentor On
              </label>
              <input
                type="text"
                value={mentorTopics}
                onChange={(e) => setMentorTopics(e.target.value)}
                placeholder="e.g., Software Tech, Music Production, Business"
                className="w-full px-2.5 py-1.5 mt-1 border rounded-md text-xs text-black bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700">
                Quick Help You Can Offer
              </label>
              <input
                type="text"
                value={openToHelp}
                onChange={(e) => setOpenToHelp(e.target.value)}
                placeholder="e.g., CV Review, Portfolio Feedback, Study Guidance"
                className="w-full px-2.5 py-1.5 mt-1 border rounded-md text-xs text-black bg-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2 bg-gray-900 text-white text-sm font-semibold rounded-md hover:bg-gray-800 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </form>
      ) : (
        <div className="space-y-2 text-sm text-gray-600">
          <p>
            <span className="font-semibold text-gray-900">Email:</span>{" "}
            {userEmail}
          </p>
          <p>
            <span className="font-semibold text-gray-900">Display Name:</span>{" "}
            {initialProfile?.display_name || "Not set yet"}
          </p>
          <p>
            <span className="font-semibold text-gray-900">Username:</span>{" "}
            {initialProfile?.username ? `@${initialProfile.username}` : "Not set"}
          </p>
          {(initialProfile?.current_location || initialProfile?.is_diaspora) && (
            <p>
              <span className="font-semibold text-gray-900">Presence:</span>{" "}
              {initialProfile?.current_location || "Specified"}{" "}
              {initialProfile?.is_diaspora ? "(Diaspora)" : "(Homeland)"}
            </p>
          )}
          {initialProfile?.profession && (
            <p>
              <span className="font-semibold text-gray-900">Profession:</span>{" "}
              {initialProfile.profession}
            </p>
          )}
          {initialProfile?.is_mentor && (
            <div className="mt-2 rounded-lg bg-purple-50 border border-purple-200 px-3 py-2 text-xs text-purple-950 space-y-0.5">
              <p className="font-bold">🧭 Active Youth Mentor</p>
              {initialProfile.mentor_topics && (
                <p>Mentors on: {initialProfile.mentor_topics}</p>
              )}
              {initialProfile.open_to_help && (
                <p>Offers help: {initialProfile.open_to_help}</p>
              )}
            </div>
          )}
          {initialProfile?.role && initialProfile.role !== "member" && (
            <p>
              <span className="font-semibold text-gray-900">Role:</span>{" "}
              <span className="uppercase text-xs px-2 py-0.5 bg-blue-50 text-blue-700 rounded font-semibold">
                {initialProfile.role}
              </span>
            </p>
          )}
        </div>
      )}

      {/* Link Account to Cultural Person Record */}
      <div className="pt-4 border-t border-gray-100">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
          Cultural Person Record
        </p>
        {linkedPerson ? (
          <div className="flex items-center justify-between p-3 bg-blue-50 border border-blue-100 rounded-lg">
            <div>
              <p className="text-sm font-bold text-blue-900">
                {linkedPerson.full_name}
              </p>
              <p className="text-xs text-blue-700">Linked to your account</p>
            </div>
            <Link
              href={`/people/${linkedPerson.id}`}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              View Bio &rarr;
            </Link>
          </div>
        ) : (
          <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg space-y-2">
            <p className="text-xs text-gray-600">
              Your account isn&apos;t linked to a person record yet. Create yours
              to connect directly to your family tree and lineage.
            </p>
            <button
              type="button"
              disabled={linkingPerson}
              onClick={handleCreateLinkedPerson}
              className="w-full py-2 bg-blue-600 text-white text-xs font-semibold rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {linkingPerson ? "Creating..." : "Create My Person Record"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
