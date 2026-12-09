"use client";

import type { Level } from "./ui";
import { StatusPill } from "./ui";

/** The fields both the live (TypeScript) options and the replay's saved decisions have. */
export type OptionRow = {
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
  effect?: string;
};

function verdict(o: OptionRow, recommended: boolean, noSpill: boolean): { level: Level; word: string } {
  if (recommended) return { level: "ok", word: "Recommended" };
  if (o.id === "wait") return noSpill ? { level: "ok", word: "Enough" } : { level: "alert", word: "Spills" };
  if (!o.available) return { level: "unknown", word: "Unavailable" };
  if (!o.in_time) return { level: "alert", word: "Too late alone" };
  if (o.prevents) return { level: "ok", word: "Prevents · costs more" };
  return { level: "watch", word: "Only delays" };
}

export function OptionsTable({
  options,
  recommendedIds,
  monitorApproved = false,
  noSpill,
  selected,
  onSelect,
}: {
  options: OptionRow[];
  recommendedIds: string[];
  monitorApproved?: boolean;
  noSpill: boolean;
  selected?: string | null;
  onSelect?: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="option-table w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
            <th className="py-2 pr-3 font-medium">Action</th>
            <th className="py-2 pr-3 text-right font-medium">Cost</th>
            <th className="py-2 pr-3 text-right font-medium">Setup</th>
            <th className="py-2 pr-3 font-medium">Latest start</th>
            <th className="py-2 pr-3 font-medium">If started now</th>
            <th className="py-2 font-medium">Verdict</th>
          </tr>
        </thead>
        <tbody>
          {options.map((o) => {
            const monitor = monitorApproved && o.id === "wait";
            const rec = recommendedIds.includes(o.id);
            const v = verdict(o, rec, noSpill);
            const isSel = selected === o.id;
            return (
              <tr
                key={o.id}
                onClick={onSelect ? () => onSelect(o.id) : undefined}
                className={`border-b border-slate-100 align-top ${onSelect ? "cursor-pointer hover:bg-slate-50" : ""} ${
                  rec ? "bg-ok-soft/60" : ""
                } ${isSel ? "outline-2 -outline-offset-2 outline-series-1" : ""} ${!o.available ? "text-slate-400" : ""}`}
              >
                <td data-label="Action" className="py-2.5 pr-3">
                  <div className="font-semibold text-slate-900">{monitor ? "Monitor approved plan" : o.label}</div>
                  {!monitor && o.effect && <div className="text-xs text-slate-500">{o.effect}</div>}
                </td>
                <td data-label="Cost" className="tabular py-2.5 pr-3 text-right">RM{o.cost_rm}</td>
                <td data-label="Setup" className="tabular py-2.5 pr-3 text-right">{o.setup_min ? `${o.setup_min} min` : "–"}</td>
                <td data-label="Latest start" className="tabular py-2.5 pr-3">
                  {o.latest_start_clock ? (
                    <>
                      <div className="font-semibold text-slate-900">{o.latest_start_clock}</div>
                      <div className={`text-xs ${o.minutes_to_decide !== null && o.minutes_to_decide < 0 ? "text-alert-ink" : "text-slate-500"}`}>
                        {o.minutes_to_decide !== null && o.minutes_to_decide >= 0 ? `${o.minutes_to_decide} min to decide` : "already passed"}
                      </div>
                    </>
                  ) : (
                    <span className="text-slate-400">–</span>
                  )}
                </td>
                <td data-label="If started now" className="py-2.5 pr-3 text-xs text-slate-700">{monitor ? "Recheck the queue while the approved action takes effect." : o.why}</td>
                <td data-label="Verdict" className="py-2.5">
                  <StatusPill level={v.level}>{v.word}</StatusPill>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
