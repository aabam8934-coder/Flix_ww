import { NextRequest, NextResponse } from "next/server";
import { getAppUrl } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const error = request.nextUrl.searchParams.get("error_description");
  if (error || !code) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error ?? "Authentication was not completed.")}`, getAppUrl()));
  const supabase = await createSupabaseServerClient();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(exchangeError.message)}`, getAppUrl()));
  return NextResponse.redirect(new URL("/dashboard", getAppUrl()));
}
