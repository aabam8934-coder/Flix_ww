import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppUrl } from "@/lib/env";
import { githubAppJwt, githubRequest, saveInstallation } from "@/lib/github";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Installation = { account: { login: string } };

export async function GET(request: NextRequest) {
  const appUrl = getAppUrl();
  const state = request.nextUrl.searchParams.get("state") ?? "";
  const cookieState = request.cookies.get("flix_github_install_state")?.value ?? "";
  const id = Number(request.nextUrl.searchParams.get("installation_id"));
  const response = NextResponse.redirect(new URL("/dashboard/github?connected=1", appUrl));
  response.cookies.delete("flix_github_install_state");
  try {
    if (!state || !cookieState || state.length !== cookieState.length ||
        !timingSafeEqual(Buffer.from(state), Buffer.from(cookieState)) || !Number.isSafeInteger(id) || id <= 0) {
      throw new Error("Invalid GitHub App installation callback.");
    }
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error("Sign in again before connecting GitHub.");
    const admin = createSupabaseAdminClient();
    const { data: connection, error: connectionError } = await admin.from("github_connections")
      .select("github_login").eq("user_id", user.id).maybeSingle();
    if (connectionError || !connection) throw new Error("Connect your GitHub account before installing the FLIX App.");
    const installation = await githubRequest<Installation>(
      `/app/installations/${id}`, await githubAppJwt(),
    );
    if (installation.account.login.toLowerCase() !== connection.github_login.toLowerCase()) {
      throw new Error("The GitHub App must be installed for the connected GitHub account.");
    }
    await saveInstallation(user.id, id);
    return response;
  } catch {
    return NextResponse.redirect(new URL("/dashboard/github?error=github-app", appUrl));
  }
}
