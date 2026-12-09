import { randomBytes } from "node:crypto";

export type ReturnWindow = {
  id: string; start: number; end: number; label: string; capacity: number;
  status: "open" | "closed"; closedAt: number | null;
};
export type Booking = {
  code: string; partySize: number; windowId: string; windowLabel: string;
  windowStart: number; windowEnd: number; createdAt: number;
  checkedIn: boolean; checkedInAt: number | null; requestId: string | null;
};
export type TimedEntryState = {
  approved: boolean; approvedAt: number | null; simMinutes: number;
  windows: ReturnWindow[]; bookings: Record<string, Booking>;
  departuresConfirmed: Record<string, boolean>;
};
export const WINDOW_START = 915;
export const CAPACITY = 12;
const SLOT_MINUTES = 15;

export function minToClock(minutes: number) {
  const t = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60);
  return `${((h + 11) % 12) + 1}:${String(t % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
function hhmm(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
function makeWindow(start: number): ReturnWindow {
  const end = start + SLOT_MINUTES;
  return {
    id: `${hhmm(start)}-${hhmm(end)}`, start, end,
    label: `${minToClock(start).toUpperCase()} – ${minToClock(end).toUpperCase()}`,
    capacity: CAPACITY, status: "open", closedAt: null,
  };
}
export function freshState(): TimedEntryState {
  return {
    approved: false, approvedAt: null, simMinutes: 855,
    windows: [makeWindow(WINDOW_START)], bookings: {}, departuresConfirmed: {},
  };
}
export function windowBookings(state: TimedEntryState, id: string) {
  return Object.values(state.bookings).filter((booking) => booking.windowId === id);
}
export function currentWindow(state: TimedEntryState) {
  return state.windows.find((window) => window.status === "open") ?? null;
}
export function windowStats(state: TimedEntryState, window: ReturnWindow) {
  const list = windowBookings(state, window.id);
  const reserved = list.reduce((sum, booking) => sum + booking.partySize, 0);
  const checkedIn = list.filter((booking) => booking.checkedIn).reduce((sum, booking) => sum + booking.partySize, 0);
  return { ...window, reserved, checkedIn, expectedReturns: reserved - checkedIn, remaining: Math.max(0, window.capacity - reserved) };
}
export function rollWindows(state: TimedEntryState) {
  const now = state.simMinutes;
  state.windows = state.windows.filter((window) => {
    if (window.status !== "open" || now < window.end) return true;
    if (windowBookings(state, window.id).length === 0) return false;
    window.status = "closed";
    window.closedAt = now;
    return true;
  });
  if (currentWindow(state)) return;
  const last = state.windows[state.windows.length - 1];
  const earliest = last ? last.end : WINDOW_START;
  const start = Math.max(earliest, WINDOW_START + Math.floor(Math.max(0, now - WINDOW_START) / SLOT_MINUTES) * SLOT_MINUTES);
  state.windows.push(makeWindow(start));
}
export function bookingSummary(state: TimedEntryState) {
  const window = currentWindow(state);
  return {
    approved: state.approved, approvedAt: state.approvedAt,
    simMinutes: state.simMinutes, simClock: minToClock(state.simMinutes),
    window: window ? windowStats(state, window) : null,
    closedWindows: state.windows.filter((window) => window.status === "closed").map((window) => ({ ...windowStats(state, window), bookings: windowBookings(state, window.id) })),
    bookings: Object.values(state.bookings), departuresConfirmed: Object.keys(state.departuresConfirmed),
  };
}
export function bookOrReturnExisting(state: TimedEntryState, partySize: number, requestId: string | null) {
  if (!state.approved) return { ok: false, error: "Timed entry is not open yet." };
  if (requestId) {
    const existing = Object.values(state.bookings).find((booking) => booking.requestId === requestId);
    if (existing) return { ok: true, booking: existing, idempotent: true };
  }
  const window = currentWindow(state);
  if (!window) return { ok: false, error: "No return window is open right now." };
  const remaining = windowStats(state, window).remaining;
  if (partySize > remaining) return { ok: false, error: `Only ${remaining} places left; cannot book ${partySize}.` };
  let code: string;
  do { code = "TIQ-" + randomBytes(4).toString("hex").toUpperCase(); } while (state.bookings[code]);
  const booking: Booking = {
    code, partySize, windowId: window.id, windowLabel: window.label,
    windowStart: window.start, windowEnd: window.end, createdAt: Date.now(),
    checkedIn: false, checkedInAt: null, requestId,
  };
  state.bookings[code] = booking;
  return { ok: true, booking };
}
export function tryCheckIn(state: TimedEntryState, code: string) {
  const booking = state.bookings[code];
  if (!booking) return { ok: false, error: "Booking code not found." };
  if (booking.checkedIn) return { ok: false, error: "This booking was already checked in." };
  const window = state.windows.find((window) => window.id === booking.windowId);
  if (!window || window.status === "closed" || state.simMinutes >= booking.windowEnd) {
    return { ok: false, error: `Window closed at ${minToClock(booking.windowEnd)}. This booking missed its slot.` };
  }
  if (state.simMinutes < booking.windowStart) return { ok: false, error: `Window opens at ${minToClock(booking.windowStart)}. It is ${minToClock(state.simMinutes)} now.` };
  booking.checkedIn = true;
  booking.checkedInAt = state.simMinutes;
  return { ok: true, booking };
}
export function confirmDeparture(state: TimedEntryState, code: string) {
  if (!state.bookings[code]) return { ok: false, error: "Booking code not found." };
  if (state.departuresConfirmed[code]) return { ok: false, error: "Departure already confirmed.", already: true };
  state.departuresConfirmed[code] = true;
  return { ok: true };
}
