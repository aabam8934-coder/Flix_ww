import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { githubAppJwt, githubRequest, getGitHubToken } from "@/lib/github";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertSameOrigin, enforceRateLimit, jsonError, logActivity, requireApiUser } from "@/lib/security";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    await enforceRateLimit(user.id, "github_disconnect", 5);
    const admin = createSupabaseAdminClient();
    const { data: connection, error } = await admin.from("github_connections")
      .select("installation_id").eq("user_id", user.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!connection) return NextResponse.json({ status: "disconnected" });

    if (connection.installation_id) {
      try {
        await githubRequest(`/app/installations/${connection.installation_id}`, await githubAppJwt(), { method: "DELETE" });
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes("GitHub API 404")) throw error;
      }
    }
    const accessToken = await getGitHubToken(user.id);
    if (accessToken) {
      const credentials = Buffer.from(`${getEnv("GITHUB_OAUTH_CLIENT_ID")}:${getEnv("GITHUB_OAUTH_CLIENT_SECRET")}`).toString("base64");
      const response = await fetch(`https://api.github.com/applications/${getEnv("GITHUB_OAUTH_CLIENT_ID")}/grant`, {
        method: "DELETE",
        headers: {
          Authorization: `Basic ${credentials}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ access_token: accessToken }),
        cache: "no-store",
      });
      if (!response.ok && response.status !== 404) throw new Error(`GitHub token revocation failed (${response.status}).`);
    }
    const { error: secretError } = await admin.from("integration_secrets").delete()
      .eq("user_id", user.id).eq("integration", "github_oauth");
    if (secretError) throw new Error(`Unable to remove GitHub credentials: ${secretError.message}`);
    const { error: connectionError } = await admin.from("github_connections").delete().eq("user_id", user.id);
    if (connectionError) throw new Error(`Unable to remove GitHub connection: ${connectionError.message}`);
    await logActivity(user.id, "github.disconnected");
    return NextResponse.json({ status: "disconnected" });
  } catch (error) {
    return jsonError(error);
  }
}
