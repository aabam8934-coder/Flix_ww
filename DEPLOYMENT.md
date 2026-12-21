# Deployment checklist

1. Provision Supabase, the GitHub OAuth App, the GitHub App, a Tailscale OAuth client if needed, and an AI API key if needed.
2. Apply all SQL migrations in `supabase/migrations/` in filename order before deploying.
3. Set all production secrets in Vercel's encrypted environment settings; use `.env.example` as the inventory.
4. Configure the GitHub OAuth App callback as `https://<app-domain>/api/github/callback`. FLIX GitHub sign-in does not require enabling the GitHub provider in Supabase.
5. Configure GitHub App setup URL as `https://<app-domain>/api/github/install/callback`.
6. Set Supabase site and redirect URLs to the deployed HTTPS origin and `/auth/callback`.
7. Deploy, then test with two distinct accounts and repositories to confirm ownership isolation, workflow permissions, dispatch, status polling, and cancellation.
8. Verify the generated Windows workflow has a 15-minute timeout, uses only `windows-latest`, and does not expose RDP or persistent sessions.
9. Monitor GitHub Actions limits and database rate limits. Never log request bodies, tokens, private keys, or passwords.

GitHub-hosted Windows runners are temporary CI workers, not virtual PCs. FLIX does not integrate a paid VPS provider or expose a desktop connection.

## Render deployment

In the Render Web Service **Environment** settings, configure the required variables from `.env.example`. Set `CREDENTIAL_ENCRYPTION_KEY` to the complete output of `openssl rand -base64 32` (canonical base64 for 32 random bytes). Keep it server-side and stable; do not rotate it after credentials have been stored unless you also re-encrypt those credentials. Set `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_OAUTH_CLIENT_SECRET` from the GitHub OAuth App credentials; the OAuth Client ID is different from a GitHub App ID. Set `NEXT_PUBLIC_APP_URL` to `https://flix-ww.onrender.com` (or your service's custom domain), then set the GitHub OAuth App's authorization callback URL to `https://flix-ww.onrender.com/api/github/callback`. Save the environment changes and redeploy the service.

GitHub OAuth persistence requires `public.github_connections` (`user_id`, `github_login`, `installation_id`, `connected_at`, `updated_at`) and `public.integration_secrets` (`user_id`, `integration`, `ciphertext`, `iv`, `tag`, `updated_at`), created by the initial schema migration. The `github_oauth` integration value is required. Apply the latest migration to grant the server-only `service_role` access; end-user roles must not receive access to `integration_secrets`. The callback reports the affected table and safe Postgres/PostgREST error code if persistence fails.
