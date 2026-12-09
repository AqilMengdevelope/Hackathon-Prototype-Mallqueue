/**
 * LaluanIQ intervention simulator: TypeScript port of sim/launch/interventions.py.
 * Keep the two in step: same queue model, latest-start logic, recommendation and alert text,
 * so the dashboard recalculates options live and gets the same answers as the Python.
 *
 * ALL COSTS, SETUP TIMES AND RATES ARE ILLUSTRATIVE (sim/launch/config.yaml -> params.json).
 *
 * Each minute: joins = arrivals (capped at admit_per_min with timed tickets), served = service rate,
 * queue = max(0, queue + joins - served). The queue REACHES CAPACITY when queue >= space.
 * Latest start = reach time - setup. Recommendation = cheapest available action that prevents
 * the spill and can still start in time; otherwise two together; otherwise RISK.
 */

export type Effect = {
  from: number;
  extra_spaces?: number;
  extra_served_per_min?: number;
  admit_per_min?: number;
};

export type Action = {
  label: string;
  verb?: string;
  describe: string;
  cost_rm: number;
  setup_min: number;
  needs: string[];
  effect: Omit<Effect, "from">;
  enabled?: boolean;
};

export type Params = {
  actions: Record<string, Action>;
  availability: Record<string, boolean>;
  layout: Record<string, number>;
  service: { base_served_per_min: number; base_counters: number };
  baseline_example: {
    now: string;
    waiting: number;
    capacity: number;
    arrivals_per_min: number;
    served_per_min: number;
    rush_min: number;
    demand_variants: Record<string, number>;
    last_observation_s: number;
    confidence: string;
  };
};

export type State = {
  now: number;
  waiting: number;
  capacity: number;
  arrivals: number | number[];
  served_per_min: number;
  rush_min: number;
  open_at?: number | null;
  effects?: Effect[];
};

export type Projection = {
  queue: number[];
  capacity: number[];
  deferred: number[];
  reach_at: number | null;
  peak: number;
};

export type Option = {
  id: string;
  label: string;
  cost_rm: number;
  setup_min: number;
  effect: string;
  available: boolean;
  unavailable_reason: string | null;
  latest_start: number | null;
  latest_start_clock: string | null;
  minutes_to_decide: number | null;
  in_time: boolean;
  prevents: boolean;
  reach_at_if_started_now: number | null;
  reach_at_clock: string | null;
  peak_if_started_now: number;
  deferred_if_started_now: number;
  projection: number[];
  why: string;
};

export type Recommendation = {
  ids: string[];
  label: string;
  cost_rm: number;
  risk: boolean;
  latest_start?: number;
  latest_start_clock?: string | null;
  minutes_to_decide?: number;
  why: string;
};

export type Result = {
  now: number;
  now_clock: string;
  wait: Projection;
  reach_at: number | null;
  reach_at_clock: string | null;
  options: Option[];
  recommendation: Recommendation;
  availability: Record<string, boolean>;
};

// ---------------------------------------------------------------------------
// Time helpers (minutes after midnight)
// ---------------------------------------------------------------------------
export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":");
  return Number(h) * 60 + Number(m);
}

export function clock(m: number | null | undefined): string | null {
  if (m === null || m === undefined) return null;
  const r = Math.round(m);
  const t = ((r % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60);
  const mm = t % 60;
  return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------------------
// The queue model
// ---------------------------------------------------------------------------
export function effectsOf(ids: string[], actions: Record<string, Action>, startOffset = 0): Effect[] {
  return ids.map((a) => ({ from: startOffset + actions[a].setup_min, ...actions[a].effect }));
}

export function project(
  waiting: number,
  capacity: number,
  arrivals: number | number[],
  servedPerMin: number,
  minutes: number,
  now: number,
  openAt: number | null = null,
  effects: Effect[] = [],
): Projection {
  let q = waiting;
  let deferred = 0;
  const outQ: number[] = [];
  const outCap: number[] = [];
  const outDef: number[] = [];
  let reachAt: number | null = null;
  for (let k = 0; k < minutes; k++) {
    const t = now + k;
    const arr = Array.isArray(arrivals) ? (arrivals[k] ?? arrivals[arrivals.length - 1] ?? 0) : arrivals;
    const active = effects.filter((e) => k >= e.from);
    const space = capacity + active.reduce((s, e) => s + (e.extra_spaces ?? 0), 0);
    const isOpen = openAt === null || t >= openAt;
    const rate = isOpen ? servedPerMin + active.reduce((s, e) => s + (e.extra_served_per_min ?? 0), 0) : 0;
    const caps = active.filter((e) => e.admit_per_min !== undefined).map((e) => e.admit_per_min as number);
    let joins = arr;
    if (caps.length) {
      joins = isOpen ? Math.min(arr, Math.min(...caps)) : 0;
      deferred += arr - joins;
    }
    q = Math.max(0, q + joins - rate);
    outQ.push(r2(q));
    outCap.push(space);
    outDef.push(r2(deferred));
    if (reachAt === null && q >= space) reachAt = t + 1;
  }
  return { queue: outQ, capacity: outCap, deferred: outDef, reach_at: reachAt, peak: outQ.length ? Math.max(...outQ) : waiting };
}

// ---------------------------------------------------------------------------
// Options and the recommendation
// ---------------------------------------------------------------------------
export function enabledActions(params: Params): Record<string, Action> {
  return Object.fromEntries(Object.entries(params.actions).filter(([, a]) => a.enabled !== false));
}

export const NEED_TEXT: Record<string, string> = {
  staff: "no floor staff free",
  spare_counter: "no spare counter",
  extra_space: "no approved extra space",
  return_slots: "no way to hand out return slots",
};

export function evaluateOptions(
  state: State,
  params: Params,
  availability: Record<string, boolean> = {},
  exclude: string[] = [],
): Result {
  const acts = enabledActions(params);
  const avail = { ...params.availability, ...availability };
  const now = state.now;
  const minutes = state.rush_min;
  const base = state.effects ?? [];
  const run = (extra: Effect[]) =>
    project(state.waiting, state.capacity, state.arrivals, state.served_per_min, minutes, now, state.open_at ?? null, [
      ...base,
      ...extra,
    ]);

  const wait = run([]);
  const reach = wait.reach_at;
  const options: Option[] = [];
  for (const [aid, a] of Object.entries(acts)) {
    if (exclude.includes(aid)) continue;
    const missing = a.needs.filter((n) => avail[n] === false);
    const proj = aid !== "wait" ? run(effectsOf([aid], acts)) : wait;
    const latest = reach !== null && aid !== "wait" ? reach - a.setup_min : null;
    const opt: Option = {
      id: aid,
      label: a.label,
      cost_rm: a.cost_rm,
      setup_min: a.setup_min,
      effect: a.describe,
      available: missing.length === 0,
      unavailable_reason: missing.length ? "Unavailable: " + missing.map((n) => NEED_TEXT[n] ?? n).join(", ") : null,
      latest_start: latest,
      latest_start_clock: clock(latest),
      minutes_to_decide: latest !== null ? latest - now : null,
      in_time: latest === null || latest >= now,
      prevents: proj.reach_at === null && aid !== "wait",
      reach_at_if_started_now: proj.reach_at,
      reach_at_clock: clock(proj.reach_at),
      peak_if_started_now: Math.round(proj.peak),
      deferred_if_started_now: proj.deferred.length ? Math.round(proj.deferred[proj.deferred.length - 1]) : 0,
      projection: proj.queue,
      why: "",
    };
    opt.why = explain(opt, reach, now);
    options.push(opt);
  }

  const viable = options.filter((o) => o.available && o.prevents && o.in_time);
  let rec: Recommendation;
  if (reach === null) {
    rec = { ids: ["wait"], label: "Wait", cost_rm: 0, risk: false, why: "The queue stays within capacity for the rest of the rush. No action needed." };
  } else if (viable.length) {
    const best = [...viable].sort((a, b) => a.cost_rm - b.cost_rm || a.setup_min - b.setup_min)[0];
    rec = {
      ids: [best.id],
      label: best.label,
      cost_rm: best.cost_rm,
      risk: false,
      latest_start: best.latest_start as number,
      latest_start_clock: best.latest_start_clock,
      minutes_to_decide: best.minutes_to_decide as number,
      why: `Cheapest action that keeps the queue within capacity for the rest of the rush. ${best.why}`,
    };
  } else {
    rec = combinedOrRisk(options, acts, run, reach, now);
  }
  return { now, now_clock: clock(now) as string, wait, reach_at: reach, reach_at_clock: clock(reach), options, recommendation: rec, availability: avail };
}

function combinedOrRisk(
  options: Option[],
  acts: Record<string, Action>,
  run: (extra: Effect[]) => Projection,
  reach: number,
  now: number,
): Recommendation {
  const usable = options.filter((o) => o.available && o.id !== "wait");
  const pairs: { cost: number; setup: number; a: Option; b: Option }[] = [];
  for (let i = 0; i < usable.length; i++) {
    for (let j = i + 1; j < usable.length; j++) {
      const a = usable[i];
      const b = usable[j];
      const proj = run(effectsOf([a.id, b.id], acts));
      const setup = Math.max(a.setup_min, b.setup_min);
      if (proj.reach_at === null && reach - setup >= now) pairs.push({ cost: a.cost_rm + b.cost_rm, setup, a, b });
    }
  }
  if (pairs.length) {
    const { cost, setup, a, b } = pairs.sort((x, y) => x.cost - y.cost || x.setup - y.setup)[0];
    return {
      ids: [a.id, b.id],
      label: `${a.label} + ${b.label}`,
      cost_rm: cost,
      risk: false,
      latest_start: reach - setup,
      latest_start_clock: clock(reach - setup),
      minutes_to_decide: reach - setup - now,
      why: "No single action prevents the spill; these two together do.",
    };
  }
  if (!usable.length) {
    return { ids: [], label: "No action available", cost_rm: 0, risk: true, why: "RISK: nothing available can be started. Tell the supervisor now." };
  }
  const best = usable.reduce((m, o) => ((o.reach_at_if_started_now ?? 1e9) > (m.reach_at_if_started_now ?? 1e9) ? o : m));
  return {
    ids: [best.id],
    label: best.label,
    cost_rm: best.cost_rm,
    risk: true,
    why: `RISK: no option prevents the spill. ${best.label} delays it longest (to ${best.reach_at_clock ?? "after the rush"}). Tell the supervisor now.`,
  };
}

export function explain(o: Option, reach: number | null, now: number): string {
  if (o.id === "wait") return reach !== null ? `The queue reaches capacity at ${clock(reach)}.` : "The queue stays within capacity.";
  if (!o.available) return `${o.unavailable_reason}.`;
  if (reach !== null && !o.in_time)
    return `Too late on its own: it needs ${o.setup_min} min to set up, but the queue reaches capacity in ${reach - now} min.`;
  if (o.prevents) {
    const extra = o.deferred_if_started_now ? ` ${o.deferred_if_started_now} people get a later slot.` : "";
    return `Keeps the queue within capacity (peak ${o.peak_if_started_now}).${extra}`;
  }
  if (o.reach_at_if_started_now !== null && reach !== null) {
    if (o.reach_at_if_started_now <= reach) return `Makes no difference in time: the queue still reaches capacity at ${o.reach_at_clock}.`;
    return `Only delays reaching capacity to ${o.reach_at_clock}.`;
  }
  return "Does not prevent the spill.";
}

// ---------------------------------------------------------------------------
// Alert text
// ---------------------------------------------------------------------------
export function confidenceWord(c: number | string): string {
  if (typeof c === "string") return c;
  return c >= 0.8 ? "high" : c >= 0.5 ? "medium" : "low";
}

export function alertText(
  result: Result,
  params: Params,
  opts: { zone?: string; freshnessS?: number | null; confidence?: number | string | null; walkwayStatus?: string } = {},
): string {
  const { zone = "Queue area", freshnessS = null, confidence = null, walkwayStatus = "live" } = opts;
  const rec = result.recommendation;
  let s = `${result.now_clock} · ${zone} · `;
  if (result.reach_at === null) {
    s += "No spill forecast. ";
  } else {
    s += `Forecast to reach the walkway at ${result.reach_at_clock}. `;
    if (rec.risk) {
      s += rec.why + " ";
    } else {
      const acts = enabledActions(params);
      const verbs = rec.ids.map((i) => acts[i].verb ?? acts[i].label).join(" and ");
      const setup = Math.max(...rec.ids.map((i) => acts[i].setup_min));
      s += `${verbs} by ${rec.latest_start_clock}. Setup takes ${setup} min, so ${rec.minutes_to_decide} min to decide. `;
    }
  }
  if (walkwayStatus !== "live") {
    s += "Walkway camera UNKNOWN - staff please confirm the walkway.";
  } else if (freshnessS !== null) {
    s += `Last walkway observation ${Math.round(freshnessS)} s ago`;
    if (confidence !== null) s += ` · confidence ${confidenceWord(confidence)}`;
    s += ".";
  }
  return s.trim();
}
