import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertSameOrigin, jsonError, logActivity, requireApiUser } from "@/lib/security";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const admin = createSupabaseAdminClient();
    const { error: secretError } = await admin.from("integration_secrets").delete()
      .eq("user_id", user.id).eq("integration", "tailscale_oauth");
    if (secretError) throw new Error(`Unable to revoke Tailscale credentials: ${secretError.message}`);
    const { error } = await admin.from("tailscale_connections").delete().eq("user_id", user.id);
    if (error) throw new Error(`Unable to update Tailscale connection: ${error.message}`);
    await logActivity(user.id, "tailscale.disconnected");
    return NextResponse.json({ status: "disconnected" });
  } catch (error) {
    return jsonError(error);
  }
}
