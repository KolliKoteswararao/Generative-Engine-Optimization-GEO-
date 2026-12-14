/** Problems with the environment that would make a production server unsafe. Names variables only, never values. */
export function envProblems(env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  const weak = (v: string | undefined, min: number) => !v || v.length < min || v === "change-me";

  if (weak(env.IP_HASH_SALT, 16)) problems.push("IP_HASH_SALT must be a random value of at least 16 characters.");
  if (env.SUPABASE_SERVICE_ROLE_KEY && weak(env.CRON_SECRET, 32)) problems.push("CRON_SECRET must be a random value of at least 32 characters.");

  if (env.GEO_ENGINE_MODE !== "live") problems.push("GEO_ENGINE_MODE must be live. Otherwise visitors get simulated results.");
  else if (!env.OPENAI_API_KEY && !env.GEMINI_API_KEY) problems.push("Set OPENAI_API_KEY or GEMINI_API_KEY. No AI engine can answer without one.");

  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith("NEXT_PUBLIC_") || !value) continue;
    // Everything NEXT_PUBLIC_ is compiled into the browser bundle.
    if (/SECRET|SERVICE_ROLE|PRIVATE/.test(name) || /^(sk[-_]|rk_|whsec_|sb_secret_|pplx-|AIza)/.test(value) || isServiceRoleJwt(value)) {
      problems.push(`${name} holds a secret but is visible in the browser. Remove the NEXT_PUBLIC_ prefix or use the public key.`);
    }
  }
  return problems;
}

function isServiceRoleJwt(value: string): boolean {
  const payload = value.split(".")[1];
  if (!payload || !value.startsWith("eyJ")) return false;
  try {
    return (JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { role?: unknown }).role === "service_role";
  } catch {
    return false;
  }
}
