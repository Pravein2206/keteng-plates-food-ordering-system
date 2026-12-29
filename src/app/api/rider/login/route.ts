import { signInTeamMember } from "@/lib/supabase/team-login";

export async function POST(request: Request) {
  return signInTeamMember(request, "rider");
}
