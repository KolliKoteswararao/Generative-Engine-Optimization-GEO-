import { describe, expect, it } from "vitest";
import { buildFaqSchema, toScriptTag } from "@/lib/geo/fixes/jsonld";
import { isPrivateAddress } from "@/lib/geo/safe-fetch";
import { domainOf } from "@/lib/geo/domain";
import { envProblems } from "@/lib/security/env-check";
import { clientIp, memoryLimit } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/supabase/env";

describe("post-login redirect", () => {
  it("never leaves this site", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/\r\\evil.com", "/.//evil.com", "javascript:alert(1)", ""]) {
      const url = new URL(safeNextPath(bad), "https://app.test");
      expect(url.origin, JSON.stringify(bad)).toBe("https://app.test");
      expect(safeNextPath(bad).startsWith("//"), JSON.stringify(bad)).toBe(false);
    }
  });
  it("keeps normal paths with their query", () => {
    expect(safeNextPath("/settings/billing?currency=INR")).toBe("/settings/billing?currency=INR");
  });
});

describe("generated JSON-LD", () => {
  it("can't break out of its script tag", () => {
    const html = toScriptTag(buildFaqSchema([{ question: "</script><img src=x onerror=alert(1)>", answer: "a" }]));
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    const json = html.replace(/^<script[^>]*>\n/, "").replace(/\n<\/script>$/, "");
    expect(JSON.parse(json).mainEntity[0].name).toBe("</script><img src=x onerror=alert(1)>");
  });
});

describe("SSRF guard, IPv6 forms", () => {
  it("catches IPv4 addresses written inside IPv6", () => {
    for (const ip of ["::ffff:7f00:1", "::ffff:a9fe:a9fe", "0:0:0:0:0:ffff:7f00:1", "64:ff9b::7f00:1", "::7f00:1", "2002:7f00:1::"]) expect(isPrivateAddress(ip), ip).toBe(true);
  });
});

describe("cited links", () => {
  it("only http(s) URLs count as having a domain", () => {
    expect(domainOf("https://www.g2.com/x")).toBe("g2.com");
    for (const bad of ["javascript://g2.com/%0aalert(1)", "data:text/html,x", "ftp://g2.com", "nope"]) expect(domainOf(bad), bad).toBe("");
  });
});

describe("production environment check", () => {
  const good = { IP_HASH_SALT: "s".repeat(32), CRON_SECRET: "c".repeat(40), SUPABASE_SERVICE_ROLE_KEY: "x", NEXT_PUBLIC_APP_URL: "https://a.test", GEO_ENGINE_MODE: "live", GEMINI_API_KEY: "x" };
  it("accepts a sound setup", () => expect(envProblems(good)).toEqual([]));
  it("refuses simulated results and missing engine keys", () => {
    expect(envProblems({ ...good, GEO_ENGINE_MODE: "mock" })).toHaveLength(1);
    expect(envProblems({ ...good, GEMINI_API_KEY: "" })).toHaveLength(1);
  });
  it("flags placeholders, short secrets and secrets in public variables, without printing them", () => {
    expect(envProblems({ ...good, IP_HASH_SALT: "change-me" })).toHaveLength(1);
    expect(envProblems({ ...good, CRON_SECRET: "short" })).toHaveLength(1);
    const role = (r: string) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role: r }))}.sig`;
    expect(envProblems({ ...good, NEXT_PUBLIC_SUPABASE_ANON_KEY: role("anon") })).toEqual([]);
    const leaked = envProblems({ ...good, NEXT_PUBLIC_SUPABASE_ANON_KEY: role("service_role"), NEXT_PUBLIC_KEY: "sk-" + "a".repeat(30) });
    expect(leaked).toHaveLength(2);
    expect(leaked.join()).not.toContain("aaaa");
  });
});

describe("rate limiting", () => {
  it("ignores a forged X-Forwarded-For entry", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 9.9.9.9" }))).toBe("9.9.9.9");
  });
  it("blocks after the limit", () => {
    const r = Array.from({ length: 4 }, () => memoryLimit("t", 3, 60_000).ok);
    expect(r).toEqual([true, true, true, false]);
  });
});
