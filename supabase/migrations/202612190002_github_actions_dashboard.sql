alter table public.workflows
  add column if not exists github_workflow_id bigint,
  add column if not exists ref text,
  add column if not exists actor text;

alter table public.workflows
  drop constraint if exists workflows_status_check;

alter table public.workflows
  add constraint workflows_status_check
  check (status in ('queued', 'in_progress', 'completed', 'failed', 'cancelled', 'tracking_unavailable'));

create index if not exists workflows_user_run_id_idx
  on public.workflows(user_id, run_id)
  where run_id is not null;

create index if not exists workflows_user_repo_workflow_idx
  on public.workflows(user_id, repository, github_workflow_id, requested_at desc);
