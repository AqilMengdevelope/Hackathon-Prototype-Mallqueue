"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { QRCode } from "./QRCode";
import { DataLabel, StatusPill } from "./ui";
import { readApiResponse, apiErrorMessage } from "../lib/api-client";

type WindowState = {
  id: string;
  start: number;
  end: number;
  label: string;
  capacity: number;
  status: "open" | "closed";
  closedAt: number | null;
  reserved: number;
  checkedIn: number;
  expectedReturns: number;
  remaining: number;
};

type Booking = {
  code: string;
  partySize: number;
  windowId: string;
  windowLabel: string;
  windowStart: number;
  windowEnd: number;
  checkedIn: boolean;
  checkedInAt: number | null;
  departed?: boolean;
  windowStatus?: "open" | "closed";
};

type ClosedWindow = WindowState & { bookings: Booking[] };

type BookingState = {
  approved: boolean;
  approvedAt: number | null;
  simMinutes: number;
  simClock: string;
  window: WindowState;
  closedWindows: ClosedWindow[];
  bookings: Booking[];
  departuresConfirmed: string[];
};

function minToClock(m: number): string {
  const t = ((Math.round(m) % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60);
  const mm = t % 60;
  return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

const STAFF_TOKEN = "demo-staff-2026";

function useStaffToken() {
  const [token, setToken] = useState(STAFF_TOKEN);
  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = sessionStorage.getItem("tiq_staff_token");
      if (stored) setToken(stored);
    }
  }, []);
  const save = useCallback((t: string) => {
    setToken(t);
    if (typeof window !== "undefined") sessionStorage.setItem("tiq_staff_token", t);
  }, []);
  return { token, save };
}

export function TimedEntryPanel({ onExpectedReturns }: { onExpectedReturns?: (n: number) => void }) {
  const { token, save } = useStaffToken();
  const [tokenInput, setTokenInput] = useState("");
  const [state, setState] = useState<BookingState | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [lookupCode, setLookupCode] = useState("");
  const [lookupResult, setLookupResult] = useState<Booking & { departed: boolean } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [checkInMsg, setCheckInMsg] = useState<string | null>(null);
  const [departureMsg, setDepartureMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const lastExpectedRef = useRef<number>(0);
  const pollingRef = useRef(false);

  const visitorUrl = typeof window !== "undefined"
    ? `${window.location.origin}/timed-entry`
    : "";

  const poll = useCallback(async () => {
    if (pollingRef.current) return;
    pollingRef.current = true;
    try {
      const res = await fetch("/api/state", { cache: "no-store", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
      const data = await readApiResponse(res);
      if (typeof data.approved !== "boolean") throw new Error("Booking service returned invalid state.");
      setServiceError(null);
      setState(data);
      const expected = data.window?.expectedReturns ?? 0;
      if (expected !== lastExpectedRef.current) {
        lastExpectedRef.current = expected;
        onExpectedReturns?.(expected);
      }
    } catch (error) {
      setServiceError(apiErrorMessage(error));
    } finally {
      pollingRef.current = false;
    }
  }, [onExpectedReturns, token]);

  useEffect(() => {
    poll();
    const interval = setInterval(poll, 3000);
    return () => clearInterval(interval);
  }, [poll]);

  const approve = async () => {
    setAction("Approving…");
    try {
      const res = await fetch("/api/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: "{}",
      });
      const data = await readApiResponse(res);
      if (!data.ok) {
        setAction(null);
        alert(data.error || "Approval failed");
      } else {
        setState(data);
      }
    } catch (error) {
      alert(apiErrorMessage(error));
    }
    setAction(null);
  };

  const reset = async () => {
    if (!window.confirm("Reset the shared demo? This clears all current bookings, archived windows and supervisor approval for every connected visitor.")) return;
    setAction("Resetting…");
    try {
      const res = await fetch("/api/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: "{}",
      });
      const data = await readApiResponse(res);
      if (data.ok) {
        setState(data);
        setLookupCode("");
        setLookupResult(null);
        setLookupError(null);
        setCheckInMsg(null);
        setDepartureMsg(null);
      }
    } catch (error) {
      alert(apiErrorMessage(error));
    }
    setAction(null);
  };

  const setClock = async (minutes: number) => {
    try {
      const res = await fetch("/api/sim-clock", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ minutes }),
      });
      const data = await readApiResponse(res);
      if (data.ok) {
        await poll();
      }
    } catch (error) {
      alert(apiErrorMessage(error));
    }
  };

  const lookupBooking = async () => {
    setLookupError(null);
    setLookupResult(null);
    setCheckInMsg(null);
    if (!lookupCode.trim()) return;
    try {
      const res = await fetch(`/api/booking/${encodeURIComponent(lookupCode.trim())}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const data = await readApiResponse(res);
      if (data.error) {
        setLookupError(data.error);
      } else {
        setLookupResult(data);
      }
    } catch (error) {
      setLookupError(apiErrorMessage(error));
    }
  };

  const checkIn = async (code: string) => {
    setCheckInMsg(null);
    try {
      const res = await fetch("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
      });
      const data = await readApiResponse(res);
      if (data.ok) {
        setCheckInMsg(`Checked in party of ${data.booking.partySize} at ${minToClock(data.booking.checkedInAt)}.`);
        setLookupResult({ ...data.booking, departed: !!state?.departuresConfirmed?.includes(code) });
        await poll();
      } else {
        setCheckInMsg(data.error || "Check-in failed.");
      }
    } catch (error) {
      setCheckInMsg(apiErrorMessage(error));
    }
  };

  const confirmDeparture = async (code: string) => {
    setDepartureMsg(null);
    try {
      const res = await fetch("/api/departure", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
      });
      const data = await readApiResponse(res);
      if (data.ok) {
        setDepartureMsg(`Departure confirmed for ${code}. Party counted as having left the queue.`);
        setLookupResult((prev) => prev ? { ...prev, departed: true } : prev);
        await poll();
      } else {
        setDepartureMsg(data.error || (data.already ? "Departure was already confirmed." : "Failed."));
      }
    } catch (error) {
      setDepartureMsg(apiErrorMessage(error));
    }
  };

  const copyLink = () => {
    if (visitorUrl && navigator.clipboard) {
      navigator.clipboard.writeText(visitorUrl).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
    }
  };

  const win = state?.window;
  const simMin = state?.simMinutes ?? 0;
  const openBookings = state ? state.bookings.filter((b) => b.windowId === state.window?.id) : [];
  const closedWindows = state?.closedWindows ?? [];
  // Clock presets for the demo
  const CLOCK_PRESETS = [
    { label: "2:15 PM (before open)", min: 14 * 60 + 15 },
    { label: "3:10 PM (before window)", min: 15 * 60 + 10 },
    { label: "3:20 PM (in window)", min: 15 * 60 + 20 },
    { label: "3:35 PM (window ends)", min: 15 * 60 + 35 },
    { label: "3:40 PM (next window)", min: 15 * 60 + 40 },
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold text-navy">Timed Entry</h2>
          <DataLabel />
        </div>
        {serviceError ? <StatusPill level="alert">Connection error</StatusPill> : !state ? <StatusPill level="unknown">Connecting</StatusPill> : state.approved ? (
          <StatusPill level="ok">Open</StatusPill>
        ) : (
          <StatusPill level="watch">Closed</StatusPill>
        )}
      </div>
      {serviceError && (
        <div role="alert" className="mb-4 rounded-xl bg-alert-soft p-4 text-sm text-alert-ink">
          <strong>Cannot reach the booking service</strong>
          <p className="mt-1">{serviceError}</p>
          {state && <p className="mt-1">The figures below are last-known values, not live availability.</p>}
          <button type="button" onClick={poll} className="mt-2 underline">Retry connection</button>
        </div>
      )}
      {!state && !serviceError && <p className="p-4 text-sm text-slate-600">Connecting to the booking service…</p>}

      {/* Approval / QR section */}
      {!state ? null : !state.approved ? (
        <div className="rounded-xl bg-slate-50 p-4">
          <p className="text-sm text-slate-600 mb-3">
            Timed entry is unavailable. The supervisor must approve it first.
          </p>
          <p className="text-xs text-slate-500 mb-3">
            Staff token is pre-filled as <code className="rounded bg-white px-1.5 py-0.5 font-mono">{token}</code>.
            {token !== tokenInput && tokenInput && " Click Set token to update."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Staff token (demo-staff-2026)"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => { if (tokenInput) save(tokenInput); }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50"
            >
              Set token
            </button>
            <button
              type="button"
              onClick={approve}
              disabled={!!action}
              className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy-2 disabled:opacity-50"
            >
              {action || "Approve timed entry"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* QR + link */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="shrink-0">
              {visitorUrl ? (
                <a
                  href={visitorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open visitor booking page"
                  className="inline-block rounded-lg outline-none ring-offset-2 transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-navy"
                >
                  <QRCode text={visitorUrl} scale={4} border={2} />
                </a>
              ) : (
                <div className="h-[148px] w-[148px] rounded-lg bg-slate-100" />
              )}
            </div>
            <div className="flex-1">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">Visitor link</div>
              <div className="mt-1 flex items-center gap-2">
                <code className="flex-1 truncate rounded-lg bg-slate-50 px-3 py-2 text-sm font-mono">
                  {visitorUrl || "(loading…)"}
                </code>
                <button
                  type="button"
                  onClick={copyLink}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50"
                >
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Scan the QR or open the link on a phone. The visitor sees available windows and books a party.
              </p>
            </div>
          </div>

          {/* Window stats */}
          {win && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Window" value={win.label} />
              <Stat label="Capacity" value={`${win.capacity}`} />
              <Stat
                label="Expected returns"
                value={`${win.expectedReturns}`}
                tone={win.expectedReturns > 0 ? "watch" : "ok"}
              />
              <Stat
                label="Places remaining"
                value={`${win.remaining}`}
                tone={win.remaining < 4 ? "alert" : "ok"}
              />
            </div>
          )}

          {/* Bookings list — current window only */}
          {state && openBookings.length > 0 && (
            <div className="rounded-xl border border-slate-100">
              <div className="border-b border-slate-100 px-4 py-2 text-sm font-semibold text-navy">
                Bookings ({openBookings.length})
              </div>
              <div className="divide-y divide-slate-100">
                {openBookings.map((b) => {
                  const departed = state.departuresConfirmed.includes(b.code);
                  return (
                    <div key={b.code} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <div className="flex items-center gap-3">
                        <code className="font-mono font-semibold text-navy">{b.code}</code>
                        <span className="text-slate-600">Party of {b.partySize}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{b.windowLabel}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {b.checkedIn ? (
                          <StatusPill level="ok">Checked in</StatusPill>
                        ) : departed ? (
                          <StatusPill level="watch">Departed</StatusPill>
                        ) : (
                          <StatusPill level="unknown">Booked</StatusPill>
                        )}
                        {!b.checkedIn && !departed && (
                          <button
                            type="button"
                            onClick={() => confirmDeparture(b.code)}
                            className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-medium hover:bg-slate-50"
                          >
                            Confirm left
                          </button>
                        )}
                        {!b.checkedIn && (
                          <button
                            type="button"
                            onClick={() => checkIn(b.code)}
                            className="rounded-lg bg-navy px-2 py-1 text-xs font-semibold text-white hover:bg-navy-2"
                          >
                            Check in
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Closed windows — archived, read-only */}
          {closedWindows.length > 0 && (
            <div className="rounded-xl border border-slate-100 bg-slate-50/60">
              <div className="border-b border-slate-100 px-4 py-2 text-sm font-semibold text-navy">
                Closed windows ({closedWindows.length})
              </div>
              <div className="divide-y divide-slate-100">
                {closedWindows.map((w) => (
                  <div key={w.id} className="px-4 py-2.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-navy">{w.label}</span>
                      <span className="text-xs text-slate-500">
                        {w.reserved} booked · {w.checkedIn} checked in · {w.expectedReturns} missed
                      </span>
                    </div>
                    {w.bookings.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {w.bookings.map((b) => (
                          <span
                            key={b.code}
                            className="rounded bg-white px-2 py-0.5 font-mono text-xs text-slate-600 ring-1 ring-slate-200"
                          >
                            {b.code} · {b.partySize} · {b.checkedIn ? "checked in" : "no-show"}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Departure / check-in messages */}
          {departureMsg && (
            <div className="rounded-lg bg-ok-soft px-4 py-2 text-sm text-ok-ink">{departureMsg}</div>
          )}
          {checkInMsg && (
            <div className={`rounded-lg px-4 py-2 text-sm ${checkInMsg.includes("failed") || checkInMsg.includes("closed") || checkInMsg.includes("opens") || checkInMsg.includes("already") ? "bg-alert-soft text-alert-ink" : "bg-ok-soft text-ok-ink"}`}>
              {checkInMsg}
            </div>
          )}

          {/* Staff lookup + check-in */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="text-sm font-semibold text-navy mb-2">Look up booking code</div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="TIQ-XXXXXXXX"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === "Enter" && lookupBooking()}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
              <button
                type="button"
                onClick={lookupBooking}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50"
              >
                Look up
              </button>
            </div>
            {lookupError && (
              <div className="mt-2 text-sm text-alert-ink">{lookupError}</div>
            )}
            {lookupResult && (
              <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-mono font-semibold text-navy">{lookupResult.code}</span>
                    <span className="ml-2 text-slate-600">Party of {lookupResult.partySize}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {lookupResult.checkedIn ? (
                      <StatusPill level="ok">Checked in at {minToClock(lookupResult.checkedInAt ?? 0)}</StatusPill>
                    ) : lookupResult.departed ? (
                      <StatusPill level="watch">Departed</StatusPill>
                    ) : (
                      <StatusPill level="unknown">Booked</StatusPill>
                    )}
                  </div>
                </div>
                <div className="text-sm text-slate-600">
                  Window: {lookupResult.windowLabel}
                  {lookupResult.windowStatus === "closed" && (
                    <span className="ml-2 text-alert-ink">· closed, slot missed</span>
                  )}
                </div>
                <div className="text-sm text-slate-500">
                  Clock now: {state?.simClock} · Window valid: {minToClock(lookupResult.windowStart)} – {minToClock(lookupResult.windowEnd)}
                </div>
                {!lookupResult.checkedIn && lookupResult.windowStatus !== "closed" && (
                  <div className="flex gap-2 pt-1">
                    {!lookupResult.departed && (
                      <button
                        type="button"
                        onClick={() => confirmDeparture(lookupResult.code)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
                      >
                        Confirm party left queue
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => checkIn(lookupResult.code)}
                      className="rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white hover:bg-navy-2"
                    >
                      Check in all {lookupResult.partySize}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sim clock + reset */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-500">Sim clock: <strong className="text-navy">{state?.simClock}</strong></span>
              <div className="flex flex-wrap gap-1">
                {CLOCK_PRESETS.map((p) => (
                  <button
                    key={p.min}
                    type="button"
                    onClick={() => setClock(p.min)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${simMin === p.min ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={reset}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50"
            >
              Reset demo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone = "ink" }: { label: string; value: string; tone?: "ink" | "ok" | "watch" | "alert" }) {
  const color = tone === "ok" ? "text-ok-ink" : tone === "watch" ? "text-watch-ink" : tone === "alert" ? "text-alert-ink" : "text-navy";
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`text-xl font-bold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}
