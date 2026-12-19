import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { jsonError, requireApiUser } from "@/lib/security";
import { getTailscaleCredentials, getTailscaleDevices } from "@/lib/tailscale";

export async function GET() {
  try {
    const user = await requireApiUser();
    const credentials = await getTailscaleCredentials(user.id);
    if (!credentials) return NextResponse.json({ status: "disconnected", devices: [] });
    const result = await getTailscaleDevices(user.id);
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("tailscale_connections").upsert({
      user_id: user.id, tailnet: result.tailnet, status: "connected", devices: result.devices,
      last_verified_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) throw new Error(`Unable to update Tailscale status: ${error.message}`);
    return NextResponse.json({ status: "connected", ...result });
  } catch (error) {
    if (error instanceof Error && /\((401|403)\)/.test(error.message)) {
      try {
        const user = await requireApiUser();
        const admin = createSupabaseAdminClient();
        const { error: updateError } = await admin.from("tailscale_connections")
          .update({ status: "expired", devices: [], updated_at: new Date().toISOString() })
          .eq("user_id", user.id);
        if (updateError) throw new Error(updateError.message);
        return NextResponse.json({ status: "expired", devices: [] });
      } catch (updateError) {
        return jsonError(updateError);
      }
    }
    return jsonError(error);
  }
}
