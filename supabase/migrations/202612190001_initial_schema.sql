create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.github_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  github_login text not null,
  installation_id bigint,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tailscale_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tailnet text not null,
  status text not null check (status in ('connected', 'expired', 'disconnected')),
  devices jsonb not null default '[]'::jsonb,
  last_verified_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.virtual_machines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_id text,
  name text not null,
  region text not null,
  status text not null check (status in ('queued', 'provisioning', 'running', 'stopped', 'error', 'deleting')),
  address text,
  port integer check (port is null or port between 1 and 65535),
  username text,
  expires_at timestamptz,
  resources jsonb not null default '{}'::jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists virtual_machines_user_id_created_at_idx on public.virtual_machines(user_id, created_at desc);

create table if not exists public.vm_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  vm_id uuid not null references public.virtual_machines(id) on delete cascade,
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  ended_at timestamptz
);
create index if not exists vm_sessions_user_vm_idx on public.vm_sessions(user_id, vm_id, started_at desc);

create table if not exists public.vm_secrets (
  vm_id uuid primary key references public.virtual_machines(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  ciphertext text not null,
  iv text not null,
  tag text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.workflows (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  repository text not null,
  workflow_file text not null,
  run_id bigint,
  status text not null check (status in ('queued', 'in_progress', 'completed', 'failed', 'cancelled')),
  conclusion text,
  html_url text,
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists workflows_user_requested_idx on public.workflows(user_id, requested_at desc);

create table if not exists public.workflow_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workflow_id uuid not null references public.workflows(id) on delete cascade,
  stage text not null,
  message text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_logs_user_created_idx on public.activity_logs(user_id, created_at desc);

create table if not exists public.integration_secrets (
  user_id uuid not null references auth.users(id) on delete cascade,
  integration text not null check (integration in ('github_oauth', 'tailscale_oauth')),
  ciphertext text not null,
  iv text not null,
  tag text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, integration)
);

create table if not exists public.request_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  request_count integer not null default 0,
  primary key (user_id, action)
);

create or replace function public.consume_rate_limit(
  p_user_id uuid,
  p_action text,
  p_maximum integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed boolean;
begin
  insert into public.request_limits(user_id, action, window_start, request_count)
  values (p_user_id, p_action, now(), 1)
  on conflict (user_id, action) do update
  set request_count = case
        when request_limits.window_start <= now() - make_interval(secs => p_window_seconds) then 1
        else request_limits.request_count + 1
      end,
      window_start = case
        when request_limits.window_start <= now() - make_interval(secs => p_window_seconds) then now()
        else request_limits.window_start
      end
  returning request_count <= p_maximum into allowed;
  return allowed;
end;
$$;
revoke all on function public.consume_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(uuid, text, integer, integer) to service_role;

create or replace function public.record_vm_session(
  p_user_id uuid,
  p_vm_id uuid,
  p_running boolean,
  p_expires_at timestamptz
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  active_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_vm_id::text, 0));
  select id into active_id from public.vm_sessions
    where vm_id = p_vm_id and user_id = p_user_id and ended_at is null
    order by started_at desc limit 1 for update;
  if p_running then
    if active_id is null then
      insert into public.vm_sessions(user_id, vm_id, expires_at) values (p_user_id, p_vm_id, p_expires_at);
    else
      update public.vm_sessions set expires_at = p_expires_at where id = active_id;
    end if;
  elsif active_id is not null then
    update public.vm_sessions set ended_at = now() where id = active_id;
  end if;
end;
$$;
revoke all on function public.record_vm_session(uuid, uuid, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.record_vm_session(uuid, uuid, boolean, timestamptz) to service_role;

alter table public.profiles enable row level security;
alter table public.github_connections enable row level security;
alter table public.tailscale_connections enable row level security;
alter table public.virtual_machines enable row level security;
alter table public.vm_sessions enable row level security;
alter table public.vm_secrets enable row level security;
alter table public.workflows enable row level security;
alter table public.workflow_logs enable row level security;
alter table public.activity_logs enable row level security;
alter table public.integration_secrets enable row level security;
alter table public.request_limits enable row level security;

create policy "Users can view their own profile" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "Users can update their own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can view their GitHub connection" on public.github_connections for select to authenticated using (auth.uid() = user_id);
create policy "Users can view their Tailscale connection" on public.tailscale_connections for select to authenticated using (auth.uid() = user_id);
create policy "Users can view their virtual machines" on public.virtual_machines for select to authenticated using (auth.uid() = user_id);
create policy "Users can view their VM sessions" on public.vm_sessions for select to authenticated using (auth.uid() = user_id);
create policy "Users can view their workflows" on public.workflows for select to authenticated using (auth.uid() = user_id);
create policy "Users can view their workflow logs" on public.workflow_logs for select to authenticated using (auth.uid() = user_id);
create policy "Users can view their activity" on public.activity_logs for select to authenticated using (auth.uid() = user_id);

revoke all on public.integration_secrets, public.request_limits from anon, authenticated;
grant all on public.integration_secrets, public.request_limits to service_role;
revoke all on public.vm_secrets from anon, authenticated;
grant all on public.vm_secrets to service_role;

create or replace function public.create_profile_for_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'full_name'))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();
