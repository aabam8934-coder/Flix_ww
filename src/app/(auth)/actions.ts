"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function signIn(formData: FormData) {
  const parsed = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200) }).safeParse({
    email: String(formData.get("email") ?? "").trim(), password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) redirect("/login?error=Enter+a+valid+email+and+password.");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  redirect("/dashboard");
}

export async function signUp(formData: FormData) {
  const parsed = z.object({ email: z.string().email().max(254), password: z.string().min(12).max(200) }).safeParse({
    email: String(formData.get("email") ?? "").trim(), password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) redirect("/signup?error=Enter+a+valid+email+and+a+password+of+at+least+12+characters.");
  const supabase = await createSupabaseServerClient();
  const { error, data } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/callback` },
  });
  if (error) redirect(`/signup?error=${encodeURIComponent(error.message)}`);
  if (!data.session) redirect("/signup?message=Check your email to confirm your account.");
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(`Unable to sign out: ${error.message}`);
  redirect("/login");
}
