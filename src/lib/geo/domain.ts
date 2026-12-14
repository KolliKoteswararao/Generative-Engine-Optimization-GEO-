const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/;

/** "https://www.Acme.io/pricing?x=1" -> "acme.io". Returns null when it is not a domain. */
export function normalizeDomain(input: string): string | null {
  const stripped = input
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0]
    ?.replace(/:\d+$/, "");
  if (!stripped || stripped.length > 253 || !DOMAIN_RE.test(stripped)) return null;
  return stripped;
}

/** Host of an http(s) URL, or "" for anything else (javascript:, data:, junk). Citations without a domain are dropped. */
export function domainOf(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}
