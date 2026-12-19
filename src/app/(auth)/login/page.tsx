import Link from "next/link";
import { signIn } from "@/app/(auth)/actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center px-5 py-12">
      <section className="w-full max-w-md rounded-2xl border border-line bg-panel p-7 shadow-2xl sm:p-9">
        <Link href="/" className="text-sm font-bold tracking-[.18em]">FLIX <span className="text-blue-400">RDP</span></Link>
        <h1 className="mt-8 text-2xl font-semibold">Welcome back</h1>
        <p className="mt-2 text-sm text-slate-400">Sign in to your private control center.</p>
        {error && <p role="alert" className="mt-5 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
        <form action={signIn} className="mt-7 space-y-4">
          <label className="block text-sm text-slate-300">Email<input required type="email" name="email" autoComplete="email" className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-white outline-none focus:border-blue-500" /></label>
          <label className="block text-sm text-slate-300">Password<input required type="password" name="password" autoComplete="current-password" className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-white outline-none focus:border-blue-500" /></label>
          <button className="w-full rounded-lg bg-electric px-4 py-3 font-semibold text-white hover:bg-blue-500">Log in</button>
        </form>
        <div className="my-5 flex items-center gap-3 text-xs text-slate-600"><span className="h-px flex-1 bg-line" />OR<span className="h-px flex-1 bg-line" /></div>
        <a href="/auth/github" className="block rounded-lg border border-line px-4 py-3 text-center text-sm font-medium hover:bg-white/[.04]">Continue with GitHub</a>
        <p className="mt-6 text-center text-sm text-slate-400">New to FLIX? <Link href="/signup" className="text-blue-300 hover:text-blue-200">Create an account</Link></p>
      </section>
    </main>
  );
}
