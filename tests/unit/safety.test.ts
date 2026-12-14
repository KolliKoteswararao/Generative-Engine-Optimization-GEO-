import { describe, expect, it } from "vitest";
import { textMentions } from "@/lib/geo/page-check";
import { assertPublicUrl, isPrivateAddress } from "@/lib/geo/safe-fetch";

describe("SSRF guard", () => {
  it("flags private, loopback, link-local and metadata addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("rejects bad schemes, credentials, odd ports and private hosts before any request", async () => {
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow();
    await expect(assertPublicUrl("https://user:pw@example.com")).rejects.toThrow();
    await expect(assertPublicUrl("https://example.com:8080/")).rejects.toThrow();
    await expect(assertPublicUrl("http://localhost/")).rejects.toThrow();
    await expect(assertPublicUrl("http://169.254.169.254/latest/meta-data")).rejects.toThrow();
    await expect(assertPublicUrl("http://[::1]/")).rejects.toThrow();
  });
});

describe("cited page brand check", () => {
  const brand = { name: "Lumora", domain: "lumora.io", aliases: ["Lumora CRM"] };
  it("finds the brand in visible text, not in scripts", () => {
    expect(textMentions("<p>We tried <b>Lumora</b> last year.</p>", brand)).toBe(true);
    expect(textMentions("<script>var x='Lumora'</script><p>Nothing here</p>", brand)).toBe(false);
    expect(textMentions("<a href='#'>lumora.io</a>", brand)).toBe(true);
  });
  it("needs a word boundary after the name", () => {
    expect(textMentions("<p>Lumorasoft is different</p>", brand)).toBe(false);
  });
});
