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

### Current setup (confirmed)

| | Both companies |
|---|---|
| Employees | ~20 each, ~40 total; some work jobs for the other company |
| Accounting | **QuickBooks Desktop** today (one file per company), **moving to QuickBooks Online within ~18 months** |
| Payroll | **QuickBooks Payroll** |
| Project tracking and timekeeping | **Buildertrend** (all employees) |
| Billing between the companies | At the **standard price lists**, same as any client |
| Devices | Personal phones, company-paid (BYOD); iPhone and Android |
| Language | English only for now |
| Location | **South Dakota** |
| Prevailing wage | Minimal; most public infrastructure work is private development that is dedicated to the municipality |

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
| Employee of PEI works a Boom job | Time stays on **PEI payroll** (the employer). PEI bills Boom at **PEI's standard price list**, as for any client. In GradeLine, Boom is a **customer of PEI**, and the work is a PEI job (usually T&M) linked to the Boom job |
| Person employed by both companies | Two employment records. When clocking in, the job determines which company pays. Overtime is calculated **per employer**. *Decided Dec 2026: each employee works for only one company, so hours are never combined.* (A combine option exists in the code if that ever changes.) |
| Equipment owned by PEI used on a Boom job | Equipment hours go on the PEI job and are billed at PEI's equipment rates on its price list |

**Price lists (Phase 1 for T&M, used in Phase 2 billing):** each company keeps its own rate sheet, with labor classes (operator, laborer, foreman, carpenter, truck driver…) and equipment rates (hour/day, with or without operator). Approved time and equipment hours on a T&M job are priced from the sheet automatically, giving a ready-to-review T&M invoice for Boom or any outside client. Because work between the companies is billed like any other client, there are **no special intercompany accounting entries**.

### 2.3 Linked jobs (PEI as the site sub to Boom)

- Boom creates a sub contract to PEI for the site-work scope. PEI accepts it and gets a linked PEI job automatically.
- **Shared between the two jobs:** site plans, schedule milestones, RFIs, change orders, daily-log photos (selected).
- **Private to each company:** costs, budgets, labor rates, margins.
- PEI's pay application or invoice becomes a Boom bill, with no re-entry.

---

## 2A. Accounting and payroll strategy (QuickBooks Desktop → Online)

Both companies use QuickBooks Desktop and QuickBooks Payroll today and plan to move to QuickBooks Online within ~18 months. **Build GradeLine for QuickBooks Online and connect to Desktop only as needed to cover the transition.**

| Period | QuickBooks | What GradeLine does |
|---|---|---|
| **Phase 1 (months 1–4)** | Desktop | **Time → QuickBooks Desktop Payroll** only. Approved hours per employee, per job (Customer:Job), per payroll item and service item go to Desktop as **timesheet data** (TimeTracking) through the Web Connector, with an **IIF export as a backup**. Lists (employees, customers/jobs, service items) are imported one way from Desktop. **No invoice or bill sync to Desktop.** Office staff keep billing in Desktop as they do today |
| **Phases 2–3 (months 4–12)** | Desktop → **Online** | Build the full two-way **QuickBooks Online** sync (customers/jobs, items, time → TimeActivity for QuickBooks Online Payroll, invoices, bills, payments). **Recommendation: schedule each company's move to QuickBooks Online for when GradeLine invoicing goes live**, so it is never built for Desktop |
| **After the move** | Online | Desktop connection retired. GradeLine is the source for jobs, time, T&M and progress billing; QuickBooks Online handles the general ledger, payroll, AP/AR and banking |

**Why:** two-way Desktop sync for invoices, bills and payments is the hardest and most error-prone integration (the main complaint about Buildertrend) and would be thrown away within 18 months. Sending time to Desktop Payroll is small, well-defined, and covers what the companies actually need today.

**Migration checklist (QuickBooks Desktop → Online, per company):**
- [ ] Clean up lists before migrating (inactive customers/jobs, duplicate items, payroll items)
- [ ] Decide how jobs map in Online (sub-customers vs. Projects; Projects need a paid Intuit partner tier for API access)
- [ ] Payroll: move QuickBooks Desktop Payroll to QuickBooks Online Payroll at a **quarter or year start** to keep tax filings clean
- [ ] Reconnect GradeLine to Online, re-map cost codes ↔ items/classes, run one parallel payroll
- [ ] Keep the Desktop file read-only for history

---

## 2B. Replacing Buildertrend

Both companies run project tracking and all timekeeping in Buildertrend. GradeLine has to replace it without losing a payroll or any job history.

- **Cutover date:** line it up with the **Buildertrend renewal date**. Find it, along with the notice period, in Phase 0.
- **Data to export from Buildertrend:** jobs, contacts (clients, subs, vendors), documents, photos, schedules, daily logs, time-entry history, cost codes. Use Buildertrend's report exports (Excel/CSV) and bulk document downloads.
- **What to migrate:** active jobs in full; closed jobs from the last 2–3 years as read-only archives (documents plus summary); time history for the current year (to support overtime, PTO and year-to-date reports).
- **Parallel run:** pilot crews clock in on both for 2 payroll periods, and payroll totals must match before Buildertrend is turned off for that company.
- **Savings:** Buildertrend for two companies likely costs **$10k–25k+ a year** (custom-quoted; check your contract). That offsets part of the build cost, and the GradeLine pilot should be justified against it.

---

## 3. Requirements by company

### 3.1 Shared by both (MVP)
- Mobile **clock in/out** with GPS, geofence reminders, **foreman crew clock-in**, cost-code and phase switching, offline mode (rural South Dakota sites often have poor signal), English (built so other languages can be added later)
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
| **Certified payroll / prevailing wage** | Rarely needed (most public infrastructure is private development). Stopgap: a payroll report by job and classification exported to Excel | Phase 4 (stopgap report in Phase 2) |
| **Testing and inspections** | Compaction/density tests, pipe pressure/mandrel tests, televising, municipal inspections and **acceptance** (needed when infrastructure is dedicated to the city) | Phase 2 |
| **T&M tickets** | Foreman builds a daily T&M ticket from crew time and equipment hours, priced from the price list, and the customer signs on the phone (used heavily for Boom and builder work) | Phase 1 (ticket + signature), Phase 2 (invoice) |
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

### 3.4 South Dakota, devices and payroll rules
- **Overtime:** South Dakota has no state overtime law beyond the federal FLSA, so overtime is **over 40 hours in a workweek**, with no daily overtime and no required meal breaks for adults. Rules are configured per company so other states can be added. Workweek is **Sunday to Saturday** for both companies.
- **Company-paid personal phones:** no device management needed. GradeLine must:
  - track location **only while clocked in** (GPS stamp at clock in/out plus geofence while on the clock), never off the clock;
  - show employees what is collected, with a written **location policy** acknowledged in the app at first login;
  - support iPhone and Android, with a small install size and battery-friendly geofencing;
  - let an admin remotely sign out a departed employee's device.
- **811:** South Dakota One Call ticket rules (ticket life, renewal and remark timing) set as company defaults on the locate-ticket form.
- **Seasonality:** winter shutdown or reduced crews, frost-depth work and winter conditions; the dispatch board and reports should handle seasonal layoffs and rehires (inactive employments, not deleted users).

---

## 4. Revised internal roadmap

This replaces Phases 0–2 of [roadmap.md](./roadmap.md) for now. The commercial phases (public launch, pricing, sub-invite growth, marketplace) wait until the tool has proven itself internally.

### Phase 0: Setup and data gathering (weeks 0–4)
- [ ] Find the **Buildertrend renewal date** and notice period, set the cutover date, and export Buildertrend data (§2B)
- [ ] Write the **location and phone policy** (§3.4) and get employee acknowledgment
- [x] Overtime treatment: each employee works for one company; overtime per company, Sunday–Saturday workweek, week closed Monday (Dec 2026)
- [ ] Install the QuickBooks Web Connector on the machine hosting each company's Desktop file; test sending timesheet data into a **copy** of each company file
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
8. **Time → QuickBooks Desktop Payroll** per company through the Web Connector, with IIF export as a backup so payroll is never blocked (§2A)
9. **Price lists and T&M tickets** (crew time and equipment priced from the rate sheet, signed by the customer on the phone)
10. **Buildertrend import** of active jobs, contacts, documents and current-year time (§2B)
11. Group dashboard: who's clocked in where, hours by job, active jobs by company

**Rollout:** run the pilot crews on both GradeLine and Buildertrend for **2 payroll periods**, compare payroll totals, then switch all of PEI, then all of Boom, before the Buildertrend renewal. With ~40 users, a full company can switch over in one week with an on-site training session per crew.

**Timing:** South Dakota construction is seasonal. **Aim to go live in the late-winter slow season** (Feb–Mar), so crews learn the app before the spring rush and the first busy weeks aren't spent on training.

### Phase 2: Job costing and money (months 4–8)
- Budgets and job costing (labor + equipment + materials + subs) per company
- PEI: production quantities, unit-price bid items and pay estimates, haul tickets, SWPPP, testing and acceptance records
- Boom: sub contracts, COI/lien waivers, change orders, POs, bills, AIA billing and residential draw schedules, Gantt scheduling
- **Linked PEI ↔ Boom jobs**: PEI's T&M and progress invoices to Boom arrive as Boom bills, coded to the Boom job, with no re-entry
- **QuickBooks Online** two-way sync (invoices, bills, payments, time → QuickBooks Online Payroll); each company moves to QuickBooks Online when this goes live (§2A)
- Finish migrating Buildertrend archives (§2B)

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
              │           ├─ AccountingConnection (QBD → QBO | CSV/IIF) ─ Mapping ─ SyncRecord
              │           ├─ PriceList ─ Rate (labor class | equipment, unit, price)
              │           ├─ CostCode / BidItem templates
              │           ├─ Equipment (type, owned/rented, rate/hr, meter)
              │           ├─ Contact (customer | sub | vendor | builder | municipality)
              │           └─ Job ─┬─ TimeEntry (employment_id, job_id, cost_code, equipment_id?, GPS, status)
              │                   ├─ TmTicket (date, time + equipment lines, priced, customer signature)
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
- A time entry's **paying company** is the employment's company, and its job always belongs to that same company. When PEI crews work for Boom, the time goes on a **PEI job whose customer is Boom** (linked to the Boom job) and is billed from PEI's price list, so time never crosses between the two companies' books.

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

## 7. Answered questions and remaining open items

**Answered (Dec 2026):** both companies use QuickBooks Desktop and move to QuickBooks Online within ~18 months; QuickBooks Payroll; ~20 employees each (~40 total); work for the other company is billed at standard price lists; minimal prevailing wage; Buildertrend for project tracking and timekeeping today; company-paid personal phones; English only; South Dakota.

**Still open:**
1. **Buildertrend renewal date** and notice period (sets the cutover deadline)
2. **QuickBooks Desktop edition and year** for each company (Pro, Premier or Enterprise; 2024 or later?) and where the company files are hosted (local server, hosted/cloud, Right Networks, etc.). The Web Connector must run where the file lives
3. Target **quarter for the move to QuickBooks Online**, and whether the CPA/bookkeeper is already planning it
4. **Cost codes:** export the current Buildertrend cost codes and QuickBooks service/payroll items for each company; decide whether to share a common structure for group reporting
5. **Price lists:** current labor and equipment rate sheets for each company
6. **Equipment list** for PEI (and Boom, if any): unit numbers, types, meters, owned/rented
7. **Field champions:** one PEI foreman and one Boom superintendent to pilot and train others
8. **Who builds it:** an internal hire, a contract development firm, or a mix (affects §6 cost)
