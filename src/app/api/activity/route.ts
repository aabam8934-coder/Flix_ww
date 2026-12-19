import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { jsonError, requireApiUser } from "@/lib/security";

export async function GET() {
  try {
    const user = await requireApiUser();
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("activity_logs").select("id, action, details, created_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error(`Unable to load activity: ${error.message}`);
    return NextResponse.json({ activities: data });
  } catch (error) {
    return jsonError(error);
  }
}
