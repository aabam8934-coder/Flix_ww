import { TailscalePanel } from "@/app/dashboard/integration-components";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function TailscalePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { error: queryError } = await searchParams;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("tailscale_connections").select("status, tailnet")
    .eq("user_id", user.id).maybeSingle();
  if (error) throw new Error(`Unable to load Tailscale connection: ${error.message}`);
  return <TailscalePanel initialStatus={data?.status} initialTailnet={data?.tailnet} error={queryError} />;
}
