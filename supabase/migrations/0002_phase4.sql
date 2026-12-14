-- =====================================================================
-- Phase 4: live scan pipeline, batch leases, billing helpers.
-- =====================================================================

-- Whether the brand's own domain was among the answer's citations.
alter table prompt_results add column if not exists brand_cited boolean not null default false;

-- Batch lease: one worker at a time processes a run, so a retried or
-- duplicated worker call never pays for the same prompt twice.
alter table scan_runs add column if not exists lease_until timestamptz;

-- Returns true when the caller now holds the run for p_seconds.
create or replace function claim_scan_lease(p_run uuid, p_seconds int)
returns boolean
language plpgsql as $$
declare claimed boolean;
begin
  update scan_runs
     set lease_until = now() + make_interval(secs => p_seconds),
         status      = case when status = 'queued' then 'running'::scan_status else status end,
         started_at  = coalesce(started_at, now())
   where id = p_run
     and status in ('queued', 'running')
     and (lease_until is null or lease_until < now())
  returning true into claimed;
  return coalesce(claimed, false);
end $$;

create or replace function release_scan_lease(p_run uuid)
returns void
language sql as $$
  update scan_runs set lease_until = null where id = p_run;
$$;

-- Only the service role (the scan runner) may call these.
revoke all on function claim_scan_lease(uuid, int) from public, anon, authenticated;
revoke all on function release_scan_lease(uuid) from public, anon, authenticated;
grant execute on function claim_scan_lease(uuid, int) to service_role;
grant execute on function release_scan_lease(uuid) to service_role;

-- Runs the weekly cron should re-kick: queued, or running with an expired lease.
create index if not exists scan_runs_stalled_idx on scan_runs (lease_until) where status in ('queued', 'running');

-- Manual scan quota lookups (per owner, per week).
create index if not exists scan_runs_owner_trigger_idx on scan_runs (owner_id, trigger, created_at desc);

