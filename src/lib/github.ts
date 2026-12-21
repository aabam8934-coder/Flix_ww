import { importPKCS8, SignJWT } from "jose";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getEnv } from "@/lib/env";

const API = "https://api.github.com";
const APP = "https://github.com";

export class GitHubConnectionStorageError extends Error {
  constructor(
    readonly table: "github_connections" | "integration_secrets",
    readonly code: string | undefined,
  ) {
    super(`Unable to save GitHub connection in public.${table}.`);
    this.name = "GitHubConnectionStorageError";
  }
}

export async function githubRequest<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { message?: string };
    throw new Error(`GitHub API ${response.status}: ${body.message ?? response.statusText}`);
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export function githubOAuthUrl(state: string) {
  const query = new URLSearchParams({ client_id: getEnv("GITHUB_OAUTH_CLIENT_ID"), state, scope: "read:user" });
  return `${APP}/login/oauth/authorize?${query}`;
}

export async function exchangeGitHubCode(code: string, redirectUri: string) {
  const response = await fetch(`${APP}/login/oauth/access_token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: getEnv("GITHUB_OAUTH_CLIENT_ID"),
      client_secret: getEnv("GITHUB_OAUTH_CLIENT_SECRET"),
      code,
      redirect_uri: redirectUri,
    }),
    cache: "no-store",
  });
  const payload = await response.json() as { access_token?: string; error?: string; error_description?: string };
  if (!response.ok || !payload.access_token) throw new Error(payload.error_description ?? "GitHub authorization failed.");
  return payload.access_token;
}

export async function saveGitHubConnection(userId: string, login: string, token: string) {
  const encrypted = encryptSecret(token);
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("github_connections").upsert(
    { user_id: userId, github_login: login, connected_at: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  if (error) throw new GitHubConnectionStorageError("github_connections", error.code);
  const { error: secretError } = await admin.from("integration_secrets").upsert(
    { user_id: userId, integration: "github_oauth", ...encrypted },
    { onConflict: "user_id,integration" },
  );
  if (secretError) throw new GitHubConnectionStorageError("integration_secrets", secretError.code);
}

export async function getGitHubToken(userId: string) {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("integration_secrets")
    .select("ciphertext, iv, tag").eq("user_id", userId).eq("integration", "github_oauth").maybeSingle();
  if (error) throw new Error(`Unable to read GitHub credential: ${error.message}`);
  if (!data) return null;
  return decryptSecret(data.ciphertext, data.iv, data.tag);
}

export async function githubAppJwt() {
  const privateKey = await importPKCS8(getEnv("GITHUB_APP_PRIVATE_KEY").replace(/\\n/g, "\n"), "RS256");
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt()
    .setIssuer(getEnv("GITHUB_APP_ID"))
    .setExpirationTime("9m")
    .sign(privateKey);
}

export async function getInstallationToken(installationId: number) {
  const jwt = await githubAppJwt();
  const result = await githubRequest<{ token: string }>(
    `/app/installations/${installationId}/access_tokens`,
    jwt,
    { method: "POST", body: JSON.stringify({}) },
  );
  return result.token;
}

export async function saveInstallation(userId: string, installationId: number) {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("github_connections")
    .update({ installation_id: installationId }).eq("user_id", userId);
  if (error) throw new Error(`Unable to connect GitHub App: ${error.message}`);
}
