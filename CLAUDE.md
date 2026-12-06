# GradeLine: instructions for Claude

GradeLine is an internal job-management and time-tracking app for two related South Dakota construction companies: **Professional Excavating, Inc. (PEI)**, horizontal/site work, and **Boom Construction Inc.**, vertical/building. About 40 employees, field crews on personal phones. It replaces Buildertrend; payroll exports to QuickBooks Desktop Payroll now, and both companies move to QuickBooks Online within ~18 months.

**The repo owner has limited development experience.** Explain what you changed and how to try it in plain language, keep the apps runnable after every change, make small commits, and never leave the project in a broken state. When a choice has real tradeoffs, ask before taking it.

Plans: `docs/build-plan.md` (**how we work and the order of the bites; start here**), `docs/internal-rollout.md` (overall plan), `docs/first-steps.md` (build order; Step 8 is the current work), `docs/setup-guide.md` (how the owner runs things), `docs/user-manual/README.md` (office manual with screenshots of fake demo data).

## Layout

| Path | What |
|---|---|
| `apps/web` | Office web app: Next.js 16 (App Router, Cache Components, `proxy.ts` instead of middleware), Tailwind |
| `apps/mobile` | Field phone app: Expo SDK 58, Expo Router (`src/app/`), React Native. `src/lib/offline.ts` saves punches on the phone and sends them when there's signal (plus a cache for screens); `src/lib/reminders.ts` local notifications and the clocked-in-only geofence alert |
| `packages/core` | Shared business rules in TypeScript: types, time zone and workweek math, **overtime**, QuickBooks export builders (`payroll-export.ts`: who's ready, overtime split, IIF/CSV lines) and list readers (`qb-lists.ts`), job scheduling (`job-schedule.ts` turns stored rows into dates for web and phone) (critical path, crashing, PERT), spreadsheet and Buildertrend export readers. Unit-tested with Vitest |
| `apps/web/lib/imports.ts` | Server-side Buildertrend import: file to rows, name matching, saving. Buildertrend column headings are a best guess until checked against a real export |
| `apps/web/lib/payroll.ts`, `apps/web/app/payroll` | Payroll export screen: plans the week with core, records the export with the `record_payroll_export` database function (locks the time), undo |
| `apps/web/lib/qb-import.ts` | QuickBooks lists import (IIF or Excel): employee roster, customers and jobs, service items. Never reads SSNs or pay |
| `apps/web/lib/schedule.ts` | Loads a job's schedule (items, links, holidays, rain days) and runs `buildSchedule` from `packages/core/src/job-schedule.ts` (work-day calendar, CPM, crashing, PERT). Pages under `apps/web/app/jobs/[id]/schedule` and `apps/web/app/schedule` (look-ahead) |
| `apps/web/app/people`, `supabase/functions/admin-users` | People page. Logins (temporary passwords, resets, sign-in email) go through the `admin-users` server function, the only code with the secret key; it asks the database (`can_admin_company`, `can_admin_person`) as the signed-in admin. Someone with no active employment can't sign in (`employments_sync_login` trigger) |
| `apps/web/app/jobs/new`, `jobs/[id]/edit`, `packages/core/src/geo.ts` | Add/edit jobs; `parseLocation` reads pasted coordinates and Google Maps links (client code imports `@gradeline/core/geo`) |
| `packages/core/src/location-policy.ts`, `apps/mobile/src/lib/location-policy.tsx` | Location policy text (versioned; a new version asks everyone again) and the phone gate: nothing opens until it's agreed. Agreements are permanent rows in `location_policy_acknowledgments` |
| `packages/core/src/weather.ts`, `apps/mobile/src/lib/daily-log.ts`, `apps/web/app/jobs/[id]/daily-logs.tsx` | Daily logs: weather from the National Weather Service at the job's map location (never the phone's); phone screens `daily-logs.tsx` (pick job) and `daily-log.tsx`; the office sees them on the job page. Notes, a photo and a person are required, checked by triggers in the database. Photos in the private `daily-log-photos` bucket under `<company>/<log>/` |
| `supabase/migrations` | Database schema as SQL migrations (Postgres + row-level security) |
| `supabase/seed.sql` | **Fake** demo data for local dev and tests (password `gradeline-demo`) |
| `supabase/tests/*.test.sql` | Database permission tests, run by `scripts/db-test.ts` |
| `scripts/db/supabase-stub.sql` | Stand-in for Supabase internals so DB tests run on plain Postgres (CI) |

## Commands (run from the repo root)

- `pnpm check`: typecheck + lint + unit tests. Run before every commit.
- `pnpm db:start` / `pnpm db:reset` / `pnpm db:test`: local Supabase (needs Docker), rebuild with seed data, run DB tests.
- DB tests without Supabase: `DB_TEST_FRESH=1 DATABASE_URL=postgresql://… pnpm db:test` against an **empty** database.
- `pnpm dev:web`, `pnpm dev:mobile`. `pnpm exec supabase functions serve` if the local server function (People page) isn't running.

## Rules

1. **Data model: organization → companies → everything else.** Every company-owned table has `company_id`, and child rows use composite foreign keys `(x_id, company_id)` so data can never cross companies. PEI work for Boom goes on a **PEI job whose customer is Boom**, never on a Boom job.
2. **Every new table gets row-level security in the same migration**, using the helpers (`can_view_company`, `can_supervise_company`, `can_manage_company`, `can_admin_company`, `is_my_employment`, `is_org_admin`). Add tests to `supabase/tests/` proving who can and cannot read and write it.
3. **Never edit a migration that has been applied to a shared or production database.** Add a new timestamped file in `supabase/migrations/`. (Nothing is in production yet; while that's true, the initial migration may still be edited.)
4. **Payroll math lives in `packages/core` with tests.** Overtime is weekly over 40 hours (FLSA; South Dakota has no daily OT), in the company's time zone and workweek. Never compute pay or overtime only in UI code.
5. **Time entry approval rules are enforced in the database** (`time_entries_guard` trigger). Field users and foremen cannot approve; approved/exported time is locked to office staff. Keep these rules in the database, not just the UI.
6. **No real employee, customer or payroll data in the repo**, seed, tests or screenshots. Real exports go in `data/` (git-ignored) or outside the repo.
7. **Secrets:** only publishable keys go in apps. `.env.local` files are git-ignored; update the matching `.env.example` when adding a variable. The Supabase secret/service key must never appear in `apps/`.
8. **Location privacy:** GPS is recorded only while someone is clocked in (clock-in/out stamps and geofence while on the clock). Never track off the clock.
9. **Next.js:** this version differs from older training data. Read `node_modules/next/dist/docs/` before writing Next.js code (see `apps/web/AGENTS.md`).
10. **Expo:** read `apps/mobile/AGENTS.md`. Add native packages with `npx expo install <pkg>` from `apps/mobile` (or use the version in `expo/bundledNativeModules.json`). Field UI: big touch targets, high contrast, works with gloves and in sunlight.
11. **QuickBooks Desktop IIF export is a draft** (`packages/core/src/quickbooks-desktop-iif.ts`). Only test it against a **copy** of a company file until verified.

## Definition of done

- `pnpm check` passes; `pnpm db:test` passes if the database changed.
- New business logic has unit tests; new tables and policies have DB tests.
- You told the owner, in plain words, what changed and how to try it.
