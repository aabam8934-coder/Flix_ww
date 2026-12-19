import { Overview } from "@/app/dashboard/integration-components";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function DashboardPage() {
  const user = await requireUser();
  const admin = createSupabaseAdminClient();
  const [github, tailscale] = await Promise.all([
    admin.from("github_connections").select("github_login, installation_id").eq("user_id", user.id).maybeSingle(),
    admin.from("tailscale_connections").select("status").eq("user_id", user.id).maybeSingle(),
  ]);
  if (github.error || tailscale.error) throw new Error("Unable to load account dashboard.");
  return <Overview githubLogin={github.data?.github_login} installationId={github.data?.installation_id ?? undefined} tailscaleStatus={tailscale.data?.status} />;
}
