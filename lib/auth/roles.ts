import type { SupabaseClient } from "@supabase/supabase-js";

const REVIEWER_PROFILE_ROLES = new Set(["admin", "curator"]);
const REVIEWER_AUTHORITY_NAMES = new Set([
  "Platform Administrator",
  "Curator",
  "Family Head",
  "Ojhor",
  "Chief",
  "Traditional Ruler",
]);

/**
 * Checks whether the given authenticated user holds an admin/curator profile
 * role or an active scoped authority assignment.
 */
export async function checkIsReviewer(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const [{ data: profile }, { data: assignments }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", userId).maybeSingle(),
    supabase
      .from("authority_assignments")
      .select("status, authority_roles(name)")
      .eq("profile_id", userId)
      .eq("status", "active"),
  ]);

  if (profile?.role && REVIEWER_PROFILE_ROLES.has(profile.role)) {
    return true;
  }

  if (assignments && assignments.length > 0) {
    return assignments.some((a) => {
      const roleObj = Array.isArray(a.authority_roles)
        ? a.authority_roles[0]
        : a.authority_roles;
      return roleObj?.name && REVIEWER_AUTHORITY_NAMES.has(roleObj.name);
    });
  }

  return false;
}
