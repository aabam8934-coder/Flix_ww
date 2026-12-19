import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppUrl } from "@/lib/env";
import { exchangeGitHubCode, githubRequest, saveGitHubConnection } from "@/lib/github";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type GitHubUser = { login: string };

export async function GET(request: NextRequest) {
  const appUrl = getAppUrl();
  const state = request.nextUrl.searchParams.get("state") ?? "";
  const storedState = request.cookies.get("flix_github_state")?.value ?? "";
  const code = request.nextUrl.searchParams.get("code");
  if (!state || !storedState || state.length !== storedState.length ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(storedState)) || !code) {
    return NextResponse.redirect(new URL("/dashboard/settings?error=github-callback", appUrl));
  }
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error("Sign in again before connecting GitHub.");
    const token = await exchangeGitHubCode(code, new URL("/api/github/callback", appUrl).toString());
    const identity = await githubRequest<GitHubUser>("/user", token);
    await saveGitHubConnection(user.id, identity.login, token);
    const response = NextResponse.redirect(new URL("/dashboard/github?connected=1", appUrl));
    response.cookies.delete("flix_github_state");
    return response;
  } catch {
    const response = NextResponse.redirect(new URL("/dashboard/settings?error=github-connect", appUrl));
    response.cookies.delete("flix_github_state");
    return response;
  }
}
