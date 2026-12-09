"use client";

import type { FeedStatus, ZoneId } from "@/lib/data";

export type ZoneFeed = { status: FeedStatus; ageS: number | null; lastClock: string | null };

export type FloorState = {
  inArea: number; // people inside the queue area
  capacity: number; // queue area spaces (without reroute)
  extraSpaces: number; // extra spaces from moving barriers (0 if not rerouted)
  spill: number; // queuers standing in the walkway
  loiterers: number; // chatting groups at the entrance (not a queue)
  secondLine: number; // second counter's line, standing at the entrance
  secondCounter: boolean;
  timedTickets: boolean;
  passing: number; // shoppers passing through the walkway this minute
  feeds: Record<ZoneId, ZoneFeed>;
};

const STATUS_FILL = { ok: "#0aac23", watch: "#fbb315", alert: "#dc3c3d" };

export function queueLevel(inArea: number, space: number, spill: number): "ok" | "watch" | "alert" {
  if (spill > 0 || inArea >= space) return "alert";
  if (inArea >= 0.7 * space) return "watch";
  return "ok";
}

const AREA = { x: 215, y: 14, w: 380, h: 226 };
const EXT = { x: 175, y: 14, w: 40, h: 226 };
const ENT = { x: 10, y: 14, w: 150, h: 226 };
const CTR = { x: 610, y: 14, w: 180, h: 226 };
const WALK = { x: 10, y: 256, w: 780, h: 112 };

/** Queue positions: 10 x 10 grid, snaking away from the counter (right side). */
function areaSlot(i: number) {
  const row = Math.floor(i / 10);
  const k = i % 10;
  const col = row % 2 === 0 ? 9 - k : k;
  return { x: AREA.x + 22 + col * 37, y: AREA.y + 30 + row * 20.5 };
}
function extSlot(i: number) {
  return { x: EXT.x + 20, y: AREA.y + 30 + i * 20.5 };
}
/** Spill positions: rows in the upper lane of the walkway, starting under the queue area's left edge. */
const SPILL_PER_ROW = 46;
const SPILL_ROWS = 3;
function spillSlot(i: number) {
  const row = Math.floor(i / SPILL_PER_ROW);
  const k = i % SPILL_PER_ROW;
  return { x: 560 - k * 11.5, y: WALK.y + 26 + row * 13 };
}

function FeedBadge({ x, y, feed, anchor = "end" }: { x: number; y: number; feed: ZoneFeed; anchor?: "start" | "end" }) {
  const live = feed.status === "live";
  const color = live ? "#0b6b1a" : feed.status === "stale" ? "#8a5a00" : "#a32122";
  const word = live ? "LIVE" : feed.status === "stale" ? "STALE" : "UNKNOWN";
  const age = feed.ageS === null ? "" : feed.ageS < 90 ? `${Math.round(feed.ageS)} s` : `${Math.round(feed.ageS / 60)} min`;
  return (
    <text x={x} y={y} textAnchor={anchor} fontSize={10} fill={color} fontWeight={600}>
      {live ? "●" : feed.status === "stale" ? "◐" : "○"} {word}
      {age && <tspan fill="#475569" fontWeight={400}>{` · ${live ? age : `last ${feed.lastClock ?? "?"}`}`}</tspan>}
    </text>
  );
}

function Unknown({ r, label }: { r: { x: number; y: number; w: number; h: number }; label: string }) {
  return (
    <g>
      <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="url(#hatch)" opacity={0.9} />
      <rect x={r.x + r.w / 2 - 150} y={r.y + r.h / 2 - 17} width={300} height={34} rx={6} fill="#fff" stroke="#a32122" />
      <text x={r.x + r.w / 2} y={r.y + r.h / 2 + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#a32122">
        {label}
      </text>
    </g>
  );
}

export function FloorPlan({ s }: { s: FloorState }) {
  const space = s.capacity + s.extraSpaces;
  const level = queueLevel(s.inArea, space, s.spill);
  const fill = STATUS_FILL[level];
  const inMain = Math.min(s.inArea, s.capacity);
  const inExt = Math.max(0, Math.min(s.inArea - s.capacity, s.extraSpaces));
  const spillShown = Math.min(s.spill, SPILL_PER_ROW * SPILL_ROWS);
  const walkUnknown = s.feeds.walkway.status !== "live";
  const queueUnknown = s.feeds.queue_area.status !== "live";
  const entUnknown = s.feeds.entrance.status !== "live";
  const passers = Math.min(Math.max(0, Math.round(s.passing)), 40);
  const entranceDots = Math.min(s.loiterers, 40);
  const lineDots = Math.min(s.secondLine, 30);

  return (
    <svg viewBox="0 0 800 380" className="h-auto w-full" role="img" aria-label={`Floor plan: ${s.inArea} in the queue area of ${space}, ${s.spill} in the walkway`}>
      <defs>
        <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="#eef1f5" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="#c3cad5" strokeWidth="3" />
        </pattern>
        <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
        </marker>
      </defs>

      {/* Walkway (shared through-route) */}
      <rect x={WALK.x} y={WALK.y} width={WALK.w} height={WALK.h} rx={8} fill={s.spill > 0 && !walkUnknown ? "#fdecec" : "#f1f5f9"} stroke="#cbd5e1" />
      <text x={WALK.x + 10} y={WALK.y + 16} fontSize={12} fontWeight={600} fill="#0b1f3a">
        Walkway (shared through-route)
      </text>
      <FeedBadge x={WALK.x + WALK.w - 10} y={WALK.y + 16} feed={s.feeds.walkway} />
      {!walkUnknown && (
        <g>
          <line x1={40} y1={WALK.y + 95} x2={760} y2={WALK.y + 95} stroke="#cbd5e1" strokeDasharray="4 6" markerEnd="url(#arrow)" markerStart="url(#arrow)" />
          {Array.from({ length: passers }, (_, i) => (
            <circle key={`p${i}`} cx={50 + ((i * 97) % 700)} cy={WALK.y + 82 + (i % 2) * 12} r={3.2} fill="#94a3b8" />
          ))}
          {Array.from({ length: spillShown }, (_, i) => {
            const p = spillSlot(i);
            return <circle key={`s${i}`} cx={p.x} cy={p.y} r={4.6} fill={STATUS_FILL.alert} stroke="#fff" strokeWidth={1.2} style={{ transition: "cx .35s, cy .35s" }} />;
          })}
          {s.spill > spillShown && (
            <text x={30} y={WALK.y + 52} fontSize={11} fontWeight={600} fill="#a32122">
              +{s.spill - spillShown} more queuing along the walkway
            </text>
          )}
          {s.spill > 0 && (
            <text x={575} y={WALK.y + 40} fontSize={11} fontWeight={600} fill="#a32122">
              ▲ {s.spill} queuing in the walkway
            </text>
          )}
        </g>
      )}
      {walkUnknown && <Unknown r={{ x: WALK.x + 4, y: WALK.y + 24, w: WALK.w - 8, h: WALK.h - 30 }} label="Walkway UNKNOWN · staff please confirm" />}

      {/* Entrance */}
      <rect x={ENT.x} y={ENT.y} width={ENT.w} height={ENT.h} rx={8} fill={s.secondLine + s.loiterers >= 30 ? "#fff6dc" : "#f8fafc"} stroke="#cbd5e1" />
      <line x1={ENT.x} y1={ENT.y + 70} x2={ENT.x} y2={ENT.y + 150} stroke="#f4f7fb" strokeWidth={6} />
      <text x={ENT.x + 10} y={ENT.y + 18} fontSize={12} fontWeight={600} fill="#0b1f3a">
        Entrance
      </text>
      <FeedBadge x={ENT.x + 10} y={ENT.y + 32} feed={s.feeds.entrance} anchor="start" />
      {!entUnknown && (
        <g>
          {Array.from({ length: entranceDots }, (_, i) => {
            const g = Math.floor(i / 4);
            const k = i % 4;
            return <circle key={`l${i}`} cx={ENT.x + 30 + (g % 3) * 42 + (k % 2) * 9} cy={ENT.y + 60 + Math.floor(g / 3) * 30 + Math.floor(k / 2) * 9} r={3.6} fill="#94a3b8" />;
          })}
          {Array.from({ length: lineDots }, (_, i) => (
            <circle key={`c${i}`} cx={ENT.x + 135 - (i % 10) * 11} cy={ENT.y + 200 + Math.floor(i / 10) * 10} r={3.8} fill={STATUS_FILL.watch} />
          ))}
          {s.loiterers > 0 && (
            <text x={ENT.x + 10} y={ENT.y + 190} fontSize={10} fill="#475569">
              {s.loiterers} chatting (not a queue)
            </text>
          )}
          {s.secondLine > 0 && (
            <text x={ENT.x + 10} y={ENT.y + 178} fontSize={10} fill="#8a5a00">
              {s.secondLine} in 2nd counter line
            </text>
          )}
        </g>
      )}
      {entUnknown && <Unknown r={{ x: ENT.x + 4, y: ENT.y + 40, w: ENT.w - 8, h: ENT.h - 46 }} label="UNKNOWN" />}

      {/* Reroute extension */}
      {s.extraSpaces > 0 && (
        <g>
          <rect x={EXT.x} y={EXT.y} width={EXT.w + 4} height={EXT.h} fill="#ecfeff" stroke="#0891b2" strokeDasharray="5 4" />
          {Array.from({ length: s.extraSpaces }, (_, i) => {
            const p = extSlot(i);
            return <circle key={`e${i}`} cx={p.x} cy={p.y} r={4.2} fill={i < inExt ? fill : "none"} stroke={i < inExt ? "#fff" : "#cbd5e1"} />;
          })}
        </g>
      )}

      {/* Queue area with its capacity boundary */}
      <rect x={AREA.x} y={AREA.y} width={AREA.w} height={AREA.h} rx={8} fill="#fff" stroke={level === "alert" ? "#dc3c3d" : "#0b1f3a"} strokeWidth={2} strokeDasharray="8 5" />
      <text x={AREA.x + 10} y={AREA.y + 16} fontSize={12} fontWeight={600} fill="#0b1f3a">
        Queue area · holds {s.capacity}
        {s.extraSpaces ? ` + ${s.extraSpaces}` : ""}
      </text>
      <FeedBadge x={AREA.x + AREA.w - 10} y={AREA.y + 16} feed={s.feeds.queue_area} />
      {!queueUnknown &&
        Array.from({ length: s.capacity }, (_, i) => {
          const p = areaSlot(i);
          const on = i < inMain;
          return <circle key={`q${i}`} cx={p.x} cy={p.y} r={on ? 5 : 3} fill={on ? fill : "#e2e8f0"} stroke={on ? "#fff" : "none"} strokeWidth={1.2} />;
        })}
      {queueUnknown && <Unknown r={{ x: AREA.x + 4, y: AREA.y + 24, w: AREA.w - 8, h: AREA.h - 28 }} label="Queue count UNKNOWN · staff please confirm" />}
      {s.timedTickets && (
        <text x={AREA.x + 10} y={AREA.y + AREA.h - 6} fontSize={10} fill="#0e7490" fontWeight={600}>
          Timed entry on · others get a return time
        </text>
      )}

      {/* Counter */}
      <rect x={CTR.x} y={CTR.y} width={CTR.w} height={CTR.h} rx={8} fill="#f8fafc" stroke="#cbd5e1" />
      <text x={CTR.x + 10} y={CTR.y + 18} fontSize={12} fontWeight={600} fill="#0b1f3a">
        Counter
      </text>
      <FeedBadge x={CTR.x + 10} y={CTR.y + 32} feed={s.feeds.counter} anchor="start" />
      <rect x={CTR.x + 60} y={CTR.y + 60} width={100} height={34} rx={4} fill="#0b1f3a" />
      <text x={CTR.x + 110} y={CTR.y + 81} textAnchor="middle" fontSize={11} fill="#fff" fontWeight={600}>
        Counter 1 · open
      </text>
      <rect x={CTR.x + 60} y={CTR.y + 130} width={100} height={34} rx={4} fill={s.secondCounter ? "#0891b2" : "#fff"} stroke={s.secondCounter ? "none" : "#94a3b8"} strokeDasharray={s.secondCounter ? undefined : "4 3"} />
      <text x={CTR.x + 110} y={CTR.y + 151} textAnchor="middle" fontSize={11} fill={s.secondCounter ? "#fff" : "#64748b"} fontWeight={600}>
        Counter 2 · {s.secondCounter ? "open" : "closed"}
      </text>
    </svg>
  );
}
