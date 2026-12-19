import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/security";
import { getAppUrl } from "@/lib/env";

export async function GET() {
  try {
    await requireApiUser();
    const state = randomBytes(32).toString("base64url");
    const url = new URL("/api/github/callback", getAppUrl());
    const authorize = new URL("https://github.com/login/oauth/authorize");
    authorize.searchParams.set("client_id", process.env.GITHUB_OAUTH_CLIENT_ID ?? "");
    authorize.searchParams.set("redirect_uri", url.toString());
    authorize.searchParams.set("scope", "read:user");
    authorize.searchParams.set("state", state);
    if (!process.env.GITHUB_OAUTH_CLIENT_ID) throw new Error("Missing server configuration: GITHUB_OAUTH_CLIENT_ID");
    const response = NextResponse.redirect(authorize);
    response.cookies.set("flix_github_state", state, {
      httpOnly: true, secure: getAppUrl().protocol === "https:", sameSite: "lax", path: "/", maxAge: 600,
    });
    return response;
  } catch {
    const url = new URL("/dashboard/settings?error=github-connect", getAppUrl());
    return NextResponse.redirect(url);
  }
}
