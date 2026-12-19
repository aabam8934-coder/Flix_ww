import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export async function requireApiUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new HttpError(401, "Please sign in to continue.");
  return user;
}

export function assertSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== getAppUrl().origin) {
    throw new HttpError(403, "Request origin could not be verified.");
  }
}

export async function enforceRateLimit(userId: string, action: string, maximum = 20) {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("consume_rate_limit", {
    p_user_id: userId,
    p_action: action,
    p_maximum: maximum,
    p_window_seconds: 60,
  });
  if (error) throw new HttpError(503, "Rate limiting is unavailable. Try again shortly.");
  if (!data) throw new HttpError(429, "Too many requests. Try again in a minute.");
}

export function jsonError(error: unknown) {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("API request failed", error instanceof Error ? error.name : "UnknownError");
  return NextResponse.json({ error: "The request could not be completed." }, { status: 500 });
}

export async function logActivity(userId: string, action: string, details: Record<string, unknown> = {}) {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("activity_logs").insert({ user_id: userId, action, details });
  if (error) throw new Error(`Unable to record activity: ${error.message}`);
}
