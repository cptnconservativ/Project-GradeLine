# GradeLine — Internal Rollout Plan

*GradeLine will first be built for and used internally by our own group of companies. Selling it to other contractors ([market-research.md](./market-research.md)) comes later. This document changes the priorities in [roadmap.md](./roadmap.md) accordingly: anything here takes precedence over the roadmap until commercial launch.*

---

## 1. The companies

| | **Professional Excavating, Inc. (PEI)** | **Boom Construction Inc. (Boom)** |
|---|---|---|
| Type | Horizontal / site work | Vertical / building |
| Commercial work | Subdivisions, public infrastructure, commercial and multifamily sites | 1,000–100,000 sf commercial and industrial buildings |
| Residential work | Single-family house digs, utility installation (water/sewer/storm services) | Single-family homes from ~800 sf |
| Job profile | Many short residential jobs (days) plus long commercial/public jobs (months) | Fewer, longer jobs; heavy subcontractor use |
| Who does the work | Own crews, operators, equipment and trucks | Own superintendents and carpenters plus many subs |
| How they get paid | Lump sum, **unit price** (LF of pipe, CY of excavation, tons of stone), T&M; public pay applications | Lump sum, cost-plus, **AIA progress billing**, construction-loan draws (residential) |

**The two companies work together.** PEI is likely the site-work sub on many Boom jobs. The app should treat this as two companies working on **linked jobs**, each keeping its own costs and books, and record it once rather than entering everything twice.

---

## 2. Multi-company design (required from day one)

### 2.1 Structure

```
Organization (the ownership group: one login, one admin console)
 ├─ Company: Professional Excavating, Inc.
 │    ├─ own QuickBooks connection, chart of accounts, cost codes, pay rules, equipment
 │    └─ Jobs …
 ├─ Company: Boom Construction Inc.
 │    ├─ own QuickBooks connection, cost codes, pay rules
 │    └─ Jobs …
 └─ (future companies can be added without code changes)
```

- **One person, one login.** Each person has a single user account. An **employment record** ties them to each company they work for, with that company's pay rate, role and default cost codes.
- **Separate books.** Each company has its own QuickBooks connection (Desktop or Online, independently), its own cost-code list and its own payroll export. Time and costs never mix between companies' books.
- **Roles per company.** A person can be Admin at Boom and Field user at PEI. Owners and group admins see everything; everyone else sees only the companies and jobs they're assigned to.
- **Group-level reporting.** Owners can see hours, labor cost and job status across both companies on one dashboard, with filters for company, job type, PM and crew.
- **Branding per company.** Logos and letterhead on every PDF (daily logs, invoices, change orders, pay apps) follow the company that owns the job.
- **Clear company context in the app.** Mobile and web always show which company a job belongs to (color plus name), so no one clocks into the wrong company.

### 2.2 Employees who work for both companies

| Case | How GradeLine handles it |
|---|---|
| Employee of PEI works a PEI job | Normal: time goes to PEI payroll and the PEI job |
| Employee of PEI is loaned to a Boom job | Time stays on **PEI payroll** (the employer). The hours are also charged to the Boom job at a set **intercompany rate**. GradeLine produces an intercompany bill/invoice report (and, later, synced entries) |
| Person employed by both companies | Two employment records. When clocking in, the job determines which company pays. Overtime is calculated **per employer** (configurable, since joint-employer OT rules may require combining hours, so confirm with your CPA) |
| Equipment owned by PEI used on a Boom job | Equipment hours are charged to the Boom job at the internal equipment rate, and an intercompany charge is produced |

### 2.3 Linked jobs (PEI as the site sub to Boom)

- Boom creates a sub contract to PEI for the site-work scope. PEI accepts it and gets a linked PEI job automatically.
- **Shared between the two jobs:** site plans, schedule milestones, RFIs, change orders, daily-log photos (selected).
- **Private to each company:** costs, budgets, labor rates, margins.
- PEI's pay application or invoice becomes a Boom bill, with no re-entry.

---

## 3. Requirements by company

### 3.1 Shared by both (MVP)
- Mobile **clock in/out** with GPS, geofence reminders, **foreman crew clock-in**, cost-code and phase switching, offline mode, English/Spanish
- Timesheet approval and payroll export per company
- Job record with documents, **plans (latest revision always current)**, photos, permits, inspections, contacts
- Daily logs with weather, manpower (from time), notes and photos
- Job list and status dashboard by company and across the group

### 3.2 Professional Excavating (horizontal)
| Need | Notes | Priority |
|---|---|---|
| **Equipment tracking** | Equipment list (excavators, dozers, loaders, rollers, trucks); hours/meter readings tied to the operator's time entry; internal cost-per-hour rates; owned vs. rented | MVP |
| **Dispatch board** | Daily/weekly drag-and-drop board of crews, operators and equipment to jobs; push to phones the night before; handles many short house-dig jobs | MVP |
| **Quick residential jobs** | Create a house dig or utility install in seconds from a **template** (builder/customer, lot/address, scope: dig, backfill, water/sewer tap, footing, basement); repeat builders saved | MVP |
| **811 / locate tickets** | Ticket number, request date, **expiration**, utilities marked, photos; warns before work on expired tickets | MVP |
| **Production quantities** | Daily quantities installed by **bid item** (LF pipe by size, structures, CY cut/fill, tons stone/asphalt) from the foreman's phone | Phase 2 |
| **Unit-price contracts and pay apps** | Bid item schedule (item, unit, qty, unit price); quantity-to-date vs. contract; monthly pay estimate | Phase 2 |
| **Trucking / haul tickets** | Loads, material, source/destination, tons/CY, truck; photo of ticket | Phase 2 |
| **SWPPP / erosion control** | Scheduled inspections (weekly and after rain events), checklist form, photos, corrective actions | Phase 2 |
| **Certified payroll / prevailing wage** | Public infrastructure jobs: wage classifications, fringe, WH-347 and state forms | Phase 2 (moved up from Phase 4) |
| **Testing and inspections** | Compaction/density tests, pipe pressure/mandrel tests, municipal inspections | Phase 2 |
| **As-builts** | Redline plan markup and GPS/photo as-built points | Phase 3 |

### 3.3 Boom Construction (vertical)
| Need | Notes | Priority |
|---|---|---|
| **Schedule** | Simple schedules for SF homes; dependencies and three-week look-ahead for commercial | MVP basic → Phase 2 Gantt |
| **Subcontractor management** | Sub directory by trade; sub contracts; **COI/license tracking with expiry alerts**; lien waivers; sub portal | Phase 2 |
| **Budgets, change orders, POs, bills** | Job costing against budget; owner and sub change orders | Phase 2 |
| **Billing** | AIA G702/G703 for commercial; **draw schedules** for residential construction loans | Phase 2 |
| **Selections and client portal** | Residential: finishes and allowances, client approvals, progress photos | Phase 3 |
| **RFIs and submittals** | Commercial projects | Phase 3 |
| **Building inspections** | Footing, foundation, framing, MEP rough, insulation, final, CO, all linked to the permit | MVP (via Permits) |
| **Punch lists and warranty** | Closeout and warranty claims | Phase 3 |

---

## 4. Revised internal roadmap

This replaces Phases 0–2 of [roadmap.md](./roadmap.md) for now. The commercial phases (public launch, pricing, sub-invite growth, marketplace) wait until the tool has proven itself internally.

### Phase 0: Setup and data gathering (weeks 0–4)
- [ ] Answer the open questions in §7
- [ ] Collect for **each company**: employee list (name, phone, role, pay type, rate, crew), cost-code / phase list, QuickBooks type and version, payroll provider, active job list, equipment list (PEI), sub list (Boom)
- [ ] Collect samples: current timesheets, a daily report, a pay application, a permit, an 811 ticket, a SWPPP inspection form
- [ ] Pick **pilot users**: 1 PEI commercial crew, 1 PEI residential/utility crew, 1 Boom superintendent, 1 office/payroll person per company
- [ ] Decide the tech stack and hosting (see roadmap §4) and set up dev/staging/production

### Phase 1: Internal MVP (months 1–4), "Know where everyone is and what every job is doing"
1. Multi-company organization, users, employment records, roles (§2)
2. Jobs with company ownership, templates (PEI house dig, PEI utility install, PEI commercial site, Boom SF home, Boom commercial)
3. **Time tracking** (mobile, crew clock-in, cost codes, GPS/geofence, offline, approval)
4. **Equipment hours** on time entries (PEI)
5. **Dispatch board** (PEI first; Boom can use it for its own crews)
6. Documents, plan sets, photos, **permits and inspections**, **811 tickets**
7. Daily logs
8. **Payroll and QuickBooks time export** per company (sync if QB type allows; CSV/IIF fallback on day one so payroll is never blocked)
9. Group dashboard: who's clocked in where, hours by job, active jobs by company

**Rollout:** run the pilot crews for 2 weeks alongside the current timekeeping method, compare payroll totals, then switch all of PEI, then all of Boom.

### Phase 2: Job costing and money (months 4–8)
- Budgets and job costing (labor + equipment + materials + subs) per company
- PEI: production quantities, unit-price bid items and pay estimates, haul tickets, SWPPP, certified payroll, testing records
- Boom: sub contracts, COI/lien waivers, change orders, POs, bills, AIA billing and residential draw schedules, Gantt scheduling
- **Linked PEI ↔ Boom jobs** and the intercompany labor/equipment report
- Two-way QuickBooks sync for invoices, bills and payments

### Phase 3: Collaboration (months 8–12)
- Plan markup and as-builts, RFIs and submittals, punch lists, client portal and selections, sub portal
- Outside integrations as needed (payroll provider, Google/Microsoft 365, storage)

### Phase 4: Commercial readiness (month 12+)
- Harden the multi-company design into commercial multi-tenancy (already designed in, so little rework), SOC 2, billing and signup
- Resume the go-to-market plan in [roadmap.md](./roadmap.md) §7, with PEI and Boom as the first case studies

---

## 5. Data model changes

These replace the top of the data model in [roadmap.md](./roadmap.md) §5:

```
Organization ─┬─ User (one per person; login, phone, language)
              ├─ Company ─┬─ Employment (user ↔ company: role, pay type, rate, crew, OT rules)
              │           ├─ AccountingConnection (QBO | QBD | CSV) ─ Mapping ─ SyncRecord
              │           ├─ CostCode / BidItem templates
              │           ├─ Equipment (type, owned/rented, rate/hr, meter)
              │           ├─ Contact (customer | sub | vendor | builder | municipality)
              │           └─ Job ─┬─ TimeEntry (employment_id, job_id, cost_code, equipment_id?, GPS, status)
              │                   ├─ DispatchAssignment (date, crew/user, equipment)
              │                   ├─ LocateTicket (811 #, expires_at, utilities)
              │                   ├─ Permit ─ Inspection
              │                   ├─ ProductionQty (bid_item, qty, date)        [Phase 2]
              │                   ├─ HaulTicket                                   [Phase 2]
              │                   ├─ SwpppInspection                              [Phase 2]
              │                   └─ … (documents, plans, photos, daily logs, schedule, financials)
              └─ JobLink (job_a ↔ job_b, relationship: sub_contract, shared items)  [Phase 2]
```

Rules:
- Every row carries `organization_id`; company-scoped rows also carry `company_id`. Row-level security enforces both.
- A time entry's **paying company** is the employment's company. Its **charged job** can belong to another company in the same organization, which produces an intercompany charge.

---

## 6. Team for the internal build

Leaner than the commercial plan, since there's no sales, marketing or public launch:

| Role | FTE |
|---|---|
| Product owner (internal; someone who knows both companies' operations) | 0.5–1 |
| Full-stack engineers | 2–3 |
| Mobile engineer | 1 |
| Designer (part-time or contract) | 0.5 |
| QA / support (could be an internal admin who also trains crews) | 0.5 |

Estimated **$400k–700k** for Phases 0–2 with a U.S. team, less with a contract development partner. **Field champions** at each company (one foreman at PEI, one superintendent at Boom) matter more to adoption than headcount.

---

## 7. Open questions

1. **QuickBooks:** Desktop or Online for each company? Which edition and year (e.g., Enterprise 2024)? One company file per company?
2. **Payroll:** run in QuickBooks Payroll, or an outside provider (Paychex, ADP, Gusto, other)?
3. **Headcount:** roughly how many field and office employees at each company? How many people work for both?
4. **Shared employees and equipment:** do PEI employees or equipment regularly work Boom jobs? How is that billed today?
5. **Public work:** does PEI do prevailing-wage or certified-payroll jobs now? Any union crews?
6. **Current tools:** what is used today for time, scheduling and documents (paper, spreadsheets, Buildertrend, ClockShark, other)? Is there data worth migrating?
7. **Devices:** company-issued phones or tablets, or personal phones? iPhone and Android mix?
8. **Language:** do crews need Spanish (or other languages) from day one?
9. **States:** which states do the companies work in (affects overtime, meal-break and prevailing-wage rules)?
10. **Cost codes:** does each company have a cost-code list today, and should the two share a common structure for group reporting?
