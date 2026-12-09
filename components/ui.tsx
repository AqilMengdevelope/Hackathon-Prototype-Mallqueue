import type { ReactNode } from "react";

/** Every number in the UI carries one of these. Default is SIMULATED. */
export function DataLabel({ kind = "SIMULATED" }: { kind?: "LIVE" | "REPLAY" | "SIMULATED" | "REPLAY · SIMULATED" }) {
  return (
    <span className="inline-flex items-center rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-600">
      {kind}
    </span>
  );
}

export function Card({
  title,
  label,
  right,
  children,
  className = "",
}: {
  title: string;
  label?: Parameters<typeof DataLabel>[0]["kind"] | null;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white shadow-sm ${className}`}>
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-navy">{title}</h2>
          {label !== null && <DataLabel kind={label ?? "SIMULATED"} />}
        </div>
        {right}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? "bg-cyan-600" : "bg-slate-300"
        }`}
      >
        <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4.5" : "translate-x-0.5"}`} />
      </button>
      <span className="text-sm leading-tight">
        <span className="text-slate-800">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-xl font-semibold tabular-nums text-navy">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export type Level = "ok" | "watch" | "alert" | "unknown";

export const LEVEL_STYLE: Record<Level, { dot: string; text: string; bg: string; border: string; word: string }> = {
  ok: { dot: "bg-ok", text: "text-ok-ink", bg: "bg-ok-soft", border: "border-ok", word: "Clear" },
  watch: { dot: "bg-watch", text: "text-watch-ink", bg: "bg-watch-soft", border: "border-watch", word: "Watch" },
  alert: { dot: "bg-alert", text: "text-alert-ink", bg: "bg-alert-soft", border: "border-alert", word: "Action needed" },
  unknown: { dot: "bg-slate-500", text: "text-slate-700", bg: "bg-slate-100", border: "border-slate-400", word: "Unknown" },
};

export function StatusPill({ level, children }: { level: Level; children?: ReactNode }) {
  const s = LEVEL_STYLE[level];
  const icon = level === "ok" ? "✓" : level === "watch" ? "!" : level === "alert" ? "▲" : "?";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border ${s.border} ${s.bg} px-2 py-0.5 text-xs font-semibold ${s.text}`}>
      <span aria-hidden>{icon}</span>
      {children ?? s.word}
    </span>
  );
}
