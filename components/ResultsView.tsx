"use client";

import { useState } from "react";
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Index, SummaryRow } from "@/lib/data";
import { KaizenView } from "./KaizenView";
import { Card } from "./ui";

const SCENARIO_NAME: Record<string, string> = {
  big_launch: "Big launch (walk-ins only)",
  stale_feed: "Big launch, camera drops out",
  busy_but_safe: "Busy but safe",
  small_launch: "Small launch",
};

const TAKEAWAY: Record<string, string> = {
  big_launch:
    "A fixed cap keeps the aisle clear but turns away 729 people and serves 447. Timed entry also keeps the aisle clear and serves 600.",
  stale_feed:
    "Same rush with the walkway camera down for 10 minutes. Jafaluan shows the walkway as UNKNOWN (never zero), asks staff to confirm, and the result holds.",
  busy_but_safe: "A crowded day with groups chatting near the entrance. The queue never fills its area, so Jafaluan raises no alert. The fixed cap turns people away for nothing.",
  small_launch:
    "An honest tie: nothing spills. Jafaluan opens a counter it didn't need (one false alert, RM80). The fixed cap turns 21 people away. Doing nothing is fine here.",
};

function MetricBars({ title, rows, metric, unit, labels }: { title: string; rows: SummaryRow[]; metric: keyof SummaryRow; unit: string; labels: Record<string, string> }) {
  const data = rows.map((r) => ({ name: labels[r.policy] ?? r.policy, value: (r[metric] as number | null) ?? 0, missing: r[metric] === null }));
  return (
    <div>
      <div className="mb-1 text-sm font-semibold text-navy">{title}</div>
      <ResponsiveContainer width="100%" height={36 * data.length + 10}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }} barCategoryGap={8}>
          <XAxis type="number" hide domain={[0, "dataMax"]} />
          <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 12, fill: "#334155" }} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: "#f1f5f9" }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow">
                  {payload[0].payload.name}: <b>{payload[0].payload.missing ? "no alert" : `${payload[0].value} ${unit}`}</b>
                </div>
              ) : null
            }
          />
          <Bar dataKey="value" fill="#257de0" radius={[0, 4, 4, 0]} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" fontSize={12} fill="#0f172a" formatter={(v) => `${v}`} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** The legacy #results destination is now dedicated to booth layouts. */
export function ResultsView({ index }: { index: Index }) {
  return <KaizenView index={index} />;
}

/** Shared scenario is owned by ReplayView; the saved outcome figures are unchanged. */
export function LaunchOutcomes({ index, summary, scenario, onScenarioChange }: {
  index: Index;
  summary: SummaryRow[];
  scenario: string;
  onScenarioChange: (scenario: string) => void;
}) {
  const [mobilePolicy, setMobilePolicy] = useState("laluaniq");
  const order = ["do_nothing", "reactive", "fixed_cap_50", "laluaniq", "laluaniq_constant_rate"];
  const labels: Record<string, string> = { ...index.policies, laluaniq_constant_rate: "Jafaluan, simple forecast" };
  const rows = order.map((p) => summary.find((r) => r.scenario === scenario && r.policy === p)).filter(Boolean) as SummaryRow[];
  const main = rows.filter((r) => ["reactive", "fixed_cap_50", "laluaniq"].includes(r.policy));
  const managed = rows.find(row => row.policy === "laluaniq");
  const fmtWarn = (v: number | null) => (v === null ? "–" : v < 0 ? `${v} (late)` : `${v}`);

  return (
    <div className="space-y-4" data-outcome-scenario={scenario}>
      <Card
        title="Same arrivals, different management"
        right={
          <div className="flex flex-wrap gap-1">
            {Object.keys(index.scenarios).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === scenario}
                onClick={() => onScenarioChange(s)}
                className={`rounded-md border px-2.5 py-1 text-sm ${s === scenario ? "border-navy bg-navy font-semibold text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
              >
                {SCENARIO_NAME[s] ?? s}
              </button>
            ))}
          </div>
        }
      >
        <p className="mb-4 max-w-4xl text-[15px] text-slate-800">{TAKEAWAY[scenario]}</p>
        {managed && <p className="mb-4 rounded-lg bg-slate-50 p-3"><strong>Jafaluan · simulated:</strong> {managed.turned_away_by_cap + managed.told_no_slots_left} turned away. {managed.deferred} given a later time; {managed.deferred - managed.deferred_no_show} modelled returns and {managed.deferred_no_show} no-shows.</p>}
        <div className="grid gap-6 md:grid-cols-3">
          <MetricBars title="Walkway blocked (minutes)" rows={main} metric="walkway_blocked_min" unit="min" labels={labels} />
          <MetricBars title="Second-counter minutes" rows={main} metric="extra_counter_min" unit="min" labels={labels} />
          <MetricBars title="Customers served" rows={main} metric="served" unit="people" labels={labels} />
        </div>
      </Card>

      <Card title="All the numbers">
        <p className="mb-3 text-sm">Average wait here is for the single launch queue. Layout &amp; Kaizen spreads the same incoming demand across 40 booths.</p>
        <label className="mb-2 flex items-center gap-2 text-sm md:hidden">View policy
          <select className="rounded border p-2" value={mobilePolicy} onChange={event => setMobilePolicy(event.target.value)}>
            {rows.map(row => <option key={row.policy} value={row.policy}>{labels[row.policy]}</option>)}
          </select>
        </label>
        <div className="overflow-x-auto">
          <table className="outcome-table tabular w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-right text-[11px] uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3 text-left font-medium">Policy</th>
                <th className="py-2 pr-3 font-medium">Walkway blocked min</th>
                <th className="py-2 pr-3 font-medium">Warning min</th>
                <th className="py-2 pr-3 font-medium">2nd counter min</th>
                <th className="py-2 pr-3 font-medium">Cost</th>
                <th className="py-2 pr-3 font-medium">Max queue</th>
                <th className="py-2 pr-3 font-medium">Avg wait</th>
                <th className="py-2 pr-3 font-medium">Served</th>
                <th className="py-2 pr-3 font-medium">Turned away</th>
                <th className="py-2 pr-3 font-medium">Return times</th>
                <th className="py-2 pr-3 font-medium">Left the queue</th>
                <th className="py-2 pr-3 font-medium">Entrance congested min</th>
                <th className="py-2 pr-3 font-medium">False alerts</th>
                <th className="py-2 font-medium">Missed spills</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.policy} data-policy={r.policy} data-mobile-selected={r.policy === mobilePolicy} className={`border-b border-slate-100 text-right ${r.policy === "laluaniq" ? "bg-cyan-50/60 font-semibold" : ""}`}>
                  <td data-label="Policy" className="py-2 pr-3 text-left">{labels[r.policy]}</td>
                  <td data-label="Walkway blocked min" className="py-2 pr-3">{r.walkway_blocked_min}</td>
                  <td data-label="Warning min" className="py-2 pr-3">{fmtWarn(r.warning_time_min)}</td>
                  <td data-label="2nd counter min" className="py-2 pr-3">{r.extra_counter_min}</td>
                  <td data-label="Cost" className="py-2 pr-3">RM{r.action_cost_rm}</td>
                  <td data-label="Max queue" className="py-2 pr-3">{r.max_queue}</td>
                  <td data-label="Avg wait" className="py-2 pr-3">{r.avg_wait_min} min</td>
                  <td data-label="Served" className="py-2 pr-3">{r.served}</td>
                  <td data-label="Turned away" className="py-2 pr-3">{r.turned_away_by_cap + (r.told_no_slots_left ?? 0)}</td>
                  <td data-label="Return times" className="py-2 pr-3">{r.deferred}</td>
                  <td data-label="Left the queue" className="py-2 pr-3">{r.people_who_left_queue}</td>
                  <td data-label="Entrance congested min" className="py-2 pr-3">{r.entrance_congested_min}</td>
                  <td data-label="False alerts" className="py-2 pr-3">{r.false_alerts}</td>
                  <td data-label="Missed spills" className="py-2">{r.missed_spills}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 space-y-1 text-xs text-slate-600">
          <li>Warning: minutes between the first alert and the first blocked minute if nobody acts. Negative means the alert came after the walkway was blocked.</li>
          <li>Turned away: the fixed cap&apos;s rejections, plus people told it was sold out because every unit left was already spoken for.</li>
          <li>Return times: people given a later time to come back (timed entry), counted separately from people turned away.</li>
          <li>Left the queue: people who saw the queue and left, or gave up waiting. A count, not lost sales.</li>
        </ul>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="What Jafaluan keeps, and why" label={null}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>
              <b>Kept:</b> counts per zone per minute (waiting, arrivals, passing through, seconds of walkway overlap), the camera&apos;s last frame time, feed status
              and confidence.
            </li>
            <li>
              <b>Why:</b> the forecast needs recent counts, the dashboard needs to show how fresh they are, and the event history lets the mall review each decision
              afterwards.
            </li>
            <li>
              <b>Never kept:</b> video, images, faces or anything that identifies a person. Counting happens on the camera side; only aggregate numbers are sent.
            </li>
            <li>
              <b>Event history:</b> alerts, approvals and before/after checks, for after-action review. The mall sets how long it is kept.
            </li>
          </ul>
        </Card>
        <Card title="Where the numbers come from" label={null}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>All results here are <b>SIMULATED</b>: a fixed-seed simulator replays each day minute by minute with the same arrivals for every policy.</li>
            <li>Costs, setup times and service rates are illustrative and set in one config file.</li>
            <li>
              5G&apos;s role: portable cameras send timestamped counts from a temporary site without cabling, and every zone shows how old its last count is. We do not
              claim measured 5G gains.
            </li>
            <li>Still to validate: counting accuracy on a labelled clip, and a venue pilot for real-world impact.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
