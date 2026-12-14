# GEO Radar — AI Search Visibility Platform

GEO Radar tracks how often ChatGPT, Perplexity, Gemini and Claude recommend a brand compared with its competitors. It shows which sources the AI engines cite and the brand is missing from (citation gaps), then generates exact fixes: JSON-LD, `llms.txt` and citation targets.

> **Status:** Phases 1–3 approved. Phase 4 built and tested against local Supabase (RLS, magic-link sign-in, onboarding, scans, cron, webhooks); awaiting sign-off. Live AI engines and real payment providers not yet exercised (needs API keys). Fix status lives in `fixes.status` for real brands; demo brands keep it in localStorage.

---

## 1. Phases

| Phase | Scope | Gate |
|---|---|---|
| 1 | `CLAUDE.md`, folder structure, SQL schema, user flow | User says "Approved" |
| 2 | Landing page + live 30-second free scan (mock engine) | Visual QA sign-off |
| 3 | Authenticated dashboard, competitor radar, citation gaps, fix generator | Visual + flow QA |
| 4 | Supabase Auth, real LLM pipeline, weekly cron, Razorpay/Stripe gating | E2E + webhook tests |

Do not start a phase before the previous gate is passed.

---

## 2. Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript `strict` | Read `node_modules/next/dist/docs/` before writing Next APIs |
| Styling | Tailwind CSS v4 (CSS-first `@theme`), shadcn/ui (new-york, restyled) | No default shadcn look ships unmodified |
| Motion | `motion` (Framer Motion, `motion/react` import) | All motion respects `prefers-reduced-motion` |
| Icons | `lucide-react`, 16px default, `strokeWidth={1.5}` | |
| Charts | Recharts, fully restyled (no default grid/tooltip) | Sparklines are custom SVG |
| Data | Supabase Postgres + RLS, `@supabase/ssr` | Service-role client only in server code |
| Auth | Supabase Auth (email magic link + Google OAuth) | |
| Jobs | Supabase `pg_cron` + `pg_net` → `POST /api/cron/weekly-scan` (secret header) | Scan logic stays in one TypeScript codebase |
| AI engines | Provider adapters: OpenAI (web search), Perplexity (Sonar), Gemini (Google Search grounding), Anthropic (web search tool) | `GEO_ENGINE_MODE=mock\|live` |
| Validation | `zod` at every boundary (forms, route handlers, provider output, webhooks) | |
| Payments | `PaymentProvider` interface → `razorpay` (INR) and `stripe` (USD) adapters | Webhooks are idempotent via `billing_events` |
| Testing | Vitest (unit), Playwright (E2E), Supabase local (`supabase start`) for RLS tests | |
| Hosting | Vercel (Node runtime, never `runtime = 'edge'`) | |

### Why scanning is not in Supabase Edge Functions
Edge Functions run on Deno, so the provider layer, scoring and fix generator would have to be duplicated. Instead `pg_cron` schedules the job and calls a protected Next.js route, which runs the same `lib/geo` code that the dashboard uses. Long runs are split into batches (one batch = one prompt × all engines), so no single request runs for long.

---

## 3. Folder structure

```
geo-radar/
├─ CLAUDE.md
├─ .env.example
├─ next.config.ts
├─ components.json                  # shadcn config
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/
│  │  └─ 0001_init.sql              # schema, RLS, triggers, plan limits
│  └─ seed.sql                      # demo brand + mock scan history
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx                 # fonts, theme, <MotionConfig reducedMotion="user">
│  │  ├─ globals.css                # Tailwind v4 @theme tokens (section 4)
│  │  ├─ (marketing)/
│  │  │  ├─ page.tsx                # hero + live free scan
│  │  │  ├─ pricing/page.tsx
│  │  │  └─ r/[scanId]/page.tsx     # public shareable free-scan result
│  │  ├─ (auth)/
│  │  │  ├─ login/page.tsx
│  │  │  └─ auth/callback/route.ts
│  │  ├─ (app)/
│  │  │  ├─ layout.tsx              # sidebar shell, brand switcher, auth guard
│  │  │  ├─ onboarding/page.tsx     # claim free scan → brand, competitors, prompts
│  │  │  ├─ dashboard/page.tsx      # Visibility Pulse
│  │  │  ├─ brands/[brandId]/
│  │  │  │  ├─ page.tsx             # brand overview
│  │  │  │  ├─ prompts/page.tsx     # tracked prompts × engine matrix
│  │  │  │  ├─ competitors/page.tsx # Competitor Threat Radar
│  │  │  │  ├─ citations/page.tsx   # citation gap table
│  │  │  │  ├─ fixes/page.tsx       # GEO Fix Generator + checklist
│  │  │  │  └─ scans/[runId]/page.tsx
│  │  │  ├─ reports/[brandId]/page.tsx  # white-label report (Agency)
│  │  │  └─ settings/
│  │  │     ├─ page.tsx
│  │  │     └─ billing/page.tsx
│  │  └─ api/
│  │     ├─ public-scan/route.ts        # anon free scan (rate limited, streams progress)
│  │     ├─ scans/route.ts              # start manual scan (auth, plan-gated)
│  │     ├─ scans/[runId]/worker/route.ts  # processes one batch, re-enqueues itself
│  │     ├─ cron/weekly-scan/route.ts   # called by pg_cron, CRON_SECRET header
│  │     ├─ fixes/[fixId]/route.ts      # mark fixed / dismissed
│  │     ├─ reports/[brandId]/pdf/route.ts
│  │     └─ billing/
│  │        ├─ checkout/route.ts
│  │        └─ webhooks/{razorpay,stripe}/route.ts
│  ├─ components/
│  │  ├─ ui/                        # shadcn primitives (restyled)
│  │  ├─ marketing/                 # Hero, LiveScanner, ScanTerminal, PricingTable
│  │  ├─ dashboard/                 # ScoreRing, Sparkline, ThreatRadar, StreakBar, BentoGrid
│  │  ├─ fixes/                     # FixCard, CodeBlock (copy), Checklist
│  │  └─ motion/                    # FadeIn, Stagger, NumberTicker, TabIndicator
│  ├─ lib/
│  │  ├─ supabase/{server,admin,proxy,env}.ts
│  │  ├─ geo/
│  │  │  ├─ providers/
│  │  │  │  ├─ types.ts             # EngineProvider interface
│  │  │  │  ├─ openai.ts
│  │  │  │  ├─ perplexity.ts
│  │  │  │  ├─ gemini.ts
│  │  │  │  ├─ anthropic.ts
│  │  │  │  ├─ mock.ts              # deterministic, seeded by brand+prompt
│  │  │  │  └─ index.ts             # getProvider(engine) honours GEO_ENGINE_MODE
│  │  │  ├─ extract.ts              # mention / position / sentiment / citation parsing
│  │  │  ├─ score.ts                # Visibility Score (section 7)
│  │  │  ├─ prompts.ts              # prompt generation from keyword + industry
│  │  │  ├─ runner.ts               # batch orchestration, retries, cost tracking
│  │  │  └─ fixes/{jsonld,llms-txt,citation-targets}.ts
│  │  ├─ billing/
│  │  │  ├─ plans.ts                # single source of truth for tiers and limits
│  │  │  ├─ provider.ts             # PaymentProvider interface
│  │  │  ├─ razorpay.ts
│  │  │  ├─ stripe.ts
│  │  │  └─ entitlements.ts         # can(user, action) checks
│  │  ├─ rate-limit.ts
│  │  └─ utils.ts                   # cn(), formatters
│  ├─ hooks/
│  ├─ types/database.ts             # generated: supabase gen types typescript
│  └─ proxy.ts                      # Next 16 "proxy" (was middleware): session refresh + (app) route protection
└─ tests/{unit,e2e,rls}/
```

---

## 4. Design system

Dark-first. Light mode exists, but every screen is designed and reviewed in dark first.

### Colour tokens (`globals.css` → `@theme`)
| Token | Value | Use |
|---|---|---|
| `--bg` | `#09090B` | App background |
| `--surface-1` | `#0F0F12` | Cards |
| `--surface-2` | `#16161A` | Raised: popovers, inputs |
| `--surface-3` | `#1E1E23` | Hover |
| `--border` | `rgba(255,255,255,0.08)` | Default 1px border |
| `--border-strong` | `rgba(255,255,255,0.14)` | Focus-adjacent, active tabs |
| `--fg` | `#FAFAFA` | Primary text |
| `--fg-muted` | `#A1A1AA` | Secondary text |
| `--fg-subtle` | `#71717A` | Labels, axis ticks |
| `--accent` | `#F2B544` (beacon amber) | The single brand accent: primary CTA, score ring, focus, your brand on the radar |
| `--accent-soft` | `rgba(242,181,68,0.12)` | Highlight fills; glow used at most once per view |
| `--positive` | `#4ADE80` | Score up, brand mentioned |
| `--danger` | `#F87171` | Competitor threat, score down |
| `--engine-openai` / `-perplexity` / `-gemini` / `-claude` | `#0AAC23` / `#338CED` / `#E24D8B` / `#9887EF` | Engine identity, always beside a text label. Validated (dataviz validator, dark, adjacent order) — never plot all four in one chart: use small multiples |

**Rules:** amber replaced the original lime because lime on near-black is a generic look. No purple-to-blue gradients, no glassmorphism, no rainbow CTAs. Elevation comes from borders first and a soft shadow second. Each view gets one accent glow at most. Colour never carries meaning alone; pair it with an icon or label.

### Charts
- Brand vs competitors uses emphasis, not categories: amber for the brand, `--fg-muted` grey for competitors, direct labels at line ends.
- Hairline solid grid, no dual axes, a hover tooltip on every plot, and a text summary for screen readers.

### Typography
- Sans: **Geist Sans** (`next/font`), with `font-feature-settings: "ss01", "cv11"`.
- Mono: **JetBrains Mono** for every score, metric, percentage, code block and timestamp (`.tabular`). Never for labels.
- No all-caps eyebrow labels above headings; no arrows appended to button text.
- Scale (px): 12 / 13 / 14 (body) / 16 / 20 / 24 / 32 / 48 / 64 (hero). Weights: 400, 500 and 600 only.
- Letter-spacing: `-0.02em` at 24px and above, `-0.04em` for the hero.

### Spacing, radius, layout
- 4pt grid. Card padding 20px or 24px. Bento gap 12px.
- Radius: 6px for inputs and buttons, 10px for cards, 14px for feature panels.
- Content max-width 1200px. Dashboard uses a 240px sidebar plus a fluid main area.
- Responsive from 375px. The bento grid collapses to one column below 768px.

### Motion
| Token | Duration | Easing | Use |
|---|---|---|---|
| `instant` | 100ms | `ease-out` | Hover, press |
| `quick` | 180ms | `[0.2, 0, 0, 1]` | Tabs, toggles, popovers |
| `smooth` | 320ms | `[0.2, 0, 0, 1]` | Page transitions, panels |
| `gauge` | 1200ms | spring `{stiffness: 60, damping: 18}` | Score ring, number ticker |
| `stagger` | 40ms per child | | Bento reveals, table rows |

Animate only `transform`, `opacity`, `stroke-dashoffset` and `filter`. Never animate layout properties. Use `layoutId` for tab indicators. Under reduced motion, use opacity only and show final values immediately.

### Interaction
- Optimistic UI for "Mark as Fixed", toggles and prompt edits.
- Loaders: nothing under 100ms, inline spinner up to 1s, skeletons beyond that. The scanner uses its own staged progress UI.
- Every interactive element has a visible focus ring (`--accent`, 2px, 2px offset).
- Buttons are verb-first: "Run scan", "Copy schema", "Mark as fixed". Never "Submit" or "OK".

---

## 5. Retention mechanics

1. **30-second free hook (no login).** The visitor enters brand, website and keyword. The app generates 3 prompts and queries engines (mock in Phase 2, live in Phase 4, capped at 3 prompts × 2 cheap engines). Progress streams as staged states ("Querying Perplexity…", "Parsing 14 citations…"). The result shows the score plus a blurred competitor list. "Unlock full report" leads to sign-up, which claims the `public_scans` row.
2. **Visibility Pulse dashboard.** Score ring, week-over-week delta, sparkline per engine, Competitor Threat Radar (who gained mentions this week, on which prompts), and a GEO Health Streak (consecutive weeks with at least one fix applied or the score held).
3. **1-click fixes.** Every fix has a copyable payload, an impact estimate and a "Mark as fixed" checkbox. Checking fixes moves the **projected score** immediately; the next scan confirms the real score.
4. **Weekly digest email** (Phase 4+): score delta plus the top 1 threat and the top 1 fix.

---

## 6. Plans and entitlements

Defined only in `src/lib/billing/plans.ts`, and mirrored in SQL by `plan_limits()`.

| | Free | Pro | Agency |
|---|---|---|---|
| Price | ₹0 | ₹2,999/mo · $39/mo | ₹7,999/mo · $99/mo |
| Brands | 1 | 1 | 5 |
| Tracked prompts (total) | 3 | 25 | 100 |
| Engines | 2 (instant scan) | 4 | 4 |
| Automated scans | — | Weekly | Weekly |
| Manual scans | 1 instant | 2 / week | 10 / week |
| Competitors per brand | 2 (blurred) | 5 | 10 |
| Fix generator | Preview only | Full | Full |
| White-label PDF and share links | — | — | ✓ |

Currency is chosen by geo (`x-vercel-ip-country === 'IN'` → INR via Razorpay, otherwise USD via Stripe). The user can override it on the pricing page.

---

## 7. Scoring model (`lib/geo/score.ts`)

For each prompt × engine result, compute:
- `mentioned` (0/1): brand name, alias or domain appears in the answer.
- `positionScore`: 1.0 if first, 0.8 if second, 0.6 if third, 0.4 if 4th–5th, 0.2 lower, 0 if absent.
- `citationScore`: 1 if the brand's domain is among the cited URLs, otherwise 0.
- `sentiment`: −1..1 from the extraction model, clamped to 0..1 for scoring.

`resultScore = 0.45·mentioned + 0.25·positionScore + 0.20·citationScore + 0.10·sentiment01`

`VisibilityScore = round(100 · mean(resultScore))` across all results in the run. Engine weights are equal. Each component is stored in `scan_runs.score_breakdown`, so the UI can explain the score. **Share of voice** = brand mentions ÷ (brand + competitor mentions).

**Projected score** = current score + Σ `projected_lift` of fixes marked fixed, capped at 100, and shown with a dashed ring.

---

## 8. Data model summary

Full SQL: `supabase/migrations/0001_init.sql`.

- `profiles` — 1:1 with `auth.users`; plan cache, preferred currency, white-label settings.
- `brands` → `competitors`, `prompts`
- `scan_runs` (one per scan) → `prompt_results` (one per prompt × engine) → `citations` (one per cited URL)
- `fixes` — generated per brand from a scan; the user changes only `status`.
- `subscriptions` — written only by billing webhooks; `profiles.plan` is derived from it by trigger.
- `billing_events` — webhook idempotency log (service role only).
- `public_scans` — anonymous free scans, accessed only through the service role; claimed after sign-up.

**RLS principle:** every user-owned row carries `owner_id` and every policy is `owner_id = auth.uid()`. Users **read** scan data but never write it; scan writes come only from the service role. Writable columns are restricted with column-level `GRANT`s.

---

## 9. Coding conventions

- TypeScript `strict`, `noUncheckedIndexedAccess`. No `any`; use `unknown` and narrow it with zod.
- Server Components by default. Add `"use client"` only for interactivity or motion, and keep the leaves small.
- Data access goes through `lib/supabase/server.ts` in Server Components and Server Actions. `admin.ts` (service role) is imported only in `app/api/**` and `lib/geo/runner.ts`, and is guarded by `import "server-only"`.
- Mutations use Server Actions for forms and Route Handlers for webhooks, cron, streaming and anything called externally.
- Every external input is parsed with zod. Provider responses are parsed too, because LLM output is untrusted.
- Never log raw API keys, prompts containing user PII, or full webhook payloads.
- Files use `kebab-case.ts`; components use `PascalCase` exports; hooks are `use-thing.ts`.
- Styling: Tailwind utilities plus `cn()`. No inline hex values; use tokens only. No `!important`.
- Accessibility: every input has a visible label, charts have a text summary (`aria-describedby`), and contrast is at least 4.5:1.
- Commits: Conventional Commits (`feat:`, `fix:`, `chore:`).

### Security rules
- **New tables and functions are private by default** (`0003_security.sql`). Grant only the columns the app needs, add RLS, and add a case to `tests/rls`.
- `fixes.payload` is never selectable by users. Read it through `get_fix_payloads()`, which checks the plan.
- Count scan quotas from `scan_usage`, never `scan_runs` (those rows vanish with their brand).
- Cookie-authenticated POST routes call `isSameOrigin()`; read bodies with `readText(request, max)`; limit with `await rateLimit(key, n, ms)`.
- Cron and worker routes answer 404 without the secret. Never add `Access-Control-*` headers.
- Pages run under a nonce CSP (`src/proxy.ts`, `lib/security/headers.ts`). A new external script, image host, or hosted checkout needs an entry there.
- Fetch URLs that come from AI answers only with `safeGet()`.
- Production refuses to start with placeholder or leaked secrets (`src/instrumentation.ts`).
- Hosted Supabase must match `config.jsonc`: email confirmation on, `graphql_public` not exposed, 12+ character passwords.

### Environment variables (`.env.example`)
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
GEO_ENGINE_MODE=mock            # mock | live
OPENAI_API_KEY=
PERPLEXITY_API_KEY=
GEMINI_API_KEY=
ANTHROPIC_API_KEY=
CRON_SECRET=
IP_HASH_SALT=                   # random, 16+ chars
PUBLIC_SCAN_DAILY_LIMIT=500
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
RAZORPAY_PLAN_PRO=
RAZORPAY_PLAN_AGENCY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_PRO=
STRIPE_PRICE_AGENCY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### Commands
```
npm run dev                      # Next dev server (npm; pnpm not installed)
npx supabase start               # local Postgres + Auth + Mailpit (needs Docker; WSL must be up to date)
npx supabase db reset            # re-apply migrations (wipes local data)
# Local keys go in .env.development.local (overrides .env.local in `next dev`): `npx supabase status -o env`
# Magic-link emails land in Mailpit: http://127.0.0.1:54324
npx supabase gen types typescript --local > src/types/database.ts
npm test                         # vitest unit tests
npm run test:rls                 # RLS tests; needs RLS_SUPABASE_URL / RLS_ANON_KEY / RLS_SERVICE_ROLE_KEY (local only)
npm run test:e2e                 # Playwright in mock mode, uses installed Edge; E2E_PORT=3000 to reuse a running dev server
npx next build                   # typecheck + production build
```
