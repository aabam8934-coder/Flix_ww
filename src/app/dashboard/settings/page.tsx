import { SettingsPanel } from "@/app/dashboard/integration-components";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function SettingsPage() {
  const user = await requireUser();
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
  if (error) throw new Error(`Unable to load profile: ${error.message}`);
  return <SettingsPanel initialName={data?.display_name ?? ""} />;
}
