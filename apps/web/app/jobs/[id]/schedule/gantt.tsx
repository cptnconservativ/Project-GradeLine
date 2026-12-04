import { addDays, weekdayOf } from "@gradeline/core";
import type { JobSchedule } from "@/lib/schedule";
import { formatDay } from "@/lib/schedule";

/**
 * Gantt chart, drawn on the server as SVG: one bar per activity, links as
 * arrows, critical path in red, float as a thin tail, the saved baseline as a
 * gray line under each bar, weekends/holidays/rain days shaded, and today and
 * the required finish as vertical lines.
 */

const ROW = 34;
const HEADER = 46;

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", year: "numeric" });

export function Gantt({ schedule }: { schedule: JobSchedule }) {
  const { activities, calendar, links, job, today } = schedule;
  if (activities.length === 0) return <p className="p-4 text-sm text-slate-600">No activities yet.</p>;

  const dates = activities.flatMap((a) => [a.start, a.finish, a.lateFinish, a.baselineStart, a.baselineFinish]);
  dates.push(today, job.finishBy);
  const known = dates.filter((d): d is string => Boolean(d)).sort();
  let rangeStart = addDays(known[0]!, -2);
  rangeStart = addDays(rangeStart, -weekdayOf(rangeStart)); // back to Sunday
  const rangeEnd = addDays(known[known.length - 1]!, 12);
  const days = daysBetween(rangeStart, rangeEnd) + 1;
  const dw = days <= 70 ? 22 : days <= 200 ? 10 : 5;
  const width = days * dw;
  const height = HEADER + activities.length * ROW;
  const x = (date: string) => daysBetween(rangeStart, date) * dw;
  const rowOf = new Map(activities.map((a, i) => [a.id, i]));
  const yMid = (i: number) => HEADER + i * ROW + ROW / 2;
  const holidays = new Map(schedule.holidays.map((h) => [h.day, h.name]));
  const lost = new Map(schedule.lostDays.map((d) => [d.day, d.reason]));

  const dayList = Array.from({ length: days }, (_, i) => addDays(rangeStart, i));

  return (
    <div className="flex overflow-hidden">
      {/* Left: activity list, same row height as the chart */}
      <table className="shrink-0 border-r border-slate-200 text-left text-xs" style={{ width: 430 }}>
        <thead>
          <tr style={{ height: HEADER }} className="bg-slate-50 text-slate-600">
            <th className="w-8 px-2 font-medium">#</th>
            <th className="px-2 font-medium">Activity</th>
            <th className="w-10 px-1 font-medium">Days</th>
            <th className="w-16 px-1 font-medium">Start</th>
            <th className="w-16 px-1 font-medium">Finish</th>
            <th className="w-10 px-1 font-medium" title="Total float: work days it can slip without moving the finish">
              Float
            </th>
          </tr>
        </thead>
        <tbody>
          {activities.map((a) => (
            <tr key={a.id} style={{ height: ROW }} className="border-t border-slate-100">
              <td className="px-2 text-slate-500">{a.row}</td>
              <td className={`max-w-0 truncate px-2 ${a.critical ? "font-semibold text-red-700" : ""}`} title={a.title}>
                {a.title}
              </td>
              <td className="px-1 font-mono">{a.duration}</td>
              <td className="px-1">{formatDay(a.start).replace(/^\w+, /, "")}</td>
              <td className="px-1">{formatDay(a.finish).replace(/^\w+, /, "")}</td>
              <td className={`px-1 font-mono ${a.totalFloat < 0 ? "text-red-700" : ""}`}>
                {a.status === "done" ? "✓" : Math.round(a.totalFloat)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Right: the chart */}
      <div className="overflow-x-auto">
        <svg width={width} height={height} role="img" aria-label={`Gantt chart for ${job.name}`} className="block">
          <defs>
            <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" fill="#64748b" />
            </marker>
            <marker id="arrow-crit" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" fill="#dc2626" />
            </marker>
            <pattern id="rain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="#dbeafe" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#93c5fd" strokeWidth="2" />
            </pattern>
          </defs>

          {/* Day columns: weekends, holidays and rain days */}
          {dayList.map((d, i) => {
            const fill = lost.has(d)
              ? "url(#rain)"
              : holidays.has(d)
                ? "#fef3c7"
                : !calendar.isWorkDay(d)
                  ? "#f1f5f9"
                  : null;
            return fill ? (
              <rect key={d} x={i * dw} y={HEADER} width={dw} height={height - HEADER} fill={fill}>
                <title>{lost.has(d) ? `Lost day: ${lost.get(d)}` : holidays.get(d) ?? "Not a work day"}</title>
              </rect>
            ) : null;
          })}

          {/* Header: months, then days or weeks */}
          <rect x={0} y={0} width={width} height={HEADER} fill="#f8fafc" />
          {dayList.map((d, i) =>
            d.endsWith("-01") || (i === 0 && Number(d.slice(8)) < 25) ? (
              <g key={`m${d}`}>
                <line x1={i * dw} y1={0} x2={i * dw} y2={22} stroke="#cbd5e1" />
                <text x={i * dw + 4} y={15} fontSize={11} fontWeight={600} fill="#334155">
                  {MONTH.format(new Date(`${d}T12:00:00Z`))}
                </text>
              </g>
            ) : null,
          )}
          {dayList.map((d, i) =>
            dw >= 18 ? (
              <text key={`d${d}`} x={i * dw + dw / 2} y={38} fontSize={10} textAnchor="middle" fill={calendar.isWorkDay(d) ? "#334155" : "#94a3b8"}>
                {Number(d.slice(8))}
              </text>
            ) : weekdayOf(d) === 1 ? (
              <g key={`w${d}`}>
                <line x1={i * dw} y1={24} x2={i * dw} y2={HEADER} stroke="#e2e8f0" />
                <text x={i * dw + 2} y={38} fontSize={10} fill="#475569">
                  {Number(d.slice(5, 7))}/{Number(d.slice(8))}
                </text>
              </g>
            ) : null,
          )}
          <line x1={0} y1={HEADER} x2={width} y2={HEADER} stroke="#cbd5e1" />

          {/* Row lines */}
          {activities.map((a, i) => (
            <line key={`r${a.id}`} x1={0} y1={HEADER + (i + 1) * ROW} x2={width} y2={HEADER + (i + 1) * ROW} stroke="#f1f5f9" />
          ))}

          {/* Today and required finish */}
          <line x1={x(today)} y1={HEADER - 6} x2={x(today)} y2={height} stroke="#dc2626" strokeDasharray="4 3" />
          <text x={x(today) + 3} y={HEADER - 8} fontSize={9} fill="#dc2626">
            Today
          </text>
          {job.finishBy && (
            <>
              <line x1={x(job.finishBy) + dw} y1={HEADER - 6} x2={x(job.finishBy) + dw} y2={height} stroke="#7c3aed" strokeDasharray="6 3" strokeWidth={1.5} />
              <text x={x(job.finishBy) + dw - 3} y={HEADER - 8} fontSize={9} fill="#7c3aed" textAnchor="end">
                Required finish
              </text>
            </>
          )}

          {/* Links */}
          {links.map((l) => {
            const pi = rowOf.get(l.predecessor_id);
            const si = rowOf.get(l.successor_id);
            if (pi === undefined || si === undefined) return null;
            const p = activities[pi]!;
            const s = activities[si]!;
            const fromEnd = l.link_type === "FS" || l.link_type === "FF";
            const toEnd = l.link_type === "FF" || l.link_type === "SF";
            const x1 = fromEnd ? x(p.finish) + (p.duration === 0 ? dw / 2 : dw) : x(p.start) + (p.duration === 0 ? dw / 2 : 0);
            const x2 = toEnd ? x(s.finish) + (s.duration === 0 ? dw / 2 : dw) : x(s.start) + (s.duration === 0 ? dw / 2 : 0);
            const y1 = yMid(pi);
            const y2 = yMid(si) + (si > pi ? -7 : 7);
            const crit = p.critical && s.critical;
            const elbow = fromEnd ? x1 + 5 : x1 - 5;
            const d = `M${x1},${y1} H${elbow} V${y2 + (si > pi ? -6 : 6)} H${x2} V${y2}`;
            return (
              <path
                key={l.id}
                d={d}
                fill="none"
                stroke={crit ? "#dc2626" : "#94a3b8"}
                strokeWidth={1}
                markerEnd={crit ? "url(#arrow-crit)" : "url(#arrow)"}
              />
            );
          })}

          {/* Bars */}
          {activities.map((a, i) => {
            const top = HEADER + i * ROW;
            const x0 = x(a.start);
            const x1 = x(a.finish) + dw;
            const fill = a.status === "done" ? "#94a3b8" : a.critical ? "#ef4444" : "#3b82f6";
            const tip = `${a.row}. ${a.title}\n${formatDay(a.start, true)} – ${formatDay(a.finish, true)} · ${a.duration} work day(s)\n${
              a.status === "done" ? "Done" : `${a.percent}% done · float ${Math.round(a.totalFloat)} day(s)${a.critical ? " · CRITICAL" : ""}`
            }${a.baselineFinish ? `\nBaseline finish ${formatDay(a.baselineFinish, true)}` : ""}`;
            return (
              <g key={a.id}>
                {a.baselineStart && a.baselineFinish && (
                  <rect x={x(a.baselineStart)} y={top + 25} width={Math.max(3, x(a.baselineFinish) + dw - x(a.baselineStart))} height={4} rx={1} fill="#9ca3af" opacity={0.8} />
                )}
                {a.status !== "done" && a.totalFloat > 0.5 && (
                  <line x1={x1} y1={top + 15} x2={x(a.lateFinish) + dw} y2={top + 15} stroke="#94a3b8" strokeWidth={1} strokeDasharray="2 2" />
                )}
                {a.duration === 0 ? (
                  <path
                    d={`M${x0 + dw / 2},${top + 7} l7,8 l-7,8 l-7,-8 z`}
                    fill={a.status === "done" ? "#94a3b8" : a.critical ? "#dc2626" : "#1e293b"}
                  >
                    <title>{tip}</title>
                  </path>
                ) : (
                  <g>
                    <rect x={x0} y={top + 8} width={Math.max(3, x1 - x0)} height={15} rx={3} fill={fill}>
                      <title>{tip}</title>
                    </rect>
                    {a.percent > 0 && a.status !== "done" && (
                      <rect x={x0} y={top + 8} width={Math.max(2, ((x1 - x0) * a.percent) / 100)} height={15} rx={3} fill="#0f172a" opacity={0.35} pointerEvents="none" />
                    )}
                  </g>
                )}
                {dw * (a.duration + 2) < 40 || a.duration === 0 ? (
                  <text x={x1 + 12} y={top + 20} fontSize={10} fill="#475569">
                    {a.duration === 0 ? formatDay(a.start).replace(/^\w+, /, "") : ""}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function GanttLegend() {
  const item = (swatch: React.ReactNode, label: string) => (
    <span className="flex items-center gap-1.5">
      {swatch}
      {label}
    </span>
  );
  const box = (color: string) => <span className="inline-block h-3 w-5 rounded-sm" style={{ background: color }} />;
  return (
    <div className="flex flex-wrap gap-4 px-4 py-2 text-xs text-slate-600">
      {item(box("#ef4444"), "Critical (no float)")}
      {item(box("#3b82f6"), "Has float")}
      {item(box("#94a3b8"), "Done")}
      {item(<span className="inline-block h-0 w-5 border-t border-dashed border-slate-400" />, "Float (can slip this far)")}
      {item(<span className="inline-block h-1 w-5 rounded-sm bg-gray-400" />, "Baseline")}
      {item(box("#fef3c7"), "Holiday")}
      {item(box("#dbeafe"), "Rain / lost day")}
      {item(box("#f1f5f9"), "Not a work day")}
    </div>
  );
}
