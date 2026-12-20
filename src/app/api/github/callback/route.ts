import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppUrl } from "@/lib/env";
import { exchangeGitHubCode, githubRequest, saveGitHubConnection } from "@/lib/github";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type GitHubUser = { login: string; name: string | null };
type GitHubEmail = { email: string; primary: boolean; verified: boolean };

function statesMatch(expected: string, actual: string) {
  return Boolean(expected && actual && expected.length === actual.length &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(actual)));
}

function clearAuthCookies(response: NextResponse, secure: boolean) {
  const options = { httpOnly: true, secure, sameSite: "lax" as const, maxAge: 0 };
  response.cookies.set("flix_github_auth_state", "", { ...options, path: "/api/github/callback" });
  response.cookies.set("flix_github_auth_flow", "", { ...options, path: "/api/github/callback" });
  response.cookies.set("flix_github_state", "", { ...options, path: "/" });
}

export async function GET(request: NextRequest) {
  const appUrl = getAppUrl();
  const state = request.nextUrl.searchParams.get("state") ?? "";
  const authState = request.cookies.get("flix_github_auth_state")?.value ?? "";
  const connectState = request.cookies.get("flix_github_state")?.value ?? "";
  const isAuthFlow = Boolean(authState);
  const expectedState = isAuthFlow ? authState : connectState;
  const flow = request.cookies.get("flix_github_auth_flow")?.value === "signup" ? "signup" : "login";
  const code = request.nextUrl.searchParams.get("code");
  if (!statesMatch(state, expectedState) || !code) {
    const response = NextResponse.redirect(new URL(
      isAuthFlow
        ? `/${flow}?error=${encodeURIComponent("GitHub authorization could not be verified. Please try again.")}`
        : "/dashboard/settings?error=github-callback",
      appUrl,
    ));
    clearAuthCookies(response, appUrl.protocol === "https:");
    return response;
  }
  try {
    const token = await exchangeGitHubCode(code, new URL("/api/github/callback", appUrl).toString());
    const identity = await githubRequest<GitHubUser>("/user", token);
    if (isAuthFlow) {
      const emails = await githubRequest<GitHubEmail[]>("/user/emails", token);
      const email = emails.find((item) => item.primary && item.verified)?.email;
      if (!email) throw new Error("A verified primary email address is required on your GitHub account.");

      const admin = createSupabaseAdminClient();
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { name: identity.name ?? identity.login, avatar_url: `https://github.com/${identity.login}.png` },
      });
      if (createError && createError.code !== "email_exists" && createError.code !== "user_already_exists") {
        throw new Error("Unable to create your FLIX account.");
      }

      const { data: link, error: linkError } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });
      if (linkError || !link.properties?.hashed_token || !link.properties.verification_type) {
        throw new Error("Unable to start a secure FLIX session.");
      }
      const supabase = await createSupabaseServerClient();
      const { error: sessionError } = await supabase.auth.verifyOtp({
        token_hash: link.properties.hashed_token,
        type: "magiclink",
      });
      if (sessionError) throw new Error("Unable to establish a secure FLIX session.");

      const { data: authUser, error: userError } = await admin.auth.admin.getUserById(
        created.user?.id ?? link.user.id,
      );
      if (userError || !authUser.user) throw new Error("Unable to load your FLIX account.");
      await saveGitHubConnection(authUser.user.id, identity.login, token);
      const response = NextResponse.redirect(new URL("/dashboard", appUrl));
      clearAuthCookies(response, appUrl.protocol === "https:");
      return response;
    }

    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error("Sign in again before connecting GitHub.");
    await saveGitHubConnection(user.id, identity.login, token);
    const response = NextResponse.redirect(new URL("/dashboard/github?connected=1", appUrl));
    clearAuthCookies(response, appUrl.protocol === "https:");
    return response;
  } catch {
    const response = NextResponse.redirect(new URL(
      isAuthFlow
        ? `/${flow}?error=${encodeURIComponent("GitHub sign-in failed. Check that your account has a verified primary email and try again.")}`
        : "/dashboard/settings?error=github-connect",
      appUrl,
    ));
    clearAuthCookies(response, appUrl.protocol === "https:");
    return response;
  }
}
