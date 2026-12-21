# FLIX RDP

FLIX RDP is a multi-user GitHub Actions management dashboard. Users authenticate with Supabase, connect their own GitHub identity and GitHub App installation, select an authorized repository, create screened Windows automation workflows, dispatch runs, track actual job state, and cancel correlated runs they started through FLIX.

Windows runners are ephemeral CI workers, not persistent virtual PCs. FLIX does not provision VPS instances, expose RDP, or bypass GitHub Actions quotas. Workflow and job output is kept in GitHub; FLIX shows the real job/step status and links to GitHub's authenticated log viewer rather than copying arbitrary output that could contain secrets.

## What is implemented

- Supabase email/password and GitHub sign-in, session refresh, protected dashboard pages, and logout.
- A separate GitHub OAuth connection with read-only `read:user` scope, encrypted server-side token storage, token revocation, and GitHub App installation callbacks.
- GitHub App installation-token access to installed repositories; YAML validation and Windows/manual-dispatch workflow discovery; a bounded, safe Windows workflow template; official workflow dispatch and cancellation; real run/job/step status tracking.
- Per-user run history, control-plane activity logs, elapsed time, workflow timeouts, GitHub-reported job usage, and remaining account minutes only when GitHub's billing API authorizes access.
- Server-side AI inspection of a restricted set of repository metadata through OpenAI-compatible Chat Completions. Repository content is treated as untrusted input; secrets and environment files are not fetched.
- Tailscale OAuth-client credential validation, encrypted storage, actual device listing, status refresh, and disconnect.
- Supabase schema and Row Level Security for profiles, integrations, legacy VM records, workflow runs, workflow logs, activity logs, and server-only secrets.
- Per-user database-backed rate limits, same-origin checks for mutations, responsive mobile dashboard, and audit events that exclude credentials.

## Integrations that must be supplied

This repository does not include credentials for your Supabase project, GitHub Apps, Tailscale, or AI vendor. Configure those services before enabling users. No external VM/VPS provider is used. The existing VM tables remain in the database migration for compatibility, but FLIX no longer creates, starts, or connects to virtual machines.

## Requirements and local setup

- Node.js 20.9 or later and npm.
- A Supabase project.
- A GitHub OAuth App, a GitHub App, and a GitHub account for testing.
- A Tailscale OAuth client with device-list read access (for the existing integration).

```bash
npm ci
cp .env.example .env.local
```

Set all required values in `.env.local`; never commit it. Create a 32-byte encryption key, for example:

```bash
openssl rand -base64 32
```

Apply the SQL migrations in `supabase/migrations/` using the Supabase SQL editor or Supabase CLI. Configure Supabase Auth email/password. GitHub sign-up and sign-in use FLIX's GitHub OAuth callback directly and do not require enabling GitHub as a Supabase Auth provider. Run the app:

```bash
npm run dev
```

## Supabase setup

1. Create a Supabase project and copy its project URL, anon key, and service-role key into the matching environment variables.
2. Apply all migrations in order. The first creates the profile trigger, ownership tables, RLS policies, encrypted-credentials table, and rate-limit RPC. The following migrations add GitHub workflow/run tracking fields and service-role grants for GitHub connection storage.
3. Keep the service-role key server-only. Do not grant the `integration_secrets`, `vm_secrets`, or rate-limit tables to `anon` or `authenticated`.
4. In **Authentication → URL Configuration**, set the site URL to `NEXT_PUBLIC_APP_URL`. Add `NEXT_PUBLIC_APP_URL/auth/callback` to the redirect allow list.
5. Enable email/password if you want to offer password accounts. GitHub sign-up/sign-in does not use Supabase's GitHub provider setting.

Configure the GitHub OAuth App used for sign-in and identity linking with callback URL `NEXT_PUBLIC_APP_URL/api/github/callback`. GitHub sign-in requests `read:user` and `user:email` so FLIX can verify the account's primary email before creating a Supabase session. Keep `GITHUB_OAUTH_CLIENT_SECRET` server-side.

## GitHub setup

Create a GitHub OAuth App for direct GitHub identity linking. It requests `read:user` only. Create a GitHub App for repository access and configure:

- Setup URL: `NEXT_PUBLIC_APP_URL/api/github/install/callback`
- Repository permissions: **Contents: Read and write**, **Actions: Read and write**, and **Workflows: Read and write**. Metadata read is implicit.
- Account permissions: no additional permissions required; repository metadata read is implicit.
- Subscribe only to events required by your own operations. FLIX does not require repository webhooks.
- Generate an app private key and set its App ID, slug, and private key in server-only environment variables.

The user first connects a GitHub identity, then installs the FLIX App on selected repositories. Installation tokens are minted server-side and scoped by GitHub. FLIX can add `.github/workflows/flix-windows-automation.yml`, a manual-only `windows-latest` runner check with a 15-minute timeout, or list existing active Windows workflows that support `workflow_dispatch`. Workflows containing known RDP/persistent-session patterns or secret-like inputs are blocked. Existing repository files are never overwritten unless they carry FLIX's managed-file marker.

Dispatch and cancellation use GitHub's official Actions API. FLIX only associates a dispatch with a user when the workflow includes the FLIX correlation ID in its run title; runs without that signal remain visible in GitHub run history but cannot be safely tracked or cancelled from FLIX. The Stop button is limited to correlated runs started by that FLIX user. Job status, step status, runner name, and run elapsed time are fetched from GitHub. Full shell output remains in GitHub's authenticated log viewer so FLIX does not accidentally expose a password or secret printed by a workflow.

GitHub does not expose a universal remaining-minute quota to every GitHub App installation. FLIX shows billing data only if the official user billing endpoint authorizes the connected installation; otherwise it explicitly reports that the quota is unavailable. Per-run billable usage and the workflow's configured/default timeout are shown when GitHub exposes them.

## Tailscale setup

In the user's own Tailscale admin console, create an OAuth client with the minimum scope required to read devices in that tailnet. In FLIX, enter the tailnet identifier, client ID, and client secret. Credentials are sent over HTTPS, encrypted at rest using `CREDENTIAL_ENCRYPTION_KEY`, and used only on the server to obtain short-lived API tokens and list authorized devices. FLIX never asks for a Tailscale account password or displays a reusable auth key.

Tailscale remains available as an independent account integration. It is not used to expose or connect to GitHub-hosted runners.

## Environment variables

See `.env.example`. `NEXT_PUBLIC_APP_URL`, Supabase URL/anon key, Supabase service-role key, encryption key, GitHub OAuth credentials, and GitHub App credentials are required for their corresponding features. `OPENAI_API_KEY` and `FLIX_AI_MODEL` enable AI inspection. There are no VM provider credentials. No private server key should use a `NEXT_PUBLIC_` prefix.

## Deployment to Vercel

1. Import the repository into Vercel and select the Next.js framework preset.
2. Configure all production environment variables from `.env.example` in Vercel's encrypted project settings. Use a unique random 32-byte encryption key; back it up securely because rotating it requires re-encrypting stored credentials.
3. Set `NEXT_PUBLIC_APP_URL` to the canonical HTTPS deployment domain. Add the matching Supabase and GitHub callback URLs.
4. Apply the Supabase migration before enabling account creation.
5. Deploy. Verify email sign-up, GitHub identity linking and App installation, repository authorization, safe workflow creation, Actions dispatch/cancellation, and multi-user run isolation with test accounts.

## Render deployment

Set `CREDENTIAL_ENCRYPTION_KEY` in the Render Web Service environment to the full output of `openssl rand -base64 32`. It must decode to exactly 32 bytes. Keep it private and unchanged after storing credentials. Apply every Supabase migration, including `202612210001_github_connection_storage.sql`, before retrying GitHub sign-in.

Use an external log/alerting service that redacts authorization headers and request bodies. Vercel function memory is not used as a rate limiter; rate limits are stored in Supabase.

## Security notes

- The GitHub identity OAuth token and Tailscale OAuth client secret are encrypted with AES-256-GCM in the database and inaccessible to end-user Supabase roles.
- Every service-role resource query includes the authenticated user ID. RLS independently restricts client reads to the owning user.
- The service-role key, GitHub App private key, provider token, AI key, and encryption key are server-only.
- FLIX does not treat an Actions runner as a desktop and does not create an RDP service. The included Windows workflow has a fixed timeout, is manual-only, and never starts a persistent session.
- API errors do not return credential data. Activity logs record identifiers and action names only.
- GitHub runner availability, maximum runtime, and billing are controlled by GitHub and the user's plan; FLIX cannot extend those limits.
