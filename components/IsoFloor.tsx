"use client";

import { useState, type ReactNode } from "react";

/**
 * Isometric ("3D") view of the pop-up: entrance, queue area, counters, walkway.
 * Plain SVG with a painter's sort, so it is fast and needs no 3D library.
 * World units are metres-ish: x runs along the walkway, y from the shop front to the walkway, z is up.
 */

export const PEOPLE = { queue: "#257de0", passing: "#00b894", overflow: "#f47230" };

export type IsoState = {
  inArea: number;
  capacity: number;
  extraSpaces: number;
  spill: number;
  loiterers: number;
  secondLine: number;
  secondCounter: boolean;
  spareCounter: boolean;
  timedTickets: boolean;
  passing: number;
  walkwayUnknown: boolean;
  queueUnknown: boolean;
  entranceUnknown: boolean;
  tick?: number;
};

const S = 22;
const W = 26;
const D = 17;
const CX = W / 2;
const CY = D / 2;
const C30 = 0.866;

type V3 = [number, number, number];
type Item = { depth: number; node: ReactNode };

function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}

function makeView(rot: number) {
  const r = (x: number, y: number): [number, number] => {
    const dx = x - CX;
    const dy = y - CY;
    return rot === 0 ? [dx, dy] : rot === 1 ? [-dy, dx] : rot === 2 ? [-dx, -dy] : [dy, -dx];
  };
  const rn = (nx: number, ny: number): [number, number] => (rot === 0 ? [nx, ny] : rot === 1 ? [-ny, nx] : rot === 2 ? [-nx, -ny] : [ny, -nx]);
  const p = (x: number, y: number, z = 0): [number, number] => {
    const [X, Y] = r(x, y);
    return [(X - Y) * C30 * S, (X + Y) * 0.5 * S - z * S];
  };
  const pts = (list: V3[]) => list.map(([x, y, z]) => p(x, y, z).map((v) => v.toFixed(1)).join(",")).join(" ");
  const depth = (x: number, y: number) => {
    const [X, Y] = r(x, y);
    return X + Y;
  };
  return { r, rn, p, pts, depth };
}

type View = ReturnType<typeof makeView>;

/** An axis-aligned box: visible sides (shaded) then the top. */
function box(v: View, key: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string, top?: string): ReactNode {
  const faces: { n: [number, number]; poly: V3[] }[] = [
    { n: [0, 1], poly: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]] },
    { n: [1, 0], poly: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]] },
    { n: [0, -1], poly: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] },
    { n: [-1, 0], poly: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]] },
  ];
  return (
    <g key={key}>
      {faces.map((f, i) => {
        const [nx, ny] = v.rn(...f.n);
        if (nx + ny <= 0) return null;
        return <polygon key={i} points={v.pts(f.poly)} fill={shade(color, nx > 0 ? 0.72 : 0.86)} />;
      })}
      <polygon points={v.pts([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]])} fill={top ?? color} />
    </g>
  );
}

function faceVisible(v: View, n: [number, number]) {
  const [nx, ny] = v.rn(...n);
  return nx + ny > 0;
}

/** Text lying in a plane: origin, a direction along the text, a direction "down" the text. */
function planeText(v: View, key: string, o: V3, u: V3, d: V3, text: string, size: number, color: string, weight = 700, spacing = 0) {
  const [ox, oy] = v.p(...o);
  const [ux, uy] = v.p(o[0] + u[0], o[1] + u[1], o[2] + u[2]);
  const [dx, dy] = v.p(o[0] + d[0], o[1] + d[1], o[2] + d[2]);
  return (
    <text key={key} transform={`matrix(${ux - ox},${uy - oy},${dx - ox},${dy - oy},${ox},${oy})`} fontSize={size} fill={color} fontWeight={weight} letterSpacing={spacing}>
      {text}
    </text>
  );
}

/** Floor text that always reads left to right, whatever the rotation. */
function floorText(v: View, key: string, x: number, y: number, text: string, size: number, color: string) {
  const dirs: V3[] = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]];
  let best = dirs[0];
  let bestScore = -1e9;
  for (const d of dirs) {
    const a = v.p(0, 0);
    const b = v.p(d[0], d[1]);
    const score = b[0] - a[0] - Math.abs(b[1] - a[1]) * 0.1;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  const cand: V3[] = [[-best[1], best[0], 0], [best[1], -best[0], 0]];
  const down = cand.find((c) => v.p(c[0], c[1])[1] - v.p(0, 0)[1] > 0) ?? cand[0];
  return planeText(v, key, [x, y, 0], best, down, text, size, color, 700, 0.08);
}

const SKIN = ["#f1c7a3", "#e0ac85", "#c68a5e", "#8d5a3b"];

function person(v: View, key: string, x: number, y: number, shirt: string, seed: number): Item {
  const w = 0.17;
  const skin = SKIN[seed % SKIN.length];
  return {
    depth: v.depth(x, y),
    node: (
      <g key={key}>
        {box(v, "l", x - w, y - 0.12, 0, x + w, y + 0.12, 0.34, "#273142")}
        {box(v, "t", x - w - 0.02, y - 0.14, 0.34, x + w + 0.02, y + 0.14, 0.78, shirt)}
        {box(v, "h", x - 0.12, y - 0.11, 0.8, x + 0.12, y + 0.11, 1.03, skin, seed % 3 === 0 ? "#3b2a20" : "#22180f")}
      </g>
    ),
  };
}

/** Queue slots: 10 x 10, row 0 at the counters, snaking back towards the walkway. */
function slot(i: number): [number, number] {
  const row = Math.floor(i / 10);
  const k = i % 10;
  const col = row % 2 === 0 ? k : 9 - k;
  return [6.4 + col * 1.5, 6.4 + row * 0.66];
}

export function IsoFloor({ s, overlay }: { s: IsoState; overlay?: ReactNode }) {
  const [rot, setRot] = useState(0);
  const v = makeView(rot);
  const tick = s.tick ?? 0;

  // Bounds of the drawing.
  const corners = [v.p(0, 0, -0.5), v.p(W, 0, -0.5), v.p(W, D, -0.5), v.p(0, D, -0.5), v.p(0, 0, 3.6), v.p(W, 0, 3.6), v.p(W, D, 3.6), v.p(0, D, 3.6)];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const pad = 14;
  const vb = `${Math.min(...xs) - pad} ${Math.min(...ys) - pad} ${Math.max(...xs) - Math.min(...xs) + 2 * pad} ${Math.max(...ys) - Math.min(...ys) + 2 * pad}`;

  const floor = (key: string, x0: number, y0: number, x1: number, y1: number, fill: string, extra?: object) => (
    <polygon key={key} points={v.pts([[x0, y0, 0.01], [x1, y0, 0.01], [x1, y1, 0.01], [x0, y1, 0.01]])} fill={fill} {...extra} />
  );

  // Cut tall things away when they sit in front of the scene, so they never hide the queue.
  const tall = (x0: number, y0: number, x1: number, y1: number, h: number) => (v.depth((x0 + x1) / 2, (y0 + y1) / 2) > 2 ? Math.min(h, 0.35) : h);

  const items: Item[] = [];
  const bigDepth = (x0: number, y0: number, x1: number, y1: number) =>
    Math.min(v.depth(x0, y0), v.depth(x1, y0), v.depth(x1, y1), v.depth(x0, y1)) + 0.01;
  const addBox = (key: string, x0: number, y0: number, x1: number, y1: number, h: number, color: string, top?: string, extra?: (h: number) => ReactNode) => {
    const hh = tall(x0, y0, x1, y1, h);
    items.push({
      depth: bigDepth(x0, y0, x1, y1),
      node: (
        <g key={key}>
          {box(v, "b", x0, y0, 0, x1, y1, hh, color, top)}
          {extra?.(hh)}
        </g>
      ),
    });
  };

  // Shelves and walls (back and left).
  const shelfBands = (x0: number, x1: number, yFront: number) => (h: number) =>
    h > 1 && faceVisible(v, [0, 1])
      ? [0.5, 1.15, 1.8].map((z, i) => (
          <g key={i}>
            {Array.from({ length: Math.floor((x1 - x0 - 0.4) / 0.55) }, (_, k) => (
              <polygon
                key={k}
                points={v.pts([
                  [x0 + 0.25 + k * 0.55, yFront, z],
                  [x0 + 0.65 + k * 0.55, yFront, z],
                  [x0 + 0.65 + k * 0.55, yFront, z + 0.4],
                  [x0 + 0.25 + k * 0.55, yFront, z + 0.4],
                ])}
                fill={["#f47230", "#257de0", "#00b894", "#f2a600", "#ee7fac"][(k + i * 2) % 5]}
                opacity={0.85}
              />
            ))}
          </g>
        ))
      : null;
  addBox("shelfL", 0.4, 0.3, 7.6, 1.4, 2.5, "#f8fafc", "#ffffff", shelfBands(0.4, 7.6, 1.4));
  addBox("shelfR", 21.6, 0.3, 25.6, 1.4, 2.5, "#f8fafc", "#ffffff", shelfBands(21.6, 25.6, 1.4));
  addBox("wallB", 0, -0.3, W, 0, 3.0, "#e2e8f0", "#f1f5f9");
  addBox("wallL1", -0.3, 0, 0, 5, 2.6, "#dbe4ee", "#eef2f7");
  addBox("wallL2", -0.3, 9.2, 0, 12.8, 2.6, "#dbe4ee", "#eef2f7");

  // The pop-up store with its sign.
  addBox("store", 8.2, 0, 20.8, 4.0, 3.3, "#1b3558", "#16304f", (h) =>
    h > 1 && faceVisible(v, [0, 1]) ? (
      <g>
        <polygon points={v.pts([[8.2, 4.0, 3.0], [20.8, 4.0, 3.0], [20.8, 4.0, 3.18], [8.2, 4.0, 3.18]])} fill="#2dd4bf" />
        {planeText(v, "sign", [10.2, 4.0, 2.0], [1, 0, 0], [0, 0, -1], "P O P - U P   /   A", 0.95, "#ffffff", 700)}
      </g>
    ) : null,
  );

  // Counters (with the cashier drawn behind or in front depending on the view).
  const counter = (key: string, x0: number, x1: number, label: string, face: string, staffed: boolean) => {
    const y0 = 4.25;
    const y1 = 5.2;
    const cashier = staffed ? person(v, `${key}s`, (x0 + x1) / 2, 3.75, "#0f766e", 1) : null;
    const behind = cashier && cashier.depth < v.depth((x0 + x1) / 2, (y0 + y1) / 2);
    items.push({
      depth: bigDepth(x0, y0, x1, y1),
      node: (
        <g key={key}>
          {behind && cashier.node}
          {box(v, "c", x0, y0, 0, x1, y1, 1.05, face, "#f8fafc")}
          {faceVisible(v, [0, 1]) && planeText(v, "t", [x0 + 0.35, y1, 0.72], [1, 0, 0], [0, 0, -1], label, 0.42, "#ffffff", 700, 0.05)}
          {cashier && !behind && cashier.node}
        </g>
      ),
    });
  };
  counter("c1", 9.6, 13.9, "01  OPEN", "#1d4ed8", true);
  counter(
    "c2",
    15.1,
    19.4,
    s.secondCounter ? "02  OPEN" : s.spareCounter ? "02  READY" : "02  CLOSED",
    s.secondCounter ? "#1d4ed8" : s.spareCounter ? "#64748b" : "#94a3b8",
    s.secondCounter,
  );

  // Plants.
  for (const [i, [x, y]] of ([[22.8, 6.6], [22.8, 11.6], [7.9, 2.6]] as [number, number][]).entries()) {
    items.push({
      depth: v.depth(x, y),
      node: (
        <g key={`pl${i}`}>
          {box(v, "p", x - 0.45, y - 0.45, 0, x + 0.45, y + 0.45, 0.6, "#e2e8f0", "#f8fafc")}
          {box(v, "g", x - 0.35, y - 0.35, 0.6, x + 0.35, y + 0.35, 1.2, "#2f9e5b", "#3fb56d")}
        </g>
      ),
    });
  }

  // Stanchions around the queue area (open on the counter side).
  const space = s.capacity + s.extraSpaces;
  const qx0 = s.extraSpaces ? 3.3 : 5.6;
  const posts: [number, number][] = [];
  for (let x = qx0; x <= 21.01; x += 1.55) posts.push([x, 12.9]);
  for (let y = 5.8; y < 12.9; y += 1.4) posts.push([21.0, y], [qx0, y]);
  for (const [i, [x, y]] of posts.entries()) {
    items.push({ depth: v.depth(x, y) - 0.3, node: <g key={`po${i}`}>{box(v, "p", x - 0.07, y - 0.07, 0, x + 0.07, y + 0.07, 0.8, "#475569", "#64748b")}</g> });
  }
  const rope = (a: [number, number], b: [number, number], k: string) => {
    const [x1, y1] = v.p(a[0], a[1], 0.72);
    const [x2, y2] = v.p(b[0], b[1], 0.72);
    items.push({ depth: v.depth((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) - 0.3, node: <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#334155" strokeWidth={1.4} /> });
  };
  rope([qx0, 12.9], [21.0, 12.9], "r1");
  rope([21.0, 5.8], [21.0, 12.9], "r2");
  rope([qx0, 5.8], [qx0, 12.9], "r3");

  // People in the queue area.
  if (!s.queueUnknown) {
    const main = Math.min(s.inArea, s.capacity, 100);
    for (let i = 0; i < main; i++) {
      const [x, y] = slot(i);
      items.push(person(v, `q${i}`, x + ((i * 37) % 5) * 0.04, y, PEOPLE.queue, i));
    }
    const ext = Math.max(0, Math.min(s.inArea - s.capacity, s.extraSpaces));
    for (let i = 0; i < ext; i++) items.push(person(v, `x${i}`, 4.4, 6.4 + i * 0.66, PEOPLE.queue, i + 3));
  }

  // Overflow into the walkway, and shoppers passing through.
  const spillShown = s.walkwayUnknown ? 0 : Math.min(s.spill, 75);
  for (let i = 0; i < spillShown; i++) {
    const row = Math.floor(i / 25);
    const k = i % 25;
    items.push(person(v, `s${i}`, 20.5 - k * 0.8, 13.55 + row * 0.72, PEOPLE.overflow, i + 1));
  }
  if (!s.walkwayUnknown) {
    const n = Math.min(Math.max(0, Math.round(s.passing)), 14);
    for (let i = 0; i < n; i++) {
      const lane = i % 2;
      const base = (i * 3.9 + (lane ? -tick * 0.9 : tick * 0.9)) % 25;
      const x = ((base + 25) % 25) + 0.5;
      items.push(person(v, `w${i}`, x, 15.75 + lane * 0.6 + (i % 3) * 0.12, PEOPLE.passing, i + 2));
    }
  }

  // Entrance: groups chatting (not a queue) and the second counter's line.
  if (!s.entranceUnknown) {
    for (let i = 0; i < Math.min(s.loiterers, 24); i++) {
      const g = Math.floor(i / 4);
      const k = i % 4;
      items.push(person(v, `e${i}`, 1.0 + (g % 2) * 2.0 + (k % 2) * 0.5, 6.0 + Math.floor(g / 2) * 2.0 + Math.floor(k / 2) * 0.5, "#94a3b8", i));
    }
    for (let i = 0; i < Math.min(s.secondLine, 24); i++) {
      items.push(person(v, `l${i}`, 4.2 - (i % 4) * 0.75, 11.8 - Math.floor(i / 4) * 0.7, PEOPLE.queue, i + 2));
    }
  }

  items.sort((a, b) => a.depth - b.depth);

  // Overflow patch on the walkway floor.
  const spillRows = Math.min(3, Math.ceil(spillShown / 25));
  const spillCols = Math.min(spillShown, 25);
  const level = s.spill > 0 || s.inArea >= space ? "alert" : s.inArea >= 0.7 * space ? "watch" : "ok";

  return (
    <div className="relative">
      <svg viewBox={vb} className="h-auto w-full" role="img" aria-label={`3D view: ${s.inArea} in the queue area of ${space}, ${s.spill} queuing in the walkway`}>
        <defs>
          <pattern id="iso-overflow" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <rect width="10" height="10" fill="#fbc4b4" />
            <line x1="0" y1="0" x2="0" y2="10" stroke="#f59a83" strokeWidth="4" />
          </pattern>
          <pattern id="iso-unknown" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="9" height="9" fill="#e5e7eb" />
            <line x1="0" y1="0" x2="0" y2="9" stroke="#c4cad3" strokeWidth="3.5" />
          </pattern>
        </defs>

        {/* Slab */}
        {box(v, "slab", 0, 0, -0.45, W, D, 0, "#cbd5e1", "#f8fafc")}
        {floor("ent", 0, 1.6, 5.6, 12.8, "#f1f5f9")}
        {floor("mat", 0.1, 5.4, 1.2, 8.8, "#dbe4ee")}
        {floor("qa", qx0, 5.7, 21.0, 12.9, level === "alert" ? "#fde7e3" : "#e6ecfb")}
        {s.extraSpaces > 0 && floor("ext", 3.3, 5.7, 5.6, 12.9, "#d7f3f8", { stroke: "#0891b2", strokeDasharray: "5 4", strokeWidth: 1.2 })}
        {floor("walk", 0, 13.1, W, D, "#d3f0e3")}
        {[2, 7.5, 13, 18.5, 24].map((x, i) =>
          floorText(v, `ar${i}`, x - 0.6, 16.8, i % 2 ? "◂ ◂" : "▸ ▸", 0.7, "#8fd3b6"),
        )}
        {spillShown > 0 && floor("ovf", 20.9 - spillCols * 0.8, 13.15, 21.1, 13.35 + spillRows * 0.72, "url(#iso-overflow)")}
        {s.walkwayUnknown && floor("wu", 0, 13.1, W, D, "url(#iso-unknown)")}
        {s.queueUnknown && floor("qu", qx0, 5.7, 21.0, 12.9, "url(#iso-unknown)")}
        {s.entranceUnknown && floor("eu", 0, 1.6, 5.6, 12.8, "url(#iso-unknown)")}
        {floorText(v, "lw", 0.8, 14.6, s.walkwayUnknown ? "WALKWAY · UNKNOWN · STAFF PLEASE CONFIRM" : "WALKWAY", 0.62, s.walkwayUnknown ? "#a32122" : "#3f8f6e")}
        {floorText(v, "lq", qx0 + 0.3, 12.65, `QUEUE AREA · HOLDS ${space}${s.queueUnknown ? " · UNKNOWN" : ""}`, 0.5, s.queueUnknown ? "#a32122" : "#64748b")}
        {floorText(v, "le", 0.4, 2.4, s.entranceUnknown ? "ENTRANCE · UNKNOWN" : "ENTRANCE", 0.5, s.entranceUnknown ? "#a32122" : "#64748b")}

        {items.map((it) => it.node)}
      </svg>

      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 text-sm font-semibold text-slate-600">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M12 2 3 7v10l9 5 9-5V7z" />
          <path d="M3 7l9 5 9-5M12 12v10" />
        </svg>
        3D
      </div>
      <div className="absolute right-3 top-3 flex gap-2">
        {[
          { d: -1, label: "Rotate left", path: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5" },
          { d: 1, label: "Rotate right", path: "M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" },
        ].map((b) => (
          <button
            key={b.d}
            type="button"
            aria-label={b.label}
            title={b.label}
            onClick={() => setRot((rot + b.d + 4) % 4)}
            className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={b.path} />
            </svg>
          </button>
        ))}
      </div>
      {overlay}
    </div>
  );
}
