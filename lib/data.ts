"use client";

import { useEffect, useState } from "react";
import type { Params } from "./interventions";

/** Types for the files sim/launch/run_scenarios.py writes to web/public/data/. ALL SIMULATED. */

export type ZoneId = "entrance" | "queue_area" | "walkway" | "counter";
export const ZONES: ZoneId[] = ["entrance", "queue_area", "walkway", "counter"];
export const ZONE_LABEL: Record<ZoneId, string> = {
  entrance: "Entrance",
  queue_area: "Queue area",
  walkway: "Walkway",
  counter: "Counter",
};

export type FeedStatus = "live" | "stale" | "unknown";

/** One camera record: a zone, one minute. Counts are null while the feed is down (UNKNOWN, never zero). */
export type CameraRecord = {
  window_start: string;
  window_end: string;
  zone: ZoneId;
  waiting: number | null;
  arrivals: number | null;
  passing_through: number | null;
  passage_overlap_s: number | null;
  last_frame_ts: string;
  feed_status: FeedStatus;
  confidence: number;
};

/** Simulator ground truth for one minute (for the floor plan animation and scoring, not a camera feed). */
export type Truth = {
  time: string;
  queue: number;
  in_queue_area: number;
  queue_space: number;
  spill: number;
  over_capacity: boolean;
  walkway_blocked: boolean;
  second_line_at_entrance: number;
  loiterers: number;
  entrance_standing: number;
  entrance_congested: boolean;
  served_per_min: number;
  second_counter: boolean;
  extra_floor_staff: boolean;
  reroute: boolean;
  timed_tickets: boolean;
  queue_cap: number | null;
  deferred_waiting: number;
  slots_issued_total: number;
  slots_left_to_issue: number | null;
  arrivals: number;
  joins: number;
  served: number;
  stock_left: number;
  walkway_passing: number;
  alert: boolean;
};

export type RunEvent = {
  time: string;
  event: string;
  action?: { type: string; delay?: number; release?: boolean };
  effective?: string;
  reason?: string;
  text?: string;
};

export type DecisionOption = {
  id: string;
  label: string;
  cost_rm: number;
  setup_min: number;
  available: boolean;
  unavailable_reason: string | null;
  latest_start_clock: string | null;
  minutes_to_decide: number | null;
  prevents: boolean;
  in_time: boolean;
  reach_at_clock: string | null;
  peak_if_started_now: number;
  why: string;
};

export type Decision = {
  time: string;
  now_clock: string;
  reach_at_clock: string | null;
  options: DecisionOption[];
  recommendation: { ids: string[]; label: string; cost_rm: number; risk: boolean; latest_start_clock?: string | null; why: string };
  alert: string;
  approved: string | null;
};

export type Run = {
  meta: {
    scenario: string;
    policy: string;
    queue_area_capacity: number;
    walkway_blocked_spill: number;
    entrance_congested_people: number;
    dropout: { zone: ZoneId; start: number; end: number; start_time: string; end_time: string } | null;
  };
  records: CameraRecord[];
  events: RunEvent[];
  decisions: Decision[];
  truth: Truth[];
};

export type Index = {
  data_label: string;
  notice: string;
  date: string;
  clock: { start: string; end: string; store_open: string };
  policies: Record<string, string>;
  main_policies: string[];
  scenarios: Record<string, { description: string; runs: Record<string, string> }>;
};

export type SummaryRow = {
  scenario: string;
  policy: string;
  walkway_blocked_min: number;
  warning_time_min: number | null;
  extra_counter_min: number;
  max_queue: number;
  avg_wait_min: number;
  false_alerts: number;
  missed_spills: number;
  people_who_left_queue: number;
  over_capacity_min: number;
  served: number;
  turned_away_by_cap: number;
  deferred: number;
  deferred_no_show: number;
  told_no_slots_left: number;
  action_cost_rm: number;
  entrance_congested_min: number;
  first_block_at: string;
  first_alert_at: string;
  turnout: number;
  actions: string;
};

const cache = new Map<string, Promise<unknown>>();

export function loadJSON<T>(file: string): Promise<T> {
  if (!cache.has(file)) {
    cache.set(
      file,
      fetch(`/data/${file}`).then((r) => {
        if (!r.ok) throw new Error(`Could not load ${file} (${r.status})`);
        // Rebrand human-readable simulation descriptions without changing policy IDs.
        return r.text().then((text) => JSON.parse(text.replaceAll("LaluanIQ", "Jafaluan")));
      }),
    );
  }
  return cache.get(file) as Promise<T>;
}

/** Load a data file; returns [data, error]. */
export function useJSON<T>(file: string | null): [T | null, string | null] {
  const [state, setState] = useState<{ file: string | null; data: T | null; error: string | null }>({
    file: null,
    data: null,
    error: null,
  });
  useEffect(() => {
    if (!file) return;
    let live = true;
    loadJSON<T>(file).then(
      (data) => live && setState({ file, data, error: null }),
      (e: Error) => live && setState({ file, data: null, error: e.message }),
    );
    return () => {
      live = false;
    };
  }, [file]);
  return state.file === file ? [state.data, state.error] : [null, null];
}

export const useLaunchParams = () => useJSON<Params>("params.json");
export const useIndex = () => useJSON<Index>("index.json");
export const useSummary = () => useJSON<SummaryRow[]>("summary.json");

/** "2026-12-12T09:04:00+08:00" -> minutes after midnight (local time of the timestamp). */
export function isoMin(iso: string): number {
  return Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
}

/** Seconds of the timestamp after midnight. */
export function isoSec(iso: string): number {
  return isoMin(iso) * 60 + Number(iso.slice(17, 19));
}
