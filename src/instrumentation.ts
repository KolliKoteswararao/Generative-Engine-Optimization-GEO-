import { envProblems } from "@/lib/security/env-check";

/** Refuse to start a production server with leaked or placeholder secrets. */
export function register() {
  if (process.env.NODE_ENV !== "production") return;
  const problems = envProblems(process.env);
  if (problems.length) throw new Error(`Unsafe environment:\n- ${problems.join("\n- ")}`);
}
