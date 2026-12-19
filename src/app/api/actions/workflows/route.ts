import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getAuthorizedRepository,
  getWorkflowFile,
  inspectWindowsWorkflow,
  type WorkflowFile,
} from "@/lib/actions";
import { githubRequest } from "@/lib/github";
import { assertSameOrigin, enforceRateLimit, HttpError, jsonError, logActivity, requireApiUser } from "@/lib/security";

const querySchema = z.object({
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
});

type WorkflowResponse = {
  total_count: number;
  workflows: Array<{ id: number; name: string; path: string; state: string; html_url: string }>;
};

export async function GET(request: NextRequest) {
  try {
    const user = await requireApiUser();
    await enforceRateLimit(user.id, "actions_workflows_list", 6);
    const { repository } = querySchema.parse({
      repository: request.nextUrl.searchParams.get("repository"),
    });
    const { token } = await getAuthorizedRepository(user.id, repository);
    const result = await githubRequest<WorkflowResponse>(
      `/repos/${repository}/actions/workflows?per_page=30`, token,
    );
    const windowsWorkflows: WorkflowFile[] = [];
    for (const workflow of result.workflows.filter((item) => item.state === "active")) {
      try {
        const file = await getWorkflowFile(token, repository, workflow.path);
        const inspection = inspectWindowsWorkflow(file.source);
        if (inspection.isWindows) windowsWorkflows.push({ ...workflow, ...inspection });
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes("GitHub API 404")) throw error;
      }
    }
    return NextResponse.json({ workflows: windowsWorkflows });
  } catch (error) {
    return jsonError(error);
  }
}

const createSchema = z.object({
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
});

const managedWorkflowPath = ".github/workflows/flix-windows-automation.yml";
const managedWorkflow = `# Managed by FLIX RDP. Safe to regenerate.
name: FLIX Windows Automation
run-name: FLIX Windows run \${{ inputs.flix_run_id }}
on:
  workflow_dispatch:
    inputs:
      flix_run_id:
        description: FLIX run correlation identifier
        required: true
        type: string
permissions:
  contents: read
jobs:
  windows-runner-check:
    name: Windows runner check
    runs-on: windows-latest
    timeout-minutes: 15
    steps:
      - name: Report runner status
        shell: pwsh
        run: |
          Write-Output "FLIX Windows automation started."
          Write-Output "Runner operating system: $env:RUNNER_OS"
          Write-Output "PowerShell version: $($PSVersionTable.PSVersion)"
          Write-Output "UTC time: $((Get-Date).ToUniversalTime().ToString('o'))"
          Write-Output "FLIX Windows automation completed."
`;

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    await enforceRateLimit(user.id, "actions_workflow_create", 3);
    const { repository } = createSchema.parse(await request.json());
    const { token, repo } = await getAuthorizedRepository(user.id, repository);
    if (!(repo.permissions?.push || repo.permissions?.admin)) {
      throw new HttpError(403, "The FLIX GitHub App needs contents write access to create this workflow.");
    }

    let existing: { sha: string; source: string } | null = null;
    try {
      existing = await getWorkflowFile(token, repository, managedWorkflowPath);
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("GitHub API 404")) throw error;
    }
    if (existing && !existing.source.startsWith("# Managed by FLIX RDP.")) {
      throw new HttpError(409, "A workflow already exists at the FLIX path; it was left unchanged.");
    }
    if (!existing) {
      await githubRequest(`/repos/${repository}/contents/${managedWorkflowPath}`, token, {
        method: "PUT",
        body: JSON.stringify({
          message: "chore(flix): add safe Windows Actions workflow",
          content: Buffer.from(managedWorkflow).toString("base64"),
          branch: repo.default_branch,
        }),
      });
    }

    const workflow = await githubRequest<{ id: number; name: string; path: string; state: string }>(
      `/repos/${repository}/actions/workflows/flix-windows-automation.yml`, token,
    );
    await logActivity(user.id, existing ? "actions.managed_workflow_verified" : "actions.managed_workflow_created", {
      repository, workflow_id: workflow.id,
    });
    return NextResponse.json({
      created: !existing,
      workflow: { id: workflow.id, name: workflow.name, path: workflow.path, state: workflow.state },
    }, { status: existing ? 200 : 201 });
  } catch (error) {
    return jsonError(error);
  }
}
