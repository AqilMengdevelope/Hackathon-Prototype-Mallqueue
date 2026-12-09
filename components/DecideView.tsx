"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import {
  alertText,
  clock,
  effectsOf,
  enabledActions,
  evaluateOptions,
  project,
  toMin,
  type Effect,
  type Params,
} from "@/lib/interventions";
import { BoothMap } from "./BoothMap";
import { IsoFloor, PEOPLE } from "./IsoFloor";
import { FloorPlan } from "./FloorPlan";
import { OptionsTable } from "./OptionsTable";
import { Pipeline, type Stage } from "./Pipeline";
import { QueueChart } from "./QueueChart";
import { TimedEntryPanel } from "./TimedEntryPanel";
import { DataLabel, StatusPill, Toggle, type Level } from "./ui";

type Approval = { ids: string[]; at: number };

const PREVIEW = 40; // minutes ahead the 3D view can preview

const NEED_LABELS: { key: string; label: string; hint: string }[] = [
  { key: "staff", label: "Floor staff free", hint: "needed for a counter or timed entry" },
  { key: "spare_counter", label: "Spare counter", hint: "a second till that can open" },
  { key: "extra_space", label: "Extra space approved", hint: "barriers can move to add 10 spaces" },
  { key: "return_slots", label: "Return cards ready", hint: "visitors can leave and come back" },
];

function NumberField({ label, value, onChange, min, max, unit }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; unit?: string }) {
  return (
    <label className="block">
      <span className="text-[11px] uppercase tracking-wide text-slate-500">{label}</span>
      <div className="mt-0.5 flex items-center gap-1">
        <button type="button" className="h-8 w-8 rounded border border-slate-300 text-slate-700 hover:bg-slate-50" onClick={() => onChange(Math.max(min, value - 1))} aria-label={`Decrease ${label}`}>
          −
        </button>
        <input
          type="number"
          className="tabular h-8 w-16 rounded border border-slate-300 text-center text-sm font-semibold"
          value={value}
          min={min}
          max={max}
          onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || 0)))}
        />
        <button type="button" className="h-8 w-8 rounded border border-slate-300 text-slate-700 hover:bg-slate-50" onClick={() => onChange(Math.min(max, value + 1))} aria-label={`Increase ${label}`}>
          +
        </button>
        {unit && <span className="text-xs text-slate-500">{unit}</span>}
      </div>
    </label>
  );
}

const Icon = {
  people: "M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8",
  trend: "M22 7l-8.5 8.5-5-5L2 17M16 7h6v6",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2",
  timer: "M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 10v4l2 2M9 2h6",
  sliders: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
  pin: "M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  antenna: "M5 8a9 9 0 0 1 14 0M8 11a5 5 0 0 1 8 0M12 14v8M9 22h6",
  skip: "M5 5l7 7-7 7zM13 5l7 7-7 7z",
  arrow: "M5 12h14M13 6l6 6-6 6",
};

function Svg({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function Kpi({ icon, label, value, unit, sub, tone = "ink" }: { icon: string; label: string; value: string; unit?: string; sub: string; tone?: "ink" | "ok" | "watch" | "alert" }) {
  const color = tone === "ok" ? "text-ok-ink" : tone === "watch" ? "text-watch-ink" : tone === "alert" ? "text-alert-ink" : "text-navy";
  return (
    <div className="px-5 py-3">
      <div className="flex items-center gap-2 text-sm text-slate-600">
        <Svg d={icon} />
        {label}
      </div>
      <div className={`tabular mt-1 text-3xl font-bold tracking-tight ${color}`}>
        {value}
        {unit && <span className="ml-1 text-xl font-medium text-slate-500">{unit}</span>}
      </div>
      <div className="mt-1 text-sm text-slate-500">{sub}</div>
    </div>
  );
}

export function DecideView({ params }: { params: Params }) {
  const b = params.baseline_example;
  const now0 = toMin(b.now);
  const acts = useMemo(() => enabledActions(params), [params]);
  const admit = acts.timed_tickets?.effect.admit_per_min ?? 3;

  const [waiting0, setWaiting0] = useState(b.waiting);
  const [capacity, setCapacity] = useState(b.capacity);
  const [arrivals, setArrivals] = useState(b.arrivals_per_min);
  const [served, setServed] = useState(b.served_per_min);
  const [avail, setAvail] = useState<Record<string, boolean>>({ ...params.availability });
  const [walkwayDownAt, setWalkwayDownAt] = useState<number | null>(null);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState(0);
  const [mode, setMode] = useState<"none" | "plan">("none");
  const [showControls, setShowControls] = useState(false);
  const [view, setView] = useState<"booths"|"iso"|"plan">("booths");
  const [expanded,setExpanded]=useState(false);
  // A manager's local UI choice is not the shared booking-service approval.
  const [showTimedEntry, setShowTimedEntry] = useState(false);
  const timedChoiceRef = useRef<HTMLDivElement>(null);
  const timedEntryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try { setShowTimedEntry(sessionStorage.getItem("jafaluan_timed_entry_controls") === "shown"); } catch { /* Storage may be disabled. */ }
  }, []);
  const chooseTimedEntry = () => {
    setShowTimedEntry(true);
    try { sessionStorage.setItem("jafaluan_timed_entry_controls", "shown"); } catch { /* The in-memory choice still works. */ }
  };
  const hideTimedEntry = () => {
    setShowTimedEntry(false);
    try { sessionStorage.removeItem("jafaluan_timed_entry_controls"); } catch { /* Hiding never modifies shared bookings. */ }
  };
  useEffect(() => {
    if (showTimedEntry) timedEntryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [showTimedEntry]);
  useEffect(()=>{
    if(!expanded)return;
    const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false)};
    window.addEventListener("keydown",close);
    return ()=>window.removeEventListener("keydown",close);
  },[expanded]);
  const optionsRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);

  const rush = b.rush_min;
  const horizon = Math.max(rush - elapsed, 10);

  const m = useMemo(() => {
    const effectsAll: Effect[] = approvals.flatMap((a) => effectsOf(a.ids, acts, a.at));
    const history = elapsed > 0 ? project(waiting0, capacity, arrivals, served, elapsed, now0, null, effectsAll) : null;
    const waitingNow = history ? history.queue[elapsed - 1] : waiting0;
    const now = now0 + elapsed;
    const shifted = effectsAll.map((e) => ({ ...e, from: e.from - elapsed }));
    const approvedIds = approvals.flatMap((a) => a.ids);
    const result = evaluateOptions(
      { now, waiting: waitingNow, capacity, arrivals, served_per_min: served, rush_min: horizon, effects: shifted },
      params,
      avail,
      approvedIds,
    );
    const activeNow = shifted.filter((e) => e.from <= 0);
    const spaceNow = capacity + activeNow.reduce((s, e) => s + (e.extra_spaces ?? 0), 0);
    const servedNow = served + activeNow.reduce((s, e) => s + (e.extra_served_per_min ?? 0), 0);
    const ticketsNow = activeNow.some((e) => e.admit_per_min !== undefined);
    const counterNow = activeNow.some((e) => (e.extra_served_per_min ?? 0) > 0);
    return { effectsAll, waitingNow, now, shifted, result, spaceNow, servedNow, ticketsNow, counterNow, approvedIds };
  }, [approvals, acts, elapsed, waiting0, capacity, arrivals, served, now0, params, avail, horizon]);

  const { result } = m;
  const timedEntryOption = result.options.find((option) => option.id === "timed_tickets");
  const rec = result.recommendation;
  const recActs = rec.ids.filter((i) => i !== "wait");
  const focusIds = selected && selected !== "wait" ? [selected] : recActs;
  const planIds = approvals.length ? [] : focusIds; // once something is approved, the plan is what was approved
  const planLabel = approvals.length ? approvals.flatMap((a) => a.ids).map((i) => acts[i].label).join(" + ") : focusIds.map((i) => acts[i].label).join(" + ");

  // Both lines start at 2:15 pm, so the preview and the chart read the same numbers.
  const total = elapsed + Math.max(PREVIEW, horizon);
  const none = project(waiting0, capacity, arrivals, served, total, now0, null, []);
  const plan = project(waiting0, capacity, arrivals, served, total, now0, null, [...m.effectsAll, ...effectsOf(planIds, acts, elapsed)]);
  const hasPlan = approvals.length > 0 || planIds.length > 0;
  const at = (p: typeof none, k: number) => (k <= 0 ? waiting0 : p.queue[k - 1]);
  const capAt = (p: typeof none, k: number) => (k <= 0 ? capacity : p.capacity[k - 1]);

  const k = elapsed + preview;
  const shown = mode === "plan" && hasPlan ? plan : none;
  const qShown = at(shown, k);
  const capShown = capAt(shown, k);
  const effAt = (kk: number) => (mode === "plan" && hasPlan ? [...m.effectsAll, ...effectsOf(planIds, acts, elapsed)].filter((e) => kk >= e.from) : []);
  const activeShown = effAt(k - 1);
  const spillShown = Math.max(0, Math.round(qShown - capShown));

  const after = elapsed + PREVIEW;
  const qNone40 = Math.round(at(none, after));
  const qPlan40 = Math.round(at(plan, after));
  const beyond = Math.max(0, Math.round(at(plan, after) - capAt(plan, after)));
  const planReach = plan.reach_at;
  const planEffective = approvals.length
    ? now0 + Math.max(...approvals.map((a) => a.at + Math.max(...a.ids.map((i) => acts[i].setup_min))))
    : null;

  const walkStatus = walkwayDownAt !== null ? "unknown" : "live";
  const settingUp = planEffective !== null && m.now < planEffective;
  const monitoringPlan = approvals.length > 0 && rec.ids.includes("wait");
  const text = settingUp && walkStatus === "live" && result.reach_at === null
    ? `Approved · setup in progress until ${clock(planEffective)}. Keep monitoring the current queue.`
    : alertText(result, params, { freshnessS: walkStatus === "live" ? b.last_observation_s : null, confidence: null, walkwayStatus: walkStatus });
  const level: Level = rec.risk ? "alert" : settingUp || result.reach_at !== null ? "watch" : "ok";
  const net = (m.ticketsNow ? Math.min(arrivals, admit) : arrivals) - m.servedNow;
  const spillNow = Math.max(0, Math.round(m.waitingNow - m.spaceNow));
  const spaceLeft = Math.max(0, Math.round(m.spaceNow - m.waitingNow));

  const approve = () => {
    if (!recActs.length || rec.risk) return;
    setApprovals([...approvals, { ids: recActs, at: elapsed }]);
    if (recActs.includes("timed_tickets")) chooseTimedEntry();
    setSelected(null);
    setMode("plan");
    setPreview(PREVIEW);
  };
  const reset = () => {
    hideTimedEntry();
    setApprovals([]);
    setElapsed(0);
    setSelected(null);
    setPreview(0);
    setMode("none");
    setWalkwayDownAt(null);
    setAvail({ ...params.availability });
    setWaiting0(b.waiting);
    setCapacity(b.capacity);
    setArrivals(b.arrivals_per_min);
    setServed(b.served_per_min);
  };
  const changeInput = (fn: () => void) => {
    fn();
    setSelected(null); setMode("none");
    setApprovals([]);
    setElapsed(0);
    setPreview(0);
  };
  const advance = (mins: number) => {
    setElapsed(Math.min(elapsed + mins, rush));
    setPreview(0);
  };

  // Pipeline: cameras -> 5G -> Zone counts -> forecast -> simulator -> supervisor -> action -> verify.
  const verifyDone = planEffective !== null && m.now >= planEffective + 10;
  const stages: Stage[] = [
    { name: "Cameras", detail: walkStatus === "live" ? "3 zones live" : "walkway down", level: walkStatus === "live" ? "ok" : "unknown" },
    { name: "U Mobile 5G", detail: walkStatus === "live" ? `simulated · ${b.last_observation_s} s` : "walkway: no data", level: walkStatus === "live" ? "ok" : "unknown" },
    { name: "Zone counts", detail: `${Math.round(m.waitingNow)} waiting · ${arrivals}/min in`, level: "ok" },
    { name: "Forecast", detail: result.reach_at_clock ? `full at ${result.reach_at_clock}` : settingUp ? "clear if setup finishes on time" : "no spill forecast", level: result.reach_at === null && !settingUp ? "ok" : "watch" },
    { name: "Simulator", detail: monitoringPlan ? "monitor approved plan" : rec.ids[0] === "wait" ? "no action needed" : `${rec.label} · RM${rec.cost_rm}`, level: rec.risk ? "alert" : "ok" },
    { name: "Supervisor", detail: approvals.length ? `approved ${clock(now0 + approvals[approvals.length - 1].at)}` : recActs.length ? `decide by ${rec.latest_start_clock ?? "now"}` : "nothing to approve", level: approvals.length ? "ok" : recActs.length ? "watch" : "ok", active: !approvals.length && recActs.length > 0 },
    { name: "Action", detail: planEffective ? (m.now >= planEffective ? "in place" : `in place by ${clock(planEffective)}`) : "staff · reroute · timed entry", level: planEffective ? (m.now >= planEffective ? "ok" : "watch") : "idle" },
    { name: "Verify", detail: !planEffective ? "after acting" : walkStatus !== "live" ? "staff confirm walkway" : verifyDone ? (spillNow === 0 ? "modelled aisle clear · check entrance" : "still spilling") : `check at ${clock(planEffective + 10)}`, level: !planEffective ? "idle" : walkStatus !== "live" ? "unknown" : verifyDone ? (spillNow === 0 ? "ok" : "alert") : "watch" },
  ];

  // Chart rows.
  const rows: Record<string, number | null>[] = [];
  for (let i = 0; i <= total; i++) {
    rows.push({
      t: now0 + i,
      none: at(none, i),
      plan: hasPlan ? at(plan, i) : null,
      cap: capAt(hasPlan ? plan : none, i),
    });
  }
  const markers = [];
  if (none.reach_at !== null) markers.push({ x: none.reach_at, label: `Full if nobody acts ${clock(none.reach_at)}`, color: "#dc3c3d" });
  if (!rec.risk && rec.latest_start !== undefined && result.reach_at !== null && !approvals.length)
    markers.push({ x: rec.latest_start, label: `Decide by ${rec.latest_start_clock}`, color: "#0b1f3a", position: "insideTopLeft" as const });

  const feedAge = (z: string) => (z === "walkway" ? (walkStatus === "live" ? `${b.last_observation_s}s ago` : `UNKNOWN since ${clock(walkwayDownAt)}`) : z === "entrance" ? "2s ago" : "1s ago");
  const floorState = {
                  inArea: Math.round(Math.min(qShown, capShown)),
                  capacity,
                  extraSpaces: capShown - capacity,
                  spill: spillShown,
                  loiterers: 0,
                  secondLine: 0,
                  secondCounter: activeShown.some((e) => (e.extra_served_per_min ?? 0) > 0),
                  spareCounter: avail.spare_counter !== false,
                  timedTickets: activeShown.some((e) => e.admit_per_min !== undefined),
                  passing: 12,
                  walkwayUnknown: walkStatus !== "live",
                  queueUnknown: false,
                  entranceUnknown: false,
                  tick: k,
                };
  const statusTitle = walkStatus !== "live" ? "Walkway unknown" : spillNow > 0 ? `${spillNow} in the walkway` : result.reach_at_clock ? `Walkway clear now · at capacity by ${result.reach_at_clock}` : settingUp ? `Setup until ${clock(planEffective)}` : `Walkway clear at ${clock(m.now)}`;

  return (
    <div className="desk space-y-3">
      {/* Title */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy">Centre Court · Launch day</h1>
          <div className="mt-1 flex items-center gap-2 text-slate-600">
            <Svg d={Icon.pin} className="h-4 w-4" />
            Kuala Lumpur <span className="text-slate-300">/</span> Ground floor <span className="text-slate-300">/</span> Pop-up A
            <span className="ml-2">
              <DataLabel />
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={reset} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold">Reset scenario</button>
          <div className="text-right">
          <div className={`text-xl font-bold ${walkStatus !== "live" ? "text-slate-700" : spillNow > 0 ? "text-alert-ink" : "text-navy"}`}>{statusTitle}</div>
          <div className="text-sm text-slate-500">{walkStatus === "live" ? `Last observation ${b.last_observation_s}s ago` : "Walkway camera down · staff please confirm"}</div>
        </div>
      </div>

      </div>
      {/* KPIs */}
      <div className="grid grid-cols-2 divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-4 lg:divide-x">
        <Kpi icon={Icon.people} label="Queue now" value={`${Math.round(m.waitingNow)}`} unit={`/ ${m.spaceNow}`} sub={spillNow > 0 ? `${spillNow} beyond the boundary` : `${spaceLeft} spaces left`} tone={spillNow > 0 ? "alert" : "ink"} />
        <Kpi icon={Icon.trend} label={settingUp ? "Queue change during setup" : net > 0 ? "Queue growing" : net < 0 ? "Queue shrinking" : "Queue steady"} value={`${net > 0 ? "+" : ""}${net}`} unit="people / min" sub={`${m.ticketsNow ? Math.min(arrivals, admit) : arrivals} arrive · ${m.servedNow} served each minute`} />
        <Kpi
          icon={Icon.clock}
          label="At capacity"
          value={result.reach_at_clock ? (result.reach_at_clock.split(" ")[0] as string) : "—"}
          unit={result.reach_at_clock ? result.reach_at_clock.split(" ")[1] : undefined}
          sub={result.reach_at !== null ? `In ${result.reach_at - m.now} min ${approvals.length ? "with what's approved" : "if idle"}` : `Not before ${clock(m.now + horizon)}`}
          tone={result.reach_at !== null ? "watch" : "ink"}
        />
        {planEffective ? (
          <Kpi icon={Icon.timer} label={settingUp ? "Ready at" : "Active since"} value={(clock(planEffective) as string).split(" ")[0]} unit={(clock(planEffective) as string).split(" ")[1]} sub={`Requested at ${clock(now0 + approvals[approvals.length - 1].at)}`} tone={settingUp ? "watch" : "ok"} />
        ) : recActs.length ? (
          <Kpi icon={Icon.timer} label="Decide by" value={(rec.latest_start_clock ?? clock(m.now) ?? "").split(" ")[0]} unit={(rec.latest_start_clock ?? "").split(" ")[1]} sub={rec.risk ? "No single fix in time" : `${rec.minutes_to_decide} min left · ${rec.label}`} tone={rec.risk ? "alert" : "watch"} />
        ) : (
          <Kpi icon={Icon.timer} label="Plan" value="Wait" sub="No action needed" tone="ok" />
        )}
      </div>

      {/* Alert: zone, reason, deadline, freshness */}
      <div className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 ${level === "ok" ? "border-ok bg-ok-soft" : level === "alert" ? "border-alert bg-alert-soft" : "border-watch bg-watch-soft"}`}>
        <StatusPill level={walkStatus !== "live" ? "unknown" : level}>{walkStatus !== "live" ? "Camera" : level === "ok" ? "Clear" : level === "alert" ? "Risk" : settingUp ? "Setting up" : "Alert"}</StatusPill>
        <p className="min-w-0 flex-1 text-[15px] text-slate-900">{text}</p>
        <div className="flex flex-wrap gap-2">
          {recActs.length > 0 && !rec.risk && (
            <button type="button" onClick={approve} className="rounded-lg bg-navy px-3.5 py-2 text-sm font-semibold text-white hover:bg-navy-2">
              Approve: {recActs.map((i) => acts[i].verb ?? acts[i].label).join(" + ")}
            </button>
          )}
          {!approvals.length && <><button type="button" onClick={() => changeInput(() => setAvail({ ...avail, staff: !avail.staff }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
            {avail.staff ? "Staff unavailable" : "Staff available"}
          </button>
          <button type="button" onClick={() => changeInput(() => setAvail({ ...avail, spare_counter: !avail.spare_counter }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
            {avail.spare_counter ? "No spare counter" : "Spare counter back"}
          </button></>}
        </div>
      </div>



      {/* 3D forecast + simulation result */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className={"overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-8 heroFloor"+(expanded?" bf-expanded":"")}>
          <header className="flex items-center justify-between gap-3 px-6 py-4">
            <h2 className="text-xl font-semibold text-navy">
              {view==="booths"?"Booth map":view==="iso"?"3D forecast":"Floor plan"} · {mode === "plan" && hasPlan ? (approvals.length ? "With plan" : `If we ${planLabel.toLowerCase()}`) : "No action"}
            </h2>
            <div className="bf-actions">
            {walkStatus !== "live" ? (
              <StatusPill level="unknown">Walkway unknown</StatusPill>
            ) : spillShown > 0 ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-alert-soft px-4 py-1.5 text-base font-semibold text-alert-ink">
                <span className="h-2.5 w-2.5 rounded-full bg-alert" />
                {spillShown} in walkway
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-full bg-ok-soft px-4 py-1.5 text-base font-semibold text-ok-ink">
                <span className="h-2.5 w-2.5 rounded-full bg-ok" />
                Walkway clear
              </span>
            )}
              <button className="bf-expand" onClick={()=>setExpanded(!expanded)}>{expanded?"Close map":"Expand map"}</button>
            </div>
          </header>
          <div className={view==="booths"?"bf-scene":"bg-gradient-to-b from-[#eef2f8] to-[#e6ecf4] px-2 pt-2"}>
            {view==="booths" ? <BoothMap s={floorState} onClose={()=>setExpanded(false)} /> : view==="iso" ? (
              <IsoFloor s={floorState}/>
            ) : (
              <div className="p-3">
                <FloorPlan
                  s={{
                    inArea: Math.round(Math.min(qShown, capShown)),
                    capacity,
                    extraSpaces: capShown - capacity,
                    spill: spillShown,
                    loiterers: 0,
                    secondLine: 0,
                    secondCounter: activeShown.some((e) => (e.extra_served_per_min ?? 0) > 0),
                    timedTickets: activeShown.some((e) => e.admit_per_min !== undefined),
                    passing: 12,
                    feeds: {
                      entrance: { status: "live", ageS: 2, lastClock: null },
                      queue_area: { status: "live", ageS: 1, lastClock: null },
                      counter: { status: "live", ageS: 1, lastClock: null },
                      walkway: walkStatus === "live" ? { status: "live", ageS: b.last_observation_s, lastClock: null } : { status: "unknown", ageS: null, lastClock: clock(walkwayDownAt) },
                    },
                  }}
                />
              </div>
            )}
          </div>
          <div className="space-y-4 px-6 py-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-base text-slate-700">
                <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: PEOPLE.queue }} />Queue</span>
                <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: PEOPLE.passing }} />Passing through</span>
                <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: PEOPLE.overflow }} />Overflow</span>
                <div className="bf-views">{(["booths","iso","plan"] as const).map(v=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v==="booths"?"Booth map":v==="iso"?"Queue 3D":"2D plan"}</button>)}</div>
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-base">
                {(["none", "plan"] as const).map((md) => (
                  <button
                    key={md}
                    type="button"
                    disabled={md === "plan" && !hasPlan}
                    onClick={() => setMode(md)}
                    className={`rounded-lg px-4 py-1.5 ${mode === md ? "bg-white font-semibold text-[#1d4ed8] shadow-sm" : "text-slate-600 disabled:text-slate-400"}`}
                  >
                    {md === "none" ? "No action" : "With plan"}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="tabular text-xl font-semibold text-navy">
                {clock(m.now + preview)} · {Math.round(qShown)} waiting
              </div>
              <button
                type="button"
                onClick={() => setPreview(preview ? 0 : PREVIEW)}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-2 text-base font-semibold text-[#1d4ed8] hover:bg-blue-100 disabled:opacity-50"
              >
                <Svg d={Icon.skip} />
                {preview ? "Back to now" : "Preview +40 min"}
              </button>
            </div>
            <div>
              <input
                type="range"
                min={0}
                max={PREVIEW}
                value={preview}
                onChange={(e) => setPreview(Number(e.target.value))}
                className="w-full accent-[#1d4ed8]"
                aria-label="Preview minutes ahead"
              />
              <div className="mt-1 flex justify-between text-sm text-slate-500">
                <span>Now</span>
                <span>+10m</span>
                <span>+20m</span>
                <span>+30m</span>
                <span>+40m</span>
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-4 heroAside">
          <header className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-navy">Simulation result</h2>
            <button
              type="button"
              aria-label="Change the situation"
              title="Change the situation"
              onClick={() => {
                setShowControls(true);
                setTimeout(() => controlsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
              }}
              className="rounded-md p-1 text-slate-600 hover:bg-slate-100"
            >
              <Svg d={Icon.sliders} className="h-6 w-6" />
            </button>
          </header>

          {approvals.length ? (
            <div className={`mt-4 rounded-xl p-4 ${settingUp ? "bg-watch-soft text-watch-ink" : "bg-ok-soft text-ok-ink"}`}>
              <div className="flex items-center gap-2 font-semibold">
                <Svg d={Icon.clock} /> {settingUp ? `Approved · setting up until ${clock(planEffective)}` : "Active in simulation"}
              </div>
              <div className="mt-2 text-3xl font-bold tracking-tight">{planLabel}</div>
              <p className="mt-2">
                {planReach === null ? `Projected to keep the walkway clear through ${clock(now0 + after)}.` : `Still reaches the walkway at ${clock(planReach)}: add another action.`}
              </p>
            </div>
          ) : recActs.length ? (
            <div className={`mt-5 rounded-xl p-5 ${rec.risk ? "bg-alert-soft" : "bg-watch-soft"}`}>
              <div className={`flex items-center gap-2 font-semibold ${rec.risk ? "text-alert-ink" : "text-watch-ink"}`}>
                <Svg d={Icon.clock} /> {rec.risk ? "Risk: no single fix in time" : `Recommended · decide by ${rec.latest_start_clock}`}
              </div>
              <div className="mt-2 text-3xl font-bold tracking-tight text-navy">{rec.label}</div>
              <p className="mt-2 text-slate-700">
                RM{rec.cost_rm} · {Math.max(...recActs.map((i) => acts[i].setup_min))} min to set up.{" "}
                {planReach === null ? `Keeps the modelled queue inside its zone through ${clock(now0 + after)}.` : `Capacity reached at ${clock(planReach)}.`}
              </p>
              <button type="button" disabled={rec.risk} onClick={approve} className="mt-3 disabled:opacity-50 w-full rounded-lg bg-navy px-4 py-2.5 font-semibold text-white hover:bg-navy-2">
                Approve
              </button>
            </div>
          ) : (
            <div className="mt-4 rounded-xl bg-ok-soft p-4">
              <div className="font-semibold text-ok-ink">No action needed</div>
              <p className="mt-1 text-ok-ink">The queue stays inside its area for the rest of the rush.</p>
            </div>
          )}

          <h3 className="mt-6 text-lg font-semibold text-navy">After {PREVIEW} minutes</h3>
          <dl className="tabular mt-1 divide-y divide-slate-200 text-base">
            <div className="flex justify-between py-3">
              <dt className="text-slate-700">Without action</dt>
              <dd className="font-semibold text-navy">{qNone40} waiting</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-700">With {approvals.length ? "plan" : "recommendation"}</dt>
              <dd className="font-semibold text-navy">{hasPlan ? `${qPlan40} waiting` : "—"}</dd>
            </div>
            <div className="flex justify-between border-b border-slate-200 py-3">
              <dt className="text-slate-700">Beyond boundary</dt>
              <dd className={`font-semibold ${beyond > 0 ? "text-alert-ink" : "text-navy"}`}>{hasPlan ? `${beyond} people` : `${Math.max(0, qNone40 - capacity)} people`}</dd>
            </div>
          </dl>
          <p className="mt-4 text-slate-500">Ask floor staff to confirm both the entrance and the walkway are clear.</p>
          {approvals.length > 0 && (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => advance(5)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50">
                Advance 5 min
              </button>
              <button type="button" onClick={() => advance(15)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50">
                Advance 15 min
              </button>
            </div>
          )}

          <div className="mt-auto pt-6">
            <button
              type="button"
              onClick={() => optionsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1d4ed8] px-4 py-4 text-lg font-semibold text-white hover:bg-[#1e40af]"
            >
              Compare options <Svg d={Icon.arrow} />
            </button>
          </div>
        </section>
      </div>

      <Pipeline stages={stages} />
      {/* Intervention simulator */}
      <div ref={optionsRef} className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold text-navy">Intervention simulator · {clock(m.now)}</h2>
            <DataLabel />
          </div>
          <span className="text-sm text-slate-500">Click a row to preview it in 3D · costs and setup times are illustrative</span>
        </div>
        <OptionsTable
          options={result.options}
          monitorApproved={monitoringPlan}
          recommendedIds={rec.ids}
          noSpill={result.reach_at === null}
          selected={selected ?? focusIds[0] ?? null}
          onSelect={(id) => {
            setSelected(id);
            if (!approvals.length) {
              setMode(id === "wait" ? "none" : "plan");
              setPreview(PREVIEW);
            }
            if (id === "timed_tickets") {
              requestAnimationFrame(() => timedChoiceRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
            } else if (!approvals.length) {
              document.querySelector(".desk")?.scrollIntoView({ behavior: "smooth" });
            }
          }}
        />
        {selected === "timed_tickets" && (
          <div ref={timedChoiceRef} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-200 bg-cyan-50 p-4">
            <div className="min-w-0 flex-1 text-sm text-navy">
              <p className="font-semibold">Choose timed entry</p>
              <p className="mt-1">{showTimedEntry ? "Controls are shown below. Previewing other options will not cancel tickets." : "Show the QR, approval and check-in controls only if you want to use this approach. This does not open visitor bookings automatically."}</p>
              {timedEntryOption?.unavailable_reason && <p className="mt-1">{timedEntryOption?.unavailable_reason}</p>}
            </div>
            <button type="button" disabled={!showTimedEntry && !timedEntryOption?.available} onClick={() => {
              chooseTimedEntry();
              timedEntryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }} className="rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-2 disabled:cursor-not-allowed disabled:opacity-50">{showTimedEntry ? "View timed-entry controls" : "Use timed entry"}</button>
          </div>
        )}
        <p className={`mt-3 text-sm ${rec.risk ? "font-semibold text-alert-ink" : "text-slate-700"}`}>{monitoringPlan ? "Continue the approved plan and check the walkway and entrance." : rec.why}</p>
      </div>

      {/* Show booking operations only after a manager chooses this approach. */}
      {showTimedEntry && (
        <div ref={timedEntryRef} className="scroll-mt-4 space-y-2" role="region" aria-label="Timed-entry controls">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-sm text-slate-600">Timed entry selected. Check the supervisor approval status below before directing visitors to book.</p>
            <button type="button" onClick={hideTimedEntry} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Hide timed-entry controls</button>
            <p className="w-full text-xs text-slate-500">Hiding these controls does not close timed entry or cancel existing bookings.</p>
          </div>
          <TimedEntryPanel />
        </div>
      )}

      {/* Forecast chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-xl font-semibold text-navy">Queue forecast</h2>
          <DataLabel />
          <span className="ml-auto text-sm text-slate-500">
            {Math.round(m.waitingNow)} waiting · {m.spaceNow - Math.round(m.waitingNow)} spaces · {arrivals} in, {m.servedNow} served a minute
          </span>
        </div>
        <QueueChart
          data={rows}
          series={[
            { key: "none", name: "If nobody acts", color: "#8b95a5", dash: "6 4" },
            ...(hasPlan ? [{ key: "plan", name: approvals.length ? `With plan: ${planLabel}` : `If we start ${planLabel.toLowerCase()} now`, color: "#257de0", width: 2.5 }] : []),
          ]}
          capacityKey="cap"
          markers={markers}
          nowX={m.now + preview}
          height={260}
        />
      </div>

      {/* Controls */}
      <div ref={controlsRef} className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <button type="button" onClick={() => setShowControls(!showControls)} className="flex w-full items-center justify-between px-6 py-4 text-left">
          <span className="flex items-center gap-2 text-xl font-semibold text-navy">
            <Svg d={Icon.sliders} /> Change the situation
          </span>
          <span className="text-sm text-slate-500">{showControls ? "Hide" : "Arrivals, staff, counters, cameras"}</span>
        </button>
        {showControls && (
          <div className="grid gap-6 border-t border-slate-100 px-6 py-5 md:grid-cols-2">
            <div>
              <div className="grid grid-cols-2 gap-3">
                <NumberField label={`Waiting at ${b.now}`} value={waiting0} min={0} max={300} onChange={(v) => changeInput(() => setWaiting0(v))} />
                <NumberField label="Queue area holds" value={capacity} min={10} max={300} onChange={(v) => changeInput(() => setCapacity(v))} />
                <NumberField label="Arrivals" value={arrivals} min={0} max={20} unit="/min" onChange={(v) => changeInput(() => setArrivals(v))} />
                <NumberField label="Served" value={served} min={1} max={20} unit="/min" onChange={(v) => changeInput(() => setServed(v))} />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                <span className="self-center text-slate-500">Demand:</span>
                {Object.entries(b.demand_variants).map(([kk, v]) => (
                  <button
                    key={kk}
                    type="button"
                    onClick={() => changeInput(() => setArrivals(v))}
                    className={`rounded-full border px-2.5 py-1 ${arrivals === v ? "border-cyan bg-cyan-50 font-semibold text-cyan-900" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}
                  >
                    {kk} {v}/min
                  </button>
                ))}
              </div>
              <button type="button" onClick={reset} className="mt-4 text-sm text-slate-600 underline-offset-2 hover:underline">
                Reset to the {clock(now0)} example
              </button>
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              {NEED_LABELS.map((n) => (
                <Toggle key={n.key} label={n.label} hint={n.hint} checked={avail[n.key] !== false} onChange={(v) => changeInput(() => setAvail({ ...avail, [n.key]: v }))} />
              ))}
              <Toggle label="Walkway camera working" hint="drop it: UNKNOWN, never zero" checked={walkwayDownAt === null} onChange={(v) => setWalkwayDownAt(v ? null : m.now)} />
            </div>
          </div>
        )}
      </div>

      {/* Feeds footer */}
      <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-2 text-slate-500">
        <span className="inline-flex items-center gap-2">
          <Svg d={Icon.antenna} /> Simulated 5G feeds
        </span>
        <span className="flex flex-wrap gap-5">
          <span>Entrance · {feedAge("entrance")}</span>
          <span>Queue · {feedAge("queue")}</span>
          <span className={walkStatus !== "live" ? "font-semibold text-alert-ink" : ""}>Walkway · {feedAge("walkway")}</span>
        </span>
      </footer>
    </div>
  );
}
