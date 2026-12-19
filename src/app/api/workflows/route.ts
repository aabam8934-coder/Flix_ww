import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { jsonError, requireApiUser } from "@/lib/security";
import { getInstallationToken, githubRequest } from "@/lib/github";

type WorkflowRun = {
  id: number;
  display_title: string;
  status: "queued" | "in_progress" | "completed";
  conclusion: "success" | "failure" | "cancelled" | null;
  html_url: string;
};

export async function GET() {
  try {
    const user = await requireApiUser();
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("workflows")
      .select("id, request_id, repository, workflow_file, run_id, status, conclusion, html_url, requested_at, updated_at")
      .eq("user_id", user.id).order("requested_at", { ascending: false }).limit(20);
    if (error) throw new Error(`Unable to load workflow activity: ${error.message}`);
    const { data: connection } = await admin.from("github_connections")
      .select("installation_id").eq("user_id", user.id).maybeSingle();
    if (connection?.installation_id) {
      const token = await getInstallationToken(connection.installation_id);
      const runsByRepository = new Map<string, WorkflowRun[]>();
      for (const workflow of data) {
        if (workflow.status === "completed" || workflow.status === "failed" || workflow.status === "cancelled") continue;
        let runs = runsByRepository.get(workflow.repository);
        if (!runs) {
          const result = await githubRequest<{ workflow_runs: WorkflowRun[] }>(
            `/repos/${workflow.repository}/actions/workflows/${workflow.workflow_file.split("/").pop()}/runs?event=workflow_dispatch&per_page=100`, token,
          );
          runs = result.workflow_runs;
          runsByRepository.set(workflow.repository, runs);
        }
        const run = runs.find((candidate) => candidate.display_title.includes(workflow.request_id));
        if (!run) continue;
        const status = run.status === "completed"
          ? run.conclusion === "success" ? "completed" : run.conclusion === "cancelled" ? "cancelled" : "failed"
          : run.status;
        const { error: updateError } = await admin.from("workflows").update({
          run_id: run.id, status, conclusion: run.conclusion, html_url: run.html_url, updated_at: new Date().toISOString(),
        }).eq("id", workflow.id).eq("user_id", user.id);
        if (updateError) throw new Error(`Unable to update workflow status: ${updateError.message}`);
        if (workflow.status !== status) {
          const { error: logError } = await admin.from("workflow_logs").insert({
            user_id: user.id,
            workflow_id: workflow.id,
            stage: status.toUpperCase(),
            message: `GitHub Actions reported workflow status: ${status}.`,
          });
          if (logError) throw new Error(`Unable to record workflow status: ${logError.message}`);
        }
        Object.assign(workflow, { run_id: run.id, status, conclusion: run.conclusion, html_url: run.html_url });
      }
    }
    return NextResponse.json({ workflows: data });
  } catch (error) {
    return jsonError(error);
  }
}
