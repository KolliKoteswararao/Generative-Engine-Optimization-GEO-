import { defineConfig } from "@playwright/test";

/**
 * E2E in mock mode, no Supabase needed. Uses the Microsoft Edge already on the
 * machine (no browser download); set PW_CHANNEL=chrome or chromium to switch.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.PW_CHANNEL ?? "msedge",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 180_000,
    env: {
      GEO_ENGINE_MODE: "mock",
      // Empty on purpose: exercises the "not configured" paths and keeps tests offline.
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      CRON_SECRET: "e2e-secret",
      STRIPE_WEBHOOK_SECRET: "whsec_e2e",
      RAZORPAY_WEBHOOK_SECRET: "rzp_e2e",
    },
  },
});
