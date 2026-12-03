# GradeLine — Product Roadmap

*Based on [market-research.md](./market-research.md). The plan covers 24 months from kickoff. Timelines assume the core team in §6. Scale them if the team is smaller.*

> **Current status:** GradeLine is being built **internal-first** for Professional Excavating, Inc. and Boom Construction Inc. Until commercial launch, priorities, phases, the data model (multi-company) and team size follow [internal-rollout.md](./internal-rollout.md). This document is the long-term commercial plan.

---

## 1. Product vision

> **One app where contractors, trades and sub-consultants run their jobs together, from the first clock-in to a clean entry in QuickBooks.**

### Guiding principles
1. **Field first.** Every field action takes two taps or fewer, works offline, and is available in English and Spanish.
2. **The books stay clean.** Nothing reaches QuickBooks without being previewed, mapped and approved. Every sync can be traced and fixed.
3. **Subs are users, not guests.** Every external party gets a real workspace that they keep.
4. **Trade-agnostic core with trade-specific templates.** Templates handle the differences between trades, not custom code.
5. **Published pricing, free external users.**

### North-star metric
**Weekly active jobs with approved time synced to accounting.** This measures field adoption, office adoption and the accounting value proposition together.

---

## 2. Phases at a glance

| Phase | Timing | Theme | Exit criteria |
|---|---|---|---|
| **0. Discovery and foundations** | Months 0–2 | Validate, design, prove the risky tech | 25+ interviews, 8–10 signed design partners, QBD sync spike working |
| **1. MVP: Time + Jobs + Docs + Sync** | Months 2–6 | Replace the spreadsheet, the time clock app and double entry | 10 design partners live; ≥80% of their field staff clocking in weekly; time syncing to QBO and QBD |
| **2. Financials and portals** | Months 6–10 | Job costing and getting paid | Public launch; 100 paying companies; first invoices and bills synced both ways |
| **3. Field collaboration and ecosystem** | Months 10–15 | Plans, RFIs, schedules and integrations | 400 paying companies; 15%+ of new signups come through sub invites |
| **4. Intelligence and scale** | Months 15–24 | AI, compliance depth, commercial readiness | 1,500 paying companies; SOC 2 Type II; net revenue retention above 105% |

---

## 3. Phase details

### Phase 0: Discovery and foundations (months 0–2)

**Research**
- 25–30 interviews across grading/site work, electrical, plumbing, HVAC, remodelers, and engineering/survey consultants. Talk to owners, bookkeepers and foremen separately.
- Shadow 3 bookkeepers doing payroll and job-cost entry in QB Desktop and QBO. Record every re-keying step.
- Collect real exports: timesheets, cost-code lists, QB charts of accounts and item lists, permit packets.
- Sign **8–10 design partners**, at least 4 on QuickBooks Desktop, with a discounted lifetime rate in exchange for weekly feedback.

**Design**
- Information architecture and clickable prototype for mobile clock-in, job home, documents and the Sync Center.
- Data model v1 (see §5) and the permission model (company, role, job, external party).

**Technical spikes (prove before committing)**
1. QBO OAuth plus TimeActivity, Customer (sub-customer) and Invoice round trip, measuring CorePlus credit use.
2. **QuickBooks Desktop via Web Connector:** compare a hosted provider (Conductor, Apideck or similar) with a self-built SOAP endpoint. Test against Pro, Premier and Enterprise company files. **Decide build vs. buy by the end of month 2.**
3. Offline-first mobile sync, including conflict handling for time entries.
4. Large PDF plan rendering on mobile (100+ sheet sets).

**Deliverables:** research report, prioritized MVP backlog, architecture decision records, brand and design system.

---

### Phase 1: MVP (months 2–6)

**1. Company and people**
- Company workspace, users, roles (Owner, Admin, Office, Foreman, Field, External)
- Employees with pay types, default cost codes, crews
- Contacts: customers, subs, vendors, consultants

**2. Jobs**
- Job record: customer, site address and geofence, status, phases, cost codes, assigned crew
- Trade templates: **Site work/Grading**, **Electrical**, **Plumbing/HVAC**, **Residential remodel**, **Engineering/Survey consultant**, each with a cost-code list, phases and checklists
- Import from CSV/Excel and **from QuickBooks** (customers, jobs, items, employees, vendors)

**3. Time tracking (the core of the MVP)**
- Mobile clock in/out with GPS stamp, geofence enter/exit reminders and an optional selfie
- **Crew clock-in by foreman**, cost-code/phase switching during the day, breaks and meal rules
- Offline mode with background sync
- Web timesheets: daily and weekly views, edit with audit trail, **approval workflow**, overtime calculation (federal plus configurable state rules), PTO entries
- Equipment hours on time entries (needed for grading and site work)
- Reports: hours by job, cost code, employee and payroll period; export to CSV/Excel/PDF

**4. Documents, plans, photos and permits**
- Job file cabinet with folders, tags, version history and sharing
- Photos with GPS and time stamps, annotations and albums
- Plan sets: upload PDF, auto-split into sheets, view on mobile, keep the latest revision current (no markup yet)
- **Permits:** type, jurisdiction, number, status (applied → issued → inspections → finaled/closed), fees, expiry, attached documents, reminders
- **Inspections** linked to permits, with result, notes and photos

**5. Scheduling (basic)**
- Job calendar and company calendar; tasks with start/end, assignees (crew or sub) and status
- Push, SMS and email notifications for assignments and changes

**6. Accounting sync v1**
- **QuickBooks Online:** customers/jobs, employees, vendors, items/cost codes (two-way lists); **approved time → TimeActivity** (billable flag, cost code to Item/Class)
- **QuickBooks Desktop (Pro/Premier/Enterprise):** the same scope through the chosen Web Connector approach (time → TimeTracking)
- **Sync Center v1:** connection health, pending queue, preview before posting, errors explained in plain language, retry, sync log
- **Fallbacks:** IIF export for time (QBD) and CSV export for payroll providers

**7. Platform**
- iOS and Android apps plus a responsive web app
- English and Spanish
- Audit log, data export, 2FA, encryption in transit and at rest
- Product analytics and in-app feedback

**Out of scope for MVP:** estimates, invoices, change orders, client portal, plan markup, Gantt dependencies.

---

### Phase 2: Financials and portals (months 6–10)

**Estimating to billing**
- Estimates and proposals from cost-code templates and catalogs, with e-signature
- Budgets from estimates; **job costing** comparing actual labor (from time × burden rate), materials and subs against budget
- **Change orders** with approval by client or GC, rolled into budget and contract
- Purchase orders, sub contracts, bills (with receipt photo capture), retainage
- Invoices: fixed, progress (% complete), T&M from approved time, **AIA G702/G703**
- Online payments through Stripe (card/ACH) and QuickBooks Payments

**Accounting sync v2 (two-way)**
- Invoices, bills, purchase orders and payments, in both directions as appropriate
- Field-level mapping UI (cost code ↔ Item / Class / Account), **dry-run mode**, duplicate detection
- Payment status pulled back from QB (bill paid, invoice paid)

**Portals**
- **Client portal:** progress, photos, schedule, selections, approvals, invoices, payments
- **Sub/Consultant portal:** assigned scope, plans, schedule, POs, bills, payment status, messaging
- **Compliance:** COI (GL, WC, auto, umbrella) and license upload with expiry tracking, automatic reminders, **payment holds** when anything is expired or missing; lien waivers (conditional and unconditional, progress and final) generated per payment and tracked to signature

**Launch**
- Public launch with self-serve signup, 14-day trial and published pricing
- Help center, onboarding checklists, QuickBooks Desktop migration service

---

### Phase 3: Field collaboration and ecosystem (months 10–15)

**Field collaboration**
- **Plan markup:** pins, clouds, measurements, hyperlinked sheets, revision comparison, offline plans
- Daily logs: weather filled in automatically, manpower from time entries, equipment, deliveries, notes, photos; PDF report to client or GC
- **RFIs and submittals** with ball-in-court tracking, due dates and distribution lists
- Punch lists and checklists/forms (safety, inspections, JHA/toolbox talks) with a form builder
- **Gantt scheduling:** dependencies, baselines, critical path, templates, look-ahead views, crew and sub load view

**Sub-first network**
- **Workspace handoff:** a sub invited to a job can create their own GradeLine company in one click and keep the job, documents and history
- Cross-company jobs: the GC's job is linked to the sub's job, with shared schedule tasks, RFIs and change orders, and each side keeps its own private costs
- Sub directory with ratings, trades and service areas (private to each GC)

**Integrations**
- **Xero**; payroll: **Gusto, ADP, Paychex** (time push)
- Google Drive, Dropbox, OneDrive/SharePoint, Box (two-way folder links)
- Google and Microsoft 365 calendar and email-to-job logging
- **Public REST API, webhooks, Zapier/Make app**
- CSV/Excel import and export for every major object

---

### Phase 4: Intelligence and scale (months 15–24)

**AI features**
- Receipt and bill capture: OCR → vendor, amount, job, cost code suggestion
- Daily-log and weekly job summaries for owners and clients
- "Ask GradeLine": natural-language questions ("which jobs are over budget on labor?"), plus an **MCP/AI connector** for outside assistants
- Plan intelligence: automatic sheet naming and numbering, revision detection, early quantity takeoff for grading (cut/fill areas) and electrical (device counts)
- Permit assistant: jurisdiction requirement lookup and inspection scheduling reminders
- Anomaly detection on time (missing punches, out-of-geofence, unusual overtime)

**Compliance and commercial depth**
- **Certified payroll (WH-347) and prevailing wage rates**; union rate tables
- Multi-entity and multi-company accounting connections
- Equipment and asset management (hours, maintenance, cost per hour to job)
- Sage 100 Contractor / Sage Intacct and Foundation integrations
- Procore connector for subs working on Procore-run projects
- SSO/SAML, advanced permissions, data residency options

**Scale**
- SOC 2 Type II; uptime target of 99.9% or better
- Performance work for 1,000+ jobs and 500+ users per tenant
- Partner program for construction CPAs and QuickBooks ProAdvisors (a referral channel)

---

## 4. Recommended architecture

| Layer | Recommendation | Why |
|---|---|---|
| Mobile | **React Native (Expo)** with an offline-first local DB (WatermelonDB or SQLite with a sync layer) | One codebase; offline is critical in the field |
| Web | **Next.js / React + TypeScript** | Shares types and components with mobile |
| API | **TypeScript (NestJS/Fastify) or Go** with REST plus webhooks; GraphQL optional for the web app | Shared language with the front end speeds a small team |
| Database | **PostgreSQL**, multi-tenant with `company_id` on every row and row-level security; PostGIS for geofences | Reliable, relational and handles geospatial data |
| Files | S3-compatible object storage + CDN; PDF tiling service for plans | Large plan sets need tiling for mobile |
| Jobs and queues | Durable queue/workflow engine (e.g., Temporal, BullMQ or SQS) | Accounting sync needs retries, idempotency and ordering |
| Integrations | **Internal accounting adapter interface** → QBO adapter, QBD adapter (hosted provider first), Xero adapter, CSV/IIF exporters | Changing providers later should not touch product code |
| Search | Postgres full-text search first, OpenSearch later | Keeps early operations simple |
| Auth | Managed auth (e.g., Auth0, Clerk, Cognito) with 2FA, later SSO | Faster path to SOC 2 |
| Observability | OpenTelemetry, error tracking, a per-tenant sync health dashboard | Sync issues are the top support driver |
| Hosting | AWS or GCP, infrastructure as code, separate staging and production | Standard and auditable |

### Accounting sync design rules
1. **Idempotency keys** on every outbound record; store the QuickBooks ID and SyncToken/EditSequence.
2. **Never post silently.** Records go through *pending → previewed → approved → posted → confirmed*.
3. **Pull with Change Data Capture or webhooks** (QBO) and scheduled incremental queries (QBD) to limit API use and CorePlus credits.
4. **Map once, reuse.** Store tenant-level mappings (cost code ↔ Item/Class/Account, pay type ↔ Payroll Item).
5. **Explain every error** in plain language with a one-click fix where possible (e.g., "Customer name exceeds QuickBooks Desktop's 41-character limit, rename?").

---

## 5. Core data model (v1)

```
Company ─┬─ User (role) ─ Employee ─ Crew
         ├─ Contact (type: customer | sub | vendor | consultant) ─ ComplianceDoc (COI, license, W-9)
         ├─ CostCode / Phase templates (by trade)
         ├─ Job ─┬─ JobContact (role on job, external access)
         │       ├─ TimeEntry (employee, cost code, GPS in/out, equipment, status, approved_by)
         │       ├─ Document / Folder / Version
         │       ├─ PlanSet ─ Sheet ─ Revision ─ Markup
         │       ├─ Photo
         │       ├─ Permit ─ Inspection
         │       ├─ ScheduleTask (assignee: crew | contact, dependencies)
         │       ├─ DailyLog
         │       ├─ Estimate → Budget ─ ChangeOrder
         │       ├─ PurchaseOrder / SubContract ─ Bill ─ LienWaiver
         │       └─ Invoice ─ Payment
         └─ AccountingConnection ─ Mapping ─ SyncRecord (entity, external_id, status, log)
```

---

## 6. Team and budget (estimate)

| Role | Phase 0–1 | Phase 2–3 | Phase 4 |
|---|---|---|---|
| Product lead / founder | 1 | 1 | 1 |
| Product designer | 1 | 1 | 2 |
| Full-stack / backend engineers | 3 | 5 | 7 |
| Mobile engineers | 1 | 2 | 2 |
| Integrations engineer (accounting) | 1 | 1 | 2 |
| QA / test automation | 0.5 | 1 | 2 |
| DevOps / security | 0.5 | 1 | 1 |
| Customer success / onboarding (QB specialist) | 0.5 | 2 | 4 |
| Sales / marketing | 0.5 | 2 | 4 |
| **Total (FTE)** | **~9** | **~16** | **~25** |

Rough cost: **$1.2–1.8M for Phases 0–1**, **$2.5–3.5M for Phases 2–3**, and **$4–5M a year in Phase 4** (U.S. loaded salaries; much lower with a nearshore or offshore team). Third-party costs to budget for: a hosted QB Desktop provider, Intuit App Partner tier, SMS/push, maps/geocoding, OCR/AI inference, and a SOC 2 audit (about $30–60k).

---

## 7. Go-to-market plan

1. **Design partners → case studies.** Publish 3 detailed stories (hours saved on payroll, QB re-keying eliminated, a COI lapse caught).
2. **Bookkeepers and CPAs as a channel.** Get listed on the Intuit App Store, work with QuickBooks ProAdvisors, and offer a referral program. Bookkeepers often influence or make the buying decision.
3. **Sub-invite loop.** Every GC invites subs for free, and subs convert to paid workspaces. Track the K-factor.
4. **Trade-specific landing pages and templates** for SEO ("grading contractor time tracking QuickBooks Desktop").
5. **Switching offers:** free migration from Buildertrend, ClockShark and spreadsheets, plus a price-match credit for the remaining contract term.
6. **Trade associations and shows:** AGC chapters, NECA, PHCC, ACCA, NAHB local chapters, World of Concrete, CONEXPO.

---

## 8. KPIs by phase

| Metric | Phase 1 | Phase 2 | Phase 3 | Phase 4 |
|---|---|---|---|---|
| Paying companies | 10 (design partners) | 100 | 400 | 1,500 |
| Weekly active field users / total field users | ≥80% | ≥75% | ≥75% | ≥75% |
| Approved time synced without manual fix | ≥95% | ≥98% | ≥99% | ≥99.5% |
| Time to first synced timesheet | < 3 days | < 2 days | < 1 day | < 1 day |
| Logo churn (monthly) | — | < 3% | < 2% | < 1.5% |
| Signups from sub invites | — | 5% | 15% | 25% |
| NPS | 30+ | 40+ | 45+ | 50+ |

---

## 9. Key decisions for you

1. **Beachhead vertical.** Recommended: site work/grading plus specialty trades. Alternative: residential remodelers, which puts you up against JobTread directly.
2. **QuickBooks Desktop: build or buy.** Recommended: buy a hosted Web Connector provider for the MVP, then decide on building in-house after about 300 Desktop customers.
3. **Mobile stack.** Recommended: React Native (Expo). Go native only if offline plan rendering performance requires it.
4. **Payroll.** Recommended: export time to payroll systems rather than running payroll yourself, possibly for good.
5. **Pricing model.** Test the per-user hypothesis in §7 of the market research with design partners before public launch.

---

## 10. Immediate next steps (next 30 days)

- [ ] Confirm the beachhead vertical and write the interview script
- [ ] Recruit the first 10 interviewees, including 4+ on QuickBooks Desktop
- [ ] Create an Intuit developer account and QBO sandbox; request trials from 2 hosted QBD API providers
- [ ] Set up the repo structure (`apps/web`, `apps/mobile`, `services/api`, `packages/accounting`, `packages/ui`)
- [ ] Draft the data model and permission model as an architecture decision record
- [ ] Prototype the mobile clock-in and Sync Center screens and test them with 5 users
