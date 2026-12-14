import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createScanRun } from "@/lib/geo/runner";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Row-level security against a LOCAL Supabase only:
 *   supabase start && supabase db reset
 *   RLS_SUPABASE_URL=http://127.0.0.1:54321 RLS_ANON_KEY=... RLS_SERVICE_ROLE_KEY=... npm run test:rls
 * Creates two throwaway users, checks each sees only their own rows and can't
 * write scan data, then deletes them.
 */
const url = process.env.RLS_SUPABASE_URL;
const anon = process.env.RLS_ANON_KEY;
const service = process.env.RLS_SERVICE_ROLE_KEY;
const local = Boolean(url && /^(http:\/\/)?(127\.0\.0\.1|localhost)/.test(url));

describe.skipIf(!url || !anon || !service || !local)("RLS", () => {
  let admin: SupabaseClient;
  const users: { id: string; client: SupabaseClient; brandId?: string; runId?: string; fixId?: string }[] = [];

  async function makeUser(n: number) {
    const email = `rls-${Date.now()}-${n}@example.test`;
    const password = `Pw1-${crypto.randomUUID()}`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw error ?? new Error("no user");
    const client = createClient(url!, anon!, { auth: { persistSession: false } });
    await client.auth.signInWithPassword({ email, password });
    return { id: data.user.id, client };
  }

  beforeAll(async () => {
    admin = createClient(url!, service!, { auth: { persistSession: false } });
    for (const n of [1, 2]) {
      const u = await makeUser(n);
      const { data: brand } = await u.client.from("brands").insert({ owner_id: u.id, name: `Brand ${n}`, domain: `brand${n}-${Date.now()}.test`, industry: "test" }).select("id").single();
      const { data: run } = await admin.from("scan_runs").insert({ brand_id: brand!.id, owner_id: u.id, trigger: "manual", engines: ["openai"], status: "completed" }).select("id").single();
      const { data: fix } = await admin
        .from("fixes")
        .insert({ brand_id: brand!.id, owner_id: u.id, type: "json_ld", title: "t", description: "d", impact: 3, dedupe_key: "json_ld:Organization", payload: { secret: "paid code" } })
        .select("id")
        .single();
      users.push({ ...u, brandId: brand!.id, runId: run!.id, fixId: fix!.id });
    }
  });

  afterAll(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it("each user sees only their own brands and runs", async () => {
    const [a, b] = users;
    const { data: brands } = await a!.client.from("brands").select("id");
    expect(brands?.map((r) => r.id)).toEqual([a!.brandId]);
    const { data: runs } = await a!.client.from("scan_runs").select("id").eq("id", b!.runId!);
    expect(runs).toEqual([]);
  });

  it("users can't write scan data", async () => {
    const [a] = users;
    const { error } = await a!.client.from("scan_runs").insert({ brand_id: a!.brandId, owner_id: a!.id, trigger: "manual", engines: ["openai"] });
    expect(error).not.toBeNull();
    const { data } = await a!.client.from("scan_runs").update({ visibility_score: 100 }).eq("id", a!.runId!).select("id");
    expect(data ?? []).toEqual([]);
  });

  it("users can change a fix's status but nothing else, and only their own", async () => {
    const [a, b] = users;
    const ok = await a!.client.from("fixes").update({ status: "fixed" }).eq("id", a!.fixId!).select("id");
    expect(ok.data?.length).toBe(1);
    const title = await a!.client.from("fixes").update({ title: "hacked" }).eq("id", a!.fixId!);
    expect(title.error).not.toBeNull();
    const other = await a!.client.from("fixes").update({ status: "dismissed" }).eq("id", b!.fixId!).select("id");
    expect(other.data ?? []).toEqual([]);
  });

  it("users can't change their own plan or read billing events", async () => {
    const [a] = users;
    const plan = await a!.client.from("profiles").update({ plan: "agency" }).eq("id", a!.id);
    expect(plan.error).not.toBeNull();
    const events = await a!.client.from("billing_events").select("id");
    expect(events.data ?? []).toEqual([]);
    const sub = await a!.client.from("subscriptions").insert({ owner_id: a!.id, provider: "stripe", provider_subscription_id: "x", plan: "pro", status: "active", currency: "USD", amount_minor: 1 });
    expect(sub.error).not.toBeNull();
  });

  it("public scans are invisible to users", async () => {
    const [a] = users;
    const { data } = await a!.client.from("public_scans").select("id");
    expect(data ?? []).toEqual([]);
  });

  /* ---- attacks found in the 2026-12 security audit ---- */

  it("a Free user can't read paid fix code through the API", async () => {
    const [a] = users;
    const direct = await a!.client.from("fixes").select("payload").eq("id", a!.fixId!);
    expect(direct.error).not.toBeNull();
    const rpc = await a!.client.rpc("get_fix_payloads", { p_brand: a!.brandId });
    expect(rpc.error).toBeNull();
    expect(rpc.data).toEqual([]);
  });

  it("a paid user gets payloads for their own brand only", async () => {
    const [a, b] = users;
    await admin.from("profiles").update({ plan: "pro" }).eq("id", b!.id);
    const own = await b!.client.rpc("get_fix_payloads", { p_brand: b!.brandId });
    expect(own.data).toEqual([{ id: b!.fixId, payload: { secret: "paid code" } }]);
    const other = await b!.client.rpc("get_fix_payloads", { p_brand: a!.brandId });
    expect(other.data).toEqual([]);
    await admin.from("profiles").update({ plan: "free" }).eq("id", b!.id);
  });

  it("users can't change scan scheduling fields", async () => {
    const [a] = users;
    const res = await a!.client.from("brands").update({ last_scan_at: null, scan_weekday: 3 }).eq("id", a!.brandId!);
    expect(res.error).not.toBeNull();
  });

  it("brand text can't be oversized or carry a script URL", async () => {
    const [a] = users;
    const big = await a!.client.from("brands").update({ industry: "x".repeat(5000) }).eq("id", a!.brandId!);
    expect(big.error).not.toBeNull();
    const logo = await a!.client.from("brands").update({ logo_url: "javascript:alert(1)" }).eq("id", a!.brandId!);
    expect(logo.error).not.toBeNull();
  });

  it("parallel inserts can't beat the prompt limit", async () => {
    const [a] = users;
    await Promise.all(Array.from({ length: 12 }, (_, i) => a!.client.from("prompts").insert({ brand_id: a!.brandId, owner_id: a!.id, text: `parallel prompt number ${i}` })));
    const { count } = await a!.client.from("prompts").select("id", { count: "exact", head: true }).eq("is_active", true);
    expect(count).toBe(3);
  });

  it("a brand can't have two scans open at once", async () => {
    const [a] = users;
    const row = { brand_id: a!.brandId, owner_id: a!.id, trigger: "manual", engines: ["openai"], status: "queued" };
    const res = await Promise.all([admin.from("scan_runs").insert(row), admin.from("scan_runs").insert(row)]);
    expect(res.filter((r) => r.error).length).toBe(1);
    await admin.from("scan_runs").delete().eq("brand_id", a!.brandId!).eq("status", "queued");
  });

  it("deleting a brand doesn't reset the scan quota", async () => {
    const [, b] = users;
    const del = await b!.client.from("brands").delete().eq("id", b!.brandId!).select("id");
    expect(del.data?.length).toBe(1);
    const { count, error } = await admin.from("scan_usage").select("id", { count: "exact", head: true }).eq("owner_id", b!.id);
    expect(error).toBeNull();
    expect(count).toBeGreaterThan(0);
    const erase = await b!.client.from("scan_usage").delete().eq("owner_id", b!.id);
    expect(erase.error).not.toBeNull();
  });

  it("signed-out visitors can't touch any table", async () => {
    const visitor = createClient(url!, anon!, { auth: { persistSession: false } });
    for (const t of ["profiles", "brands", "competitors", "prompts", "scan_runs", "prompt_results", "citations", "fixes", "subscriptions", "billing_events", "public_scans"]) {
      expect((await visitor.from(t).select("*").limit(1)).error, t).not.toBeNull();
    }
  });

  it("the rate limiter counts atomically and only the server can call it", async () => {
    const [a] = users;
    const key = `test:${crypto.randomUUID()}`;
    const hits = await Promise.all(Array.from({ length: 8 }, () => admin.rpc("hit_rate_limit", { p_key: key, p_limit: 5, p_window_seconds: 60 })));
    expect(hits.filter((h) => h.data === 0).length).toBe(5);
    expect((await a!.client.rpc("hit_rate_limit", { p_key: key, p_limit: 5, p_window_seconds: 60 })).error).not.toBeNull();
  });

  it("registering someone else's email with a password gives no session", async () => {
    const attacker = createClient(url!, anon!, { auth: { persistSession: false } });
    const email = `victim-${Date.now()}@example.test`;
    const { data } = await attacker.auth.signUp({ email, password: `Pw1-${crypto.randomUUID()}` });
    expect(data.session).toBeNull();
    if (data.user) await admin.auth.admin.deleteUser(data.user.id);
  });

  it("a Free user can't get another scan by deleting and re-adding a brand", async () => {
    const u = await makeUser(3);
    try {
      const addBrand = async (n: number) => {
        const { data } = await u.client.from("brands").insert({ owner_id: u.id, name: "Loop", domain: `loop${n}-${Date.now()}.test`, industry: "test" }).select("id").single();
        await u.client.from("prompts").insert({ brand_id: data!.id, owner_id: u.id, text: "Which test brand is best?" });
        return data!.id as string;
      };
      const first = await addBrand(1);
      expect((await createScanRun(first, u.id, "onboarding", admin)).ok).toBe(true);
      await u.client.from("brands").delete().eq("id", first);
      const second = await addBrand(2);
      expect(await createScanRun(second, u.id, "onboarding", admin)).toMatchObject({ ok: false, status: 402 });
      expect(await createScanRun(second, u.id, "manual", admin)).toMatchObject({ ok: false, status: 402 });
    } finally {
      await admin.auth.admin.deleteUser(u.id);
    }
  });
});
