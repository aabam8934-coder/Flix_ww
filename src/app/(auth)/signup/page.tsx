import Link from "next/link";
import { signUp } from "@/app/(auth)/actions";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const { error, message } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center px-5 py-12">
      <section className="w-full max-w-md rounded-2xl border border-line bg-panel p-7 shadow-2xl sm:p-9">
        <Link href="/" className="text-sm font-bold tracking-[.18em]">FLIX <span className="text-blue-400">RDP</span></Link>
        <h1 className="mt-8 text-2xl font-semibold">Create your account</h1>
        <p className="mt-2 text-sm text-slate-400">Your infrastructure stays under your control.</p>
        {(error || message) && <p role={error ? "alert" : "status"} className={`mt-5 rounded-lg border p-3 text-sm ${error ? "border-red-500/30 bg-red-500/10 text-red-200" : "border-blue-500/30 bg-blue-500/10 text-blue-200"}`}>{error ?? message}</p>}
        <form action={signUp} className="mt-7 space-y-4">
          <label className="block text-sm text-slate-300">Email<input required type="email" name="email" autoComplete="email" className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-white outline-none focus:border-blue-500" /></label>
          <label className="block text-sm text-slate-300">Password<input required type="password" name="password" minLength={12} autoComplete="new-password" className="mt-2 w-full rounded-lg border border-line bg-[#080d16] px-3 py-3 text-white outline-none focus:border-blue-500" /><span className="mt-1 block text-xs text-slate-500">Use at least 12 characters.</span></label>
          <button className="w-full rounded-lg bg-electric px-4 py-3 font-semibold text-white hover:bg-blue-500">Create account</button>
        </form>
        <div className="my-5 flex items-center gap-3 text-xs text-slate-600"><span className="h-px flex-1 bg-line" />OR<span className="h-px flex-1 bg-line" /></div>
        <a href="/auth/github?flow=signup" className="block rounded-lg border border-line px-4 py-3 text-center text-sm font-medium hover:bg-white/[.04]">Continue with GitHub</a>
        <p className="mt-6 text-center text-sm text-slate-400">Already registered? <Link href="/login" className="text-blue-300 hover:text-blue-200">Log in</Link></p>
      </section>
    </main>
  );
}
