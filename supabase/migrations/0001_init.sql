-- =====================================================================
-- GEO Radar — initial schema
-- Principles:
--   * Every user-owned row has owner_id; RLS = owner_id = auth.uid().
--   * Scan data (scan_runs, prompt_results, citations, fixes payloads) is
--     written only by the service role. Users read it; they may only flip
--     fix status.
--   * Billing truth lives in subscriptions (webhook-written); profiles.plan
--     is a cache maintained by trigger.
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------- Enums ----------------------------------------------------
create type plan_tier         as enum ('free', 'pro', 'agency');
create type ai_engine         as enum ('openai', 'perplexity', 'gemini', 'claude');
create type prompt_intent     as enum ('discovery', 'best_of', 'comparison', 'alternatives', 'how_to', 'local');
create type scan_trigger      as enum ('onboarding', 'manual', 'scheduled');
create type scan_status       as enum ('queued', 'running', 'completed', 'partial', 'failed');
create type citation_source   as enum ('owned', 'competitor', 'review_site', 'directory', 'forum', 'media', 'wiki', 'social', 'other');
create type fix_type          as enum ('json_ld', 'llms_txt', 'citation_target', 'content_gap', 'faq', 'entity_consistency');
create type fix_status        as enum ('open', 'fixed', 'dismissed');
create type fix_effort        as enum ('low', 'medium', 'high');
create type billing_provider  as enum ('razorpay', 'stripe');
create type billing_currency  as enum ('INR', 'USD');
create type sub_status        as enum ('incomplete', 'trialing', 'active', 'past_due', 'halted', 'canceled');

-- ---------- Helpers --------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Mirrors src/lib/billing/plans.ts. Keep both in sync.
create or replace function plan_limits(p plan_tier)
returns table (max_brands int, max_prompts int, max_competitors int)
language sql immutable as $$
  select b, pr, c from (values
    ('free'::plan_tier,   1,   3,  2),
    ('pro'::plan_tier,    1,  25,  5),
    ('agency'::plan_tier, 5, 100, 10)
  ) as t(tier, b, pr, c)
  where tier = p;
$$;

-- ---------- profiles -------------------------------------------------
create table profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  email               citext not null,
  full_name           text,
  plan                plan_tier not null default 'free',
  preferred_currency  billing_currency not null default 'USD',
  country_code        char(2),
  -- Agency white-label: { "logo_url": "...", "accent": "#...", "company": "..." }
  white_label         jsonb not null default '{}'::jsonb,
  onboarded_at        timestamptz,
  geo_streak_weeks    int not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create trigger profiles_updated_at before update on profiles
  for each row execute function set_updated_at();

-- Auto-create profile on signup
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- brands ---------------------------------------------------
create table brands (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references profiles(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  domain        citext not null check (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  aliases       text[] not null default '{}',          -- "Acme", "Acme Inc", "acme.io"
  industry      text not null,
  keywords      text[] not null default '{}',
  description   text,
  logo_url      text,
  is_active     boolean not null default true,
  scan_weekday  smallint not null default 1 check (scan_weekday between 0 and 6),
  last_scan_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (owner_id, domain)
);
create index brands_owner_idx on brands(owner_id);
create trigger brands_updated_at before update on brands
  for each row execute function set_updated_at();

-- ---------- competitors ----------------------------------------------
create table competitors (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid not null references brands(id) on delete cascade,
  owner_id    uuid not null references profiles(id) on delete cascade,
  name        text not null,
  domain      citext,
  aliases     text[] not null default '{}',
  is_auto     boolean not null default false,  -- discovered from AI answers vs user-added
  created_at  timestamptz not null default now(),
  unique (brand_id, name)
);
create index competitors_brand_idx on competitors(brand_id);

-- ---------- prompts --------------------------------------------------
create table prompts (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid not null references brands(id) on delete cascade,
  owner_id    uuid not null references profiles(id) on delete cascade,
  text        text not null check (char_length(text) between 8 and 500),
  intent      prompt_intent not null default 'discovery',
  locale      text not null default 'en-US',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (brand_id, text)
);
create index prompts_brand_active_idx on prompts(brand_id) where is_active;

-- ---------- scan_runs ------------------------------------------------
create table scan_runs (
  id                uuid primary key default gen_random_uuid(),
  brand_id          uuid not null references brands(id) on delete cascade,
  owner_id          uuid not null references profiles(id) on delete cascade,
  trigger           scan_trigger not null,
  status            scan_status not null default 'queued',
  engines           ai_engine[] not null,
  is_mock           boolean not null default false,
  results_total     int not null default 0,
  results_done      int not null default 0,
  visibility_score  numeric(5,2) check (visibility_score between 0 and 100),
  share_of_voice    numeric(5,2) check (share_of_voice between 0 and 100),
  -- { "mention": 0.42, "position": 0.31, "citation": 0.12, "sentiment": 0.7,
  --   "by_engine": { "openai": 51, ... }, "competitors": { "<id>": 64, ... } }
  score_breakdown   jsonb not null default '{}'::jsonb,
  cost_usd          numeric(10,4) not null default 0,
  error             text,
  started_at        timestamptz,
  completed_at      timestamptz,
  created_at        timestamptz not null default now()
);
create index scan_runs_brand_created_idx on scan_runs(brand_id, created_at desc);
create index scan_runs_status_idx on scan_runs(status) where status in ('queued', 'running');

-- ---------- prompt_results (one per prompt × engine) -----------------
create table prompt_results (
  id                      uuid primary key default gen_random_uuid(),
  scan_run_id             uuid not null references scan_runs(id) on delete cascade,
  prompt_id               uuid references prompts(id) on delete set null,
  brand_id                uuid not null references brands(id) on delete cascade,
  owner_id                uuid not null references profiles(id) on delete cascade,
  engine                  ai_engine not null,
  model                   text not null,
  prompt_text             text not null,     -- snapshot; prompt may be edited later
  answer_text             text,
  brand_mentioned         boolean not null default false,
  brand_position          smallint,          -- 1-based rank among recommended entities
  sentiment               numeric(3,2) check (sentiment between -1 and 1),
  result_score            numeric(4,3) check (result_score between 0 and 1),
  -- [{ "competitor_id": "...", "name": "...", "position": 1, "sentiment": 0.6 }]
  competitors_mentioned   jsonb not null default '[]'::jsonb,
  latency_ms              int,
  input_tokens            int,
  output_tokens           int,
  cost_usd                numeric(10,5) not null default 0,
  error                   text,
  created_at              timestamptz not null default now(),
  unique (scan_run_id, prompt_id, engine)
);
create index prompt_results_run_idx on prompt_results(scan_run_id);
create index prompt_results_brand_engine_idx on prompt_results(brand_id, engine, created_at desc);

-- ---------- citations ------------------------------------------------
create table citations (
  id                uuid primary key default gen_random_uuid(),
  prompt_result_id  uuid not null references prompt_results(id) on delete cascade,
  scan_run_id       uuid not null references scan_runs(id) on delete cascade,
  brand_id          uuid not null references brands(id) on delete cascade,
  owner_id          uuid not null references profiles(id) on delete cascade,
  engine            ai_engine not null,
  url               text not null,
  domain            citext not null,
  title             text,
  position          smallint,
  source_type       citation_source not null default 'other',
  mentions_brand    boolean not null default false,   -- does the cited page mention us?
  competitor_id     uuid references competitors(id) on delete set null,
  created_at        timestamptz not null default now()
);
create index citations_run_idx on citations(scan_run_id);
create index citations_brand_domain_idx on citations(brand_id, domain);

-- Citation gaps: domains AI engines cite for this brand's prompts that do
-- NOT mention the brand. These become citation_target fixes.
create view citation_gaps with (security_invoker = true) as
select
  c.brand_id,
  c.owner_id,
  c.domain,
  c.source_type,
  count(*)                                   as times_cited,
  count(distinct c.engine)                   as engines_citing,
  count(*) filter (where c.competitor_id is not null) as competitor_hits,
  max(c.created_at)                          as last_seen_at
from citations c
where not c.mentions_brand
  and c.source_type not in ('owned')
group by c.brand_id, c.owner_id, c.domain, c.source_type;

-- ---------- fixes ----------------------------------------------------
create table fixes (
  id              uuid primary key default gen_random_uuid(),
  brand_id        uuid not null references brands(id) on delete cascade,
  owner_id        uuid not null references profiles(id) on delete cascade,
  scan_run_id     uuid references scan_runs(id) on delete set null,
  type            fix_type not null,
  title           text not null,
  description     text not null,
  -- json_ld: { "schema": {...} } | llms_txt: { "content": "..." }
  -- citation_target: { "domain": "...", "url": "...", "pitch": "..." }
  payload         jsonb not null default '{}'::jsonb,
  impact          smallint not null check (impact between 1 and 5),
  effort          fix_effort not null default 'low',
  projected_lift  numeric(4,1) not null default 0 check (projected_lift between 0 and 30),
  status          fix_status not null default 'open',
  fixed_at        timestamptz,
  dedupe_key      text not null,                -- e.g. 'json_ld:Organization'
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (brand_id, dedupe_key)
);
create index fixes_brand_status_idx on fixes(brand_id, status);
create trigger fixes_updated_at before update on fixes
  for each row execute function set_updated_at();

create or replace function fixes_stamp_fixed_at() returns trigger
language plpgsql as $$
begin
  if new.status = 'fixed' and old.status <> 'fixed' then
    new.fixed_at := now();
  elsif new.status <> 'fixed' then
    new.fixed_at := null;
  end if;
  return new;
end $$;
create trigger fixes_fixed_at before update of status on fixes
  for each row execute function fixes_stamp_fixed_at();

-- ---------- subscriptions --------------------------------------------
create table subscriptions (
  id                        uuid primary key default gen_random_uuid(),
  owner_id                  uuid not null references profiles(id) on delete cascade,
  provider                  billing_provider not null,
  provider_customer_id      text,
  provider_subscription_id  text not null,
  plan                      plan_tier not null check (plan <> 'free'),
  status                    sub_status not null,
  currency                  billing_currency not null,
  amount_minor              int not null,            -- paise / cents
  current_period_start      timestamptz,
  current_period_end        timestamptz,
  cancel_at_period_end      boolean not null default false,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  unique (provider, provider_subscription_id)
);
create index subscriptions_owner_idx on subscriptions(owner_id);
create trigger subscriptions_updated_at before update on subscriptions
  for each row execute function set_updated_at();

-- Keep profiles.plan in sync with the best active subscription.
create or replace function sync_profile_plan() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := coalesce(new.owner_id, old.owner_id);
  best plan_tier;
begin
  select s.plan into best
  from subscriptions s
  where s.owner_id = uid
    and s.status in ('active', 'trialing', 'past_due')
    and (s.current_period_end is null or s.current_period_end > now())
  order by case s.plan when 'agency' then 2 when 'pro' then 1 else 0 end desc
  limit 1;

  update profiles set plan = coalesce(best, 'free') where id = uid;
  return null;
end $$;
create trigger subscriptions_sync_plan
  after insert or update or delete on subscriptions
  for each row execute function sync_profile_plan();

-- ---------- billing_events (webhook idempotency; service role only) ---
create table billing_events (
  id            uuid primary key default gen_random_uuid(),
  provider      billing_provider not null,
  event_id      text not null,
  event_type    text not null,
  payload       jsonb not null,
  processed_at  timestamptz,
  error         text,
  received_at   timestamptz not null default now(),
  unique (provider, event_id)
);

-- ---------- public_scans (anonymous free hook; service role only) -----
create table public_scans (
  id            uuid primary key default gen_random_uuid(),
  ip_hash       text not null,                 -- sha256(ip + IP_HASH_SALT)
  brand_name    text not null,
  website       citext not null,
  keyword       text not null,
  status        scan_status not null default 'queued',
  is_mock       boolean not null default true,
  score         numeric(5,2),
  result        jsonb not null default '{}'::jsonb,  -- prompts, engines, competitors, citations
  claimed_by    uuid references profiles(id) on delete set null,
  claimed_brand_id uuid references brands(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index public_scans_ip_recent_idx on public_scans(ip_hash, created_at desc);

-- ---------- Plan-limit enforcement (defence in depth) ----------------
create or replace function enforce_brand_limit() returns trigger
language plpgsql as $$
declare lim int; cnt int;
begin
  select max_brands into lim from plan_limits((select plan from profiles where id = new.owner_id));
  select count(*) into cnt from brands where owner_id = new.owner_id;
  if cnt >= lim then
    raise exception 'plan_limit:brands' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger brands_limit before insert on brands
  for each row execute function enforce_brand_limit();

create or replace function enforce_prompt_limit() returns trigger
language plpgsql as $$
declare lim int; cnt int;
begin
  if not new.is_active then return new; end if;
  select max_prompts into lim from plan_limits((select plan from profiles where id = new.owner_id));
  select count(*) into cnt from prompts
    where owner_id = new.owner_id and is_active and id <> new.id;
  if cnt >= lim then
    raise exception 'plan_limit:prompts' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger prompts_limit before insert or update of is_active on prompts
  for each row execute function enforce_prompt_limit();

create or replace function enforce_competitor_limit() returns trigger
language plpgsql as $$
declare lim int; cnt int;
begin
  select max_competitors into lim from plan_limits((select plan from profiles where id = new.owner_id));
  select count(*) into cnt from competitors where brand_id = new.brand_id;
  if cnt >= lim then
    raise exception 'plan_limit:competitors' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger competitors_limit before insert on competitors
  for each row execute function enforce_competitor_limit();

-- Child rows must belong to the same owner as their brand.
create or replace function enforce_brand_owner() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from brands where id = new.brand_id and owner_id = new.owner_id) then
    raise exception 'owner_mismatch' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger competitors_owner before insert or update on competitors
  for each row execute function enforce_brand_owner();
create trigger prompts_owner before insert or update on prompts
  for each row execute function enforce_brand_owner();

-- ---------- Row Level Security ---------------------------------------
alter table profiles        enable row level security;
alter table brands          enable row level security;
alter table competitors     enable row level security;
alter table prompts         enable row level security;
alter table scan_runs       enable row level security;
alter table prompt_results  enable row level security;
alter table citations       enable row level security;
alter table fixes           enable row level security;
alter table subscriptions   enable row level security;
alter table billing_events  enable row level security;   -- no policies: service role only
alter table public_scans    enable row level security;   -- no policies: service role only

-- profiles: read/update own; only safe columns updatable
create policy profiles_select on profiles for select to authenticated using (id = auth.uid());
create policy profiles_update on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on profiles from authenticated;
grant update (full_name, preferred_currency, white_label, onboarded_at) on profiles to authenticated;

-- brands / competitors / prompts: full CRUD on own rows
create policy brands_all on brands for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy competitors_all on competitors for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy prompts_all on prompts for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- scan data: read-only for users
create policy scan_runs_select on scan_runs for select to authenticated using (owner_id = auth.uid());
create policy prompt_results_select on prompt_results for select to authenticated using (owner_id = auth.uid());
create policy citations_select on citations for select to authenticated using (owner_id = auth.uid());

-- fixes: read own, update status only
create policy fixes_select on fixes for select to authenticated using (owner_id = auth.uid());
create policy fixes_update on fixes for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke update on fixes from authenticated;
grant update (status) on fixes to authenticated;

-- subscriptions: read own
create policy subscriptions_select on subscriptions for select to authenticated using (owner_id = auth.uid());

-- Realtime: dashboard subscribes to its own scan progress
alter publication supabase_realtime add table scan_runs;

-- ---------- Convenience view for the Pulse dashboard ------------------
create view brand_score_history with (security_invoker = true) as
select
  r.brand_id,
  r.owner_id,
  date_trunc('week', r.completed_at) as week,
  avg(r.visibility_score)::numeric(5,2) as visibility_score,
  avg(r.share_of_voice)::numeric(5,2)   as share_of_voice
from scan_runs r
where r.status in ('completed', 'partial')
group by r.brand_id, r.owner_id, date_trunc('week', r.completed_at);

-- ---------- Weekly cron (enable after deploy; values set via Vault) ---
-- select cron.schedule('geo-weekly-scan', '0 3 * * *',  -- daily; route picks brands whose scan_weekday = today
--   $$ select net.http_post(
--        url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url') || '/api/cron/weekly-scan',
--        headers := jsonb_build_object('x-cron-secret',
--          (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))
--      ) $$);
