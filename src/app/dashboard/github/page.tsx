import { GitHubPanel } from "@/app/dashboard/integration-components";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function GitHubPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { error: queryError } = await searchParams;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("github_connections").select("github_login, installation_id")
    .eq("user_id", user.id).maybeSingle();
  if (error) throw new Error(`Unable to load GitHub connection: ${error.message}`);
  return <GitHubPanel githubLogin={data?.github_login} installationId={data?.installation_id ?? undefined} error={queryError} />;
}
