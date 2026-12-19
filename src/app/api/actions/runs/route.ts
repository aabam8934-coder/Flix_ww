import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  getAuthorizedRepository,
  getWorkflowFile,
  inspectWindowsWorkflow,
  normalizeWorkflowRunStatus,
  validateWorkflowInputs,
} from "@/lib/actions";
import { githubRequest } from "@/lib/github";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  assertSameOrigin,
  enforceRateLimit,
  HttpError,
  jsonError,
  logActivity,
  requireApiUser,
} from "@/lib/security";

const repositorySchema = z.object({
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
});

type GitHubRun = {
  id: number;
  name: string;
  display_title: string;
  workflow_id: number;
  run_number: number;
  run_attempt: number;
  event: string;
  status: string;
  conclusion: string | null;
  head_branch: string;
  actor: { login: string };
  created_at: string;
  updated_at: string;
  run_started_at: string | null;
  html_url: string;
};

function runStatus(run: GitHubRun) {
  return normalizeWorkflowRunStatus(run.status, run.conclusion);
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireApiUser();
    await enforceRateLimit(user.id, "actions_runs_list", 20);
    const { repository } = repositorySchema.parse({
      repository: request.nextUrl.searchParams.get("repository"),
    });
    const installation = await getAuthorizedRepository(user.id, repository);
    const query = new URLSearchParams({ actor: installation.githubLogin, event: "workflow_dispatch", per_page: "50" });
    const result = await githubRequest<{ workflow_runs: GitHubRun[] }>(
      `/repos/${repository}/actions/runs?${query}`, installation.token,
    );

    const admin = createSupabaseAdminClient();
    const { data: tracked, error } = await admin.from("workflows")
      .select("id, request_id, github_workflow_id, workflow_file, run_id, ref, status, conclusion, requested_at")
      .eq("user_id", user.id).eq("repository", repository)
      .order("requested_at", { ascending: true }).limit(100);
    if (error) throw new Error(`Unable to load FLIX run history: ${error.message}`);

    const assigned = new Set<number>();
    const reconciledRecordIds = new Set<string>();
    for (const record of tracked.filter((item) => item.run_id !== null)) assigned.add(Number(record.run_id));
    const pending = tracked.filter((item) =>
      item.run_id === null && item.github_workflow_id !== null && item.status === "queued",
    );
    for (const record of pending) {
      const candidates = result.workflow_runs.filter((run) =>
        !assigned.has(run.id) &&
        run.workflow_id === record.github_workflow_id &&
        run.actor.login.toLowerCase() === installation.githubLogin.toLowerCase() &&
        run.event === "workflow_dispatch" &&
        run.head_branch === record.ref &&
        new Date(run.created_at).getTime() >= new Date(record.requested_at).getTime() - 30_000 &&
        typeof run.display_title === "string" && run.display_title.includes(record.request_id),
      );
      if (candidates.length !== 1) continue;
      const run = candidates[0];
      assigned.add(run.id);
      reconciledRecordIds.add(record.id);
      const status = runStatus(run);
      const { error: updateError } = await admin.from("workflows").update({
        run_id: run.id,
        status,
        conclusion: run.conclusion,
        html_url: run.html_url,
        updated_at: new Date().toISOString(),
      }).eq("id", record.id).eq("user_id", user.id);
      if (updateError) throw new Error(`Unable to track GitHub workflow run: ${updateError.message}`);
    }

    const stalePending = pending.filter((record) =>
      !reconciledRecordIds.has(record.id) &&
      Date.now() - new Date(record.requested_at).getTime() > 5 * 60_000,
    );
    for (const record of stalePending) {
      const { error: updateError } = await admin.from("workflows").update({
        status: "tracking_unavailable",
        conclusion: "run_id_not_correlated",
        updated_at: new Date().toISOString(),
      }).eq("id", record.id).eq("user_id", user.id).is("run_id", null);
      if (updateError) throw new Error(`Unable to record workflow tracking status: ${updateError.message}`);
      const { error: logError } = await admin.from("workflow_logs").insert({
        user_id: user.id,
        workflow_id: record.id,
        stage: "TRACKING_UNAVAILABLE",
        message: "GitHub accepted the dispatch, but the workflow did not expose FLIX's run correlation ID. It cannot be safely matched or cancelled from FLIX.",
      });
      if (logError) throw new Error(`Unable to record workflow tracking status: ${logError.message}`);
    }

    const reconciledTracked = await admin.from("workflows")
      .select("id, run_id, status, conclusion").eq("user_id", user.id).eq("repository", repository);
    if (reconciledTracked.error) throw new Error(`Unable to refresh GitHub run history: ${reconciledTracked.error.message}`);
    const flixRuns = new Map(reconciledTracked.data.map((item) => [Number(item.run_id), item]));
    const runs = [];
    for (const run of result.workflow_runs) {
      const trackedRun = flixRuns.get(run.id);
      const currentStatus = runStatus(run);
      if (trackedRun && (trackedRun.status !== currentStatus || trackedRun.conclusion !== run.conclusion)) {
        const { error: updateError } = await admin.from("workflows").update({
          status: currentStatus,
          conclusion: run.conclusion,
          html_url: run.html_url,
          updated_at: new Date().toISOString(),
        }).eq("id", trackedRun.id).eq("user_id", user.id);
        if (updateError) throw new Error(`Unable to update GitHub run status: ${updateError.message}`);
        const { error: logError } = await admin.from("workflow_logs").insert({
          user_id: user.id,
          workflow_id: trackedRun.id,
          stage: currentStatus.toUpperCase(),
          message: `GitHub Actions reported status: ${currentStatus}.`,
        });
        if (logError) throw new Error(`Unable to record GitHub run status: ${logError.message}`);
        trackedRun.status = currentStatus;
        trackedRun.conclusion = run.conclusion;
      }
      runs.push({
        id: run.id,
        name: run.display_title || run.name,
        workflowId: run.workflow_id,
        runNumber: run.run_number,
        attempt: run.run_attempt,
        event: run.event,
        status: currentStatus,
        conclusion: run.conclusion,
        branch: run.head_branch,
        actor: run.actor.login,
        createdAt: run.created_at,
        updatedAt: run.updated_at,
        startedAt: run.run_started_at,
        elapsedSeconds: run.run_started_at
          ? Math.max(0, Math.floor(((run.status === "completed" ? new Date(run.updated_at).getTime() : Date.now()) - new Date(run.run_started_at).getTime()) / 1000))
          : null,
        url: run.html_url,
        flixManaged: Boolean(trackedRun),
      });
    }
    return NextResponse.json({ runs });
  } catch (error) {
    return jsonError(error);
  }
}

const triggerSchema = z.object({
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  workflowId: z.number().int().positive(),
  inputs: z.record(z.string(), z.string()).default({}),
});

export async function POST(request: NextRequest) {
  let userId: string | undefined;
  let recordId: string | undefined;
  let dispatched = false;
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    userId = user.id;
    await enforceRateLimit(user.id, "actions_trigger", 4);
    const input = triggerSchema.parse(await request.json());
    const installation = await getAuthorizedRepository(user.id, input.repository);
    const workflow = await githubRequest<{ id: number; name: string; path: string; state: string }>(
      `/repos/${input.repository}/actions/workflows/${input.workflowId}`, installation.token,
    );
    if (workflow.state !== "active" || !workflow.path.startsWith(".github/workflows/")) {
      throw new HttpError(409, "This GitHub Actions workflow is not active or is not in the repository workflows directory.");
    }
    const file = await getWorkflowFile(installation.token, input.repository, workflow.path);
    const inspection = inspectWindowsWorkflow(file.source);
    if (!inspection.isWindows || !inspection.dispatchable) {
      throw new HttpError(422, inspection.blockedReason ?? "This workflow is not an allowed Windows automation workflow.");
    }

    const requestId = randomUUID();
    const normalizedInputs = validateWorkflowInputs(inspection, input.inputs, requestId);
    const admin = createSupabaseAdminClient();
    const { data: record, error: insertError } = await admin.from("workflows").insert({
      request_id: requestId,
      user_id: user.id,
      repository: input.repository,
      workflow_file: workflow.path,
      github_workflow_id: workflow.id,
      ref: installation.repo.default_branch,
      actor: installation.githubLogin,
      status: "queued",
      requested_at: new Date().toISOString(),
    }).select("id").single();
    if (insertError || !record) throw new Error(`Unable to record workflow run request: ${insertError?.message ?? "missing record"}`);
    recordId = record.id;

    const { error: logError } = await admin.from("workflow_logs").insert({
      user_id: user.id,
      workflow_id: record.id,
      stage: "QUEUED",
      message: `Windows workflow queued for ${input.repository}.`,
    });
    if (logError) throw new Error(`Unable to record workflow status: ${logError.message}`);

    try {
      await githubRequest(`/repos/${input.repository}/actions/workflows/${workflow.id}/dispatches`, installation.token, {
        method: "POST",
        body: JSON.stringify({ ref: installation.repo.default_branch, inputs: normalizedInputs }),
      });
      dispatched = true;
    } catch (error) {
      const { error: updateError } = await admin.from("workflows").update({
        status: "failed",
        conclusion: "dispatch_failed",
        updated_at: new Date().toISOString(),
      }).eq("id", record.id).eq("user_id", user.id);
      if (updateError) throw new Error(`GitHub dispatch failed and FLIX could not update the run status: ${updateError.message}`);
      const { error: failureLogError } = await admin.from("workflow_logs").insert({
        user_id: user.id,
        workflow_id: record.id,
        stage: "FAILED",
        message: "GitHub rejected the workflow dispatch request.",
      });
      if (failureLogError) throw new Error(`GitHub dispatch failed and FLIX could not record the failure: ${failureLogError.message}`);
      throw error;
    }

    await logActivity(user.id, "actions.run_dispatched", {
      repository: input.repository,
      workflow_id: workflow.id,
      request_id: requestId,
    });
    return NextResponse.json({
      requestId,
      status: "queued",
      trackable: inspection.supportsFlixRequestId,
    }, { status: 202 });
  } catch (error) {
    if (recordId && userId && !dispatched) {
      const admin = createSupabaseAdminClient();
      const { data: current } = await admin.from("workflows").select("status")
        .eq("id", recordId).eq("user_id", userId).maybeSingle();
      if (current?.status === "queued") {
        await admin.from("workflows").update({
          status: "failed", conclusion: "dispatch_failed", updated_at: new Date().toISOString(),
        }).eq("id", recordId).eq("user_id", userId);
      }
    }
    return jsonError(error);
  }
}
