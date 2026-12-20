import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppUrl, getEnv } from "@/lib/env";

export async function GET(request: NextRequest) {
  const appUrl = getAppUrl();
  const flow = request.nextUrl.searchParams.get("flow") === "signup" ? "signup" : "login";
  let clientId: string;

  try {
    clientId = getEnv("GITHUB_OAUTH_CLIENT_ID");
  } catch {
    return NextResponse.redirect(new URL(
      `/${flow}?error=${encodeURIComponent("GitHub OAuth is not configured on the server. Set GITHUB_OAUTH_CLIENT_ID in the hosting environment.")}`,
      appUrl,
    ));
  }

  try {
    const state = randomBytes(32).toString("base64url");
    const redirectUri = new URL("/api/github/callback", appUrl).toString();
    const authorize = new URL("https://github.com/login/oauth/authorize");
    authorize.searchParams.set("client_id", clientId);
    authorize.searchParams.set("redirect_uri", redirectUri);
    authorize.searchParams.set("scope", "read:user user:email");
    authorize.searchParams.set("state", state);

    const response = NextResponse.redirect(authorize);
    const cookieOptions = {
      httpOnly: true,
      secure: appUrl.protocol === "https:",
      sameSite: "lax" as const,
      path: "/api/github/callback",
      maxAge: 600,
    };
    response.cookies.set("flix_github_auth_state", state, cookieOptions);
    response.cookies.set("flix_github_auth_flow", flow, cookieOptions);
    return response;
  } catch {
    return NextResponse.redirect(new URL(
      `/${flow}?error=${encodeURIComponent("GitHub sign-in is not configured. Please contact the site administrator.")}`,
      appUrl,
    ));
  }
}
