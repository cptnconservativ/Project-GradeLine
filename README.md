# Project GradeLine

Job management and time tracking for Professional Excavating, Inc. and Boom Construction Inc.: employee time tracking, job documents, plans, permits, schedules and financials, with exports to QuickBooks Desktop now and QuickBooks Online later.

## Getting started

**New here? Follow [docs/setup-guide.md](docs/setup-guide.md).** It walks through installing the tools and running everything on your computer.

Quick version (needs Node 22, pnpm and Docker Desktop):

```bash
pnpm install
pnpm db:start                     # local database with fake demo data
# copy apps/web/.env.example → apps/web/.env.local (and the same for apps/mobile), add the publishable key
pnpm dev:web                      # office app at http://localhost:3000
pnpm dev:mobile                   # phone app (scan the QR code with Expo Go)
pnpm check                        # type checks, lint and tests
```

Demo sign-in: `owner@example.com` / `gradeline-demo` (more accounts in the setup guide).

## What's in the repo

| Folder | What it is |
|---|---|
| `apps/web` | Office web app (Next.js): dashboard, timesheet approval, jobs with plans/documents/schedule, Buildertrend import |
| `apps/mobile` | Field phone app (Expo / React Native): sign in, clock in and out |
| `packages/core` | Shared business rules: overtime, workweeks, QuickBooks export (with tests) |
| `supabase/` | Database schema, security rules, demo data and security tests |
| `docs/` | Plans and guides |

Rules for working on the code (for people and for Claude) are in [CLAUDE.md](CLAUDE.md).

## Planning documents

- [Setup guide](docs/setup-guide.md): run GradeLine on your computer
- [First steps to build](docs/first-steps.md): team, tech stack, accounts, data gathering, technical tests, repo setup, first build slice and pilot
- [Internal rollout plan](docs/internal-rollout.md): **current plan.** Internal-first build for Professional Excavating, Inc. and Boom Construction Inc.: multi-company design, company-specific requirements, revised phases, open questions
- [Market research](docs/market-research.md): market size, competitors (Buildertrend, JobTread, Procore and others), target customers, integration landscape, pricing hypothesis, risks
- [Product roadmap](docs/roadmap.md): 24-month phased plan, MVP scope, architecture, data model, team, go-to-market, KPIs
