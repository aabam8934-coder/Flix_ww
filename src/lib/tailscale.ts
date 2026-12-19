import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type TailscaleCredentials = { tailnet: string; clientId: string; clientSecret: string };
type DeviceResponse = { devices: Array<{ id: string; name: string; hostname?: string; addresses: string[]; os?: string; authorized?: boolean }> };

export async function saveTailscaleCredentials(userId: string, value: TailscaleCredentials) {
  const admin = createSupabaseAdminClient();
  const encrypted = encryptSecret(JSON.stringify(value));
  const { error } = await admin.from("integration_secrets").upsert(
    { user_id: userId, integration: "tailscale_oauth", ...encrypted },
    { onConflict: "user_id,integration" },
  );
  if (error) throw new Error(`Unable to store Tailscale credentials: ${error.message}`);
}

export async function getTailscaleCredentials(userId: string): Promise<TailscaleCredentials | null> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("integration_secrets")
    .select("ciphertext, iv, tag").eq("user_id", userId).eq("integration", "tailscale_oauth").maybeSingle();
  if (error) throw new Error(`Unable to read Tailscale credentials: ${error.message}`);
  return data ? JSON.parse(decryptSecret(data.ciphertext, data.iv, data.tag)) as TailscaleCredentials : null;
}

export async function getTailscaleDevices(userId: string) {
  const credentials = await getTailscaleCredentials(userId);
  if (!credentials) throw new Error("Connect your Tailscale OAuth client first.");
  const auth = Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString("base64");
  const tokenResponse = await fetch("https://api.tailscale.com/api/v2/oauth/token", {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    cache: "no-store",
  });
  if (!tokenResponse.ok) throw new Error(`Tailscale authorization failed (${tokenResponse.status}).`);
  const { access_token: accessToken } = await tokenResponse.json() as { access_token: string };
  const devicesResponse = await fetch(`https://api.tailscale.com/api/v2/tailnet/${encodeURIComponent(credentials.tailnet)}/devices`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!devicesResponse.ok) throw new Error(`Tailscale device verification failed (${devicesResponse.status}).`);
  const payload = await devicesResponse.json() as DeviceResponse;
  return {
    tailnet: credentials.tailnet,
    devices: (payload.devices ?? []).map((device) => ({
      id: device.id,
      name: device.name,
      hostname: device.hostname ?? device.name.split(".")[0],
      addresses: device.addresses ?? [],
      os: device.os ?? "unknown",
      authorized: device.authorized !== false,
    })),
  };
}
