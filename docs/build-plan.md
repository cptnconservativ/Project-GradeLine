# GradeLine build plan: one bite at a time

How development works from here, and the order of the bites. This turns
Phase 1 of [internal-rollout.md](./internal-rollout.md) into small pieces, each
finished and usable before the next one starts.

## How each bite works

1. **Pick the next bite** from the list below. The owner can reorder it any time.
2. **Agree what "done" means** (the "Done when" column). If a choice has real
   tradeoffs (cost, how crews work, payroll), Claude asks before building.
3. **Build it in small steps.** The rules go in the database (who may see and change
   what) with tests, business math in `packages/core` with tests, then the
   web and phone screens. The app stays runnable after every commit.
4. **Check it like a user would.** Claude signs in as the fake demo people
   (office, foreman, crew) and clicks through on the web and in the phone app, including
   what someone *shouldn't* be able to do.
5. **Commit and push** to the working branch. GitHub runs the checks (CI) on
   every push; a red check gets fixed before anything else.
6. **Explain it in plain words**: what changed and how to try it. Update the
   [office manual](./user-manual/README.md) and the [setup guide](./setup-guide.md)
   when office staff or the owner would notice the change.
7. **Owner tries it** and says "good", "change this", or "next".

**Rules that never bend:** no real employee, customer or payroll data in the repo
(demo data is made up); GPS only while clocked in; payroll math only in
`packages/core` with tests; the secret key never in the apps.

**Owner jobs** (only you can do these) are marked 👤. They often take
weeks of waiting (Apple's D-U-N-S number, for example), so start them early.

## Target dates

- **January 2027:** pilot-ready (Track A done, GradeLine online).
- **February to March 2027:** pilot crews on both Buildertrend and GradeLine for 2 payroll
  periods, then switch PEI, then Boom, in the slow season.
- **Before the Buildertrend renewal:** cutover finished.

## Track A: ready for the pilot

| # | Bite | Done when | Status |
|---|---|---|---|
| A1 | **Location policy, agreed in the app** (§3.4) | On first sign-in the phone shows what GradeLine records and when; the person taps *I understand* before they can clock in; the office sees who has agreed and when on the People page | **Done** (wording is a draft for the owner to review) |
| A2 | **Daily logs** | Anyone writes a log per job per day on the phone; foremen and up pick who was on the crew (people on the clock there start ticked); weather from the National Weather Service at the job site; notes and a photo required; delays, visitors, deliveries and safety incidents optional; the office reads them on the job page | **Done** (needs signal to send; live weather untested until a real phone) |
| A3 | **Machine hours** (PEI) | The operator enters the hour meter at clock-out on a machine; the office sees hours per machine and a list of readings that don't make sense | Next |
| A4 | **811 locate tickets** (PEI) | Tickets on a job with number, dates, utilities and photos; the phone warns before clocking in on a job whose ticket has expired or is about to | |
| A5 | **Go-live setup** 👤 + Claude | Production Supabase and Vercel accounts in the company's name, the login function deployed, the phone app on TestFlight and Google Play internal testing, a practice (staging) copy | |
| A6 | 👤 **Pilot prep** | Real employee and job lists imported, pilot crews picked, the location policy reviewed by the owner (and an attorney if wanted), QuickBooks payroll file checked against a **copy** of each company file | |

## Track B: rest of Phase 1, during and after the pilot

| # | Bite | Done when |
|---|---|---|
| B1 | **Quick house-dig jobs** | Add a house dig or utility install in seconds from a template (builder, lot, scope); repeat builders remembered |
| B2 | **Dispatch board** (PEI first) | The office drags crews, operators and machines onto jobs by day; each person's phone shows tomorrow's assignment |
| B3 | **Price lists and T&M tickets** | Each company's labor and equipment rates; the foreman builds the day's T&M ticket from crew time and machine hours, priced from the list, and the customer signs on the phone |
| B4 | **Permits and inspections** | Permits on a job, with inspections (footing, framing, final…) and their results; overdue inspections flagged |
| B5 | **QuickBooks Web Connector** | Approved time goes to QuickBooks Desktop without the file import step (the `.iif` file stays as a backup) |
| B6 | **Buildertrend archive** | Remaining Buildertrend jobs, contacts and documents brought over before the account closes |
| B7 | **Sign out a lost or departed phone** | An admin can end a person's sign-in on all devices at once |

Phase 2 (job costing, QuickBooks Online, Boom's subs, change orders and billing) starts after cutover.
