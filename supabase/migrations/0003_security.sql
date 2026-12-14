-- =====================================================================
-- Security hardening (2026-12 audit).
-- RLS already limits WHICH rows a user sees. This limits which tables,
-- columns and functions the public API roles can reach at all.
-- =====================================================================

-- ---------- 1. Least-privilege grants --------------------------------
-- Supabase grants everything on public tables to anon and authenticated by
-- default. Start from nothing and add back only what the app uses.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- Future tables and functions start private too.
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

grant execute on all functions in schema public to service_role;
grant execute on function plan_limits(plan_tier) to authenticated; -- called by the plan-limit triggers

grant select on profiles, brands, competitors, prompts, scan_runs, prompt_results, citations, subscriptions,
                citation_gaps, brand_score_history to authenticated;
grant update (full_name, preferred_currency, white_label, onboarded_at) on profiles to authenticated;

-- No access to scan_weekday, last_scan_at, owner_id or timestamps: those drive paid scans.
grant insert (owner_id, name, domain, aliases, industry, keywords, description, logo_url),
      update (name, aliases, industry, keywords, description, logo_url, is_active),
      delete on brands to authenticated;
grant insert (brand_id, owner_id, name, domain, aliases), update (name, domain, aliases), delete on competitors to authenticated;
grant insert (brand_id, owner_id, text, intent, locale, is_active), update (text, intent, locale, is_active), delete on prompts to authenticated;

-- ---------- 2. Paid fix payloads -------------------------------------
-- Everything except payload is readable; the ready-to-paste code goes
-- through a function that checks the plan.
grant select (id, brand_id, owner_id, scan_run_id, type, title, description, impact, effort, projected_lift,
              status, fixed_at, dedupe_key, created_at, updated_at) on fixes to authenticated;
grant update (status) on fixes to authenticated;

create or replace function get_fix_payloads(p_brand uuid)
returns table (id uuid, payload jsonb)
language sql stable security definer set search_path = '' as $$
  select f.id, f.payload
  from public.fixes f
  join public.profiles p on p.id = f.owner_id
  where f.brand_id = p_brand
    and f.owner_id = (select auth.uid())
    and p.plan in ('pro', 'agency');
$$;
revoke all on function get_fix_payloads(uuid) from public, anon;
grant execute on function get_fix_payloads(uuid) to authenticated, service_role;

-- ---------- 3. Scan usage ledger -------------------------------------
-- Quotas used to count scan_runs, which disappear with their brand, so
-- deleting a brand reset the quota. The ledger outlives the brand.
create table scan_usage (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references profiles(id) on delete cascade,
  scan_run_id  uuid not null unique,          -- no FK on purpose
  trigger      scan_trigger not null,
  created_at   timestamptz not null default now()
);
create index scan_usage_owner_idx on scan_usage (owner_id, trigger, created_at desc);
alter table scan_usage enable row level security;   -- no policies: service role only
revoke all on scan_usage from anon, authenticated;
grant all on scan_usage to service_role;

insert into scan_usage (owner_id, scan_run_id, trigger, created_at)
  select owner_id, id, trigger, created_at from scan_runs where status <> 'failed';

create or replace function record_scan_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.scan_usage (owner_id, scan_run_id, trigger, created_at)
    values (new.owner_id, new.id, new.trigger, new.created_at);
  elsif new.status = 'failed' and old.status <> 'failed' then
    delete from public.scan_usage where scan_run_id = new.id;  -- a scan that gave nothing back is free
  end if;
  return null;
end $$;
create trigger scan_runs_usage after insert or update of status on scan_runs
  for each row execute function record_scan_usage();
revoke all on function record_scan_usage() from public, anon, authenticated;

-- Two simultaneous requests can't both start a scan for the same brand.
create unique index scan_runs_one_open_idx on scan_runs (brand_id) where status in ('queued', 'running');

-- ---------- 4. Plan limits hold under parallel inserts ---------------
-- A count in a trigger can't see other uncommitted inserts; take a
-- per-owner lock first so they run one at a time.
create or replace function lock_owner_writes() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_id::text, 0));
  return new;
end $$;
revoke all on function lock_owner_writes() from public, anon, authenticated;
-- Triggers fire in name order: a_lock runs before the *_limit triggers.
create trigger a_lock before insert on brands for each row execute function lock_owner_writes();
create trigger a_lock before insert or update of is_active on prompts for each row execute function lock_owner_writes();
create trigger a_lock before insert on competitors for each row execute function lock_owner_writes();

-- ---------- 5. Input limits ------------------------------------------
create or replace function array_to_string_immutable(a text[]) returns text
language sql immutable parallel safe set search_path = '' as $$ select pg_catalog.array_to_string(a, ',') $$;
revoke all on function array_to_string_immutable(text[]) from public, anon;
grant execute on function array_to_string_immutable(text[]) to authenticated, service_role; -- used by check constraints

alter table brands
  add constraint brands_text_len check (
    char_length(industry) <= 200 and char_length(coalesce(description, '')) <= 2000 and char_length(domain::text) <= 253
    and cardinality(aliases) <= 20 and char_length(array_to_string_immutable(aliases)) <= 2000
    and cardinality(keywords) <= 20 and char_length(array_to_string_immutable(keywords)) <= 2000
  ),
  add constraint brands_logo_https check (logo_url is null or (logo_url ~ '^https://' and char_length(logo_url) <= 2000));
alter table competitors
  add constraint competitors_text_len check (
    char_length(name) between 1 and 120 and char_length(coalesce(domain::text, '')) <= 253
    and cardinality(aliases) <= 20 and char_length(array_to_string_immutable(aliases)) <= 2000
  );
alter table prompts  add constraint prompts_locale_len check (char_length(locale) <= 35);
alter table profiles add constraint profiles_text_len check (
  char_length(coalesce(full_name, '')) <= 200 and octet_length(white_label::text) <= 4000
);
alter table citations add constraint citations_url_http check (url ~* '^https?://');

-- ---------- 6. Rate limiter shared by every server instance ----------
create table rate_limits (
  key         text primary key,
  hits        int not null,
  expires_at  timestamptz not null
);
create index rate_limits_expiry_idx on rate_limits (expires_at);
alter table rate_limits enable row level security;  -- no policies: service role only
revoke all on rate_limits from anon, authenticated;
grant all on rate_limits to service_role;

-- Counts one hit. Returns 0 when allowed, otherwise seconds until the window ends.
create or replace function hit_rate_limit(p_key text, p_limit int, p_window_seconds int) returns int
language plpgsql set search_path = '' as $$
declare h int; e timestamptz;
begin
  if random() < 0.01 then
    delete from public.rate_limits where expires_at < now() - interval '1 hour';
  end if;
  insert into public.rate_limits as r (key, hits, expires_at)
  values (p_key, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update set
    hits       = case when r.expires_at <= now() then 1 else r.hits + 1 end,
    expires_at = case when r.expires_at <= now() then excluded.expires_at else r.expires_at end
  returning r.hits, r.expires_at into h, e;
  if h <= p_limit then return 0; end if;
  return greatest(1, ceil(extract(epoch from e - now()))::int);
end $$;
revoke all on function hit_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function hit_rate_limit(text, int, int) to service_role;
