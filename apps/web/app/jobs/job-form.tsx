"use client";

import { formatLocation, parseLocation } from "@gradeline/core/geo";
import Link from "next/link";
import { useActionState, useState } from "react";
import { JOB_STATUSES, JOB_TYPES, type JobFormValues } from "@/lib/jobs";
import { saveJob } from "./job-actions";

const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
const label = "text-sm font-medium text-slate-800";
const hint = "mt-1 text-xs text-slate-500";

/**
 * New job / edit job. The map location is what crews' clock-ins are checked
 * against: paste coordinates or a Google Maps link, or stand on the site with
 * a phone or laptop and use its location.
 */
export function JobForm({
  values,
  companies,
  customers,
}: {
  values: JobFormValues;
  companies: { id: string; name: string }[];
  customers: { companyId: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(saveJob, undefined);
  const [companyId, setCompanyId] = useState(values.companyId);
  const [location, setLocation] = useState(values.location);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const point = location.trim() ? parseLocation(location) : null;

  function useThisDevice() {
    setLocateError(null);
    if (!navigator.geolocation) {
      setLocateError("This browser can't share its location.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setLocation(formatLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }));
        if (pos.coords.accuracy > 100) {
          setLocateError(`Rough location only (within about ${Math.round(pos.coords.accuracy * 3.28084)} ft). A phone outdoors on the site is more exact.`);
        }
      },
      () => {
        setLocating(false);
        setLocateError("Location is blocked for this site in the browser settings, or not available.");
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  return (
    <form action={action} className="flex flex-col gap-6">
      {values.id && <input type="hidden" name="id" value={values.id} />}

      <section className="grid gap-4 rounded-lg bg-white p-5 shadow-sm sm:grid-cols-2">
        <h2 className="text-lg font-semibold sm:col-span-2">Job</h2>
        {values.id ? (
          <input type="hidden" name="companyId" value={values.companyId} />
        ) : (
          <label className={`${label} sm:col-span-2`}>
            Company
            <select name="companyId" value={companyId} onChange={(e) => setCompanyId(e.target.value)} className={input}>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className={hint}>PEI work for Boom goes on a PEI job whose customer is Boom.</span>
          </label>
        )}
        <label className={label}>
          Job number
          <input name="number" defaultValue={values.number} className={input} placeholder="e.g. P-2604" />
        </label>
        <label className={label}>
          Name
          <input name="name" required defaultValue={values.name} className={input} placeholder="e.g. Lot 16 Prairie View: house dig" />
        </label>
        <label className={label}>
          Customer
          <input
            name="customerName"
            defaultValue={values.customerName}
            list="customer-names"
            className={input}
            placeholder="Pick or type a new one"
          />
          <datalist id="customer-names">
            {customers
              .filter((c) => c.companyId === companyId)
              .map((c) => (
                <option key={c.name} value={c.name} />
              ))}
          </datalist>
          <span className={hint}>A name that isn&apos;t on the list is added as a new customer.</span>
        </label>
        <label className={label}>
          Status
          <select name="status" defaultValue={values.status} className={input}>
            {JOB_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <span className={hint}>Crews see Active and Scheduled jobs on their phones.</span>
        </label>
        <label className={label}>
          Type
          <select name="jobType" defaultValue={values.jobType} className={input}>
            <option value="">Not set</option>
            {JOB_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          QuickBooks Customer:Job
          <input
            name="qbCustomerJob"
            defaultValue={values.qbCustomerJob}
            className={input}
            placeholder="e.g. Smith Homes:Lot 16 Prairie View"
          />
          <span className={hint}>Exactly as in QuickBooks. Needed for payroll export.</span>
        </label>
      </section>

      <section className="grid gap-4 rounded-lg bg-white p-5 shadow-sm sm:grid-cols-2">
        <div className="sm:col-span-2">
          <h2 className="text-lg font-semibold">Job site</h2>
          <p className="text-sm text-slate-600">
            Clock-ins are checked against this spot. Without it, every punch at this job says &ldquo;no job location&rdquo; and
            the off-site warning can&apos;t work.
          </p>
        </div>
        <label className={`${label} sm:col-span-2`}>
          Address
          <input name="address" defaultValue={values.address} className={input} placeholder="e.g. 8516 S Bluestem Ave, Sioux Falls, SD" />
        </label>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="location">
            Map location
          </label>
          <div className="mt-1 flex flex-wrap gap-2">
            <input
              id="location"
              name="location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className={`${input} mt-0 min-w-64 flex-1`}
              placeholder="Paste coordinates or a Google Maps link"
            />
            <button
              type="button"
              onClick={useThisDevice}
              disabled={locating}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50"
            >
              {locating ? "Finding…" : "Use this device's location"}
            </button>
          </div>
          <p className={hint}>
            In Google Maps, right-click the spot and click the numbers at the top to copy them, then paste here. Or copy the
            link from the address bar.
          </p>
          {location.trim() &&
            (point ? (
              <p className="mt-1 text-sm text-green-800">
                Location: {formatLocation(point)} ·{" "}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  check it on the map
                </a>
              </p>
            ) : (
              <p className="mt-1 text-sm text-red-700">Can&apos;t read a location from that yet.</p>
            ))}
          {locateError && <p className="mt-1 text-sm text-amber-800">{locateError}</p>}
        </div>
        <label className={label}>
          Job site radius (feet)
          <input
            name="radiusFeet"
            type="number"
            min={100}
            max={16000}
            step={10}
            defaultValue={values.radiusFeet}
            className={input}
          />
          <span className={hint}>How far from the pin still counts as on the site. 500 ft suits a house lot; use more for a subdivision or road job.</span>
        </label>
      </section>

      <section className="rounded-lg bg-white p-5 shadow-sm">
        <label className={label}>
          Notes
          <textarea name="notes" rows={3} defaultValue={values.notes} className={input} />
        </label>
      </section>

      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-md bg-slate-900 px-5 py-2 font-semibold text-white disabled:opacity-50">
          {pending ? "Saving…" : values.id ? "Save changes" : "Add job"}
        </button>
        <Link href={values.id ? `/jobs/${values.id}` : "/jobs"} className="text-sm text-slate-600 underline">
          Cancel
        </Link>
        {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      </div>
    </form>
  );
}
