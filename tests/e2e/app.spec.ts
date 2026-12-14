import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";

test.describe("free scan (mock engines)", () => {
  test("runs from the landing page and offers the full report", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Brand name").fill("Lumora");
    await page.getByLabel("Website").fill("lumora.io");
    await page.getByLabel("What you sell").fill("CRM software");
    await page.getByRole("button", { name: "Run free scan" }).click();
    const unlock = page.getByRole("link", { name: "Unlock the full report" });
    await expect(unlock).toBeVisible({ timeout: 45_000 });
    await expect(unlock).toHaveAttribute("href", /\/login\?scan=[0-9a-f-]{36}$/);
  });

  test("rejects a bad website with a field error", async ({ request }) => {
    const res = await request.post("/api/public-scan", { data: { brand: "Acme", website: "not a site", keyword: "crm" } });
    expect(res.status()).toBe(422);
    expect((await res.json()).field).toBe("website");
  });
});

test.describe("sign-in", () => {
  test("sends a magic link, or explains why it can't", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await page.getByLabel("Email").fill(`e2e-${Date.now()}@example.test`);
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    // With Supabase: "Check your inbox". Without: a not-configured message. Rate limits also explain themselves.
    await expect(page.getByText(/Check your inbox|isn’t set up|isn't set up|not configured|Too many sign-in emails/i).first()).toBeVisible();
  });

  test("a free-scan link continues to onboarding", async ({ page }) => {
    await page.goto("/login?scan=00000000-0000-4000-8000-000000000000");
    await expect(page.locator('input[name="next"]').first()).toHaveValue("/onboarding");
  });
});

test.describe("demo workspace", () => {
  test("Pulse, fixes and projected score", async ({ page }) => {
    await page.goto("/brands/lumora");
    await expect(page.getByRole("heading", { level: 1, name: "Lumora" })).toBeVisible();
    await page.getByRole("link", { name: "Fixes" }).first().click();
    await expect(page).toHaveURL(/\/brands\/lumora\/fixes$/);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const firstFix = page.getByRole("checkbox").first();
    await firstFix.click();
    await expect(page.getByRole("tab", { name: /^fixed/i })).toHaveAccessibleName("fixed 1");
    await page.evaluate(() => localStorage.clear());
  });

  test("signed-out dashboard asks to sign in (or opens the demo when auth is off)", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$|\/brands\/lumora$/);
  });
});

test.describe("protected endpoints", () => {
  test("scan routes need a session or the cron secret", async ({ request }) => {
    expect((await request.post("/api/scans", { data: { brandId: "00000000-0000-4000-8000-000000000000" } })).status()).toBe(401);
    // Internal routes answer like pages that don't exist.
    expect((await request.post("/api/scans/00000000-0000-4000-8000-000000000000/worker")).status()).toBe(404);
    expect((await request.post("/api/cron/weekly-scan", { headers: { "x-cron-secret": "wrong" } })).status()).toBe(404);
  });

  test("Stripe webhook rejects missing, forged and stale signatures", async ({ request }) => {
    const body = JSON.stringify({ id: "evt_e2e", type: "customer.subscription.updated", data: { object: {} } });
    const sign = (t: number, secret: string) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
    const now = Math.floor(Date.now() / 1000);
    const post = (sig?: string) => request.post("/api/billing/webhooks/stripe", { data: body, headers: { "content-type": "application/json", ...(sig ? { "stripe-signature": sig } : {}) } });
    expect((await post()).status()).toBe(401);
    expect((await post(sign(now, "whsec_wrong"))).status()).toBe(401);
    expect((await post(sign(now - 600, "whsec_e2e"))).status()).toBe(401);
  });

  test("Razorpay webhook rejects forged signatures", async ({ request }) => {
    const body = JSON.stringify({ event: "subscription.activated", payload: {} });
    const res = await request.post("/api/billing/webhooks/razorpay", {
      data: body,
      headers: { "content-type": "application/json", "x-razorpay-event-id": "evt_x", "x-razorpay-signature": createHmac("sha256", "wrong").update(body).digest("hex") },
    });
    expect(res.status()).toBe(401);
  });
});

test.describe("browser protections", () => {
  test("pages run under a strict CSP with no violations", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    const nonces = new Set<string>();
    for (const path of ["/", "/login", "/brands/lumora", "/brands/lumora/fixes"]) {
      const res = await page.goto(path);
      const csp = res!.headers()["content-security-policy"] ?? "";
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp.match(/script-src[^;]*/)![0]).not.toContain("unsafe-inline");
      nonces.add(csp.match(/'nonce-([^']+)'/)![1]!);
      expect(res!.headers()["x-content-type-options"]).toBe("nosniff");
      expect(res!.headers()["x-powered-by"]).toBeUndefined();
      await page.waitForLoadState("load");
    }
    expect(nonces.size).toBe(4);
    expect(violations).toEqual([]);
  });

  test("an injected inline script doesn't run", async ({ page }) => {
    await page.goto("/login");
    const ran = await page.evaluate(() => {
      const s = document.createElement("div");
      s.innerHTML = '<img src="x" onerror="window.__pwned = true">';
      document.body.append(s);
      return new Promise((r) => setTimeout(() => r((window as unknown as { __pwned?: boolean }).__pwned ?? false), 500));
    });
    expect(ran).toBe(false);
  });

  test("other sites can't call the API or read it", async ({ request }) => {
    const origin = "https://evil.example";
    for (const path of ["/api/public-scan", "/api/scans", "/api/billing/checkout", "/api/billing/portal", "/auth/signout"]) {
      const res = await request.post(path, { headers: { origin }, data: {} });
      expect(res.status(), path).toBe(403);
      expect(res.headers()["access-control-allow-origin"], path).toBeUndefined();
    }
  });

  test("oversized bodies are refused", async ({ request }) => {
    expect((await request.post("/api/public-scan", { data: { brand: "x".repeat(10_000), website: "a.com", keyword: "crm" } })).status()).toBe(413);
  });

  test("private files aren't served", async ({ request }) => {
    for (const path of ["/.env", "/.env.local", "/.env.development.local", "/.git/config", "/package.json", "/CLAUDE.md", "/supabase/config.jsonc"]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });
});
