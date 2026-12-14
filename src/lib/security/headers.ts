/** Content-Security-Policy for pages. The nonce changes on every request, so injected inline scripts never run. */
export function contentSecurityPolicy(nonce: string, opts: { dev: boolean; https: boolean; supabaseUrl?: string | undefined }): string {
  // Browsers apply form-action to redirects too, so the hosted checkout and sign-in pages must be listed.
  const formTargets = ["'self'", "https://checkout.stripe.com", "https://billing.stripe.com", "https://rzp.io", "https://*.razorpay.com", "https://accounts.google.com"];
  if (opts.supabaseUrl && URL.canParse(opts.supabaseUrl)) formTargets.push(new URL(opts.supabaseUrl).origin);
  return [
    "default-src 'self'",
    // React needs eval in development only.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ""}`,
    // Motion and Recharts set style attributes, which nonces can't cover.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${opts.dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    `form-action ${formTargets.join(" ")}`,
    ...(opts.https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
