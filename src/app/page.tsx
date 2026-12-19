import Link from "next/link";

const highlights = [
  ["01", "Your repositories, your control", "Connect your GitHub account and choose repositories authorized for the FLIX App."],
  ["02", "Real workflow status", "Track GitHub-reported queue, job, step, completion, and cancellation states."],
  ["03", "Private by design", "Per-user ownership checks, encrypted integration credentials, and database row security."],
];

export default function Home() {
  return (
    <main className="min-h-screen overflow-hidden">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6 lg:px-10">
        <Link href="/" className="flex items-center gap-3" aria-label="FLIX home">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-electric text-sm font-black text-white shadow-glow">F</span>
          <span className="text-lg font-bold tracking-[.18em]">FLIX<span className="text-electric"> RDP</span></span>
        </Link>
        <nav className="flex items-center gap-3">
          <Link className="rounded-lg px-4 py-2.5 text-sm text-slate-300 hover:text-white" href="/login">Log in</Link>
          <Link className="rounded-lg bg-electric px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500" href="/signup">Create account</Link>
        </nav>
      </header>

      <section className="mx-auto grid max-w-7xl items-center gap-14 px-6 pb-24 pt-16 lg:grid-cols-[1.05fr_.95fr] lg:px-10 lg:pb-32 lg:pt-24">
        <div>
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-400/[.07] px-3 py-1.5 text-xs font-medium text-blue-200">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400" /> GITHUB ACTIONS CONTROL PLANE
          </div>
          <h1 className="max-w-3xl text-5xl font-semibold leading-[1.06] tracking-tight text-white sm:text-6xl lg:text-7xl">
            Windows automation.<br /><span className="text-blue-400">On GitHub&apos;s runners.</span>
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-8 text-slate-400">
            Dispatch and monitor authorized Windows workflows across your GitHub repositories. FLIX gives you real run status and safe controls while GitHub manages runner limits and billing.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup" className="inline-flex items-center justify-center gap-2 rounded-xl bg-electric px-6 py-3.5 font-semibold text-white shadow-glow transition hover:bg-blue-500">
              Get started <span aria-hidden="true">→</span>
            </Link>
            <Link href="/login" className="inline-flex items-center justify-center rounded-xl border border-line bg-white/[.025] px-6 py-3.5 font-medium text-slate-200 hover:bg-white/[.06]">
              Sign in to FLIX
            </Link>
          </div>
          <p className="mt-5 text-xs text-slate-500">GitHub-hosted runners are temporary CI workers—not persistent desktops or RDP servers.</p>
        </div>

        <div className="relative">
          <div className="absolute -inset-8 rounded-[40px] bg-blue-500/[.08] blur-3xl" />
          <div className="relative rounded-2xl border border-slate-700/70 bg-[#0c121e]/95 p-5 shadow-2xl sm:p-7">
            <div className="flex items-center justify-between border-b border-line pb-5">
              <div><p className="text-xs font-medium uppercase tracking-[.18em] text-slate-500">Control center</p><p className="mt-1 text-base font-semibold">Windows Actions overview</p></div>
              <span className="rounded-full border border-slate-700 px-3 py-1 text-[11px] text-slate-400">NOT CONNECTED</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {[["GitHub", "Connect an account"], ["Workflows", "Select an authorized repo"], ["Windows runner", "Not running"], ["AI Agent", "Ready when configured"]].map(([title, detail]) => (
                <div key={title} className="rounded-xl border border-line bg-white/[.025] p-4">
                  <div className="mb-4 flex items-center justify-between"><span className="text-sm font-medium">{title}</span><span className="h-2 w-2 rounded-full bg-slate-600" /></div>
                  <p className="text-xs text-slate-500">{detail}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-xl border border-line bg-[#080d16] p-4">
              <div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-300">Workflow activity</span><span className="text-[10px] text-slate-600">LIVE STATUS</span></div>
              <div className="mt-4 flex items-center gap-3"><span className="h-8 w-8 rounded-lg border border-line bg-white/[.03]" /><div className="flex-1"><div className="h-2 w-2/5 rounded bg-slate-700" /><div className="mt-2 h-1.5 w-3/5 rounded bg-slate-800" /></div><span className="text-[10px] text-slate-600">—</span></div>
            </div>
          </div>
          <p className="relative mt-3 text-center text-xs text-slate-600">Preview state only — live infrastructure appears after you connect your services.</p>
        </div>
      </section>

      <section className="border-t border-line/70 bg-[#0a101a]/70">
        <div className="mx-auto grid max-w-7xl gap-10 px-6 py-12 md:grid-cols-3 lg:px-10">
          {highlights.map(([number, title, detail]) => (
            <article key={number} className="flex gap-4">
              <span className="pt-1 font-mono text-xs text-blue-400">{number}</span>
              <div><h2 className="font-semibold text-white">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-400">{detail}</p></div>
            </article>
          ))}
        </div>
      </section>
      <footer className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6 text-xs text-slate-600 lg:px-10">
        <span>© {new Date().getFullYear()} FLIX RDP</span><span>GitHub Actions workflow management</span>
      </footer>
    </main>
  );
}
