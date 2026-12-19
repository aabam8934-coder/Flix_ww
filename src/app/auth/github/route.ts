import { NextResponse } from "next/server";
import { getAppUrl } from "@/lib/env";

export async function GET() {
  const appUrl = getAppUrl();
  const { createSupabaseServerClient } = await import("@/lib/supabase/server");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: new URL("/auth/callback", appUrl).toString() },
  });
  if (error || !data.url) {
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error?.message ?? "GitHub sign-in is unavailable.")}`, appUrl));
  }
  return NextResponse.redirect(data.url);
}
