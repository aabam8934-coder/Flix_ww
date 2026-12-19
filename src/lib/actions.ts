import { parse } from "yaml";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getInstallationToken, githubRequest } from "@/lib/github";
import { HttpError } from "@/lib/security";

type GitHubRepository = {
  full_name: string;
  default_branch: string;
  permissions?: { push?: boolean; admin?: boolean };
};

type GitHubWorkflow = {
  id: number;
  name: string;
  path: string;
  state: string;
  html_url: string;
};

export type WorkflowInput = {
  name: string;
  description: string;
  required: boolean;
  type: "string" | "boolean" | "choice" | "number" | "environment";
  default?: string | number | boolean;
  options: string[];
};

export type WorkflowInspection = {
  isWindows: boolean;
  dispatchable: boolean;
  blockedReason?: string;
  timeoutMinutes: number;
  inputs: WorkflowInput[];
  supportsFlixRequestId: boolean;
};

export type WorkflowFile = GitHubWorkflow & WorkflowInspection;

export async function getUserGitHubInstallation(userId: string) {
  const admin = createSupabaseAdminClient();
  const { data: connection, error } = await admin.from("github_connections")
    .select("github_login, installation_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`Unable to load GitHub connection: ${error.message}`);
  if (!connection?.installation_id) throw new HttpError(409, "Connect the FLIX GitHub App to continue.");
  return {
    githubLogin: connection.github_login,
    installationId: connection.installation_id,
    token: await getInstallationToken(connection.installation_id),
  };
}

export async function getAuthorizedRepository(userId: string, repository: string) {
  const installation = await getUserGitHubInstallation(userId);
  const repo = await githubRequest<GitHubRepository>(`/repos/${repository}`, installation.token);
  if (repo.full_name.toLowerCase() !== repository.toLowerCase()) {
    throw new HttpError(404, "Repository is not available to this GitHub App installation.");
  }
  return { ...installation, repo };
}

export async function getWorkflowFile(token: string, repository: string, path: string) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const file = await githubRequest<{ content: string; encoding: string; size: number; sha: string }>(
    `/repos/${repository}/contents/${encodedPath}`, token,
  );
  if (file.encoding !== "base64" || file.size > 256_000) {
    throw new HttpError(422, "Workflow file is too large or could not be decoded.");
  }
  return {
    sha: file.sha,
    source: Buffer.from(file.content, "base64").toString("utf8"),
  };
}

const riskyWorkflowPatterns = [
  /\b3389\b/i,
  /\bfDenyTSConnections\b/i,
  /\bTermService\b/i,
  /\b(?:mstsc|Remote Desktop)\b/i,
  /\b(?:netsh\s+advfirewall|New-NetFirewallRule)\b/i,
  /\b(?:TAILSCALE_AUTH_KEY|TS_AUTHKEY|--authkey)\b/i,
  /\bwhile\s*\(\s*\$true\s*\)|\bwhile\s+true\b/i,
  /\bfor\s*\(\s*;\s*;\s*\)/i,
];

function isWindowsRunner(runsOn: unknown): boolean {
  const labels = typeof runsOn === "string"
    ? [runsOn]
    : Array.isArray(runsOn)
      ? runsOn.filter((label): label is string => typeof label === "string")
      : runsOn && typeof runsOn === "object"
        ? Object.values(runsOn).flatMap((value) => typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((label): label is string => typeof label === "string") : [])
        : [];
  if (labels.some((label) => label.toLowerCase() === "self-hosted")) return false;
  return labels.some((label) => /^windows-(?:latest|2019|2022|2025)$/i.test(label));
}

function workflowDispatchTrigger(onValue: unknown): unknown | null {
  if (onValue === "workflow_dispatch") return {};
  if (Array.isArray(onValue)) return onValue.includes("workflow_dispatch") ? {} : null;
  if (!onValue || typeof onValue !== "object") return null;
  return Object.prototype.hasOwnProperty.call(onValue, "workflow_dispatch")
    ? (onValue as Record<string, unknown>).workflow_dispatch
    : null;
}

export function inspectWindowsWorkflow(source: string): WorkflowInspection {
  let document: Record<string, unknown>;
  try {
    document = parse(source, { schema: "core", maxAliasCount: 20 }) as Record<string, unknown>;
  } catch {
    return { isWindows: false, dispatchable: false, blockedReason: "Workflow YAML is invalid.", timeoutMinutes: 360, inputs: [], supportsFlixRequestId: false };
  }
  if (!document || typeof document !== "object") {
    return { isWindows: false, dispatchable: false, blockedReason: "Workflow YAML must contain a mapping.", timeoutMinutes: 360, inputs: [], supportsFlixRequestId: false };
  }

  const jobs = document.jobs && typeof document.jobs === "object"
    ? Object.values(document.jobs as Record<string, unknown>).filter((job): job is Record<string, unknown> => Boolean(job && typeof job === "object"))
    : [];
  const windowsJobs = jobs.filter((job) => isWindowsRunner(job["runs-on"]));
  if (!windowsJobs.length) {
    return { isWindows: false, dispatchable: false, blockedReason: "No Windows runner is declared.", timeoutMinutes: 360, inputs: [], supportsFlixRequestId: false };
  }

  const dispatch = workflowDispatchTrigger(document.on);
  const rawInputs = dispatch && typeof dispatch === "object"
    ? (dispatch as Record<string, unknown>).inputs
    : undefined;
  const inputs: WorkflowInput[] = [];
  let unsafeInput = false;
  if (rawInputs && typeof rawInputs === "object" && !Array.isArray(rawInputs)) {
    for (const [name, rawValue] of Object.entries(rawInputs as Record<string, unknown>)) {
      if (!/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(name)) {
        unsafeInput = true;
        continue;
      }
      if (/\b(password|secret|token|credential|private.?key|auth.?key)\b/i.test(name)) {
        unsafeInput = true;
      }
      const value = rawValue && typeof rawValue === "object" ? rawValue as Record<string, unknown> : {};
      const inputType = typeof value.type === "string" ? value.type : "string";
      if (!["string", "boolean", "choice", "number", "environment"].includes(inputType)) {
        unsafeInput = true;
        continue;
      }
      inputs.push({
        name,
        description: typeof value.description === "string" ? value.description.slice(0, 200) : "",
        required: value.required === true,
        type: inputType as WorkflowInput["type"],
        ...(typeof value.default === "string" || typeof value.default === "number" || typeof value.default === "boolean"
          ? { default: value.default }
          : {}),
        options: Array.isArray(value.options)
          ? value.options.filter((option): option is string => typeof option === "string").slice(0, 50)
          : [],
      });
    }
  }

  const timeoutMinutes = Math.max(...windowsJobs.map((job) => {
    const timeout = job["timeout-minutes"];
    return typeof timeout === "number" && Number.isFinite(timeout) ? timeout : 360;
  }));
  const requestIdInRunName = typeof document["run-name"] === "string" &&
    /\$\{\{\s*(?:inputs|github\.event\.inputs)\.flix_run_id\s*\}\}/.test(document["run-name"] as string);
  const hasRequestIdInput = inputs.some((input) => input.name === "flix_run_id");
  if (hasRequestIdInput && !requestIdInRunName) unsafeInput = true;
  const sensitiveOrUnsafeCode = riskyWorkflowPatterns.some((pattern) => pattern.test(source));
  const hasDispatch = dispatch !== null;
  const blockedReason = sensitiveOrUnsafeCode
    ? "This workflow contains a persistent-session or remote-access pattern and cannot be run from FLIX."
    : !hasDispatch
      ? "Workflow does not support manual workflow_dispatch."
      : timeoutMinutes > 360
        ? "A Windows job timeout exceeds GitHub's 6-hour hosted-runner limit."
        : unsafeInput
          ? "Workflow inputs include a secret-like field or unsupported input type."
          : undefined;

  return {
    isWindows: true,
    dispatchable: !blockedReason,
    ...(blockedReason ? { blockedReason } : {}),
    timeoutMinutes,
    inputs,
    supportsFlixRequestId: hasRequestIdInput && requestIdInRunName,
  };
}

export function normalizeWorkflowRunStatus(status: string, conclusion: string | null) {
  if (status !== "completed") return status === "in_progress" ? "in_progress" : "queued";
  if (conclusion === "success") return "completed";
  if (conclusion === "cancelled") return "cancelled";
  return "failed";
}

export function validateWorkflowInputs(workflow: WorkflowInspection, submitted: Record<string, unknown>, requestId: string) {
  const allowed = new Map(workflow.inputs.map((input) => [input.name, input]));
  const normalized: Record<string, string> = {};
  for (const [name, rawValue] of Object.entries(submitted)) {
    const definition = allowed.get(name);
    if (!definition || name === "flix_run_id" || typeof rawValue !== "string" || rawValue.length > 1024) {
      throw new HttpError(400, `Workflow input "${name}" is invalid or unsupported.`);
    }
    if (definition.type === "boolean" && rawValue !== "true" && rawValue !== "false") {
      throw new HttpError(400, `Workflow input "${name}" must be true or false.`);
    }
    if (definition.type === "choice" && !definition.options.includes(rawValue)) {
      throw new HttpError(400, `Choose a valid option for workflow input "${name}".`);
    }
    normalized[name] = rawValue;
  }
  for (const definition of workflow.inputs) {
    if (definition.name === "flix_run_id") continue;
    if (definition.required && definition.default === undefined && normalized[definition.name] === undefined) {
      throw new HttpError(400, `Workflow input "${definition.name}" is required.`);
    }
  }
  if (workflow.supportsFlixRequestId) normalized.flix_run_id = requestId;
  return normalized;
}

export function getActionsAdmin() {
  return createSupabaseAdminClient();
}
