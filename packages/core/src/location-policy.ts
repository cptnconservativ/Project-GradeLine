/**
 * The location policy crews agree to in the phone app before they can clock
 * in (internal-rollout.md §3.4). Phone and web show this same text.
 *
 * DRAFT: the owner (and an attorney, if wanted) must review the wording
 * before the pilot. Changing anything people are agreeing to means a new
 * `version`: everyone is then asked to agree again.
 *
 * Keep it true to what the app actually does:
 *   - one location reading at clock-in and one at clock-out (apps/mobile/src/lib/location.ts)
 *   - the optional "left the job site" alert runs only while clocked in and
 *     stays on the phone (apps/mobile/src/lib/reminders.ts)
 *   - nothing is recorded off the clock
 */
export interface LocationPolicySection {
  heading: string;
  points: string[];
}

export interface LocationPolicy {
  version: string;
  title: string;
  summary: string;
  sections: LocationPolicySection[];
}

export const LOCATION_POLICY: LocationPolicy = {
  version: "2026-12-draft-1",
  title: "Your location and GradeLine",
  summary:
    "GradeLine records where you are only when you clock in and clock out. It never tracks you off the clock.",
  sections: [
    {
      heading: "What is recorded, and when",
      points: [
        "When you clock in and when you clock out, the phone takes one location reading and saves it with that punch.",
        "Nothing is recorded between punches, after you clock out, or on days you don't work. There is no route or trail.",
        "If you turn on the optional job site alert, the phone notices when you leave the job while you're on the clock and reminds you to clock out. That check stays on your phone; nothing is sent to the office. It stops when you clock out.",
      ],
    },
    {
      heading: "Why",
      points: [
        "To confirm time is on the right job, for correct pay and job costs.",
        "The office sees how far each punch was from the job site, to catch mistakes like clocking in on the wrong job.",
      ],
    },
    {
      heading: "Who can see it",
      points: [
        "Office staff and admins at the company you work for. Your foreman sees your crew's time on the timesheet.",
        "It is not sold or shared outside the company.",
      ],
    },
    {
      heading: "Your choices",
      points: [
        "Phone settings: \"While using the app\" location is enough to clock in and out.",
        "You can clock in with location off. The punch is marked \"No GPS\" and the office may ask about it.",
        "The job site alert is optional and needs location set to \"Always\" (iPhone) or \"Allow all the time\" (Android). Turn it off any time under Reminders.",
      ],
    },
    {
      heading: "Also kept with your time",
      points: [
        "Clock-in and clock-out times, job, task, machine, breaks and any notes or photos you add. These are kept with the company's payroll records.",
        "Questions? Ask the office.",
      ],
    },
  ],
};
