import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedRepository } from "@/lib/actions";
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

const schema = z.object({
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
});

type GitHubRun = {
  id: number;
  workflow_id: number;
  status: string;
  event: string;
  actor: { login: string };
};

export async function POST(request: NextRequest, context: { params: Promise<{ runId: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    await enforceRateLimit(user.id, "actions_cancel", 10);
    const { runId: rawRunId } = await context.params;
    const runId = Number(rawRunId);
    if (!Number.isSafeInteger(runId) || runId <= 0) throw new HttpError(400, "Invalid workflow run ID.");
    const { repository } = schema.parse(await request.json());
    const admin = createSupabaseAdminClient();
    const { data: tracked, error } = await admin.from("workflows")
      .select("id, github_workflow_id, status").eq("user_id", user.id)
      .eq("repository", repository).eq("run_id", runId).maybeSingle();
    if (error) throw new Error(`Unable to verify workflow ownership: ${error.message}`);
    if (!tracked) throw new HttpError(404, "This run was not started from your FLIX account.");

    const installation = await getAuthorizedRepository(user.id, repository);
    const run = await githubRequest<GitHubRun>(`/repos/${repository}/actions/runs/${runId}`, installation.token);
    if (run.actor.login.toLowerCase() !== installation.githubLogin.toLowerCase() ||
        run.workflow_id !== tracked.github_workflow_id || run.event !== "workflow_dispatch") {
      throw new HttpError(403, "This workflow run is not owned by the connected GitHub account.");
    }
    if (run.status !== "queued" && run.status !== "in_progress" && run.status !== "waiting") {
      throw new HttpError(409, "Only queued or running workflow runs can be cancelled.");
    }

    await githubRequest(`/repos/${repository}/actions/runs/${runId}/cancel`, installation.token, { method: "POST" });
    const { error: logError } = await admin.from("workflow_logs").insert({
      user_id: user.id,
      workflow_id: tracked.id,
      stage: "CANCEL_REQUESTED",
      message: "Cancellation request accepted by GitHub; final status is still being verified.",
    });
    if (logError) throw new Error(`Cancellation was accepted but FLIX could not record it: ${logError.message}`);
    await logActivity(user.id, "actions.cancel_requested", { repository, run_id: runId });
    return NextResponse.json({ status: "cancel_requested" }, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
