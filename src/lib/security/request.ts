import "server-only";
import { NextResponse } from "next/server";

/**
 * False when another site sent this request from a visitor's browser.
 * Browsers always send Origin on POST; callers without one carry no session cookie.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return URL.canParse(origin) && new URL(origin).host === host;
}

export const crossSiteError = () => NextResponse.json({ error: "This request came from another site." }, { status: 403 });

/** Same answer as a route that doesn't exist, so probing the site doesn't reveal which internal endpoints are real. */
export const hiddenRoute = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** Reads the body as text, or returns null once it passes `maxBytes`. */
export async function readText(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
