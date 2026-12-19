import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertSameOrigin, enforceRateLimit, jsonError, logActivity, requireApiUser } from "@/lib/security";
import { saveTailscaleCredentials, getTailscaleDevices } from "@/lib/tailscale";

const schema = z.object({
  tailnet: z.string().min(3).max(255).regex(/^[a-zA-Z0-9._-]+$/),
  clientId: z.string().min(8).max(200),
  clientSecret: z.string().min(8).max(500),
});

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    await enforceRateLimit(user.id, "tailscale_connect", 5);
    const input = schema.parse(await request.json());
    await saveTailscaleCredentials(user.id, input);
    let result: Awaited<ReturnType<typeof getTailscaleDevices>>;
    try {
      result = await getTailscaleDevices(user.id);
    } catch (error) {
      const { error: cleanupError } = await createSupabaseAdminClient().from("integration_secrets").delete()
        .eq("user_id", user.id).eq("integration", "tailscale_oauth");
      if (cleanupError) throw new Error("Tailscale verification failed and temporary credentials could not be removed. Remove them in Settings immediately.");
      const { error: connectionCleanupError } = await createSupabaseAdminClient().from("tailscale_connections")
        .delete().eq("user_id", user.id);
      if (connectionCleanupError) throw new Error("Tailscale verification failed and stale status could not be removed.");
      throw error;
    }
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("tailscale_connections").upsert({
      user_id: user.id,
      tailnet: result.tailnet,
      status: "connected",
      devices: result.devices,
      last_verified_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) throw new Error(`Unable to save Tailscale status: ${error.message}`);
    await logActivity(user.id, "tailscale.connected", { device_count: result.devices.length });
    return NextResponse.json({ status: "connected", tailnet: result.tailnet, devices: result.devices });
  } catch (error) {
    return jsonError(error);
  }
}
