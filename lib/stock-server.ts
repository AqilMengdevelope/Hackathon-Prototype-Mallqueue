import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Index, Run, Truth } from "./data";

const dataDir = path.join(process.cwd(), "public", "data");
let indexPromise: Promise<Index> | undefined;
const runs = new Map<string, Promise<Run>>();
function loadIndex() {
  if (!indexPromise) indexPromise = readFile(path.join(dataDir, "index.json"), "utf8").then((text) => JSON.parse(text) as Index);
  return indexPromise;
}
function rowMinutes(row: Truth) {
  const match = /T(\d{2}):(\d{2})/.exec(row.time || "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
}
export async function stockAt(scenario: string, policy: string, minutes: number) {
  const index = await loadIndex();
  // Whitelist from the index, never interpret request data as a filesystem path.
  const file = index.scenarios[scenario]?.runs[policy];
  if (!file || path.basename(file) !== file) return null;
  if (!runs.has(file)) runs.set(file, readFile(path.join(dataDir, file), "utf8").then((text) => JSON.parse(text) as Run));
  const run = await runs.get(file)!;
  const rows = run.truth;
  if (!rows?.length) return null;
  const firstMin = rowMinutes(rows[0]);
  const lastMin = rowMinutes(rows[rows.length - 1]);
  const clamped = minutes < firstMin ? "before" : minutes > lastMin ? "after" : null;
  const target = Math.min(lastMin, Math.max(firstMin, minutes));
  let idx = 0;
  for (let i = 0; i < rows.length; i++) {
    if (rowMinutes(rows[i]) <= target) idx = i; else break;
  }
  const row = rows[idx];
  const prev = rows[Math.max(0, idx - 15)];
  const span = Math.max(1, rowMinutes(row) - rowMinutes(prev));
  const perMin = idx > 0 ? Math.max(0, (prev.stock_left - row.stock_left) / span) : 0;
  const total = Math.max(...rows.map((row) => row.stock_left));
  const soldOutRow = rows.find((row) => row.stock_left === 0);
  const left = row.stock_left;
  const openMatch = /^(\d{2}):(\d{2})$/.exec(index.clock.store_open);
  const storeOpen = openMatch ? Number(openMatch[1]) * 60 + Number(openMatch[2]) : firstMin;
  const timeline = rows.filter((row) => rowMinutes(row) % 60 === 0 && rowMinutes(row) >= storeOpen).map((row) => ({ minutes: rowMinutes(row), left: row.stock_left }));
  if (soldOutRow && !timeline.some((row) => row.minutes === rowMinutes(soldOutRow))) {
    timeline.push({ minutes: rowMinutes(soldOutRow), left: 0 });
    timeline.sort((a, b) => a.minutes - b.minutes);
  }
  return {
    scenario, policy, minutes: target, clamped, forecastStart: firstMin, forecastEnd: lastMin,
    stock: { left, total, status: left === 0 ? "sold_out" : left <= total * 0.1 ? "low" : "in_stock", soldOutAt: soldOutRow ? rowMinutes(soldOutRow) : null, perMin: Math.round(perMin * 10) / 10 },
    slot: { deferred: row.deferred_waiting, slotsLeft: row.slots_left_to_issue, queue: row.queue, servedPerMin: row.served_per_min },
    timeline, label: index.data_label || "SIMULATED", notice: index.notice || "",
  };
}
