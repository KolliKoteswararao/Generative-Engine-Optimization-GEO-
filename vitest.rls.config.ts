import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** RLS tests need a running Supabase (`supabase start`); they skip themselves when it isn't configured. */
export default defineConfig({
  resolve: { alias: { "server-only": fileURLToPath(new URL("./tests/server-only-stub.ts", import.meta.url)), "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/rls/**/*.test.ts"], testTimeout: 30_000, hookTimeout: 60_000 },
});
