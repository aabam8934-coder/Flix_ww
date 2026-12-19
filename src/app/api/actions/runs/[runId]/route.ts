import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedRepository, getWorkflowFile, inspectWindowsWorkflow } from "@/lib/actions";
import { githubRequest } from "@/lib/github";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit, HttpError, jsonError, requireApiUser } from "@/lib/security";

type GitHubRun = {
  id: number;
  name: string;
  display_title: string;
  workflow_id: number;
  status: string;
  conclusion: string | null;
  event: string;
  actor: { login: string };
  run_started_at: string | null;
  created_at: string;
  updated_at: string;
  html_url: string;
};

type GitHubJob = {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  started_at: string | null;
  completed_at: string | null;
  runner_name: string | null;
  runner_group_name: string | null;
  steps: Array<{ name: string; status: string; conclusion: string | null; started_at: string | null; completed_at: string | null }>;
};

export async function GET(request: NextRequest, context: { params: Promise<{ runId: string }> }) {
  try {
    const user = await requireApiUser();
    await enforceRateLimit(user.id, "actions_run_details", 30);
    const { runId: rawRunId } = await context.params;
    const runId = Number(rawRunId);
    if (!Number.isSafeInteger(runId) || runId <= 0) throw new HttpError(400, "Invalid workflow run ID.");
    const repository = request.nextUrl.searchParams.get("repository") ?? "";
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
      throw new HttpError(400, "Select a valid repository.");
    }

    const installation = await getAuthorizedRepository(user.id, repository);
    const run = await githubRequest<GitHubRun>(`/repos/${repository}/actions/runs/${runId}`, installation.token);
    if (run.actor.login.toLowerCase() !== installation.githubLogin.toLowerCase()) {
      throw new HttpError(404, "Workflow run is not part of this connected GitHub account.");
    }
    const jobResult = await githubRequest<{ jobs: GitHubJob[] }>(
      `/repos/${repository}/actions/runs/${runId}/jobs?per_page=100`, installation.token,
    );
    const admin = createSupabaseAdminClient();
    const { data: record, error: recordError } = await admin.from("workflows")
      .select("id, workflow_file, github_workflow_id, status, conclusion, requested_at")
      .eq("user_id", user.id).eq("repository", repository).eq("run_id", runId).maybeSingle();
    if (recordError) throw new Error(`Unable to load FLIX run record: ${recordError.message}`);

    const { data: logs, error: logError } = record
      ? await admin.from("workflow_logs").select("id, stage, message, created_at")
        .eq("user_id", user.id).eq("workflow_id", record.id).order("created_at", { ascending: true })
      : { data: [], error: null };
    if (logError) throw new Error(`Unable to load workflow activity: ${logError.message}`);

    const workflow = await githubRequest<{ path: string }>(
      `/repos/${repository}/actions/workflows/${run.workflow_id}`, installation.token,
    );
    const file = await getWorkflowFile(installation.token, repository, workflow.path);
    const inspection = inspectWindowsWorkflow(file.source);
    const elapsedSeconds = run.run_started_at
      ? Math.max(0, Math.floor(((run.status === "completed" ? new Date(run.updated_at).getTime() : Date.now()) - new Date(run.run_started_at).getTime()) / 1000))
      : null;

    return NextResponse.json({
      run: {
        id: run.id,
        name: run.display_title || run.name,
        status: run.status === "in_progress" ? "in_progress" : run.status === "completed" ? "completed" : "queued",
        conclusion: run.conclusion,
        event: run.event,
        actor: run.actor.login,
        startedAt: run.run_started_at,
        updatedAt: run.updated_at,
        elapsedSeconds,
        url: run.html_url,
        timeoutMinutes: inspection.timeoutMinutes,
        runnerMaximumMinutes: 360,
      },
      jobs: jobResult.jobs.map((job) => ({
        id: job.id,
        name: job.name,
        status: job.status,
        conclusion: job.conclusion,
        startedAt: job.started_at,
        completedAt: job.completed_at,
        runner: job.runner_name,
        runnerGroup: job.runner_group_name,
        steps: job.steps.map((step) => ({
          name: step.name,
          status: step.status,
          conclusion: step.conclusion,
          startedAt: step.started_at,
          completedAt: step.completed_at,
        })),
      })),
      controlPlaneLog: logs ?? [],
    });
  } catch (error) {
    return jsonError(error);
  }
}
