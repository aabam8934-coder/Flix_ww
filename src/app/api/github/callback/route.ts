import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppUrl } from "@/lib/env";
import { exchangeGitHubCode, GitHubConnectionStorageError, githubRequest, saveGitHubConnection } from "@/lib/github";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CredentialEncryptionConfigError } from "@/lib/crypto";

type GitHubUser = { login: string; name: string | null };
type GitHubEmail = { email: string; primary: boolean; verified: boolean };

class GitHubSignInError extends Error {
  constructor(
    readonly stage: "github_code" | "github_profile" | "github_email" | "supabase_account" | "supabase_session" | "account_storage",
    message: string,
  ) {
    super(message);
  }
}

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
  let stage: GitHubSignInError["stage"] = "github_code";
  try {
    const token = await exchangeGitHubCode(code, new URL("/api/github/callback", appUrl).toString());
    stage = "github_profile";
    const identity = await githubRequest<GitHubUser>("/user", token);
    if (isAuthFlow) {
      stage = "github_email";
      const emails = await githubRequest<GitHubEmail[]>("/user/emails", token);
      const email = emails.find((item) => item.primary && item.verified)?.email;
      if (!email) throw new GitHubSignInError(
        "github_email",
        "Your GitHub account must have a verified primary email. Review GitHub's email settings and the OAuth permission, then try again.",
      );

      stage = "supabase_account";
      const admin = createSupabaseAdminClient();
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { name: identity.name ?? identity.login, avatar_url: `https://github.com/${identity.login}.png` },
      });
      if (createError && createError.code !== "email_exists" && createError.code !== "user_already_exists") {
        throw new GitHubSignInError("supabase_account", "FLIX could not create your account. Verify the Supabase service-role configuration.");
      }

      const { data: link, error: linkError } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });
      if (linkError || !link.properties?.hashed_token || !link.properties.verification_type) {
        throw new GitHubSignInError("supabase_session", "FLIX could not create a sign-in session. Check the Supabase Auth configuration.");
      }
      const supabase = await createSupabaseServerClient();
      const { error: sessionError } = await supabase.auth.verifyOtp({
        token_hash: link.properties.hashed_token,
        type: "magiclink",
      });
      if (sessionError) throw new GitHubSignInError(
        "supabase_session",
        "FLIX could not establish your session. Check the Supabase URL and anon key in Render.",
      );

      const userId = created.user?.id ?? link.user.id;
      if (!userId) throw new GitHubSignInError("supabase_account", "FLIX could not identify your account.");
      stage = "account_storage";
      await saveGitHubConnection(userId, identity.login, token);
      const response = NextResponse.redirect(new URL("/dashboard", appUrl));
      clearAuthCookies(response, appUrl.protocol === "https:");
      return response;
    }

    stage = "supabase_session";
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error("Sign in again before connecting GitHub.");
    stage = "account_storage";
    await saveGitHubConnection(user.id, identity.login, token);
    const response = NextResponse.redirect(new URL("/dashboard/github?connected=1", appUrl));
    clearAuthCookies(response, appUrl.protocol === "https:");
    return response;
  } catch (error) {
    const failureStage = error instanceof GitHubSignInError ? error.stage : stage;
    const message = error instanceof GitHubSignInError
      ? error.message
      : error instanceof CredentialEncryptionConfigError
        ? "GitHub was verified, but credential encryption is not configured. Add CREDENTIAL_ENCRYPTION_KEY in Render and retry sign-in."
        : error instanceof GitHubConnectionStorageError
          ? error.code
            ? `GitHub was verified, but Supabase could not save public.${error.table} (database error ${error.code}). Check that the migrations are applied and the service-role key has access.`
            : `GitHub was verified, but Supabase could not save public.${error.table}. Check that the migrations are applied and the service-role key has access.`
          : failureStage === "github_code"
            ? "GitHub could not complete authorization. Check the OAuth App client secret and callback URL in Render and GitHub."
            : failureStage === "github_profile"
              ? "FLIX could not read your GitHub profile. Revoke FLIX's GitHub authorization and try again."
              : failureStage === "github_email"
                ? "FLIX could not read your verified primary email. Check the GitHub OAuth App's user:email access and your GitHub email settings."
                : failureStage === "supabase_account"
                  ? "FLIX could not create or find your Supabase account. Verify the Supabase service-role key in Render."
                  : failureStage === "supabase_session"
                    ? "FLIX could not create your Supabase session. Verify the Supabase URL and anon key in Render."
                    : "FLIX could not save your GitHub connection. Check Render's CREDENTIAL_ENCRYPTION_KEY and Supabase database configuration.";
    console.error("GitHub OAuth callback failed", {
      stage: failureStage,
      error: error instanceof Error ? error.name : "UnknownError",
      code: error && typeof error === "object" && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined,
    });
    const response = NextResponse.redirect(new URL(
      isAuthFlow
        ? `/${flow}?error=${encodeURIComponent(message)}`
        : "/dashboard/settings?error=github-connect",
      appUrl,
    ));
    clearAuthCookies(response, appUrl.protocol === "https:");
    return response;
  }
}
