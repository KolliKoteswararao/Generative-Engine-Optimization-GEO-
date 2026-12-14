import type { NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/lib/security/headers";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce, {
    dev: process.env.NODE_ENV === "development",
    https: process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ?? false,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
  // Next reads the nonce from the request's CSP header and puts it on its own scripts.
  request.headers.set("x-nonce", nonce);
  request.headers.set("Content-Security-Policy", csp);

  const response = await updateSession(request);
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Skip static assets, images and API routes (they authenticate themselves).
  matcher: ["/((?!_next/static|_next/image|api/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)"],
};
