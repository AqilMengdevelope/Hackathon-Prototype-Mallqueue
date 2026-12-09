import type { Level } from "./ui";

export type Stage = { name: string; detail: string; level: Level | "idle"; active?: boolean };

const DOT: Record<Stage["level"], string> = {
  ok: "bg-ok",
  watch: "bg-watch",
  alert: "bg-alert",
  unknown: "bg-slate-500",
  idle: "bg-slate-300",
};
const ICON: Record<Stage["level"], string> = { ok: "✓", watch: "!", alert: "▲", unknown: "?", idle: "·" };

/** The Jafaluan flow, left to right, with where this situation stands at each step. */
export function Pipeline({ stages }: { stages: Stage[] }) {
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8" aria-label="How Jafaluan handles this">
      {stages.map((s, i) => (
        <li
          key={s.name}
          className={`relative rounded-xl border bg-white px-3 py-2.5 shadow-sm ${s.active ? "border-watch ring-2 ring-watch/40" : "border-slate-200"} ${s.level === "idle" ? "opacity-70" : ""}`}
        >
          <div className="flex items-center gap-1.5">
            <span className={`grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold text-white ${DOT[s.level]}`} aria-hidden>
              {ICON[s.level]}
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {i + 1}. {s.name}
            </span>
          </div>
          <div className="mt-1 truncate text-sm font-medium text-slate-900" title={s.detail}>
            {s.detail}
          </div>
          {i < stages.length - 1 && (
            <span className="absolute -right-2 top-1/2 z-10 hidden -translate-y-1/2 text-slate-400 lg:block" aria-hidden>
              ›
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
