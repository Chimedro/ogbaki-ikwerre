"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Person } from "@/types/database";

export default function PersonEditor({ person }: { person: Person }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState(person.full_name);
  const [gender, setGender] = useState(person.gender || "");
  const [isLiving, setIsLiving] = useState(
    person.is_living !== undefined && person.is_living !== null
      ? person.is_living
      : !person.date_of_death,
  );
  const [dateOfBirth, setDateOfBirth] = useState(person.date_of_birth || "");
  const [dateOfDeath, setDateOfDeath] = useState(person.date_of_death || "");
  const [biography, setBiography] = useState(person.biography || "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");

    const supabase = createClient();
    const { error } = await supabase
      .from("people")
      .update({
        full_name: fullName.trim(),
        gender: gender || null,
        is_living: isLiving,
        date_of_birth: dateOfBirth || null,
        date_of_death: isLiving ? null : dateOfDeath || null,
        biography: biography.trim() || null,
      })
      .eq("id", person.id);

    setSaving(false);
    if (error) {
      setMessage("Error: " + error.message);
      return;
    }

    setMessage("Biography updated!");
    setOpen(false);
    router.refresh();
  };

  return (
    <div className="mt-6 pt-6 border-t border-gray-100">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">
          You have permission to update this biography.
        </span>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="text-xs font-semibold px-3 py-1.5 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
        >
          {open ? "Close Editor" : "Edit Biography & Details"}
        </button>
      </div>

      {message && (
        <div
          className={`mt-3 p-3 rounded-md text-xs font-medium ${
            message.includes("Error")
              ? "bg-red-50 text-red-800"
              : "bg-green-50 text-green-800"
          }`}
        >
          {message}
        </div>
      )}

      {open && (
        <form
          onSubmit={handleSave}
          className="mt-4 p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">
                Gender (Optional)
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
              >
                <option value="">Unspecified</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="is-living-toggle"
              type="checkbox"
              checked={isLiving}
              onChange={(e) => setIsLiving(e.target.checked)}
              className="h-4 w-4"
            />
            <label
              htmlFor="is-living-toggle"
              className="text-xs font-medium text-gray-700"
            >
              Living person (keeps birth date private by default)
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">
                Date of Birth (Optional)
              </label>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
              />
            </div>

            {!isLiving && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase">
                  Date of Passing (Optional)
                </label>
                <input
                  type="date"
                  value={dateOfDeath}
                  onChange={(e) => setDateOfDeath(e.target.value)}
                  className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase">
              Biography &amp; Legacy Notes
            </label>
            <textarea
              value={biography}
              onChange={(e) => setBiography(e.target.value)}
              rows={5}
              placeholder="Record their life story, contributions, and heritage..."
              className="w-full px-3 py-2 mt-1 border rounded-md text-sm text-black bg-white"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !fullName.trim()}
            className="px-5 py-2 bg-gray-900 text-white text-sm font-semibold rounded-md hover:bg-gray-800 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Biography"}
          </button>
        </form>
      )}
    </div>
  );
}
