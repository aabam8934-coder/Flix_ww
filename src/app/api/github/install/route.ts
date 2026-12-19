import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getAppUrl } from "@/lib/env";
import { requireApiUser } from "@/lib/security";

export async function GET() {
  try {
    await requireApiUser();
    const slug = process.env.GITHUB_APP_SLUG;
    if (!slug) throw new Error("Missing server configuration: GITHUB_APP_SLUG");
    const state = randomBytes(32).toString("base64url");
    const installUrl = new URL(`https://github.com/apps/${encodeURIComponent(slug)}/installations/new`);
    installUrl.searchParams.set("state", state);
    const response = NextResponse.redirect(installUrl);
    response.cookies.set("flix_github_install_state", state, {
      httpOnly: true, secure: getAppUrl().protocol === "https:", sameSite: "lax", path: "/", maxAge: 600,
    });
    return response;
  } catch {
    return NextResponse.redirect(new URL("/dashboard/github?error=github-app", getAppUrl()));
  }
}
