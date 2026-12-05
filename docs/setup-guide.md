# GradeLine — Setup Guide (Start Here)

This guide gets GradeLine running on your own computer, step by step. You don't need prior development experience. Each step says what to type and what you should see.

> **Words you'll see**
> - **Terminal**: the text window where you type commands. On Windows use **PowerShell** (or the terminal inside VS Code); on a Mac use **Terminal**.
> - **Repository (repo)**: this project's folder of code, stored on GitHub.
> - **Local database**: a private copy of the database that runs only on your computer, filled with fake demo data.

---

## 1. Install the tools (one time, ~30 minutes)

Install these in order. Accept the default options unless noted.

| Tool | What it's for | Where to get it |
|---|---|---|
| **Git** | Downloads and saves versions of the code | git-scm.com/downloads |
| **Node.js 22 (LTS)** | Runs the code | nodejs.org (choose the **22.x LTS** version) |
| **Docker Desktop** | Runs the local database | docker.com/products/docker-desktop. **Start it after installing** and leave it running |
| **VS Code** | Code editor | code.visualstudio.com |
| **Claude Code** | Your AI pair programmer | In VS Code: Extensions → search "Claude Code", or see claude.com/claude-code |
| **Expo Go** (on your phone) | Runs the phone app during development | App Store / Google Play |

Then open a terminal and turn on **pnpm** (the package manager this project uses):

```bash
corepack enable
pnpm --version
```

You should see a version number like `10.28.0`. If `corepack` isn't found, run `npm install -g pnpm` instead.

---

## 2. Get the code (one time)

```bash
git clone https://github.com/cptnconservativ/Project-GradeLine.git
cd Project-GradeLine
```

Then open the folder in VS Code: **File → Open Folder… → Project-GradeLine**. VS Code may suggest extensions; click **Install All**.

---

## 3. Install the project's packages

In the terminal, inside the `Project-GradeLine` folder:

```bash
pnpm install
```

This downloads everything the apps need (a few minutes the first time). Run it again any time someone adds a package.

---

## 4. Start the local database

Make sure **Docker Desktop is running**, then:

```bash
pnpm db:start
```

The first time, this downloads the database software (several minutes). When it finishes it prints a list of addresses and keys. You need two of them:

- **API URL**: `http://127.0.0.1:54321`
- **Publishable key**: a long value starting with `sb_publishable_`

You can show these again any time with `pnpm exec supabase status`.

It also gives you **Supabase Studio** at http://127.0.0.1:54323. That's a point-and-click view of the database, handy for looking at the demo data.

---

## 5. Connect the apps to the database

Each app reads its settings from a file called `.env.local`. These files are **never** saved to GitHub.

**Web app (office):**
1. Copy `apps/web/.env.example` to a new file `apps/web/.env.local`.
2. Replace `paste-the-publishable-key-here` with your publishable key.

**Phone app:**
1. Copy `apps/mobile/.env.example` to `apps/mobile/.env.local`.
2. Paste the same publishable key.
3. Change `127.0.0.1` to your **computer's local network address**, because on your phone `127.0.0.1` means the phone itself:
   - Windows: run `ipconfig` and look for **IPv4 Address** (e.g. `192.168.1.25`)
   - Mac: System Settings → Wi-Fi → Details → **IP address**

   The line becomes something like `EXPO_PUBLIC_SUPABASE_URL=http://192.168.1.25:54321`.

---

## 6. Run the office web app

```bash
pnpm dev:web
```

Open http://localhost:3000 and sign in with a demo account. **Every demo password is `gradeline-demo`.**

| Email | Who they are | What they should see |
|---|---|---|
| `owner@example.com` | Owner / group admin | Both companies |
| `pei.office@example.com` | PEI office | PEI only; can approve PEI time |
| `pei.foreman@example.com` | PEI foreman | PEI only; can clock in a crew |
| `pei.operator@example.com` | PEI operator | PEI only; own time only |
| `boom.admin@example.com` | Boom admin | Boom only |
| `boom.super@example.com` | Boom superintendent | Boom only |
| `boom.carpenter@example.com` | Boom carpenter | Boom only; own time only |
| `both@example.com` | Laborer at **both** companies | Jobs from both |
| `pei.laborer@example.com`, `pei.pipelayer@example.com` | PEI crew members (on the foreman's crew) | PEI only; own time only |

Stop the app with **Ctrl+C** in the terminal.

### Try the Buildertrend import and job files

- **Imports** (office staff and admins only): pick the company, pick *Time clock* or *Schedule (list view)*, and upload the file you exported from Buildertrend (Excel `.xlsx` or `.csv`; save old `.xls` files as `.xlsx` first). GradeLine finds the columns by their headings. If it can't, it asks you which column is which, and you can tick *Let me check which column is which* to choose them yourself.
  - The review page shows any rows it couldn't read (with the row number), names it couldn't match (match them once and GradeLine remembers), Buildertrend hours vs GradeLine hours per person for the same days, hours by job, and hours by job and cost code.
  - Importing the same rows twice is safe: rows already brought in are skipped. **Undo this import** removes everything that file brought in.
  - Imported Buildertrend time is kept separate from GradeLine time. It is never sent to payroll.
  - **Real exports contain real employee data.** Keep them in the git-ignored `data/` folder or outside the project, never in the repo.
- **Jobs**: click a job to see its plans and documents, schedule and labor hours. Foremen, supervisors and office staff can upload files (up to 100 MB each); everyone at that company can open the files; only office staff can delete them. Files are stored privately in Supabase Storage and open through a link that expires after two minutes.

### Try job scheduling (Gantt, calendar, critical path, crash, PERT)

On a job page, click **Open schedule**. The demo jobs with full schedules are **P-2601** (PEI) and **B-2601** (Boom). Sign in as `boom.admin@example.com` to see everything.

- **Activities** tab: add the work in order. *Days* is work days (0 = a milestone such as an inspection). *Waits for* lists the row numbers the activity waits on: `3` means "starts after 3 finishes", `3SS+2` means "starts 2 work days after 3 starts", `3FF` means "finishes when 3 finishes". *Not before* holds an activity back to a date (a permit, a delivery). GradeLine refuses links that would make a loop.
- **Gantt**: red bars are the **critical path** (any slip moves the finish date), blue bars have **float** (the dashed tail shows how far they can slip), gray is done. Weekends, holidays (amber) and rain days (blue stripes) are skipped. The red line is today; the purple line is the required finish.
- **Calendar**: the month view. Foremen and office can log a **rain or lost day** here; work moves to the next work day.
- **PERT**: give activities a best-case and worst-case length and GradeLine shows the expected finish and the chance of making the required date.
- **Crash** (office only): enter the shortest each activity can be done in and what each day saved costs (overtime, extra crew). Pick a target date and GradeLine finds the **cheapest** way to get there. Nothing changes until you click **Apply**. The demo crash costs are made up.
- **Baseline** (office, under *Schedule settings and baseline*): saves today's plan. The Gantt then shows it as a gray line under each bar, and Activities shows how many days each one has slipped.
- **Work week**: each company defaults to Monday–Friday. A job can switch to Monday–Saturday or 7 days in *Schedule settings*. Company holidays are managed at the bottom of the **Schedule** menu page.
- **Schedule** menu: the **3-week look-ahead** for every job you can see, by crew or by job, with a Print button for the trailer wall.

> **For office staff:** the step-by-step [Office Manual](./user-manual/README.md) covers timesheets, payroll and QuickBooks with screenshots and a weekly checklist.

### Try the payroll export (QuickBooks Desktop)

Sign in as `pei.office@example.com` and click **Payroll**. It opens on last week; the demo week to try is **the week of 11/22/26** (use *Week before*). Sam has 50 hours (40 regular + 10 overtime) and Taylor has 36, all approved.

- **Who's ready**: a person is sent to payroll only when their **whole week is approved**. Anyone with time still waiting is listed so you can finish approving first.
- **Missing QuickBooks names**: payroll needs each person's and each job's name *exactly* as QuickBooks spells it. If one is missing, the page lists it with a box to fill in (and suggestions from the QuickBooks lists import) and the Export button stays off until it's fixed.
- **Export**: makes a QuickBooks timesheet file (`.iif`) and a spreadsheet copy (`.csv`). Overtime goes on separate lines using the company's payroll items (*Hourly Rate* and *Overtime Rate* unless set otherwise). Exported time is **locked**: nobody can edit it until the export is undone.
- **Undo** (past exports list): unlocks the time if you need to fix something and export again. Undo it in QuickBooks too if you already imported the file.
- Only office staff and admins see this page. Foremen and field users can't.
- **The `.iif` file is a draft.** Before trusting it, import it into a **copy** of the company file (QuickBooks: *File → Utilities → Import → IIF Files*) and check the timesheets. Never test on the real company file.

### Try the QuickBooks lists import

**Imports → QuickBooks lists** reads employees, customers, jobs and service items from QuickBooks Desktop (*File → Utilities → Export → Lists to IIF Files*, or an Excel export of the lists). Try it with the fake file `docs/samples/quickbooks-lists-DEMO-PEI.iif` and the company *Professional Excavating, Inc.*

1. Click **Preview** to see what would be added and what already matches. Nothing is saved yet.
2. Click **Import** to save. Importing the same file again just says everything is "already in"; it never renames or deletes anything.
3. **Employees** go on a QuickBooks **roster** for that company. They do **not** get GradeLine logins (an admin adds those on the People page). Each roster name is matched to a GradeLine person by name where possible; use the drop-down to link the rest. Linking sets the exact name used on payroll exports.
4. **Customers and jobs** are added to GradeLine (a QuickBooks job like `Smith Farms:Shop Pad` becomes job *Shop Pad* for customer *Smith Farms*). New jobs have **no map location yet**: open the job, click **Edit job** and set it before crews clock in there.
5. Social Security numbers, addresses and pay rates in the file are **never read**.
6. The Excel column headings are a best guess until we see a real export; the IIF list export is the safer choice.

### Try adding jobs, people and missing shifts

- **Jobs → + New job** (office and admins): job number, customer, status, QuickBooks Customer:Job, address, and the **map location** crews' clock-ins are checked against. Paste coordinates or a Google Maps link, or use **Use this device's location** on site. **Edit job** on a job page changes it later.
- **People** (sign in as `boom.admin@example.com`): **+ Add a person** makes a login and shows a **temporary password**. Sign in with it in a private window: GradeLine asks for a new password first. **Edit** changes role, crew and labor class; unticking **Works here** stops them signing in. **Reset password** gives a new temporary one. Office staff (`pei.office@example.com`) can look but not change anything. The owner (`owner@example.com`) is the admin for PEI in the demo.
- **Timesheets → + Add a missing shift** (office): for someone who never clocked in. **Edit** on a shift now also changes its job, task and machine. Two shifts for the same person can't overlap.

**The People page needs the login server function running.** `pnpm db:start` normally starts it. If adding a person says it *could not reach the login service*, run this in a second terminal and leave it open:

```bash
pnpm exec supabase functions serve
```

---

## 7. Run the phone app

1. Your phone and computer must be on the **same Wi-Fi**.
2. In a second terminal:
   ```bash
   pnpm dev:mobile
   ```
3. A QR code appears. **iPhone:** scan it with the Camera app. **Android:** scan it from inside Expo Go.
4. Sign in with a demo account (e.g. `both@example.com` / `gradeline-demo`), tap a job and clock in.
5. Refresh the web dashboard: the person shows up under **On the clock now**.
6. **Crew clock-in:** sign in as `pei.foreman@example.com` and tap **Crew: clock people in or out**. Tick people (or **Pick all of Utility Crew 1**), tap **Clock in / switch**, pick the job and task. Tick people who are on the clock and tap **Clock out** to clock them out with one break and note. Anyone already on the clock is moved to the new job with no gap. If someone can't be clocked in (for example they're on the clock at the other company), the others still go through and the phone says who and why. On the web **Timesheets** page those entries say "Clocked in by Luis Foreman".

7. **No signal:** clocking in and out still works. The punch is saved on the phone with its time and GPS, the home screen says *Waiting to send*, and it is sent by itself when signal comes back (or tap **Send now**). The office sees those punches flagged "time from the phone's clock". If the database refuses a punch (for example the office already clocked you out), the phone shows what happened. Crew clock-in still needs signal. To try it: in the browser version press F12 → Network → *Offline* (don't reload the page), clock in, then go back online.
8. **Schedule**: the home screen's **Schedule** button shows the next 3 weeks of work for your crew (or tap *All jobs*), with red for critical-path items and "Day 2 of 5". It works with no signal from the last copy saved.
9. **Reminders** (home screen → Reminders): a "Did you clock in?" notification on work days at a time you pick (skipped if you're already on the clock), and a "Still on the clock?" after 12 hours. Neither uses GPS. Open the app at least once a week or the clock-in reminders run out.
   - **Job site alert** (off unless you turn it on): "You left the job site" if the phone leaves the job's area **while you're clocked in**. It switches on at clock-in and off at clock-out, so location is never watched off the clock, and nothing from it is saved. It needs location set to **Allow all the time** and the **installed** GradeLine app (TestFlight / Play testing build); it can't run in Expo Go or a browser.

**If the phone can't connect:** on Windows, allow Node.js and Docker through the firewall when asked (Private networks). Double-check the IP address in `apps/mobile/.env.local`, then stop (Ctrl+C) and restart `pnpm dev:mobile`.

**If Expo Go says the project needs a different SDK version:** update Expo Go from the app store. This project uses Expo SDK 58.

---

## 8. Everyday commands

Run these from the `Project-GradeLine` folder.

| Command | What it does |
|---|---|
| `pnpm dev:web` | Run the office web app at http://localhost:3000 |
| `pnpm dev:mobile` | Run the phone app (scan the QR code with your phone) |
| `pnpm db:start` / `pnpm db:stop` | Start / stop the local database |
| `pnpm db:reset` | Wipe the local database and rebuild it with fresh demo data |
| `pnpm db:test` | Run the database security tests (who can see and change what) |
| `pnpm check` | Run all type checks, lint and tests. **Run this before every commit** |

---

## 9. Working with Claude Code

1. Open the project folder in VS Code and start Claude Code.
2. Claude reads `CLAUDE.md` automatically. It contains the project rules: security on every table, tests for payroll math, no real employee data in the code.
3. Ask for one small piece at a time, in plain words. For example:
   > "Read docs/first-steps.md Step 8. Add cost code selection to the phone clock-in screen. Explain what you changed and how I can test it."
4. After each change:
   - **Try it yourself** in the web or phone app.
   - Ask Claude to run `pnpm check`.
   - **Commit** it (VS Code's Source Control panel, or ask Claude to commit). Small, frequent commits make mistakes easy to undo.
5. When something breaks, paste the full error message to Claude and ask what it means.

---

## 10. Troubleshooting

| Problem | Fix |
|---|---|
| `pnpm db:start` says Docker isn't running | Open Docker Desktop and wait until it says it's running, then try again |
| Web app shows "Missing Supabase settings" | Create `apps/web/.env.local` (Step 5), then restart `pnpm dev:web` |
| Sign-in says the email and password don't match | Use a demo email from Step 6 with password `gradeline-demo`; if the database was wiped, run `pnpm db:reset` |
| Port already in use | Another copy is already running. Close the other terminal, or restart your computer |
| People page says it could not reach the login service | Run `pnpm exec supabase functions serve` in a second terminal (see Step 6) |
| Anything else | Copy the full error message into Claude Code and ask |

---

## What's next

The codebase is set up. Next, the GitHub, Apple and Google accounts in [first-steps.md](./first-steps.md) Step 3. When you're ready to put GradeLine online for real use, ask Claude to walk you through creating the **production** Supabase project and hosting. That includes deploying the login server function (`supabase functions deploy admin-users`); it gets its secret key from Supabase itself, never from the apps. That step involves real employee data, so do it deliberately and not before the pilot plan is ready.
