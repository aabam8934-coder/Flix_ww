import { NextResponse } from "next/server";
import { getInstallationToken, githubRequest } from "@/lib/github";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { HttpError, jsonError, requireApiUser } from "@/lib/security";

type Repository = { id: number; full_name: string; default_branch: string; permissions?: { admin?: boolean; push?: boolean } };

export async function GET() {
  try {
    const user = await requireApiUser();
    const admin = createSupabaseAdminClient();
    const { data: connection, error } = await admin.from("github_connections")
      .select("installation_id").eq("user_id", user.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!connection?.installation_id) throw new HttpError(409, "Connect the FLIX GitHub App to view authorized repositories.");
    const token = await getInstallationToken(connection.installation_id);
    const result = await githubRequest<{ repositories: Repository[] }>("/installation/repositories?per_page=100", token);
    return NextResponse.json({ repositories: result.repositories.map(({ id, full_name, default_branch, permissions }) => ({
      id, fullName: full_name, defaultBranch: default_branch, canWrite: Boolean(permissions?.push || permissions?.admin),
    })) });
  } catch (error) {
    return jsonError(error);
  }
}
