# Deployment checklist

1. Provision Supabase, the GitHub OAuth App, the GitHub App, a Tailscale OAuth client if needed, and an AI API key if needed.
2. Apply both SQL migrations in `supabase/migrations/` in filename order before deploying.
3. Set all production secrets in Vercel's encrypted environment settings; use `.env.example` as the inventory.
4. Configure Supabase GitHub sign-in callback as `https://<project-ref>.supabase.co/auth/v1/callback`. Configure the direct-link OAuth callback as `https://<app-domain>/api/github/callback`.
5. Configure GitHub App setup URL as `https://<app-domain>/api/github/install/callback`.
6. Set Supabase site and redirect URLs to the deployed HTTPS origin and `/auth/callback`.
7. Deploy, then test with two distinct accounts and repositories to confirm ownership isolation, workflow permissions, dispatch, status polling, and cancellation.
8. Verify the generated Windows workflow has a 15-minute timeout, uses only `windows-latest`, and does not expose RDP or persistent sessions.
9. Monitor GitHub Actions limits and database rate limits. Never log request bodies, tokens, private keys, or passwords.

GitHub-hosted Windows runners are temporary CI workers, not virtual PCs. FLIX does not integrate a paid VPS provider or expose a desktop connection.
