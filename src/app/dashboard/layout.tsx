import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { signOut } from "@/app/(auth)/actions";

const links = [
  ["Overview", "/dashboard", "⌂"],
  ["Windows Actions", "/dashboard/actions", "▣"],
  ["Create Workflow", "/dashboard/create", "+"],
  ["Run History", "/dashboard/actions/history", "≡"],
  ["AI Agent", "/dashboard/agent", "✳"],
  ["GitHub", "/dashboard/github", "⌘"],
  ["Tailscale", "/dashboard/tailscale", "⌁"],
  ["Activity Logs", "/dashboard/activity", "≡"],
  ["Settings", "/dashboard/settings", "⚙"],
];

export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();
  const admin = createSupabaseAdminClient();
  const { data: profile, error } = await admin.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
  if (error) throw new Error(`Unable to load profile: ${error.message}`);
  const displayName = profile?.display_name || user.email?.split("@")[0] || "FLIX user";
  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-64 shrink-0 border-r border-line bg-[#0a1019]/90 px-4 py-6 md:flex md:flex-col">
        <Link href="/dashboard" className="flex items-center gap-3 px-2">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-electric font-black shadow-glow">F</span>
          <span className="text-sm font-bold tracking-[.17em]">FLIX <span className="text-blue-400">RDP</span></span>
        </Link>
        <p className="mb-3 mt-10 px-3 text-[10px] font-semibold uppercase tracking-[.2em] text-slate-600">Workspace</p>
        <nav className="space-y-1">
          {links.map(([label, href, icon]) => (
            <Link key={href} href={href} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-400 transition hover:bg-white/[.04] hover:text-white">
              <span className="w-5 text-center text-base text-slate-500">{icon}</span>{label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto rounded-xl border border-line bg-white/[.025] p-4">
          <p className="text-xs font-medium text-slate-300">GitHub-hosted CI</p>
          <p className="mt-1 text-[11px] leading-5 text-slate-500">Windows runners end with the job. No persistent desktop or RDP service.</p>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 border-b border-line bg-[#080c14]/90 px-4 py-3 backdrop-blur-md sm:px-7">
          <div className="flex items-center justify-between">
            <Link href="/dashboard" className="flex items-center gap-2 md:hidden">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-electric text-sm font-black">F</span>
              <span className="text-xs font-bold tracking-[.15em]">FLIX RDP</span>
            </Link>
            <div className="hidden text-xs text-slate-500 md:block">GitHub Actions workflow control</div>
            <div className="flex items-center gap-3">
              <span className="hidden max-w-48 truncate text-sm text-slate-300 sm:block">{displayName}</span>
              <form action={signOut}><button className="rounded-lg border border-line px-3 py-2 text-xs text-slate-300 hover:bg-white/[.04]">Log out</button></form>
            </div>
          </div>
          <nav aria-label="Main navigation" className="mt-3 flex gap-1 overflow-x-auto pb-1 md:hidden">
            {links.map(([label, href]) => <Link key={href} href={href} className="shrink-0 rounded-lg px-3 py-2 text-xs text-slate-400 hover:bg-white/[.05] hover:text-white">{label}</Link>)}
          </nav>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-7 sm:px-7 sm:py-9">{children}</main>
      </div>
    </div>
  );
}
