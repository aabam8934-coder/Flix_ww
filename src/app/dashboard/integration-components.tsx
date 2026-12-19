"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type JsonResponse = Record<string, unknown> & { error?: string };
type Activity = { id: string; action: string; details: Record<string, unknown>; created_at: string };

async function api<T extends JsonResponse>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
    cache: "no-store",
  });
  const body = await response.json() as T;
  if (!response.ok) throw new Error(body.error ?? "Request failed.");
  return body;
}

function PageTitle({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="mb-7"><p className="text-[10px] font-semibold uppercase tracking-[.22em] text-blue-400">{eyebrow}</p><h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">{description}</p></div>;
}

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-line bg-panel p-5 sm:p-6">{title && <h2 className="mb-4 text-sm font-semibold text-slate-200">{title}</h2>}{children}</section>;
}

function Notice({ message, error = false }: { message: string; error?: boolean }) {
  return <div role={error ? "alert" : "status"} className={`rounded-lg border px-3 py-2.5 text-sm ${error ? "border-red-500/30 bg-red-500/[.08] text-red-200" : "border-blue-400/20 bg-blue-400/[.06] text-blue-200"}`}>{message}</div>;
}

export function Overview({ githubLogin, installationId, tailscaleStatus }: {
  githubLogin?: string; installationId?: number; tailscaleStatus?: string;
}) {
  const cards = [
    { title: "GitHub", value: githubLogin ? `@${githubLogin}` : "Not connected", href: "/dashboard/github", active: Boolean(githubLogin && installationId) },
    { title: "Windows Actions", value: "GitHub-hosted runners", href: "/dashboard/actions", active: Boolean(githubLogin && installationId) },
    { title: "Tailscale", value: tailscaleStatus === "connected" ? "Verified" : tailscaleStatus ?? "Not connected", href: "/dashboard/tailscale", active: tailscaleStatus === "connected" },
    { title: "AI Agent", value: "Inspect repositories", href: "/dashboard/agent", active: false },
  ];
  return <>
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-[10px] font-semibold uppercase tracking-[.22em] text-blue-400">Workspace</p><h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Overview</h1><p className="mt-2 text-sm leading-6 text-slate-400">Manage authorized GitHub Actions workflows and your connected integrations.</p></div>
      <Link href="/dashboard/actions" className="rounded-lg bg-electric px-4 py-3 text-center text-sm font-semibold text-white hover:bg-blue-500">＋ CREATE WINDOWS RUN</Link>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map((card) => <Link key={card.title} href={card.href} className="rounded-xl border border-line bg-panel p-5 transition hover:border-slate-600"><div className="flex items-center justify-between"><span className="text-sm text-slate-400">{card.title}</span><span className={`h-2 w-2 rounded-full ${card.active ? "bg-emerald-400" : "bg-slate-600"}`} /></div><p className="mt-4 truncate text-lg font-semibold text-white">{card.value}</p><p className="mt-1 text-xs text-slate-500">{card.active ? "Connected" : "Review setup"}</p></Link>)}</div>
    <div className="mt-5 grid gap-4 lg:grid-cols-[1.2fr_.8fr]">
      <Card title="GitHub Actions — not a virtual desktop">
        <p className="text-sm leading-7 text-slate-400">Windows jobs run on GitHub&apos;s hosted CI runners, consume your plan&apos;s Actions minutes, and end when the job finishes. FLIX does not provide a persistent desktop, RDP server, or a way around GitHub runner limits.</p>
        <div className="mt-5 flex flex-wrap gap-3"><Link href="/dashboard/actions" className="rounded-lg bg-electric px-4 py-2.5 text-sm font-semibold text-white">Open Windows Actions</Link><Link href="/dashboard/create" className="rounded-lg border border-line px-4 py-2.5 text-sm text-slate-300 hover:bg-white/[.04]">Create safe workflow</Link></div>
      </Card>
      <Card title="Keep the account secure">
        <ol className="space-y-3 text-sm text-slate-400">{[
          ["Connect GitHub", "/dashboard/github"],
          ["Install the FLIX App only on selected repositories", "/dashboard/github"],
          ["Review run state and cancel active FLIX runs", "/dashboard/actions/history"],
        ].map(([label, href], index) => <li key={label} className="flex gap-3"><span className="font-mono text-xs text-blue-400">0{index + 1}</span><Link href={href} className="hover:text-blue-200">{label}</Link></li>)}</ol>
      </Card>
    </div>
  </>;
}

export function GitHubPanel({ githubLogin, installationId, error }: { githubLogin?: string; installationId?: number; error?: string }) {
  const [message, setMessage] = useState(error ? "GitHub connection could not be completed. Review the app configuration and try again." : "");
  const [busy, setBusy] = useState(false);
  async function disconnect() {
    setBusy(true); setMessage("");
    try { await api("/api/github/disconnect", { method: "POST" }); window.location.reload(); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "Unable to disconnect GitHub."); }
    finally { setBusy(false); }
  }
  return <>
    <PageTitle eyebrow="Integrations" title="GitHub" description="Connect your GitHub identity, then grant FLIX access only to selected repositories." />
    {message && <div className="mb-4"><Notice message={message} error={!message.startsWith("Connected")} /></div>}
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="GitHub account">
        <p className="text-sm leading-6 text-slate-400">FLIX uses read-only profile access to verify your identity. Repository actions use an installation token scoped to repositories you authorize.</p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {githubLogin ? <><span className="rounded-full border border-emerald-400/20 bg-emerald-400/[.08] px-3 py-1.5 text-xs text-emerald-300">Connected as @{githubLogin}</span><a href="/api/github/connect" className="rounded-lg border border-line px-3 py-2 text-xs text-slate-300 hover:bg-white/[.04]">Reconnect</a></> : <a href="/api/github/connect" className="rounded-lg bg-electric px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500">Connect GitHub</a>}
        </div>
      </Card>
      <Card title="FLIX GitHub App">
        <p className="text-sm leading-6 text-slate-400">Install on selected repositories with the minimum workflow and Actions permissions required. FLIX cannot access repositories outside the installation.</p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {installationId ? <span className="rounded-full border border-emerald-400/20 bg-emerald-400/[.08] px-3 py-1.5 text-xs text-emerald-300">App installed · #{installationId}</span> : <span className="text-xs text-slate-500">App not installed</span>}
          <a href="/api/github/install" className="rounded-lg border border-line px-3 py-2 text-xs text-slate-300 hover:bg-white/[.04]">{installationId ? "Manage installation" : "Install FLIX App"}</a>
        </div>
      </Card>
    </div>
    {githubLogin && <div className="mt-4"><Card title="Disconnect GitHub"><p className="mb-4 text-sm text-slate-400">Revoke the FLIX GitHub App installation and read-only profile authorization.</p><button disabled={busy} onClick={disconnect} className="rounded-lg border border-red-500/30 px-4 py-2 text-sm text-red-200 hover:bg-red-500/10 disabled:opacity-50">{busy ? "Disconnecting…" : "Disconnect GitHub"}</button></Card></div>}
  </>;
}

export function TailscalePanel({ initialStatus, initialTailnet, error }: { initialStatus?: string; initialTailnet?: string; error?: string }) {
  const [tailnet, setTailnet] = useState(initialTailnet ?? "");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [status, setStatus] = useState(initialStatus ?? "disconnected");
  const [devices, setDevices] = useState<Array<{ hostname: string; addresses: string[]; os: string }>>([]);
  const [message, setMessage] = useState(error ? "Tailscale connection could not be verified." : "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialStatus !== "connected") return;
    api<{ devices: typeof devices }>("/api/tailscale/status").then((result) => setDevices(result.devices))
      .catch((cause) => { setStatus("expired"); setMessage(cause instanceof Error ? cause.message : "Tailscale authorization expired."); });
  }, [initialStatus]);

  async function connect(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const result = await api<{ status: string; devices: typeof devices }>("/api/tailscale/connect", {
        method: "POST", body: JSON.stringify({ tailnet, clientId, clientSecret }),
      });
      setStatus(result.status); setDevices(result.devices); setClientSecret("");
      setMessage("Tailscale connected and verified from the official API.");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Unable to connect Tailscale."); }
    finally { setBusy(false); }
  }

  async function disconnect() {
    setBusy(true); setMessage("");
    try { await api("/api/tailscale/disconnect", { method: "POST" }); setStatus("disconnected"); setDevices([]); setClientSecret(""); setMessage("Tailscale credentials removed."); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "Unable to disconnect Tailscale."); }
    finally { setBusy(false); }
  }

  const connected = status === "connected";
  return <>
    <PageTitle eyebrow="Private network" title="Tailscale" description="Connect your own tailnet with an official scoped OAuth client. FLIX never asks for your Tailscale password." />
    {message && <div className="mb-4"><Notice message={message} error={message.includes("failed") || message.includes("Unable") || message.includes("expired")} /></div>}
    <div className="grid gap-4 lg:grid-cols-[1fr_.85fr]">
      <Card title="Tailnet authorization">
        <form onSubmit={connect} className="space-y-4">
          <label className="block text-xs text-slate-400">Tailnet domain or ID<input required value={tailnet} onChange={(event) => setTailnet(event.target.value)} placeholder="example.com or tailnet ID" className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-sm text-white outline-none focus:border-blue-500" /></label>
          <label className="block text-xs text-slate-400">OAuth client ID<input required value={clientId} onChange={(event) => setClientId(event.target.value)} autoComplete="off" className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-sm text-white outline-none focus:border-blue-500" /></label>
          <label className="block text-xs text-slate-400">OAuth client secret<input required type="password" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} autoComplete="new-password" className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-sm text-white outline-none focus:border-blue-500" /><span className="mt-1 block text-[11px] text-slate-600">Encrypted server-side. Never displayed or logged.</span></label>
          <button disabled={busy} className="rounded-lg bg-electric px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">{busy ? "Verifying…" : "Connect Tailscale"}</button>
        </form>
      </Card>
      <Card title="Authorized devices">
        <div className="mb-4 flex items-center justify-between"><span className="text-sm text-slate-400">Network status</span><span className={`rounded-full px-3 py-1 text-xs ${connected ? "bg-emerald-400/[.08] text-emerald-300" : status === "expired" ? "bg-amber-400/[.08] text-amber-200" : "bg-white/[.04] text-slate-500"}`}>{status}</span></div>
        {devices.length ? <div className="space-y-2">{devices.map((device, index) => <div key={`${device.hostname}-${index}`} className="rounded-lg border border-line bg-white/[.02] p-3"><p className="text-sm font-medium">{device.hostname}</p><p className="mt-1 text-xs text-slate-500">{device.os} · {device.addresses.join(", ")}</p></div>)}</div> : <p className="text-sm text-slate-500">Verify your connection to load actual device information.</p>}
        {connected && <button onClick={disconnect} disabled={busy} className="mt-5 rounded-lg border border-line px-3 py-2 text-xs text-slate-300 hover:bg-white/[.04] disabled:opacity-50">Disconnect Tailscale</button>}
      </Card>
    </div>
    <p className="mt-4 text-xs leading-5 text-slate-600">Create an OAuth client in the Tailscale admin console with device-read access. FLIX stores its client secret encrypted and uses it only server-side.</p>
  </>;
}

export function AgentPanel() {
  const [repository, setRepository] = useState("");
  const [report, setReport] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function inspect(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setReport("");
    try {
      const result = await api<{ report: string }>("/api/agent/inspect", { method: "POST", body: JSON.stringify({ repository }) });
      setReport(result.report);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Repository review failed."); }
    finally { setBusy(false); }
  }
  return <>
    <PageTitle eyebrow="FLIX AI AGENT" title="Repository assistant" description="Inspect non-secret repository metadata, flag configuration gaps, and explain safe next steps." />
    {error && <div className="mb-4"><Notice message={error} error /></div>}
    <div className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
      <Card title="Inspect a repository">
        <form onSubmit={inspect} className="space-y-4"><label className="block text-xs text-slate-400">Authorized repository (owner/name)<input required value={repository} onChange={(event) => setRepository(event.target.value)} placeholder="your-account/project" className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-sm text-white outline-none focus:border-blue-500" /></label><button disabled={busy} className="rounded-lg bg-electric px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{busy ? "Inspecting…" : "Inspect repository"}</button></form>
        <p className="mt-4 text-xs leading-5 text-slate-500">Only root filenames, flix/vm.json, and package metadata are inspected. Secret files are not fetched.</p>
      </Card>
      <Card title="FLIX AI AGENT findings">
        {report ? <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-slate-300">{report}</pre> : <p className="text-sm leading-6 text-slate-500">Choose an authorized repository to request analysis. Requires OPENAI_API_KEY to be configured by the service operator.</p>}
      </Card>
    </div>
  </>;
}

export function ActivityPanel() {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ activities: Activity[] }>("/api/activity").then((result) => setActivities(result.activities))
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to load activity."));
  }, []);
  return <>
    <PageTitle eyebrow="Audit trail" title="Activity logs" description="Recent account and workflow control actions. Credentials and tokens are excluded." />
    {error && <Notice message={error} error />}
    <Card>{activities.length ? <div className="divide-y divide-line">{activities.map((activity) => <div key={activity.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"><span className="text-sm text-slate-300">{activity.action.replaceAll(".", " ")}</span><time className="text-xs text-slate-500">{new Date(activity.created_at).toLocaleString()}</time></div>)}</div> : <p className="py-3 text-sm text-slate-500">No activity recorded yet.</p>}</Card>
  </>;
}

export function SettingsPanel({ initialName }: { initialName: string }) {
  const [name, setName] = useState(initialName);
  const [message, setMessage] = useState("");
  async function save(event: React.FormEvent) {
    event.preventDefault(); setMessage("");
    try { await api("/api/account", { method: "PATCH", body: JSON.stringify({ displayName: name }) }); setMessage("Profile updated."); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "Unable to update profile."); }
  }
  return <>
    <PageTitle eyebrow="Account" title="Settings" description="Manage your FLIX profile and account-level security." />
    {message && <div className="mb-4"><Notice message={message} error={!message.includes("updated")} /></div>}
    <Card title="Profile"><form onSubmit={save} className="max-w-lg space-y-4"><label className="block text-xs text-slate-400">Display name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-sm text-white outline-none focus:border-blue-500" /></label><button className="rounded-lg bg-electric px-4 py-2.5 text-sm font-semibold">Save changes</button></form></Card>
  </>;
}
