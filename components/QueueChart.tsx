"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { clock } from "@/lib/interventions";

export type Series = { key: string; name: string; color: string; dash?: string; width?: number };
export type Marker = { x: number; label: string; color?: string; position?: "top" | "insideTopLeft" | "insideTopRight" };
export type Shade = { x1: number; x2: number; label: string };

const INK_2 = "#64748b";

/** Queue length over time (one y-axis: people). x is minutes after midnight. */
export function QueueChart({
  data,
  series,
  capacityKey,
  markers = [],
  shades = [],
  nowX,
  height = 260,
  yMax,
}: {
  data: Record<string, number | null>[];
  series: Series[];
  capacityKey?: string;
  markers?: Marker[];
  shades?: Shade[];
  nowX?: number;
  height?: number;
  yMax?: number;
}) {
  const xs = data.map((d) => d.t as number);
  const span = xs.length ? xs[xs.length - 1] - xs[0] : 0;
  const step = span > 240 ? 60 : span > 90 ? 30 : span > 40 ? 10 : 5;
  const ticks: number[] = [];
  if (xs.length) for (let x = Math.ceil(xs[0] / step) * step; x <= xs[xs.length - 1]; x += step) ticks.push(x);

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <svg width="22" height="8" aria-hidden>
              <line x1="0" y1="4" x2="22" y2="4" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dash} />
            </svg>
            {s.name}
          </span>
        ))}
        {capacityKey && (
          <span className="inline-flex items-center gap-1.5">
            <svg width="22" height="8" aria-hidden>
              <line x1="0" y1="4" x2="22" y2="4" stroke="#0b1f3a" strokeWidth={1.5} strokeDasharray="2 3" />
            </svg>
            Queue area full (capacity)
          </span>
        )}
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 22, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            domain={["dataMin", "dataMax"]}
            ticks={ticks}
            tickFormatter={(v: number) => clock(v) ?? ""}
            tick={{ fontSize: 11, fill: INK_2 }}
            stroke="#cbd5e1"
          />
          <YAxis
            tick={{ fontSize: 11, fill: INK_2 }}
            stroke="#cbd5e1"
            width={44}
            domain={[0, yMax ?? "auto"]}
            allowDecimals={false}
            label={{ value: "people", angle: -90, position: "insideLeft", fontSize: 11, fill: INK_2, dy: 20 }}
          />
          {shades.map((s) => (
            <ReferenceArea key={`${s.x1}`} x1={s.x1} x2={s.x2} fill="#e2e8f0" fillOpacity={0.7} label={{ value: s.label, fontSize: 10, fill: "#475569", position: "insideTop" }} />
          ))}
          {capacityKey && (
            <Line dataKey={capacityKey} name="Capacity" type="stepAfter" stroke="#0b1f3a" strokeWidth={1.5} strokeDasharray="2 3" dot={false} isAnimationActive={false} />
          )}
          {series.map((s) => (
            <Line
              key={s.key}
              dataKey={s.key}
              name={s.name}
              stroke={s.color}
              strokeWidth={s.width ?? 2}
              strokeDasharray={s.dash}
              dot={false}
              activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          ))}
          {markers.map((m) => (
            <ReferenceLine
              key={`${m.label}${m.x}`}
              x={m.x}
              stroke={m.color ?? "#0b1f3a"}
              strokeDasharray="4 3"
              label={{ value: m.label, position: m.position ?? "top", fontSize: 11, fill: "#0f172a", fontWeight: 600 }}
            />
          ))}
          {nowX !== undefined && <ReferenceLine x={nowX} stroke="#0891b2" strokeWidth={2} label={{ value: "now", position: "insideTopLeft", fontSize: 10, fill: "#0e7490" }} />}
          <Tooltip
            isAnimationActive={false}
            cursor={{ stroke: "#94a3b8", strokeWidth: 1 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                  <div className="mb-1 font-semibold text-slate-900">{clock(label as number)}</div>
                  {payload
                    .filter((p) => p.value !== null && p.value !== undefined)
                    .map((p) => (
                      <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
                        <span className="inline-flex items-center gap-1.5 text-slate-600">
                          <span className="h-0.5 w-3" style={{ background: p.color }} />
                          {p.name}
                        </span>
                        <span className="tabular font-semibold text-slate-900">{Math.round(Number(p.value))}</span>
                      </div>
                    ))}
                </div>
              ) : null
            }
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
