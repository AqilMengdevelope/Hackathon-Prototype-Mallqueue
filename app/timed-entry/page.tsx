"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Shelf from "../../components/Shelf";
import { readApiResponse, apiErrorMessage } from "../../lib/api-client";

type Window = {
  id: string;
  start: number;
  end: number;
  label: string;
  capacity: number;
  reserved: number;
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
  departed?: boolean;
};

export default function TimedEntryPage() {
  const [approved, setApproved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [windows, setWindows] = useState<Window[]>([]);
  const [partySize, setPartySize] = useState(4);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [slotMissed, setSlotMissed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [simClock, setSimClock] = useState<string>("");
  const requestIdRef = useRef<string | null>(null);
  const pollingRef = useRef(false);

  // Persist requestId in localStorage so refresh/double-tap preserves the booking
  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = localStorage.getItem("tiq_request_id");
    if (stored) requestIdRef.current = stored;
  }, []);

  // Poll shared state without overlapping database requests.
  const poll = useCallback(async () => {
    if (pollingRef.current) return;
    pollingRef.current = true;
    try {
      const res = await fetch("/api/state", { cache: "no-store", headers: requestIdRef.current ? { "X-Booking-Request-Id": requestIdRef.current } : {}, signal: AbortSignal.timeout(20000) });
      const data = await readApiResponse(res);
      if (typeof data.approved !== "boolean") throw new Error("Booking service returned invalid state.");
      setLoaded(true);
      setServiceError(null);
      setApproved(data.approved);
      setSimClock(data.simClock);
      if (data.window) {
        setWindows([
          {
            id: data.window.id,
            start: data.window.start,
            end: data.window.end,
            label: data.window.label,
            capacity: data.window.capacity,
            reserved: data.window.reserved,
            remaining: data.window.remaining,
          },
        ]);
      }
      // If we have a requestId, check if our booking still exists
      if (requestIdRef.current) {
        const myBooking = data.bookings?.find((b: Booking & { requestId?: string }) => b.requestId === requestIdRef.current);
        if (myBooking) {
          setBooking(myBooking);
          // The window this booking belongs to may have rolled over.
          const missed = !!data.closedWindows?.some((w: { id: string }) => w.id === myBooking.windowId);
          setSlotMissed(missed);
        } else {
          setBooking(null);
          setSlotMissed(false);
        }
      }
    } catch (error) {
      setServiceError(apiErrorMessage(error));
    } finally {
      pollingRef.current = false;
    }
  }, []);

  useEffect(() => {
    poll();
    const interval = setInterval(poll, 3000);
    return () => clearInterval(interval);
  }, [poll]);

  const book = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      // Generate or reuse requestId for idempotency
      let rid = requestIdRef.current;
      if (!rid) {
        rid = "rid-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
        requestIdRef.current = rid;
        if (typeof window !== "undefined") localStorage.setItem("tiq_request_id", rid);
      }

      const res = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partySize, requestId: rid }),
      });
      const data = await readApiResponse(res);
      if (data.ok) {
        setBooking(data.booking);
        setSlotMissed(false);
      } else {
        setError(data.error || "Booking failed.");
      }
    } catch (error) {
      setError(apiErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const resetBooking = () => {
    if (typeof window !== "undefined") localStorage.removeItem("tiq_request_id");
    requestIdRef.current = null;
    setBooking(null);
    setSlotMissed(false);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <style>{`
        .te-wrap { max-width: 480px; margin: 0 auto; padding: 16px; }
        .te-card { background: white; border-radius: 16px; border: 1px solid #e2e8f0; box-shadow: 0 1px 3px rgba(0,0,0,0.06); padding: 20px; margin-bottom: 16px; }
        .te-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 600; }
        .te-value { font-size: 28px; font-weight: 700; color: #0b1f3a; font-variant-numeric: tabular-nums; }
        .te-btn { width: 100%; padding: 14px; border-radius: 12px; font-size: 16px; font-weight: 700; border: none; cursor: pointer; }
        .te-btn-primary { background: #0b1f3a; color: white; }
        .te-btn-primary:hover { background: #173a63; }
        .te-btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
        .te-btn-ghost { background: transparent; color: #64748b; text-decoration: underline; font-size: 13px; padding: 8px; }
        .te-error { background: #fdecec; border: 1px solid #dc3c3d; color: #a32122; padding: 12px; border-radius: 8px; font-size: 14px; }
        .te-ok { background: #e8f7eb; border: 1px solid #0aac23; color: #0b6b1a; padding: 12px; border-radius: 8px; font-size: 14px; }
        .te-sms { background: #f0f9ff; border: 1px solid #0891b2; border-radius: 8px; padding: 12px; margin-top: 12px; }
        .te-sms-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #0891b2; letter-spacing: 0.05em; }
        .te-party-btn { width: 44px; height: 44px; border-radius: 8px; border: 1px solid #cbd5e1; background: white; font-size: 16px; font-weight: 700; color: #334155; cursor: pointer; }
        .te-party-btn.active { background: #0b1f3a; color: white; border-color: #0b1f3a; }
        .te-window-row { display: flex; justify-content: space-between; align-items: center; padding: 12px; border-radius: 8px; border: 2px solid #0891b2; background: #f0f9ff; margin-bottom: 8px; }
      `}</style>

      <div className="te-wrap">
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <svg width="40" height="40" viewBox="0 0 32 32" fill="none" style={{ margin: "0 auto" }}>
            <path d="M4 22c5 0 6-12 12-12s7 12 12 12" stroke="#2dd4bf" strokeWidth="3" strokeLinecap="round" />
            <circle cx="4" cy="22" r="3" fill="#2dd4bf" />
            <circle cx="28" cy="22" r="3" fill="#2dd4bf" />
            <path d="M16 4v6M13 7h6" stroke="#2dd4bf" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: "#0b1f3a", marginTop: 8 }}>
            Laluan<span style={{ color: "#2dd4bf" }}>IQ</span> · Timed Entry
          </h1>
          <p style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>Book your return slot</p>
          {simClock && (
            <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
              Simulation clock: {simClock}
            </p>
          )}
        </div>

        {!loaded && !serviceError && <div className="te-card">Connecting to the booking service…</div>}
        {serviceError && <div className="te-card"><div role="alert" className="te-error"><strong>Cannot reach the booking service</strong><p style={{ marginTop: 8 }}>{serviceError}</p><button type="button" className="te-btn-ghost" onClick={poll}>Retry connection</button></div></div>}

        {/* Not approved yet: only show after a successful state response. */}
        {loaded && !serviceError && !approved && !booking && (
          <div className="te-card">
            <div className="te-error" style={{ textAlign: "center" }}>
              <strong>Timed entry is unavailable</strong>
              <p style={{ marginTop: 8, fontSize: 13 }}>
                The supervisor has not opened timed entry yet. Please wait for approval.
              </p>
            </div>
          </div>
        )}

        {/* Approved, no booking yet */}
        {approved && !booking && (
          <>
            <div className="te-card">
              <div className="te-label">Available return windows</div>
              {windows.map((w) => (
                <div key={w.id} className="te-window-row">
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: "#0b1f3a" }}>{w.label}</div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>{w.remaining} of {w.capacity} places remaining</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "#0aac23" }}>{w.remaining}</div>
                    <div style={{ fontSize: 10, color: "#64748b" }}>left</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="te-card">
              <div className="te-label" style={{ marginBottom: 8 }}>Party size</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`te-party-btn ${partySize === n ? "active" : ""}`}
                    onClick={() => setPartySize(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="te-card">
              <button
                type="button"
                className="te-btn te-btn-primary"
                onClick={book}
                disabled={submitting || !!serviceError || !loaded || windows.length === 0 || windows[0]?.remaining < partySize}
              >
                {submitting ? "Booking…" : `Confirm booking for ${partySize}`}
              </button>
              {windows.length > 0 && windows[0]?.remaining < partySize && (
                <p style={{ fontSize: 13, color: "#a32122", textAlign: "center", marginTop: 8 }}>
                  Only {windows[0]?.remaining} places left — not enough for a party of {partySize}.
                </p>
              )}
              {error && (
                <div className="te-error" style={{ marginTop: 12 }}>{error}</div>
              )}
            </div>
          </>
        )}

        {/* Booking confirmed */}
        {booking && (
          <>
            {slotMissed && !booking.checkedIn && (
              <div className="te-card" style={{ borderColor: "#dc3c3d", borderWidth: 2 }}>
                <div className="te-error" style={{ textAlign: "center" }}>
                  <strong>Your return slot has passed</strong>
                  <p style={{ marginTop: 8, fontSize: 13 }}>
                    The {booking.windowLabel} window has closed, so this code can no longer be checked in.
                  </p>
                </div>
                <button
                  type="button"
                  className="te-btn te-btn-primary"
                  style={{ marginTop: 12 }}
                  onClick={resetBooking}
                >
                  Book a new slot
                </button>
              </div>
            )}

            <div
              className="te-card"
              style={{
                borderColor: slotMissed && !booking.checkedIn ? "#cbd5e1" : "#0aac23",
                borderWidth: 2,
              }}
            >
              {slotMissed && !booking.checkedIn ? (
                <div className="te-error" style={{ textAlign: "center", marginBottom: 12 }}>
                  <strong>Slot missed</strong>
                </div>
              ) : (
                <div className="te-ok" style={{ textAlign: "center", marginBottom: 12 }}>
                  <strong>Booking confirmed</strong>
                </div>
              )}

              <div style={{ textAlign: "center", marginBottom: 16 }}>
                <div className="te-label">Your check-in code</div>
                <div style={{
                  fontSize: 32,
                  fontWeight: 800,
                  color: "#0b1f3a",
                  letterSpacing: 2,
                  fontVariantNumeric: "tabular-nums",
                  padding: "8px 16px",
                  background: "#f0f9ff",
                  borderRadius: 8,
                  display: "inline-block",
                  marginTop: 4,
                }}>
                  {booking.code}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <div className="te-label">Party size</div>
                  <div className="te-value">{booking.partySize}</div>
                </div>
                <div>
                  <div className="te-label">Return window</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: "#0b1f3a", marginTop: 4, whiteSpace: "nowrap" }}>
                    {booking.windowLabel}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 16, fontSize: 13, color: "#64748b" }}>
                Arrive during your window. Staff will look up your code and check your group in together.
              </div>
            </div>

            {/* Reference-style product shelf after the visitor takes a number. */}
            <Shelf embedded minutes={booking.windowStart} />

            {/* Simulated SMS */}
            <div className="te-card">
              <div className="te-sms">
                <div className="te-sms-label">Simulated SMS</div>
                <div style={{ fontSize: 14, color: "#334155", marginTop: 6 }}>
                  LaluanIQ: Your timed entry is confirmed. Code <strong>{booking.code}</strong>. Return window: <strong>{booking.windowLabel}</strong>. Party of <strong>{booking.partySize}</strong>. Show this code at check-in.
                </div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 6 }}>
                  This is a simulated SMS displayed on screen only. No real text message was sent.
                </div>
              </div>
            </div>

            {booking.checkedIn && (
              <div className="te-card">
                <div className="te-ok" style={{ textAlign: "center" }}>
                  <strong>Checked in</strong>
                  <p style={{ marginTop: 4 }}>Your party has been checked in. Enjoy the launch!</p>
                </div>
              </div>
            )}

            <div style={{ textAlign: "center" }}>
              <button type="button" className="te-btn-ghost" onClick={resetBooking}>
                Clear booking on this device
              </button>
            </div>
          </>
        )}

        <div style={{ textAlign: "center", marginTop: 20, fontSize: 11, color: "#94a3b8" }}>
          Dummy data for demo. All bookings are simulated.
        </div>
      </div>
    </div>
  );
}
