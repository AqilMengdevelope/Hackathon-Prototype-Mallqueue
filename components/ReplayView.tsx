"use client";

import { useEffect, useMemo, useState } from "react";
import { ZONE_LABEL, ZONES, isoMin, isoSec, useJSON, type CameraRecord, type Index, type Run, type RunEvent, type SummaryRow, type ZoneId } from "@/lib/data";
import { clock, confidenceWord, type Params } from "@/lib/interventions";
import { AlertCard } from "./AlertCard";
import { FloorPlan, type ZoneFeed } from "./FloorPlan";
import { BoothMap } from "./BoothMap";
import { IsoFloor } from "./IsoFloor";
import { OptionsTable } from "./OptionsTable";
import { QueueChart, type Marker, type Shade } from "./QueueChart";
import { Card, StatusPill, type Level } from "./ui";
import { LaunchOutcomes } from "./ResultsView";

const SCENARIO_NAME: Record<string, string> = {
  big_launch: "Big launch (walk-ins only)",
  busy_but_safe: "Busy but safe",
  stale_feed: "Big launch, camera drops out",
  small_launch: "Small launch",
};

const POLICY_HELP: Record<string, string> = {
  do_nothing: "Nobody acts. Shows what the rush does on its own.",
  reactive: "A person notices once the walkway is blocked and requests a counter about 10 min later.",
  fixed_cap_50: "A fixed rule: never more than 50 in the queue; later arrivals are turned away.",
  laluaniq: "Forecasts the spill, compares actions, and the supervisor approves the cheapest one in time.",
  laluaniq_constant_rate: "Jafaluan with the simple constant-rate forecast, to show why the launch-pattern forecast matters.",
};

const ACTION_NAME: Record<string, string> = {
  open_counter: "Second counter",
  timed_tickets: "Timed entry",
  reroute: "Reroute / move barriers",
  extra_floor_staff: "Extra floor staff",
  queue_cap: "Queue cap at 50",
};

/** Apply a user-triggered walkway camera drop to one record (stale for 3 min, then UNKNOWN; counts become null). */
function dropRecord(rec: CameraRecord, minutesDown: number, frozenTs: string): CameraRecord {
  return {
    ...rec,
    waiting: null,
    arrivals: null,
    passing_through: null,
    passage_overlap_s: null,
    last_frame_ts: frozenTs,
    feed_status: minutesDown < 3 ? "stale" : "unknown",
    confidence: minutesDown < 3 ? 0.2 : 0,
  };
}

function eventLine(e: RunEvent, policyLabel: string): { icon: string; text: string; level: Level } | null {
  const name = e.action ? (ACTION_NAME[e.action.type] ?? e.action.type) : "";
  switch (e.event) {
    case "alert_raised":
      return { icon: "▲", level: "watch", text: e.text ?? `Alert: ${e.reason ?? "walkway at risk"}` };
    case "alert_cleared":
      return { icon: "✓", level: "ok", text: "Alert cleared" };
    case "action_ordered":
      if (e.action?.type === "queue_cap") return { icon: "■", level: "unknown", text: "Fixed rule in force: queue capped at 50" };
      return e.action?.release
        ? { icon: "↓", level: "unknown", text: `Stand down ${name.toLowerCase()}: ${e.reason ?? "queue calm"}` }
        : { icon: "✔", level: "ok", text: `${policyLabel}: ${name} requested, in place by ${e.effective ? clock(isoMin(e.effective)) : "?"}` };
    case "action_effective":
      if (e.action?.type === "queue_cap") return null;
      return e.action?.release ? { icon: "↓", level: "unknown", text: `${name} stood down` } : { icon: "●", level: "ok", text: `${name} in place` };
    case "sold_out":
      return { icon: "■", level: "unknown", text: "Last unit sold" };
    case "sold_out_announced":
      return { icon: "■", level: "unknown", text: "Sold out announced; people still waiting are told" };
    default:
      return null;
  }
}

export function ReplayView({ index, params, summary, active = true, replayEntry = 0 }: {
  index: Index;
  params: Params;
  summary: SummaryRow[];
  active?: boolean;
  replayEntry?: number;
}) {
  const [showOutcomes, setShowOutcomes] = useState(false);
  // Opening the main tab or a #replay link always starts on the replay view.
  useEffect(() => { setShowOutcomes(false); }, [replayEntry]);
  const [scenario, setScenario] = useState("big_launch");
  const [policy, setPolicy] = useState("laluaniq");
  const [t, setT] = useState(120); // minutes since 07:00
  const [playing, setPlaying] = useState(false);
  useEffect(() => { if (!active || showOutcomes) setPlaying(false); }, [active, showOutcomes]);
  const [speed, setSpeed] = useState(1);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [view,setView]=useState<"booths"|"iso"|"plan">("booths");
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{
    if(!expanded)return;
    const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false)};
    window.addEventListener("keydown",close);
    return ()=>window.removeEventListener("keydown",close);
  },[expanded]);

  const sc = index.scenarios[scenario];
  const [run] = useJSON<Run>(sc.runs[policy]);
  const [base] = useJSON<Run>(sc.runs.do_nothing);
  const startMin = Number(index.clock.start.slice(0, 2)) * 60 + Number(index.clock.start.slice(3, 5));
  const n = run?.truth.length ?? 420;
  const ti = Math.min(t, n - 1);

  useEffect(() => {
    if (!playing || !active || showOutcomes) return;
    const id = setInterval(() => {
      setT((x) => {
        if (x >= n - 1) {
          setPlaying(false);
          return x;
        }
        return x + 1;
      });
    }, 200 / speed);
    return () => clearInterval(id);
  }, [playing, speed, n, active, showOutcomes]);

  const derived = useMemo(() => {
    if (!run || !base) return null;
    const firstBlock = base.truth.findIndex((r) => r.walkway_blocked);
    const alertTimes = run.events.filter((e) => e.event === "alert_raised").map((e) => isoMin(e.time) - startMin);
    const rows = run.truth.map((r, i) => ({
      t: startMin + i,
      policy: r.queue,
      none: policy === "do_nothing" ? null : base.truth[i].queue,
      cap: r.queue_space,
    }));
    return { firstBlock, alertTimes, rows };
  }, [run, base, policy, startMin]);

  if (!run || !base || !derived) return <div className="p-10 text-center text-slate-500">Loading the replay…</div>;

  if (showOutcomes) return (
    <div className="space-y-4">
      <Card title={`Launch outcomes · ${SCENARIO_NAME[scenario] ?? scenario}`} label="SIMULATED" right={
        <button type="button" onClick={() => setShowOutcomes(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy hover:bg-slate-50">Back to replay</button>
      }>
        <p className="text-sm text-slate-600">Full-day results for this scenario, comparing the saved policies. Replay paused at <strong>{clock(startMin + ti)}</strong> · <strong>{index.policies[policy]}</strong>.</p>
        {dropAt !== null && <p className="mt-2 text-xs text-slate-500">The manual camera-drop control is a replay-only overlay; it does not recalculate these saved scenario outcomes.</p>}
      </Card>
      <LaunchOutcomes index={index} summary={summary} scenario={scenario} onScenarioChange={(next) => { setScenario(next); setDropAt(null); }} />
    </div>
  );

  const now = startMin + ti;
  const truth = run.truth[ti];

  // Camera records for this minute, with the user's camera drop applied.
  const recs: Record<ZoneId, CameraRecord> = {} as Record<ZoneId, CameraRecord>;
  for (const z of ZONES) {
    let r = run.records[ti * 4 + ZONES.indexOf(z)];
    if (r.zone !== z) r = run.records.find((x) => x.zone === z && isoMin(x.window_start) === now) as CameraRecord;
    if (z === "walkway" && dropAt !== null && ti >= dropAt) {
      const frozen = run.records[Math.max(0, dropAt - 1) * 4 + ZONES.indexOf("walkway")].last_frame_ts;
      r = dropRecord(r, ti - dropAt, frozen);
    }
    recs[z] = r;
  }
  const feeds = Object.fromEntries(
    ZONES.map((z) => {
      const r = recs[z];
      return [z, { status: r.feed_status, ageS: isoSec(r.window_end) - isoSec(r.last_frame_ts), lastClock: clockSec(r.last_frame_ts) } as ZoneFeed];
    }),
  ) as Record<ZoneId, ZoneFeed>;

  const floorState = {
                    inArea: truth.in_queue_area,
                    capacity: run.meta.queue_area_capacity,
                    extraSpaces: truth.queue_space - run.meta.queue_area_capacity,
                    spill: truth.spill,
                    loiterers: truth.loiterers,
                    secondLine: truth.second_line_at_entrance,
                    secondCounter: truth.second_counter,
                    spareCounter: true,
                    timedTickets: truth.timed_tickets,
                    passing: truth.walkway_passing,
                    walkwayUnknown: feeds.walkway.status !== "live",
                    queueUnknown: feeds.queue_area.status !== "live",
                    entranceUnknown: feeds.entrance.status !== "live",
                    tick: ti,
                  };
  const counterStatus=truth.stock_left===0?"Sold out":truth.served_per_min===0?"Before opening":undefined;

  // Alert state at this minute.
  const past = run.events.filter((e) => isoMin(e.time) <= now);
  const lastRaise = [...past].reverse().find((e) => e.event === "alert_raised");
  const lastClear = [...past].reverse().find((e) => e.event === "alert_cleared");
  const alertOn = !!lastRaise && (!lastClear || isoMin(lastClear.time) < isoMin(lastRaise.time));
  const decision = [...run.decisions].reverse().find((d) => isoMin(d.time) <= now) ?? null;
  const walkLive = recs.walkway.feed_status === "live";
  const walkSeen = recs.walkway.waiting;
  const blockedSeen = walkLive && (walkSeen ?? 0) > run.meta.walkway_blocked_spill;
  const entranceStanding = truth.entrance_standing;
  const entranceBusy = entranceStanding >= run.meta.entrance_congested_people;
  const policyLabel = index.policies[policy];
  const inPlace = [
    truth.timed_tickets && "timed entry",
    truth.second_counter && "second counter",
    truth.reroute && "rerouted barriers",
    truth.queue_cap !== null && `queue cap ${truth.queue_cap}`,
  ].filter(Boolean) as string[];

  let level: Level = "ok";
  let heading = "Walkway clear";
  let text = `${clock(now)} · Queue area · ${Math.round(recs.queue_area.waiting ?? 0)} waiting in a space for ${truth.queue_space}. No spill forecast.`;
  if (!walkLive) {
    level = "unknown";
    heading = "Walkway camera down";
    text = `${clock(now)} · Walkway · Camera ${recs.walkway.feed_status.toUpperCase()}. Last usable observation ${feeds.walkway.lastClock} (${Math.round(
      feeds.walkway.ageS ?? 0,
    )} s ago). The walkway count is UNKNOWN, not zero: staff please confirm the walkway.`;
  } else if (blockedSeen) {
    level = "alert";
    heading = "Walkway blocked";
    text = `${clock(now)} · Walkway · ${walkSeen} people queuing in the walkway (over ${run.meta.walkway_blocked_spill}). ${
      alertOn && lastRaise?.text ? "" : policy === "reactive" ? "Reactive management responds only now." : ""
    }`;
  } else if (alertOn && lastRaise) {
    level = "watch";
    heading = "Forecast alert";
    text = lastRaise.text ?? decision?.alert ?? lastRaise.reason ?? "Queue forecast to reach the walkway.";
  } else if (inPlace.length) {
    heading = `Walkway clear · ${inPlace.join(", ")} in place`;
  }
  if (entranceBusy && level !== "alert") {
    level = level === "unknown" ? "unknown" : "watch";
    heading += " · entrance congested";
  }

  const markers: Marker[] = [];
  if (policy !== "do_nothing" && derived.firstBlock >= 0)
    markers.push({ x: startMin + derived.firstBlock, label: `Blocked if nobody acts ${clock(startMin + derived.firstBlock)}`, color: "#dc3c3d", position: "insideTopRight" });
  if (derived.alertTimes.length) markers.push({ x: startMin + derived.alertTimes[0], label: `Alert ${clock(startMin + derived.alertTimes[0])}`, color: "#0b1f3a", position: "insideTopLeft" });
  const shades: Shade[] = [];
  if (run.meta.dropout) shades.push({ x1: startMin + run.meta.dropout.start, x2: startMin + run.meta.dropout.end, label: "camera down" });
  if (dropAt !== null) shades.push({ x1: startMin + dropAt, x2: startMin + n - 1, label: "walkway camera down" });

  const history = past.map((e) => ({ e, line: eventLine(e, policyLabel) })).filter((x) => x.line) as { e: RunEvent; line: NonNullable<ReturnType<typeof eventLine>> }[];
  if (run.meta.dropout && now >= startMin + run.meta.dropout.start)
    history.push({
      e: { time: run.meta.dropout.start_time, event: "dropout" },
      line: { icon: "○", level: "unknown", text: `Walkway camera stopped: zone UNKNOWN until ${clock(startMin + run.meta.dropout.end)}; staff asked to confirm` },
    });
  history.sort((a, b) => isoMin(a.e.time) - isoMin(b.e.time));

  // Before / after check for each action that took effect: walkway and entrance, vs the same minute if nobody acted.
  const checks = run.events
    .filter((e) => e.event === "action_effective" && !e.action?.release && e.action?.type !== "queue_cap")
    .map((e) => {
      const at = isoMin(e.time) - startMin;
      const later = at + 15;
      const ordered = run.events.find((o) => o.event === "action_ordered" && o.action?.type === e.action?.type && !o.action?.release && isoMin(o.time) <= isoMin(e.time));
      const before = ordered ? isoMin(ordered.time) - startMin : at;
      return { e, before, later, ready: later <= ti };
    });

  const scenarios = Object.keys(index.scenarios);
  const policies = [...index.main_policies, "laluaniq_constant_rate"];
  const jumps: { label: string; to: number }[] = [];
  if (derived.alertTimes.length) jumps.push({ label: "First alert", to: Math.max(0, derived.alertTimes[0] - 1) });
  if (derived.firstBlock >= 0) jumps.push({ label: "When it would block", to: derived.firstBlock });
  if (run.meta.dropout) jumps.push({ label: "Camera drop", to: run.meta.dropout.start + 1 });
  jumps.push({ label: "Opening 10:00", to: 180 });

  return (
    <div className="space-y-4" data-replay-scenario={scenario}>
      <Card title="Replay a launch day" label="REPLAY · SIMULATED">
        <p className="mb-3 text-sm text-slate-600">Compare saved policies across a full launch day. Use Decision Desk to try an intervention at the current minute.</p>
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-sm">
            <span className="block text-[11px] uppercase tracking-wide text-slate-500">Scenario</span>
            <select value={scenario} onChange={(e) => (setScenario(e.target.value), setDropAt(null))} className="mt-0.5 rounded-md border border-slate-300 bg-white px-2 py-1.5 font-medium">
              {scenarios.map((s) => (
                <option key={s} value={s}>
                  {SCENARIO_NAME[s] ?? s}
                </option>
              ))}
            </select>
          </label>
          <div className="text-sm">
            <span className="block text-[11px] uppercase tracking-wide text-slate-500">Who manages the queue</span>
            <div className="mt-0.5 flex flex-wrap gap-1">
              {policies.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPolicy(p)}
                  aria-pressed={p === policy}
                  data-replay-policy={p}
                  className={`rounded-md border px-2.5 py-1.5 text-sm ${p === policy ? "border-navy bg-navy font-semibold text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                >
                  {p === "laluaniq_constant_rate" ? "Jafaluan, simple forecast" : index.policies[p]}
                </button>
              ))}
            </div>
          </div>
          <p className="max-w-md text-xs text-slate-600">
            <span className="font-semibold text-slate-800">{SCENARIO_NAME[scenario]}:</span> {sc.description} <br />
            <span className="font-semibold text-slate-800">{policyLabel}:</span> {POLICY_HELP[policy]}
          </p>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setPlaying(!playing)} className="w-24 rounded-md bg-navy px-3 py-2 text-sm font-semibold text-white hover:bg-navy-2">
            {playing ? "❚❚ Pause" : "▶ Play"}
          </button>
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" aria-label="Speed">
            <option value={1}>5 min/s</option>
            <option value={3}>15 min/s</option>
          </select>
          <button type="button" onClick={() => { setPlaying(false); setExpanded(false); setShowOutcomes(true); }} className="rounded-md border border-navy bg-white px-3 py-2 text-sm font-semibold text-navy hover:bg-slate-50">View outcomes</button>
          <div className="tabular w-20 text-lg font-semibold text-navy">{clock(now)}</div>
          <input type="range" min={0} max={n - 1} value={ti} aria-valuetext={clock(now) ?? undefined} onChange={(e) => setT(Number(e.target.value))} className="min-w-48 flex-1" aria-label="Time" />
          <div className="flex flex-wrap gap-1">
            {jumps.map((j) => (
              <button key={j.label} type="button" onClick={() => (setT(j.to), setPlaying(false))} className="rounded-full border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50">
                {j.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setDropAt(dropAt === null ? ti : null)}
              className={`rounded-full border px-2.5 py-1 text-xs ${dropAt === null ? "border-alert text-alert-ink hover:bg-alert-soft" : "border-slate-300 text-slate-700"}`}
            >
              {dropAt === null ? "Drop walkway camera now" : "Restore walkway camera"}
            </button>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <AlertCard
            level={level}
            heading={heading}
            text={text}
            label="REPLAY · SIMULATED"
            facts={[
              { k: "Zone", v: !walkLive ? "Walkway" : blockedSeen ? "Walkway" : "Queue area" },
              { k: "In queue now", v: truth.queue },
              { k: "In walkway", v: walkLive ? (walkSeen ?? 0) : "UNKNOWN" },
              { k: "Entrance", v: feeds.entrance.status === "live" ? `${recs.entrance.waiting ?? 0} standing${entranceBusy ? " ▲" : ""}` : "UNKNOWN" },
            ]}
          />
          <section className={"bf-replay"+(expanded?" bf-expanded":"")} aria-label="Replay floor map">
            <header><div><h2>{view==="booths"?"Booth map":view==="iso"?"Queue 3D":"Floor plan"} · {clock(now)}</h2>
            <span>{policyLabel} · Simulated replay</span></div>
            <button className="bf-expand" onClick={()=>setExpanded(!expanded)}>{expanded?"Close map":"Expand map"}</button></header>
            {view==="booths"?<BoothMap s={floorState} counterStatus={counterStatus} onClose={()=>setExpanded(false)}/>:
              view==="iso"?<IsoFloor s={floorState}/>:<FloorPlan s={{...floorState,feeds}}/>}
            <div className="bf-replay-foot">
              <div className="bf-views">{(["booths","iso","plan"] as const).map(v=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v==="booths"?"Booth map":v==="iso"?"Queue 3D":"2D plan"}</button>)}</div>
              <span>Blue · queue　 Green · passing　 Orange · overflow　 Grey · gathering</span>
              <p>Map counts follow the simulated day. The camera table shows sensor estimates.</p>
              {expanded&&<div className="bf-replay-transport">
                <button className="bf-expand" onClick={()=>setPlaying(!playing)}>{playing?"Pause replay":"Play replay"}</button><strong>{clock(now)}</strong>
                <input aria-label="Expanded replay time" type="range" min={0} max={n-1} value={ti} onChange={e=>{setPlaying(false);setT(+e.target.value)}}/>
                <button className="bf-expand" onClick={()=>{setPlaying(false);setT(180)}}>Opening 10:00</button>
              </div>}
            </div>
            {truth.timed_tickets && (
              <p className="mt-2 text-xs text-slate-600">
                Timed entry: {truth.deferred_waiting} people holding a return time · {truth.slots_left_to_issue ?? 0} return times left before it&apos;s sold out ·{" "}
                {truth.stock_left} units left.
              </p>
            )}
          </section>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <Card title="What the cameras report" label="REPLAY · SIMULATED" right={<span className="text-xs text-slate-500">window {clock(now)}–{clock(now + 1)}</span>}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="py-1.5 font-medium">Zone</th>
                  <th className="py-1.5 text-right font-medium">Waiting</th>
                  <th className="py-1.5 text-right font-medium">Arrivals</th>
                  <th className="py-1.5 text-right font-medium">Passing</th>
                  <th className="py-1.5 text-right font-medium">Overlap</th>
                  <th className="py-1.5 pl-3 font-medium">Feed</th>
                </tr>
              </thead>
              <tbody>
                {ZONES.map((z) => {
                  const r = recs[z];
                  const f = feeds[z];
                  const u = (v: number | null, suffix = "") => (v === null ? <span className="font-semibold text-alert-ink">UNKNOWN</span> : `${v}${suffix}`);
                  return (
                    <tr key={z} className="tabular border-b border-slate-100">
                      <td className="py-1.5 font-medium text-slate-800">{ZONE_LABEL[z]}</td>
                      <td className="py-1.5 text-right">{u(r.waiting)}</td>
                      <td className="py-1.5 text-right">{r.waiting === null ? "–" : u(r.arrivals)}</td>
                      <td className="py-1.5 text-right">{r.waiting === null ? "–" : u(r.passing_through)}</td>
                      <td className="py-1.5 text-right">{r.waiting === null ? "–" : u(r.passage_overlap_s === null ? null : Math.round(r.passage_overlap_s), " s")}</td>
                      <td className="py-1.5 pl-3 text-xs">
                        <StatusPill level={f.status === "live" ? "ok" : "unknown"}>
                          {f.status === "live" ? `${Math.round(f.ageS ?? 0)} s · ${confidenceWord(r.confidence)}` : `${f.status.toUpperCase()} · last ${f.lastClock}`}
                        </StatusPill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">
              Arrivals, people waiting and people passing through are separate measures. Overlap is seconds per minute that queuers stand in the through-route. A
              dropped feed shows UNKNOWN with its last usable time, never zero.
            </p>
          </Card>

          <Card title="Event history" label="REPLAY · SIMULATED">
            {history.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing yet at {clock(now)}.</p>
            ) : (
              <ol className="max-h-64 space-y-2 overflow-y-auto pr-1 text-sm">
                {history.map(({ e, line }, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="tabular w-16 shrink-0 text-slate-500">{clock(isoMin(e.time))}</span>
                    <span className="text-slate-800">{line.text}</span>
                  </li>
                ))}
              </ol>
            )}
            {checks.length > 0 && (
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                <div className="text-[11px] uppercase tracking-wide text-slate-500">Check after acting: walkway and entrance</div>
                {checks.map((c) => {
                  const name = ACTION_NAME[c.e.action?.type ?? ""] ?? c.e.action?.type;
                  if (!c.ready) return <p key={c.e.time} className="text-xs text-slate-500">{name}: check due at {clock(startMin + c.later)}.</p>;
                  const b0 = run.truth[c.before];
                  const a1 = run.truth[c.later];
                  const n1 = base.truth[c.later];
                  const ok = a1.spill <= run.meta.walkway_blocked_spill && a1.entrance_standing < run.meta.entrance_congested_people;
                  return (
                    <div key={c.e.time} className="rounded-md border border-slate-200 p-2.5 text-xs">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-semibold text-slate-900">
                          {name}: {clock(startMin + c.before)} → {clock(startMin + c.later)}
                        </span>
                        <StatusPill level={ok ? "ok" : "alert"}>{ok ? "Walkway + entrance clear" : "Still a problem"}</StatusPill>
                      </div>
                      <table className="tabular w-full">
                        <tbody>
                          <tr>
                            <td className="text-slate-500">In the walkway</td>
                            <td className="text-right">{b0.spill} → {a1.spill}</td>
                            <td className="pl-3 text-right text-slate-500">if nobody acted: {policy === "do_nothing" ? "–" : n1.spill}</td>
                          </tr>
                          <tr>
                            <td className="text-slate-500">Standing at the entrance</td>
                            <td className="text-right">{b0.entrance_standing} → {a1.entrance_standing}</td>
                            <td className="pl-3 text-right text-slate-500">if nobody acted: {policy === "do_nothing" ? "–" : n1.entrance_standing}</td>
                          </tr>
                          <tr>
                            <td className="text-slate-500">Queue length</td>
                            <td className="text-right">{b0.queue} → {a1.queue}</td>
                            <td className="pl-3 text-right text-slate-500">if nobody acted: {policy === "do_nothing" ? "–" : n1.queue}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      <Card title="Queue length through the day" label="REPLAY · SIMULATED" right={<span className="text-xs text-slate-500">store opens {clock(startMin + 180)}</span>}>
        <QueueChart
          data={derived.rows}
          series={[
            { key: "policy", name: `${policyLabel}: queue`, color: "#257de0", width: 2.5 },
            ...(policy !== "do_nothing" ? [{ key: "none", name: "If nobody acts (same arrivals)", color: "#8b95a5", dash: "6 4" }] : []),
          ]}
          capacityKey="cap"
          markers={markers}
          shades={shades}
          nowX={now}
          height={260}
        />
        <p className="mt-1 text-xs text-slate-500">
          Above the dashed capacity line the queue stands in the walkway. Both lines use the same simulated arrivals (people who give up and leave make the
          do-nothing line flatten, not the walkway any clearer).
        </p>
      </Card>

      {decision && (
        <Card title={`Options Jafaluan compared at ${decision.now_clock}`} label="REPLAY · SIMULATED" right={decision.approved ? <span className="text-xs text-slate-600">Supervisor approved: <b>{decision.approved}</b></span> : null}>
          <OptionsTable options={decision.options} recommendedIds={decision.recommendation.ids} noSpill={decision.reach_at_clock === null} />
          <p className="mt-2 text-sm text-slate-700">{decision.recommendation.why}</p>
        </Card>
      )}
    </div>
  );
}

function clockSec(iso: string): string {
  return `${clock(isoMin(iso))?.replace(/ (am|pm)$/, "")}:${iso.slice(17, 19)} ${Number(iso.slice(11, 13)) < 12 ? "am" : "pm"}`;
}
