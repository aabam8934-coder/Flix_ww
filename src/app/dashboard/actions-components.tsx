"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type JsonResponse = Record<string, unknown> & { error?: string };
type Repository = { id: number; fullName: string; defaultBranch: string; canWrite: boolean };
type WorkflowInput = {
  name: string;
  description: string;
  required: boolean;
  type: "string" | "boolean" | "choice" | "number" | "environment";
  default?: string | number | boolean;
  options: string[];
};
type Workflow = {
  id: number;
  name: string;
  path: string;
  state: string;
  html_url: string;
  dispatchable: boolean;
  blockedReason?: string;
  timeoutMinutes: number;
  inputs: WorkflowInput[];
};
type Run = {
  id: number;
  name: string;
  workflowId: number;
  runNumber: number;
  attempt: number;
  status: string;
  conclusion: string | null;
  branch: string;
  actor: string;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  elapsedSeconds: number | null;
  url: string;
  flixManaged: boolean;
};
type RunDetail = {
  run: {
    id: number;
    name: string;
    status: string;
    conclusion: string | null;
    actor: string;
    startedAt: string | null;
    updatedAt: string;
    elapsedSeconds: number | null;
    url: string;
    timeoutMinutes: number;
    runnerMaximumMinutes: number;
  };
  jobs: Array<{
    id: number;
    name: string;
    status: string;
    conclusion: string | null;
    startedAt: string | null;
    completedAt: string | null;
    runner: string | null;
    runnerGroup: string | null;
    steps: Array<{ name: string; status: string; conclusion: string | null; startedAt: string | null; completedAt: string | null }>;
  }>;
  controlPlaneLog: Array<{ id: string; stage: string; message: string; created_at: string }>;
};
type Usage = {
  runUsage: Record<string, { total_ms?: number; jobs?: number }>;
  billing: { includedMinutes: number; usedMinutes: number; paidMinutes: number; remainingMinutes: number } | null;
  billingMessage: string;
};

async function api<T extends JsonResponse>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    cache: "no-store",
  });
  const result = await response.json() as T;
  if (!response.ok) throw new Error(result.error ?? "GitHub Actions request failed.");
  return result;
}

function PageTitle({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children?: React.ReactNode }) {
  return <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[10px] font-semibold uppercase tracking-[.22em] text-blue-400">{eyebrow}</p><h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">{description}</p></div>{children}</div>;
}

function Notice({ message, error = false }: { message: string; error?: boolean }) {
  return <div role={error ? "alert" : "status"} className={`rounded-lg border px-3 py-2.5 text-sm ${error ? "border-red-500/30 bg-red-500/[.08] text-red-200" : "border-blue-400/20 bg-blue-400/[.06] text-blue-200"}`}>{message}</div>;
}

function statusStyle(status: string) {
  if (status === "completed" || status === "success") return "bg-emerald-400/[.08] text-emerald-300";
  if (status === "failed" || status === "failure" || status === "timed_out") return "bg-red-400/[.08] text-red-200";
  if (status === "cancelled") return "bg-slate-400/[.12] text-slate-300";
  if (status === "in_progress" || status === "running") return "bg-blue-400/[.08] text-blue-200";
  return "bg-amber-400/[.08] text-amber-200";
}

function statusLabel(run: Pick<Run, "status" | "conclusion">) {
  if (run.status === "in_progress") return "running";
  if (run.status === "completed") return run.conclusion ?? "success";
  if (run.status === "failed") return run.conclusion === "timed_out" ? "timed out" : "failed";
  if (run.status === "cancelled") return "cancelled";
  return "queued";
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return "—";
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}m ${remainder}s`;
}

function RepositorySelect({ repositories, value, onChange }: {
  repositories: Repository[];
  value: string;
  onChange: (repository: string) => void;
}) {
  if (!repositories.length) {
    return <p className="rounded-lg border border-line bg-white/[.02] p-4 text-sm text-slate-400">
      No authorized repositories found. Connect GitHub and install the FLIX App on a repository first.{" "}
      <Link href="/dashboard/github" className="text-blue-300 hover:text-blue-200">GitHub settings →</Link>
    </p>;
  }
  return <label className="block text-xs text-slate-400">Authorized repository
    <select value={value} onChange={(event) => onChange(event.target.value)} className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-sm text-white outline-none focus:border-blue-500">
      {repositories.map((repository) => <option key={repository.id} value={repository.fullName}>{repository.fullName}</option>)}
    </select>
  </label>;
}

function useRepositories() {
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [repository, setRepository] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ repositories: Repository[] }>("/api/github/repos")
      .then(({ repositories: data }) => {
        setRepositories(data);
        if (data[0]) setRepository(data[0].fullName);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to load authorized repositories."));
  }, []);
  return { repositories, repository, setRepository, error };
}

export function WindowsWorkflowBuilder() {
  const { repositories, repository, setRepository, error: repoError } = useRepositories();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function create() {
    if (!repository) return;
    setBusy(true); setMessage(""); setError("");
    try {
      const result = await api<{ created: boolean; workflow: { name: string; path: string; state: string } }>("/api/actions/workflows", {
        method: "POST",
        body: JSON.stringify({ repository }),
      });
      setMessage(result.created
        ? "Safe Windows workflow committed. GitHub has recognized it and it is ready to run."
        : "The FLIX-managed Windows workflow already exists and is ready to run.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the workflow.");
    } finally { setBusy(false); }
  }
  return <>
    <PageTitle eyebrow="Workflow setup" title="Create Windows workflow" description="Add a bounded, manual-only Windows runner check to an authorized repository. This creates a CI workflow, not a persistent PC." />
    {(repoError || error) && <div className="mb-4"><Notice message={repoError || error} error /> </div>}
    {message && <div className="mb-4"><Notice message={message} /></div>}
    <div className="grid gap-4 lg:grid-cols-[1fr_.85fr]">
      <section className="rounded-xl border border-line bg-panel p-5 sm:p-6">
        <h2 className="mb-4 text-sm font-semibold text-slate-200">Repository</h2>
        <RepositorySelect repositories={repositories} value={repository} onChange={setRepository} />
        <button disabled={busy || !repository} onClick={() => void create()} className="mt-5 w-full rounded-lg bg-electric px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">
          {busy ? "Creating workflow…" : "Create safe Windows workflow"}
        </button>
      </section>
      <section className="rounded-xl border border-line bg-panel p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-slate-200">Workflow guardrails</h2>
        <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-400">
          <li>Manual <code className="text-blue-200">workflow_dispatch</code> only; no schedules or automatic runner loops.</li>
          <li>Runs on GitHub&apos;s <code className="text-blue-200">windows-latest</code> with a 15-minute timeout.</li>
          <li>Reports basic runner state only. It does not expose RDP, persist a session, or start a remote-access service.</li>
          <li>The GitHub-hosted runner ends when the job finishes and remains subject to your GitHub plan&apos;s quotas.</li>
        </ul>
        <Link href="/dashboard/actions" className="mt-5 inline-block text-sm text-blue-300 hover:text-blue-200">Open Windows Actions →</Link>
      </section>
    </div>
  </>;
}

export function WindowsActionsPanel({ historyOnly = false }: { historyOnly?: boolean }) {
  const { repositories, repository, setRepository, error: repoError } = useRepositories();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<number | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyRun, setBusyRun] = useState(false);
  const [busyCancel, setBusyCancel] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const selectedWorkflow = useMemo(
    () => workflows.find((workflow) => workflow.id === selectedWorkflowId),
    [workflows, selectedWorkflowId],
  );
  const selectedRun = useMemo(() => runs.find((run) => run.id === selectedRunId), [runs, selectedRunId]);

  const refreshWorkflows = useCallback(async () => {
    if (!repository || historyOnly) return;
    const result = await api<{ workflows: Workflow[] }>(`/api/actions/workflows?repository=${encodeURIComponent(repository)}`);
    setWorkflows(result.workflows);
    setSelectedWorkflowId((current) => result.workflows.some((workflow) => workflow.id === current)
      ? current
      : result.workflows.find((workflow) => workflow.dispatchable)?.id ?? null);
  }, [repository, historyOnly]);

  const refreshRuns = useCallback(async () => {
    if (!repository) return;
    const result = await api<{ runs: Run[] }>(`/api/actions/runs?repository=${encodeURIComponent(repository)}`);
    setRuns(result.runs);
    setSelectedRunId((current) => result.runs.some((run) => run.id === current)
      ? current
      : result.runs.find((run) => run.status === "queued" || run.status === "in_progress")?.id
        ?? result.runs[0]?.id ?? null);
  }, [repository]);

  const refresh = useCallback(async () => {
    if (!repository) return;
    setLoading(true); setError("");
    try {
      await Promise.all([refreshRuns(), refreshWorkflows()]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to refresh GitHub Actions status.");
    } finally { setLoading(false); }
  }, [repository, refreshRuns, refreshWorkflows]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!repository) return;
    const timer = window.setInterval(() => void refreshRuns(), 12000);
    return () => window.clearInterval(timer);
  }, [repository, refreshRuns]);

  useEffect(() => {
    if (!selectedWorkflow) { setInputs({}); return; }
    setInputs(Object.fromEntries(selectedWorkflow.inputs
      .filter((input) => input.name !== "flix_run_id" && input.default !== undefined)
      .map((input) => [input.name, String(input.default)])));
  }, [selectedWorkflow]);

  useEffect(() => {
    if (!repository || !selectedRunId) { setDetail(null); setUsage(null); return; }
    let active = true;
    const loadDetail = async () => {
      try {
        const result = await api<RunDetail>(`/api/actions/runs/${selectedRunId}?repository=${encodeURIComponent(repository)}`);
        if (active) setDetail(result);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load workflow job details.");
      }
    };
    void loadDetail();
    const timer = window.setInterval(() => void loadDetail(), 12000);
    return () => { active = false; window.clearInterval(timer); };
  }, [repository, selectedRunId]);

  async function dispatch() {
    if (!repository || !selectedWorkflow?.dispatchable) return;
    setBusyRun(true); setError(""); setMessage("");
    try {
      const result = await api<{ trackable: boolean }>("/api/actions/runs", {
        method: "POST",
        body: JSON.stringify({
          repository,
          workflowId: selectedWorkflow.id,
          inputs,
        }),
      });
      setMessage(result.trackable
        ? "GitHub accepted the dispatch request. Waiting for the actual runner status…"
        : "GitHub accepted the dispatch, but this workflow does not expose a FLIX correlation ID. It cannot be safely matched or stopped from FLIX.");
      await refreshRuns();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "GitHub rejected the workflow run.");
    } finally { setBusyRun(false); }
  }

  async function cancelRun() {
    if (!repository || !selectedRunId || !selectedRun?.flixManaged) return;
    setBusyCancel(true); setError(""); setMessage("");
    try {
      await api(`/api/actions/runs/${selectedRunId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ repository }),
      });
      setMessage("GitHub accepted the cancellation request. The final state will update when GitHub confirms it.");
      await refreshRuns();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel this workflow.");
    } finally { setBusyCancel(false); }
  }

  async function loadUsage() {
    if (!repository || !selectedRunId || !selectedRun?.flixManaged) return;
    setError("");
    try {
      const result = await api<Usage>(`/api/actions/usage?repository=${encodeURIComponent(repository)}&runId=${selectedRunId}`);
      setUsage(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "GitHub usage information is unavailable.");
    }
  }

  return <>
    <PageTitle
      eyebrow="GitHub Actions · Windows"
      title={historyOnly ? "Windows run history" : "Windows Actions"}
      description={historyOnly
        ? "Actual workflow runs initiated by your connected GitHub account, with status and job-step history."
        : "Select an authorized repository and manually dispatch a legitimate Windows automation workflow on GitHub-hosted runners."}
    >
      <div className="flex flex-wrap gap-2">
        <Link href="/dashboard/create" className="rounded-lg border border-line px-3 py-2.5 text-sm text-slate-300 hover:bg-white/[.04]">Create workflow</Link>
        <button onClick={() => void refresh()} disabled={loading} className="rounded-lg bg-electric px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">{loading ? "Refreshing…" : "Refresh"}</button>
      </div>
    </PageTitle>
    {(repoError || error) && <div className="mb-4"><Notice message={repoError || error} error /> </div>}
    {message && <div className="mb-4"><Notice message={message} /></div>}

    <section className="mb-5 rounded-xl border border-line bg-panel p-5">
      <RepositorySelect repositories={repositories} value={repository} onChange={(value) => { setRepository(value); setSelectedRunId(null); setSelectedWorkflowId(null); }} />
      {repository && <p className="mt-2 text-[11px] text-slate-500">Actions are limited to repositories included in your FLIX GitHub App installation.</p>}
    </section>

    {!historyOnly && <section className="mb-5 rounded-xl border border-line bg-panel p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="text-sm font-semibold text-slate-200">Available Windows workflows</h2><p className="mt-1 text-xs text-slate-500">Only active, manually dispatchable Windows workflows are runnable.</p></div>
        <Link href="/dashboard/create" className="text-xs text-blue-300 hover:text-blue-200">Add safe workflow →</Link>
      </div>
      {!workflows.length ? <p className="mt-4 text-sm text-slate-500">No Windows workflows found. Create the safe FLIX workflow or add a manual Windows workflow in your repository.</p> : <div className="mt-4 grid gap-3 xl:grid-cols-2">
        {workflows.map((workflow) => <article key={workflow.id} className={`rounded-lg border p-4 ${workflow.id === selectedWorkflowId ? "border-blue-400/60 bg-blue-400/[.04]" : "border-line bg-white/[.015]"}`}>
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium text-slate-200">{workflow.name}</p><p className="mt-1 truncate font-mono text-[10px] text-slate-500">{workflow.path}</p></div><span className={`shrink-0 rounded-full px-2 py-1 text-[9px] uppercase ${workflow.dispatchable ? "bg-emerald-400/[.08] text-emerald-300" : "bg-amber-400/[.08] text-amber-200"}`}>{workflow.dispatchable ? "Ready" : "Blocked"}</span></div>
          <p className="mt-3 text-xs text-slate-400">Configured Windows timeout: {workflow.timeoutMinutes} minutes</p>
          {workflow.blockedReason && <p className="mt-2 text-xs leading-5 text-amber-100/70">{workflow.blockedReason}</p>}
          {workflow.dispatchable && <button onClick={() => setSelectedWorkflowId(workflow.id)} className="mt-3 rounded-md border border-line px-3 py-1.5 text-xs text-blue-200 hover:bg-white/[.04]">{workflow.id === selectedWorkflowId ? "Selected" : "Select workflow"}</button>}
        </article>)}
      </div>}

      {selectedWorkflow?.dispatchable && <div className="mt-5 border-t border-line pt-5">
        <h3 className="text-sm font-semibold text-slate-200">Run {selectedWorkflow.name}</h3>
        {selectedWorkflow.inputs.filter((input) => input.name !== "flix_run_id").length > 0 && <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {selectedWorkflow.inputs.filter((input) => input.name !== "flix_run_id").map((input) => <label key={input.name} className="block text-xs text-slate-400">
            {input.name}{input.required ? " *" : ""}{input.description && <span className="ml-1 text-slate-600">— {input.description}</span>}
            {input.type === "choice" ? <select required={input.required} value={inputs[input.name] ?? ""} onChange={(event) => setInputs((current) => ({ ...current, [input.name]: event.target.value }))} className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-2.5 text-sm text-white">
              <option value="">Select…</option>{input.options.map((option) => <option key={option} value={option}>{option}</option>)}
            </select> : input.type === "boolean" ? <select required={input.required} value={inputs[input.name] ?? ""} onChange={(event) => setInputs((current) => ({ ...current, [input.name]: event.target.value }))} className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-2.5 text-sm text-white">
              <option value="">Select…</option><option value="true">true</option><option value="false">false</option>
            </select> : <input required={input.required} type={input.type === "number" ? "number" : "text"} value={inputs[input.name] ?? ""} onChange={(event) => setInputs((current) => ({ ...current, [input.name]: event.target.value }))} className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-2.5 text-sm text-white" />}
          </label>)}
        </div>}
        {selectedWorkflow.inputs.some((input) => input.name !== "flix_run_id") && <p className="mt-3 text-[11px] text-amber-100/70">Do not enter passwords, access tokens, or other secrets as workflow inputs. Store secrets in GitHub repository settings instead.</p>}
        <button onClick={() => void dispatch()} disabled={busyRun || !repository} className="mt-4 rounded-lg bg-electric px-5 py-3 text-sm font-bold tracking-wide text-white hover:bg-blue-500 disabled:opacity-50">
          {busyRun ? "DISPATCHING…" : "CREATE WINDOWS RUN"}
        </button>
      </div>}
    </section>}

    <section className="grid gap-5 xl:grid-cols-[.9fr_1.1fr]">
      <div className="rounded-xl border border-line bg-panel p-5">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-sm font-semibold text-slate-200">Workflow history</h2><span className="text-[10px] text-slate-500">AUTO-REFRESH · 12s</span></div>
        {!runs.length ? <p className="py-5 text-sm text-slate-500">No manually triggered runs found for this GitHub account.</p> : <div className="space-y-2">
          {runs.map((run) => <button key={run.id} onClick={() => { setSelectedRunId(run.id); setUsage(null); }} className={`w-full rounded-lg border p-3 text-left transition ${run.id === selectedRunId ? "border-blue-400/50 bg-blue-400/[.04]" : "border-line hover:bg-white/[.025]"}`}>
            <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium text-slate-200">{run.name}</span><span className={`shrink-0 rounded-full px-2 py-1 text-[9px] uppercase ${statusStyle(statusLabel(run))}`}>{statusLabel(run)}</span></div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500"><span>#{run.runNumber}</span><span>{run.branch}</span><span>{run.actor}</span>{run.elapsedSeconds !== null && <span>{formatDuration(run.elapsedSeconds)}</span>}</div>
          </button>)}
        </div>}
      </div>

      <div className="rounded-xl border border-line bg-panel p-5 sm:p-6">
        {!selectedRun ? <div><h2 className="text-sm font-semibold text-slate-200">Run details</h2><p className="mt-3 text-sm text-slate-500">Select a run to view its actual job and step states.</p></div> : <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div><h2 className="text-sm font-semibold text-slate-200">{selectedRun.name}</h2><p className="mt-1 text-xs text-slate-500">Run #{selectedRun.runNumber} · {selectedRun.actor} · {selectedRun.branch}</p></div>
            <div className="flex flex-wrap gap-2">
              <a href={selectedRun.url} target="_blank" rel="noreferrer" className="rounded-lg border border-line px-3 py-2 text-xs text-blue-300 hover:bg-white/[.04]">GitHub run &amp; logs ↗</a>
              {selectedRun.flixManaged && (selectedRun.status === "queued" || selectedRun.status === "in_progress") && <button onClick={() => void cancelRun()} disabled={busyCancel} className="rounded-lg border border-red-500/30 px-3 py-2 text-xs text-red-200 hover:bg-red-500/[.08] disabled:opacity-50">{busyCancel ? "Stopping…" : "STOP WORKFLOW"}</button>}
            </div>
          </div>
          {!detail ? <p className="mt-5 text-sm text-slate-500">Loading GitHub job status…</p> : <>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg bg-white/[.025] p-3"><p className="text-[10px] uppercase tracking-wide text-slate-500">Run status</p><p className="mt-1 text-sm capitalize text-slate-200">{(detail.run.status === "completed" ? detail.run.conclusion ?? "success" : detail.run.status).replace("_", " ")}</p></div>
              <div className="rounded-lg bg-white/[.025] p-3"><p className="text-[10px] uppercase tracking-wide text-slate-500">Elapsed</p><p className="mt-1 text-sm text-slate-200">{formatDuration(detail.run.elapsedSeconds)}</p></div>
              <div className="rounded-lg bg-white/[.025] p-3"><p className="text-[10px] uppercase tracking-wide text-slate-500">Workflow timeout</p><p className="mt-1 text-sm text-slate-200">{detail.run.timeoutMinutes} min · max {detail.run.runnerMaximumMinutes} min</p></div>
            </div>
            <div className="mt-5">
              <div className="mb-3 flex items-center justify-between"><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">GitHub job and step status</h3><span className="text-[10px] text-slate-600">LIVE STATUS</span></div>
              {detail.jobs.length ? <div className="space-y-3">{detail.jobs.map((job) => <div key={job.id} className="rounded-lg border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium text-slate-200">{job.name}</span><span className={`rounded-full px-2 py-1 text-[9px] uppercase ${statusStyle(job.conclusion ?? job.status)}`}>{job.conclusion ?? job.status.replace("_", " ")}</span></div>
                <p className="mt-1 text-[10px] text-slate-500">Runner: {job.runner ?? "Pending"}{job.runnerGroup ? ` · ${job.runnerGroup}` : ""}</p>
                {job.steps.length > 0 && <ol className="mt-3 space-y-2">{job.steps.map((step, index) => <li key={`${job.id}-${index}`} className="flex items-center justify-between gap-3 text-xs"><span className="truncate text-slate-400">{step.name}</span><span className={`shrink-0 capitalize ${step.conclusion === "failure" ? "text-red-300" : step.conclusion === "success" ? "text-emerald-300" : "text-slate-500"}`}>{step.conclusion ?? step.status.replace("_", " ")}</span></li>)}</ol>}
              </div>)}</div> : <p className="text-sm text-slate-500">GitHub has not published job details yet.</p>}
            </div>
            {detail.controlPlaneLog.length > 0 && <div className="mt-5 border-t border-line pt-4"><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">FLIX activity log</h3><ul className="mt-3 space-y-2">{detail.controlPlaneLog.map((entry) => <li key={entry.id} className="flex gap-3 text-xs"><time className="shrink-0 text-slate-600">{new Date(entry.created_at).toLocaleTimeString()}</time><span className="text-slate-300">{entry.stage}: {entry.message}</span></li>)}</ul></div>}
            <div className="mt-5 border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Usage and runner limits</h3><p className="mt-1 text-[11px] text-slate-500">GitHub&apos;s remaining billing quota is shown only when its API authorizes access.</p></div><button onClick={() => void loadUsage()} disabled={!selectedRun.flixManaged} className="rounded-lg border border-line px-3 py-2 text-xs text-slate-300 disabled:opacity-40">Load GitHub usage</button></div>
              {usage && <div className="mt-3 space-y-2 text-xs text-slate-300">
                {Object.entries(usage.runUsage).map(([runner, value]) => <p key={runner}>{runner}: {Math.ceil((value.total_ms ?? 0) / 60000)} billable minutes across {value.jobs ?? 0} job(s)</p>)}
                {usage.billing ? <p>Included minutes: {usage.billing.includedMinutes} · used: {usage.billing.usedMinutes} · paid: {usage.billing.paidMinutes} · remaining included: {usage.billing.remainingMinutes}</p> : <p className="text-slate-500">{usage.billingMessage}</p>}
              </div>}
            </div>
          </>}
          <p className="mt-4 text-[11px] leading-5 text-slate-600">FLIX displays job/step metadata and control-plane events, not arbitrary shell output. Use the GitHub logs link for full logs in GitHub&apos;s authenticated UI; do not print secrets in your workflow.</p>
        </>}
      </div>
    </section>
  </>;
}
