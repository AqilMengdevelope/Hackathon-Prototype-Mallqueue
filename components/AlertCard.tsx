"use client";

import type { ReactNode } from "react";
import { DataLabel, LEVEL_STYLE, StatusPill, type Level } from "./ui";

/** Every alert has a zone, a reason, a deadline and how recent / reliable the data is. */
export function AlertCard({
  level,
  heading,
  text,
  facts,
  label = "SIMULATED",
  children,
}: {
  level: Level;
  heading: string;
  text: string;
  facts: { k: string; v: ReactNode }[];
  label?: Parameters<typeof DataLabel>[0]["kind"];
  children?: ReactNode;
}) {
  const s = LEVEL_STYLE[level];
  return (
    <section className={`rounded-lg border-l-4 ${s.border} border border-slate-200 bg-white shadow-sm`}>
      <div className={`flex items-center justify-between gap-2 rounded-tr-lg px-4 py-2.5 ${s.bg}`}>
        <div className="flex items-center gap-2">
          <StatusPill level={level} />
          <h2 className="text-sm font-semibold text-navy">{heading}</h2>
        </div>
        <DataLabel kind={label} />
      </div>
      <div className="space-y-3 p-4">
        <p className="text-[15px] leading-snug text-slate-900">{text}</p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-4">
          {facts.map((f) => (
            <div key={f.k}>
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">{f.k}</dt>
              <dd className="tabular font-semibold text-slate-900">{f.v}</dd>
            </div>
          ))}
        </dl>
        {children}
      </div>
    </section>
  );
}
