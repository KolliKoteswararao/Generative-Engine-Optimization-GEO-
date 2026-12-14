import "server-only";
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

/**
 * Fetching URLs that came out of an LLM answer is a server-side request
 * forgery risk. Only public http(s) hosts on default ports are allowed, every
 * redirect hop is re-checked, and bodies are capped. The address check runs
 * inside the connection's own DNS lookup, so a host can't resolve to a public
 * address for the check and a private one for the request.
 */

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) blocked.addSubnet(net, bits, "ipv4");
// Inside 2000::/3 but not ordinary hosts: Teredo, documentation, and 6to4 (which embeds an IPv4 address).
for (const [net, bits] of [["2001::", 32], ["2001:db8::", 32], ["2002::", 16]] as const) blocked.addSubnet(net, bits, "ipv6");

const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");

/** True for anything that isn't an ordinary public address, including IPv4 written inside IPv6. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) return blocked.check(ip, "ipv4");
  if (isIP(ip) === 6) return !globalV6.check(ip, "ipv6") || blocked.check(ip, "ipv6");
  return true;
}

/** Checks everything that can be known before DNS. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("unsupported protocol");
  if (url.username || url.password) throw new Error("credentials in url");
  if (url.port && url.port !== "80" && url.port !== "443") throw new Error("non-default port");
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host === "localhost" || /\.(localhost|internal|local)$/.test(host)) throw new Error("private host");
  if (isIP(host) && isPrivateAddress(host)) throw new Error("private address");
  return url;
}

/** DNS lookup used by the socket itself: what we check is what we connect to. */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    const first = addresses?.[0];
    if (err || !first) return callback(err ?? new Error("no address"), "", 0);
    if (addresses.some((a) => isPrivateAddress(a.address))) return callback(new Error("private address"), "", 0);
    if (options.all) callback(null, addresses);
    else callback(null, first.address, first.family);
  });
};

function get(url: URL, signal: AbortSignal): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? https : http).get(
      url,
      {
        signal,
        lookup: publicLookup,
        agent: false,
        headers: { "User-Agent": "GEO-Radar-Citation-Check/1.0", Accept: "text/html,text/plain;q=0.9,*/*;q=0.1", "Accept-Encoding": "identity" },
      },
      resolve,
    );
    req.on("error", reject);
  });
}

export interface SafeFetchResult {
  finalUrl: string;
  status: number;
  body: string;
}

/** GET with redirect checks. Use `bodyLimit: 0` to only follow redirects (cheap resolve). */
export async function safeGet(raw: string, opts: { timeoutMs?: number; bodyLimit?: number; maxRedirects?: number } = {}): Promise<SafeFetchResult> {
  const { timeoutMs = 6000, bodyLimit = 400_000, maxRedirects = 4 } = opts;
  const signal = AbortSignal.timeout(timeoutMs);
  let current = raw;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const url = await assertPublicUrl(current);
    const res = await get(url, signal);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      current = new URL(res.headers.location, url).toString();
      continue;
    }
    let body = "";
    if (bodyLimit > 0) {
      const decoder = new TextDecoder();
      for await (const chunk of res) {
        body += decoder.decode(chunk as Buffer, { stream: true });
        if (body.length >= bodyLimit) break;
      }
    }
    res.destroy();
    return { finalUrl: url.toString(), status, body: body.slice(0, bodyLimit) };
  }
  throw new Error("too many redirects");
}
