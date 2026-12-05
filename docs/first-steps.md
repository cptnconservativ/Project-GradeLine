# GradeLine — First Steps to Build

*The practical start-up checklist for building GradeLine in-house. It covers [internal-rollout.md](./internal-rollout.md) Phase 0 and the first part of Phase 1. Goal: **a PEI or Boom employee clocks in on their phone, a manager approves the time, and it lands in QuickBooks Desktop payroll** within ~8–10 weeks.*

---

## Step 1: Team and roles (week 1)

| Role | Who | Why it matters |
|---|---|---|
| **Product owner** | Someone who knows both companies' field and office work | Makes the daily "how should this work" calls |
| **Lead developer** | At least one experienced full-stack developer (hire or contract if not in-house) | Payroll, GPS and security code needs someone who has shipped production apps |
| **Payroll/QuickBooks expert** | Each company's bookkeeper | Defines what a "correct" payroll export looks like; tests every export |
| **Field champions** | 1 PEI foreman, 1 Boom superintendent | Test early builds, train their crews |

Set a **weekly 30-minute review** (demo what was built, decide what's next) and a shared task board (GitHub Issues/Projects works).

---

## Step 2: Lock the technology choices (week 1)

Recommended for a small team; prefer managed services so you aren't running servers yourself:

| Piece | Choice | Notes |
|---|---|---|
| Language | **TypeScript** everywhere | One language for mobile, web and server |
| Repo | **Monorepo** (pnpm + Turborepo) in this GitHub repo | Shared code for types, overtime rules and validation |
| Mobile app | **React Native with Expo** | One codebase for iPhone and Android; EAS for builds and over-the-air updates |
| Web app (office) | **Next.js** | Timesheet approval, jobs, dispatch board, admin |
| Database, auth, files | **Supabase** (managed Postgres + auth + storage + row-level security) | Row-level security enforces the organization/company separation; alternative: AWS (RDS + Cognito + S3) for more control and more work |
| QuickBooks Desktop connector | Small **Node service** implementing the Web Connector SOAP endpoint (or a hosted provider such as Conductor) | Decide in Step 6 |
| Hosting | Vercel (web) + Supabase; or AWS for everything | Separate **staging** and **production** from day one |
| Monitoring | Sentry (errors), Supabase logs | |

Record each choice as a short decision record (ADR) in `docs/adr/`.

---

## Step 3: Open accounts (week 1)

- [ ] **Apple Developer Program** (~$99/yr), in the company's legal name (needs a D-U-N-S number, which can take 1–2 weeks, **so start now**)
- [ ] **Google Play Console** (~$25 one-time), in the company's name
- [ ] **Expo** account (EAS builds)
- [ ] **Supabase** (or AWS) organization, with staging and production projects
- [ ] **Vercel** (if used), **Sentry**
- [ ] A domain (e.g. `app.gradeline…`) and a shared admin email
- [ ] **Intuit Developer** account (free) for a QuickBooks Online sandbox later
- [ ] A **password manager** for shared credentials; turn on 2FA everywhere

Expected running cost for ~40 users: roughly **$100–300/month** plus developer accounts. Check current pricing for each service.

---

## Step 4: Gather the real data (weeks 1–3)

Collect into a private, access-controlled shared folder. **Not in this repo**: it contains payroll data.

- [ ] **Employee list** per company: name, phone, email, role/class, pay type, rate, crew, works-for-both (Y/N)
- [ ] **QuickBooks Desktop exports** per company: Customer:Job list, service items, **payroll items**, employee list, classes (if used)
- [ ] **Buildertrend exports**: jobs, contacts, cost codes, a full pay period of time entries, schedules
- [ ] **Rate sheets** (labor classes and equipment rates) per company
- [ ] **Equipment list** (unit #, type, meter type, owned/rented)
- [ ] Samples: a timesheet/payroll report, a daily log, an 811 ticket, a permit, a T&M ticket
- [ ] QuickBooks Desktop **edition and year**, and where each company file is hosted

---

## Step 5: Map today's workflow and design the first screens (weeks 2–4)

1. **Shadow a payroll run** at each company: Buildertrend time → approval → QuickBooks Payroll. Write down every step, check and re-keying. GradeLine must match or beat this.
2. **Ride along with a foreman** for a morning: how crews start the day, switch jobs and cost codes, and track equipment.
3. **Wireframe 5 screens** and test them with the field champions:
   - Mobile: **clock in/out** (job, cost code, equipment)
   - Mobile: **foreman crew clock-in**
   - Web: **timesheet approval** (week view, flags for missing punches, overtime)
   - Web: **job page** (details, crew, documents, permits)
   - Web: **dispatch board** (crews and equipment to jobs by day)
4. Write the **location/phone policy** with management (GPS only while clocked in).

---

## Step 6: Prove the riskiest parts first (weeks 2–4, in parallel with Step 5)

Each test is a small throwaway prototype with a yes/no answer:

| Test | Question to answer | Do it against |
|---|---|---|
| **QB Desktop time import** | Can we write approved hours (employee, Customer:Job, service item, payroll item) into QuickBooks Desktop so they flow into **Pay Employees**? Compare an **IIF time import** with a **Web Connector `TimeTrackingAdd`** | A **copy** of each company file. **Never the live file** |
| **Build vs. buy for Desktop** | Self-built Web Connector service vs. a hosted provider: effort, cost, reliability | Same copy |
| **Background GPS and geofence** | Do geofence reminders work on both iPhone and Android with acceptable battery use? | Two employee-type phones |
| **Offline clock-in** | Clock in with no signal and sync later without duplicates | Airplane mode test |

---

## Step 7: Set up the codebase (weeks 3–4)

> **Status (Dec 2026): done.** The monorepo below exists with CI, a multi-company database with row-level security and tests, an office web dashboard, and a phone app that signs in and clocks in/out. See [setup-guide.md](./setup-guide.md) to run it.

```
Project-GradeLine/
├─ apps/
│  ├─ mobile/            Expo app (field: clock in, crew, jobs, photos)
│  └─ web/               Next.js app (office: approval, jobs, dispatch, admin)
├─ packages/
│  └─ core/              Shared types, overtime/pay rules, export builders (with tests)
├─ supabase/
│  ├─ migrations/        Database schema and row-level-security policies
│  ├─ seed.sql           Fake demo data
│  └─ tests/             Database permission tests
├─ scripts/              Test runner and helpers
├─ docs/                 Plans and guides
└─ .github/workflows/    Type check, lint, tests and build on every push
```

Added later when needed: `services/qbd-connector/` (if the Step 6 test favors building the Web Connector service ourselves) and `packages/ui/` (shared components).

Ground rules from day one:
- **Pull requests with review** for every change; CI must pass (lint, type-check, tests).
- **Automated tests** for overtime calculation, timesheet totals and QuickBooks export files: payroll must be exactly right.
- **Fake data only** in development and staging (seed scripts generate fake PEI/Boom employees and jobs).
- **Daily database backups** and point-in-time recovery in production.

---

## Step 8: Build the first slice (weeks 4–10)

Build in this order. Each step is demo-able at the weekly review:

> **Progress (Dec 2026):** item 1 done. Item 3 has a first version (job list, Shop / Yard job for non-job time). Item 4 is done except offline mode: clock in with task (cost code) and machine, one GPS reading at clock-in/out, switch job or task mid-day, unpaid break and note at clock-out. Item 6 is done: weekly timesheet approval with overtime, review flags (off-site, no GPS, no task, long shift, forgot to clock out), approve, send back with a note, and edits with a required reason (all in the audit trail). Item 9 has a first version. Item 2 has started with a **Buildertrend import** (Imports page): upload a Buildertrend time clock export to compare its hours with GradeLine's during the pilot and see hours by job and cost code; upload a Buildertrend schedule export to bring schedule items onto jobs. Item 3 now has a job page with plan, permit and document uploads, a schedule, and labor hours by cost code. Item 5 is done: a foreman (or office) can clock in, switch and clock out several people at once from the phone, and the timesheet shows who punched for whom. **Job scheduling** is in (beyond the first slice, at the owner's request): Gantt chart, month calendar, critical path with work-day calendars, holidays and rain days, baseline vs actual, cost-based crashing, PERT odds, and a printable 3-week look-ahead. Item 7 is done as a first version: a **Payroll** page that exports each fully approved week to a QuickBooks Desktop timesheet file (`.iif`, still a draft to test on a copy of the company file) plus a CSV, locks exported time, and can undo an export. Item 2 now includes a **QuickBooks lists import** (employees roster, customers and jobs, service items). Item 8 is done: the phone app works with no signal (punches wait on the phone and send themselves later), has clock-in and long-shift reminders, and an opt-in "left the job site" alert that only runs while clocked in. The phone app also has a 3-week **schedule** view. The office can now **add a missing shift**, change a shift's **job, task or machine**, **add and edit jobs** with their map location and job site radius, and company admins manage **people and logins** on screen (temporary passwords, roles, crews, switching someone off). Next: try the payroll file on a copy of each QuickBooks company file, then the pilot (Step 9). Cost code lists are drafts for review in `docs/review/`.

1. **Organization → Companies → Users → Employments → Roles**, with row-level security tests proving a PEI-only user cannot see Boom data
2. **Import** employees, Customer:Jobs, service items and payroll items from the QuickBooks/Buildertrend exports
3. **Jobs**: list, detail, site address and geofence, assigned crew, company color/badge
4. **Mobile clock in/out**: job, cost code, GPS stamp, breaks, equipment (PEI)
5. **Foreman crew clock-in** and switching jobs/cost codes mid-day
6. **Web timesheet approval**: week view, edits with audit trail, weekly overtime over 40 hrs (per employer, with combine option)
7. **Payroll export** to QuickBooks Desktop (the method chosen in Step 6) plus a CSV/IIF backup
8. **Offline mode** and **geofence reminders**
9. **Group dashboard**: who's clocked in where, hours by job and company

Distribute test builds to employees through **TestFlight** (iPhone) and **Google Play internal testing** (Android).

---

## Step 9: Internal alpha → pilot (weeks 10–14)

1. **Alpha (1–2 weeks):** office staff, the product owner and the field champions use it daily; fix the rough edges.
2. **Pilot (2 payroll periods):** one PEI commercial crew, one PEI residential/utility crew and one Boom superintendent clock in on **both Buildertrend and GradeLine**. The bookkeeper compares payroll totals line by line.
3. **Go/no-go:** totals match for 2 straight periods and field users can clock in in under 10 seconds. If so, schedule full cutover per company before the Buildertrend renewal, ideally in the **Feb–Mar slow season**.

After cutover, continue with the rest of Phase 1 (documents, plans, permits, 811 tickets, daily logs, dispatch board, T&M tickets, Buildertrend archive import), then Phase 2.
