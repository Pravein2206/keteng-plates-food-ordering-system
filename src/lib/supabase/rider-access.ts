import type { SupabaseClient, User } from "@supabase/supabase-js";

export function isRiderUser(user: User | null): user is User {
  return !!user?.id && user.app_metadata?.role === "rider";
}

export async function getRider(client: SupabaseClient): Promise<User | null> {
  // Validate with Supabase Auth on every request, including after a session expires.
  const { data, error } = await client.auth.getUser();
  return !error && isRiderUser(data.user) ? data.user : null;
}
