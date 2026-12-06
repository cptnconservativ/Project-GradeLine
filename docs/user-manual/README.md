# GradeLine Office Manual

**For the office manager and the payroll processor at PEI and Boom Construction**

> **Preliminary: December 2026.** This manual covers the GradeLine features built so far. Every screenshot uses **made-up demo people and jobs** (Sam Operator, Prairie View, and so on), not real employees or customers. Some steps will change before go-live. The [Not in GradeLine yet](#12-not-in-gradeline-yet-and-what-to-do-instead) section lists what still has to be done another way.
>
> **QuickBooks warning:** the payroll file GradeLine makes has **not yet been tested against the real PEI and Boom QuickBooks company files**. Until it has been, import it only into a **copy** of the company file. See [section 4](#4-payroll-export-to-quickbooks-desktop).

## Contents

1. [Who does what](#1-who-does-what)
2. [Signing in and finding your way](#2-signing-in-and-finding-your-way)
3. [Timesheets: checking and approving time](#3-timesheets-checking-and-approving-time)
4. [Payroll export to QuickBooks Desktop](#4-payroll-export-to-quickbooks-desktop)
5. [QuickBooks lists: employees, customers and jobs](#5-quickbooks-lists-employees-customers-and-jobs)
6. [Jobs and schedules](#6-jobs-and-schedules)
7. [People and logins](#7-people-and-logins)
8. [What the crews see on their phones](#8-what-the-crews-see-on-their-phones)
9. [Workflows: day by day and week by week](#9-workflows)
10. [Fixing mistakes](#10-fixing-mistakes)
11. [Questions and problems](#11-questions-and-problems)
12. [Not in GradeLine yet, and what to do instead](#12-not-in-gradeline-yet-and-what-to-do-instead)
13. [Printable weekly payroll checklist](#13-printable-weekly-payroll-checklist)

---

## 1. Who does what

Everyone signs in with their own email and password. What a person can see and do depends on their **role at each company**. Field crews work for one company. Office staff and owners who handle both PEI and Boom have a role at each.

| Role | Who | Can do |
|---|---|---|
| **Field** | Operators, laborers, carpenters | Clock themselves in and out on the phone. See their crew's 3-week schedule. |
| **Foreman** | Foremen, superintendents | Everything Field can, plus clock their crew in and out, see the crew's time on the web, add schedule items, log rain days and upload job files. **Cannot approve time.** |
| **Office** | Office manager, payroll processor | Everything a foreman can, plus **approve, send back and correct time**, **export payroll**, **import QuickBooks lists**, and see costs on schedules. |
| **Admin** | Owners, the person who sets up GradeLine | Everything Office can, plus **add people, make logins, change roles and reset passwords** on the People page. |

A PEI-only person never sees Boom data, and a Boom-only person never sees PEI data. The database enforces this, not just the screens.

---

## 2. Signing in and finding your way

Open GradeLine in a web browser (Chrome or Edge) and sign in with your email and password.

![The sign-in page](images/web-login.png)

The menu across the top:

| Menu | What it's for |
|---|---|
| **Dashboard** | Who is on the clock right now, and each company's active jobs |
| **Timesheets** | Check and approve each week's time |
| **Payroll** | Send approved weeks to QuickBooks |
| **Jobs** | Job list. Each job has plans, permits, documents, a schedule and labor hours |
| **Schedule** | 3-week look-ahead for every job, printable for the trailer wall |
| **People** | Who works at each company, their role, crew and login (admins make changes; office can look) |
| **Imports** | Bring in QuickBooks lists and Buildertrend exports |
| **My account** (top right) | Change your own password |

### Dashboard

The dashboard shows **who is on the clock right now**, which job and task they're on, and since when. Below that is each company's list of active and scheduled jobs.

![Dashboard: five people on the clock](images/web-dashboard.png)

Use it to answer "Who's working where right now?" without calling around. If someone you know went home is still listed, they forgot to clock out. See [Forgot to clock out](#forgot-to-clock-out).

---

## 3. Timesheets: checking and approving time

**Timesheets** shows one company and one **workweek** at a time. The PEI workweek runs **Sunday to Saturday**, in Central time.

- The colored button next to the title (**PEI** / **Boom**) switches company.
- **‹ Previous week**, **Next week ›** and **This week** move between weeks.

![Timesheets for the current week](images/web-timesheets.png)

### The boxes across the top

| Box | Means |
|---|---|
| **Regular / Overtime** | Total hours for everyone this week. Overtime is hours over 40 in the workweek. |
| **Still on the clock** | Shifts that haven't been clocked out yet |
| **Waiting for approval** | Finished shifts the office hasn't approved yet |
| **Approved** | Shifts ready for payroll |
| **Need a look** | Shifts with a warning (see below) that aren't approved yet |

Below the boxes is one card per person, with their regular and overtime hours for the week and each shift: day, in, out, unpaid break, hours, job, task (cost code), machine and any note from the employee.

> **Overtime:** hours over 40 in the Sunday-to-Saturday workweek, counted for each company on its own. Each employee works for only one company, so there's nothing to add up between PEI and Boom.

### Warnings in the "Check" column

These are not errors. They're things worth a second look before you approve.

| Warning | What it usually means | What to do |
|---|---|---|
| **Clocked in 0.3 mi from the job** / **Clocked out … from the job** | The phone was away from the job site when they punched. Could be the yard, the gas station, or a job whose map pin is wrong. | Approve if it makes sense; ask the foreman if not. |
| **No GPS at clock-in** | Location was off or the phone couldn't get a fix | Usually fine; mention it if it happens a lot |
| **No task (cost code)** | They didn't pick a task | Ask the foreman which task, then pick it with **Edit** |
| **Over 12 hours in one shift** | A long day, or a forgotten clock-out | Check with the foreman |
| **Still clocked in after 14 hours** | Almost certainly forgot to clock out | [Fix the clock-out](#forgot-to-clock-out) |
| **Clock-in made with no signal (time from the phone's clock)** | They punched with no signal. The phone saved the time and sent it later. | Normally fine. The time comes from the phone's own clock. |
| **Added by the office (no phone punch)** | The office typed in the whole shift (see [Adding a missing shift](#adding-a-missing-shift)) | Check the reason under the job, then approve |

Shifts a foreman punched for someone say **"Clocked in by (foreman's name)"** under the job.

### Approving

- **Approve** on a shift approves that one shift.
- **Approve N finished** at the top right of a person's card approves all their finished shifts for the week at once.
- Only **finished** shifts can be approved. Someone still on the clock has to clock out first, or you fix the clock-out.
- **Unapprove** moves an approved shift back to waiting.

### Sending a shift back

Use **Send back** when the employee needs to know something is wrong, for example the wrong job. Type the reason. The employee sees it on their phone.

![Sending a shift back, with a reason](images/web-timesheet-send-back.png)

The shift shows **Sent back** with your note under it:

![A sent-back shift on the timesheet](images/web-timesheet-sent-back.png)

On the employee's phone:

![What the employee sees on their phone](images/phone-sent-back.png)

When it's sorted out (fix the times with **Edit** if needed), click **Approve** on that shift. **A sent-back shift holds up that person's whole week for payroll until it's approved.**

### Correcting a shift (Edit)

**Edit** changes the clock-in, clock-out, unpaid break, **job, task (cost code) and machine**. A **reason is required**. The reason is kept with the shift, and the old values are kept in the history.

![Editing a shift's times, with a reason](images/web-timesheet-edit.png)

- Leaving **Clock out** blank means "still on the clock".
- Adding a clock-out to a shift that is still open finishes it, ready to approve.
- Only this company's jobs, tasks and machines are offered. A shift can't be moved to the other company (see [Someone clocked in at the wrong company](#someone-clocked-in-at-the-wrong-company)).
- A shift can't overlap another shift for the same person. GradeLine says which shift is in the way.

### Adding a missing shift

When someone forgot to clock in at all, click **+ Add a missing shift** above the cards. Pick the person, date, start and end, job, task, machine and break, and write a reason (for example, what the foreman confirmed).

![Adding a missing shift](images/web-add-shift.png)

- If the end time is earlier than the start, GradeLine takes it that the shift ran past midnight.
- The shift is marked **Added by the office (no phone punch)**, shows who added it, and waits for approval like any other shift.
- Shifts can't overlap: if the person already has time then, GradeLine says so and nothing is saved.

![The added shift, waiting for approval](images/web-added-shift.png)

### Locked time

After a week is exported to payroll, its shifts show **Exported** and **Locked**. Nobody can change them until the export is undone. See [section 10](#10-fixing-mistakes).

![An exported week: every shift is locked](images/web-timesheets-exported.png)

---

## 4. Payroll export to QuickBooks Desktop

**Payroll** turns a fully approved week into a file QuickBooks Desktop imports as **timesheets**. Payroll then picks those hours up when you create paychecks. Only Office and Admin users can see this page.

It opens on **last week**. Use **‹ Previous week** and **Next week ›** to change weeks, and the **PEI** / **Boom** button to change company. Each company is exported separately, because each has its own QuickBooks file.

### Step 1: Fill in any missing QuickBooks names

QuickBooks matches by **exact name**. If GradeLine doesn't know how QuickBooks spells a person's or job's name, the page lists it under **QuickBooks names to fill in**. The **Export** button stays grey until every **Needed** name is filled in.

![Payroll: one employee needs their QuickBooks name](images/web-payroll-missing.png)

Type the name exactly as it appears in QuickBooks (the box suggests names from the [QuickBooks lists import](#5-quickbooks-lists-employees-customers-and-jobs)) and click **Save**.

- **Employee**: as on the QuickBooks Employee List, for example `Operator, Sam` if that's how QuickBooks has it.
- **Customer:Job**: the full QuickBooks job name, for example `Prairie View Development LLC:Prairie View Ph 2`. Shop or Yard time doesn't need a job.
- **Service item** (optional, marked so): the QuickBooks item for a task. Without one the hours still go to payroll, but QuickBooks can't cost them to a phase of the job.

You only do this once per person or job. GradeLine remembers it.

### Step 2: Check who's ready

**Who's ready** lists everyone with time in that week:

| Status | Means |
|---|---|
| **Ready** | Every shift this week is approved. Will be exported. |
| **Not ready** | At least one shift is still open, waiting or sent back. **Not exported.** Finish it on Timesheets first. |
| **Already exported** | Done in an earlier export |

A person goes out only when their **whole week** is approved, so overtime lands on the right days.

![Payroll: two people ready, with overtime](images/web-payroll-ready.png)

### Step 3: Export

Click **Export N people**. GradeLine asks you to confirm, because the shifts will be locked.

![After exporting: download the files](images/web-payroll-done.png)

Download both files:

- **QuickBooks file (.iif)**: the file you import into QuickBooks
- **CSV backup**: the same hours as a spreadsheet, for your records or to type in by hand

Each export is listed under **Past exports**, where you can download it again or **Undo export**.

**What's in the file:** one line per person, per day, per job. Overtime goes on its **own line** using the **Overtime Rate** payroll item; regular hours use **Hourly Rate**. In the demo, Sam worked five 10-hour days. Four lines are *Hourly Rate 10:00*, and Saturday is *Overtime Rate 10:00*. Overtime is placed on the **last** days worked in the week.

### Step 4: Import into QuickBooks Desktop (a copy, for now)

1. **Until the file has been checked:** make a copy of the company file (*File → Save Copy or Backup*) and open the **copy**.
2. In QuickBooks: **File → Utilities → Import → IIF Files**, and pick the `.iif` file. The file is named like `PEI-payroll-week-of-2026-11-22.iif`.
3. Check the timesheets: **Employees → Enter Time → Use Weekly Timesheet**, pick a person and the week. Compare the hours with GradeLine's **Who's ready** totals.
4. Once a few weeks have matched in the copy, the owner and the developer will mark the file as checked, and you'll import straight into the real company file.
5. Run payroll as usual (*Employees → Pay Employees*). The timesheet hours fill in automatically.

> If QuickBooks says it doesn't recognize a name, **stop**. Don't let it create a new employee, job or item. Fix the name on the GradeLine Payroll page, **Undo export**, and export again.

### Late approvals

If one shift in a week that was already exported gets approved later, that person shows **Ready** again for that week. Export again: the new file holds only the new shifts, with any overtime still owed.

---

## 5. QuickBooks lists: employees, customers and jobs

**Imports → QuickBooks lists** brings in names from QuickBooks Desktop, so GradeLine knows the exact names for payroll and has every customer and job. Do it once at setup, then whenever you've added people or jobs in QuickBooks. Repeating it is safe.

![The Imports page: QuickBooks lists at the top, Buildertrend below](images/web-imports.png)

Click **QuickBooks lists**.

### Getting the file out of QuickBooks

Best: in QuickBooks Desktop choose **File → Utilities → Export → Lists to IIF Files**, tick **Customer List**, **Employee List** and **Item List**, and save. Do it in **each** company file: one file for PEI and one for Boom.

Also accepted: an Excel export of the Employee List or the Customer:Job list. The IIF file is the safer choice for now.

### Importing

1. Pick the **company** the file came from.
2. Choose the file and click **Preview**. Nothing is saved yet. You'll see each name marked **New**, **Matches** (an existing GradeLine person, customer or job), **Already in**, or **Inactive, skipped**.
3. If it looks right, click **Import these**.

![Preview of a QuickBooks lists file](images/web-qb-preview.png)

What happens:

- **Nothing in GradeLine is renamed or deleted.** Matches get their QuickBooks name filled in; new names are added.
- **Customers and jobs** become GradeLine customers and jobs. A QuickBooks job like `Smith Homes:Lot 16 Prairie View` becomes the job *Lot 16 Prairie View* for the customer *Smith Homes*.
- New jobs from QuickBooks have **no job number and no map location** yet. A job needs a location before crews clock in there, or every punch gets an "away from the job" warning.
- **Social Security numbers, addresses and pay rates in the file are never read or stored.**
- Inactive (hidden) QuickBooks names are skipped unless you tick **Also bring in inactive names**.

### The employee roster

Employees go onto a **QuickBooks roster** for that company. The roster is **not** the same as GradeLine logins. Each roster name is linked to the GradeLine person it belongs to, and the link sets the exact name used on payroll.

![The roster: QuickBooks names linked to GradeLine people](images/web-qb-roster.png)

- GradeLine links names it can match by itself, even when QuickBooks writes them "Last, First".
- Use the drop-down to link the rest. It saves as soon as you pick.
- **Not linked** usually means the person doesn't have a GradeLine login yet (like *Morgan Newhire* above). Ask an admin to add them, then link them here.

---

## 6. Jobs and schedules

**Jobs** lists every job. Click one to see:

- **Daily logs**: what the crews wrote on their phones each day, newest first (see [Daily logs](#daily-logs) in section 8).
- **Plans and documents**: upload plans, permits, contracts and photos (up to 100 MB each). Everyone at that company can open them; only Office can delete them.
- **Schedule**: what's coming up, and the finish date.
- **Labor hours** by task.

![A job page](images/web-job.png)

**Open schedule** shows the full schedule: a Gantt chart, a month calendar, the activity list, PERT odds and Crash (Office only, the cheapest way to finish sooner). Red is the **critical path**: anything that slips there moves the finish date.

![A job's schedule (Gantt)](images/web-job-schedule.png)

The **Schedule** menu is the **3-week look-ahead** for every job, by crew or by job. **Print** makes a copy for the trailer wall.

![The 3-week look-ahead](images/web-lookahead.png)

Rain days and holidays: foremen and office can log a **rain or lost day** on a job's calendar, and work moves to the next work day. Company holidays are at the bottom of the Schedule page.

### Adding and editing jobs (office and admin)

On **Jobs**, click **+ New job** next to the company. On a job page, click **Edit job**. Active jobs with no map location are flagged in the job list: clock-ins there can't be checked.

![The job list with + New job](images/web-jobs.png)

| Field | Notes |
|---|---|
| **Company** | Chosen when the job is added; it can't be changed later. PEI work for Boom goes on a **PEI job whose customer is Boom**. |
| **Job number, Name** | The number must be new for that company. |
| **Customer** | Pick from the list, or type a new name to add a customer. |
| **Status** | Crews see **Active** and **Scheduled** jobs on their phones. |
| **QuickBooks Customer:Job** | Exactly as in QuickBooks, for example *Example Homes:Lot 16 Prairie View*. Payroll needs it. |
| **Address** | For people. GradeLine doesn't look up addresses. |
| **Map location** | What clock-ins are checked against. In Google Maps, right-click the spot and click the numbers at the top to copy them, then paste. A Google Maps link from the address bar works too. Standing on the site, **Use this device's location** fills it in. GradeLine shows the spot it read, with a **check it on the map** link. |
| **Job site radius (feet)** | How far from the pin still counts as on the site. 500 ft suits a house lot; use more for a subdivision or a road job. |

![Adding a job with a pasted Google Maps link](images/web-job-new.png)

The job page then shows the job site under the title, next to the **Edit job** button (see the job page picture above).

---

## 7. People and logins

**People** lists everyone at each company: sign-in email, phone, role, crew, labor class and QuickBooks name. **Company admins** (and the owner) make changes. **Office** staff can look but not change. Foremen and field crews don't see this page.

![The People page (Boom admin)](images/web-people.png)

### Adding a person

1. **+ Add a person**. Enter their name, **email** (they sign in with it), cell phone, hire date, role, crew and labor class.
2. **Add person**. GradeLine makes their login and shows a **temporary password**, like *Silo-Pickup-Meadow-7373*.
3. Hand it to them in person or by text. **It's shown only once.** If it's lost, use **Reset password**.

![A new person and their temporary password](images/web-people-add.png)

The first time they sign in, on the phone or the web, GradeLine asks them to pick their own password (at least 10 characters) before anything else.

![First sign-in on the phone](images/phone-pick-password.png)

If the email already has a GradeLine login (someone moving from PEI to Boom), they're simply added here and keep their password.

Then, as for any new hire: add them in QuickBooks, re-run the **QuickBooks lists import** and link their roster name (section 5).

### Roles

| Role | Pick for |
|---|---|
| **Field** | Clocks in and out on the phone |
| **Foreman** | Also clocks the crew in and fixes crew time |
| **Office** | Also approves time, runs payroll, manages jobs |
| **Admin** | Also adds people and changes roles |

**+ Add a crew** adds a crew name to pick for people. Foremen see their crew on the phone.

### Changing someone (Edit)

**Edit** on a row changes name, sign-in email, phone, hire date, role, crew and labor class.

![Editing a person](images/web-people-edit.png)

You can't change your own role or switch yourself off; another admin has to. Name, email and password changes for someone who also works at the other company need the owner.

### Forgotten password

**Reset password** on their row gives them a new temporary password. Their old one stops working, and they pick a new one when they sign in.

### When someone leaves

**Edit** → untick **Works here** → **Save**. They can't sign in any more (unless they still work at the other company). Their time and history stay. Tick it again if they come back. Make them inactive in QuickBooks as usual.

### Your own password

**My account** (top right) changes your password. On the phone it's **Password** at the top of the home screen.

![My account, after signing in with a temporary password](images/web-account.png)

---

## 8. What the crews see on their phones

You'll get questions from the field, so here is what they see. Crews install the GradeLine app and sign in once.

### First sign-in: the location policy

The first time someone signs in (after picking their own password, if they had a temporary one), the phone shows **what GradeLine records about their location**: one reading at clock-in, one at clock-out, nothing off the clock. They tap **I understand** before they can clock in. They can read it again any time under **Reminders**.

![The location policy on the phone](images/phone-location-policy.png)

On the **People** page, each person shows **Location policy agreed** with the date, or **Location policy: not yet** if they haven't signed in on the phone since it was added. If the policy wording ever changes, everyone is asked to agree again.

> **Draft wording.** The owner should review the policy text (and an attorney, if wanted) before the pilot.

### Clocking in

The home screen lists their jobs. They tap the job, pick the **task** (they can search, e.g. "sewer"), then the **machine** (or **No equipment**), and tap **Clock in**. The phone records one GPS reading at clock-in and one at clock-out. It never tracks location in between.

| Home screen | Pick the task | Pick the machine |
|---|---|---|
| ![](images/phone-home.png) | ![](images/phone-clock-in-task.png) | ![](images/phone-clock-in-machine.png) |

### On the clock, switching and clocking out

While clocked in they see the job, task, machine and a running timer. **Switch job or task** ends the current shift and starts a new one with no gap. **Clock out** asks for the **unpaid break** and an optional note for the office.

| On the clock | Clocking out |
|---|---|
| ![](images/phone-on-clock.png) | ![](images/phone-clock-out.png) |

### Foreman: clocking the crew

A foreman taps **Crew: clock people in or out**, picks people (or **Pick all of** their crew), then **Clock in / switch** or **Clock out**. Anyone already on the clock moves to the new job with no gap. The timesheet shows "Clocked in by (foreman)".

| Picking the crew | Crew on the clock |
|---|---|
| ![](images/phone-crew.png) | ![](images/phone-crew-on-clock.png) |

### No signal

Clocking in and out works with **no signal**. The phone saves the punch with the correct time and shows **No signal … saved on this phone**. It sends the punch by itself when signal comes back, or when they tap **Send now**. Tell crews: **don't delete the app or sign out while punches are waiting.** On the timesheet, these punches carry the "no signal" note. (Foreman crew clock-in still needs signal.)

![A punch waiting to send](images/phone-offline.png)

### Daily logs

Everyone can write a **daily log** from the phone's home screen (**📝 Daily log**). On the clock, it opens straight to today's log for that job; otherwise they pick **Today** or **Yesterday** and the job. There is one log per person per job per day.

- **Weather** fills in by itself from the National Weather Service, at the **job's** map location (not the phone's). **Update weather** looks again. A job with no map location gets no weather: add one with **Edit job**.
- **Who was on the crew**: foremen, office and admins tick the people who were there. Everyone on the clock at that job that day starts ticked; **Show everyone** lists the rest of the company. Anyone else's log covers just themselves.
- **Notes** and **at least one photo** are required (**Take photo** or **From phone**). The log won't send without them.
- **Delays, visitors, deliveries and safety incidents** are optional.

After **Send daily log**, the office sees it on the job page. The writer can open it again and **Save changes**. Daily logs need signal to send.

| Pick the job | Weather | Crew | Notes and photos |
|---|---|---|---|
| ![](images/phone-daily-log-jobs.png) | ![](images/phone-daily-log-top.png) | ![](images/phone-daily-log-crew.png) | ![](images/phone-daily-log-notes.png) |

On the web, open the job: **Daily logs** shows the last 60 days, with the crew, weather, notes, optional items and photos (click a photo to open it full size). Foremen and office see every log at their company; a crew member sees their own and any log that lists them.

![Daily logs on a job page](images/web-daily-logs.png)

### Schedule and reminders

- **Schedule: next 3 weeks** shows their crew's work by day, with red for critical-path items. It works with no signal from the last copy saved.
- **Reminders**: a "Did you clock in?" notification on work days at a time they choose (skipped if they're already on the clock) and a "Still on the clock?" after 12 hours. Neither uses GPS.
- **Job site alert** (off unless they turn it on): "You left the job site" if the phone leaves the job's area **while they're clocked in**. It turns off at clock-out. It needs location set to *Allow all the time*.

| Schedule | Reminders |
|---|---|
| ![](images/phone-schedule.png) | ![](images/phone-reminders.png) |

---

## 9. Workflows

Many shops have one person doing both jobs below. If PEI and Boom split them, the **office manager** keeps time clean during the week, and the **payroll processor** closes the week and runs payroll.

### A. Every work day (office manager, about 10 minutes)

1. **Morning, after start time:** open the **Dashboard**. Is everyone you expect on the clock? Call the foreman about anyone missing. Field reminders help, but a phone can be dead or left in the truck.
2. **Timesheets, this week:** look at **Need a look**. Sort out yesterday's warnings while people still remember the day. Text or call the foreman.
3. **Forgot to clock out** (still on the clock from yesterday): get the real time from the foreman, then **Edit** the shift with a reason ([how](#forgot-to-clock-out)).
4. **Approve** yesterday's clean shifts as you go. **Approve N finished** on each card is fastest. Approving daily makes Monday much shorter.

### B. Every week: closing the week and running payroll

The workweek ends **Saturday night**.

**Monday morning: office manager closes the week**

1. **Timesheets → ‹ Previous week**, for each company (PEI, then Boom).
2. **Still on the clock** should be **0**. Fix any forgotten clock-outs with **Edit**.
3. **Need a look** should be **0**, or each warning explained.
4. Approve everything left (**Approve N finished**).
5. Check each person's **Regular / Overtime**. Anything surprising, such as overtime for someone who doesn't usually get it, or very low hours? Ask the foreman now, not after the paycheck.
6. Tell the payroll processor the week is closed.

**Monday, after the week is closed: payroll processor exports**

1. **Payroll** (opens on last week). Start with **PEI**.
2. Fill in any **QuickBooks names** marked **Needed**.
3. **Who's ready**: everyone should say **Ready**. Anyone **Not ready** has a shift that isn't approved. Go back to Timesheets, or leave them for a second export.
4. Write down the totals on the Export button (regular and overtime hours).
5. **Export**, then download the **.iif** and **CSV** files. Save them in the payroll folder for that week (not in GradeLine's project folder).
6. In QuickBooks (**a copy** of the company file until the file is checked): **File → Utilities → Import → IIF Files**.
7. In QuickBooks, check a couple of people's weekly timesheets against GradeLine. Then check the **total** hours against the number you wrote down.
8. Run payroll as usual.
9. Repeat for **Boom** with the Boom company file.

**After payday**

- If someone says their hours are wrong, see [Fixing mistakes](#10-fixing-mistakes).

### C. During the pilot: GradeLine and Buildertrend side by side

For the first two payroll periods, the pilot crews clock in on **both** Buildertrend and GradeLine. Payroll still runs from **Buildertrend**.

1. Each week, export the Buildertrend Time Clock shifts to Excel and upload them under **Imports → Import a Buildertrend export** (choose *Time clock (shifts)*). GradeLine shows Buildertrend's hours next to its own, person by person.
2. Write down any differences and why: a forgotten punch, a different break, a different job.
3. Also run the **GradeLine payroll export into a copy** of the QuickBooks file, and compare the timesheets with what Buildertrend produced.
4. Go-live is decided when totals match for **two periods in a row**.

### D. Setup and occasional jobs

| When | Who | What |
|---|---|---|
| **New hire** | Admin, then office | Admin: **People → + Add a person**, and hand over the temporary password. Office: add them in QuickBooks as usual, re-run the **QuickBooks lists import**, and link their roster name. |
| **Someone leaves** | Admin | **People → Edit →** untick **Works here**. Make them inactive in QuickBooks. Their past time stays. |
| **New job** | Office | Add the job in QuickBooks. In GradeLine, **Jobs → + New job** (or re-run the **QuickBooks lists import** and then **Edit job**). Give it a **map location** before crews clock in (section 6). |
| **Holidays for next year** | Office | **Schedule** page → *Company holidays*. |
| **Before the first real payroll** | Payroll processor | Test the payroll file on a **copy** of each company file until a few weeks match (section 4). The payroll items *Hourly Rate* and *Overtime Rate* already match QuickBooks. |

---

## 10. Fixing mistakes

### Forgot to clock out

1. Find the shift on **Timesheets**. It shows **on the clock** in green.
2. **Edit** → set **Clock out** to the real time (ask the foreman), add the break, and write a reason, e.g. "Forgot to clock out; foreman confirmed 5:30".
3. **Save change**, then **Approve**.

### Forgot to clock in at all

**Timesheets → + Add a missing shift**, with a reason. See [Adding a missing shift](#adding-a-missing-shift).

### Wrong times on a shift

Use **Edit** with a reason, as above. This works on waiting and approved shifts. Exported shifts are locked.

### Wrong job or task

**Edit** the shift, pick the right job, task or machine, and write a reason. If you want the employee to know, **Send back** with a note first, then fix it and approve.

### A mistake found after exporting

**Before payroll has been run in QuickBooks:**

1. In QuickBooks, delete the imported timesheet entries for that week.
2. In GradeLine **Payroll → Past exports**, click **Undo export**. The shifts unlock and go back to **Approved**.
3. Fix the time on **Timesheets**, then export again.

**After paychecks have been made:** don't undo the export. Fix it in QuickBooks the way you would today, as an adjustment on the next paycheck, and leave GradeLine as is. Write a note on the shift (with **Send back** and approve again) if you want a record.

### Someone clocked in at the wrong company

PEI work for Boom goes on a **PEI job whose customer is Boom** (like *P-2603 Warehouse 3 site work (for Boom)*), never on a Boom job. If someone clocked in on the wrong company's job, it can't be moved between companies yet. Ask the developer.

---

## 11. Questions and problems

**The Export button is grey.**
A name under **QuickBooks names to fill in** is marked **Needed**, or nobody is **Ready**. Check the message on the button.

**Someone is "Not ready" on Payroll.**
At least one of their shifts that week is still open, waiting, or sent back. Go to **Timesheets** for that week.

**QuickBooks made a new employee or job during import.**
A name in GradeLine didn't exactly match QuickBooks. In the copy of the company file, that's harmless: start again from a fresh copy. Fix the name on the Payroll page, **Undo export**, and export again.

**A crew member says they clocked in, but they're not on the Dashboard.**
They may have had no signal. Their punch is saved on their phone and will show up when it sends. Ask them to open the app and tap **Send now** when they have signal. Their phone shows the real clock-in time. If their phone shows "Some punches were not saved", the database refused the punch, for example because the office had already clocked them out. Fix it with **Edit**.

**"Clocked in 3.1 mi from the job" on every punch at one job.**
The job's map location is probably wrong or missing. Open the job, **Edit job**, and check the **Map location** with *check it on the map*.

**Someone forgot their password.**
An admin clicks **Reset password** on their row on **People** and hands over the new temporary password.

**"Your login is switched off."**
They're unticked as **Works here** at every company. An admin can tick it again on **People**.

**"Location policy: not yet" next to someone.**
They haven't opened the phone app since signing in for the first time, or they tapped Sign out on the policy screen. Ask them to open GradeLine and read it. Foremen can still clock them in from the crew screen.

**A daily log says "This job has no map location yet" for the weather.**
Open the job, **Edit job**, and add the **Map location**. The next log gets the weather.

**I can't see the Payroll page.**
Only **Office** and **Admin** roles can. Ask an admin.

**I can't see Boom (or PEI).**
You only see companies you have a role at. Ask an admin.

**A phone won't let a crew member turn on the job site alert.**
It needs the installed app (not a test app) and location set to *Allow all the time*. It's optional; reminders and clocking work without it.

---

## 12. Not in GradeLine yet, and what to do instead

These are known gaps in this early version.

| Not yet | For now |
|---|---|
| **Moving a shift to the other company** (clocked in on a Boom job for PEI work) | Ask the developer. To avoid it, PEI work for Boom goes on a PEI job whose customer is Boom. |
| **QuickBooks Online** export | QuickBooks Desktop only for now. QuickBooks Online comes with the move in about 18 months. |
| **Pay rates and gross pay** | GradeLine sends hours only. QuickBooks keeps rates and figures pay. |
| **Verified QuickBooks file** | Test on a copy of the company file until a few weeks match (section 4). |

---

## 13. Printable weekly payroll checklist

Week ending Saturday: ______________  Company: ☐ PEI ☐ Boom

**Office manager (Monday morning)**

- ☐ Timesheets → previous week → **Still on the clock = 0**
- ☐ **Need a look = 0**, or every warning explained
- ☐ Every shift **Approved**
- ☐ Regular / overtime totals look right; questions asked
- ☐ Told payroll the week is closed

**Payroll processor**

- ☐ Payroll page: no **Needed** QuickBooks names
- ☐ Everyone **Ready** (or noted why not)
- ☐ Totals written down: Regular ______ Overtime ______
- ☐ Exported; .iif and .csv saved to the payroll folder
- ☐ Imported into QuickBooks (☐ copy of the company file until the file is checked)
- ☐ QuickBooks timesheet totals match GradeLine
- ☐ Payroll run
- ☐ Repeat for the other company

Signed: ______________  Date: ______________
