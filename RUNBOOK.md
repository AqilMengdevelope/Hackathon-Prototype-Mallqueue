# Timed Entry QR Demo — Runbook

## Overview

This demo shows a complete timed-entry interaction:

1. A supervisor approves timed entry in the Decision Desk.
2. A judge scans a QR code on their phone and books for 4 people.
3. The dashboard shows 4 expected returns and 8 remaining places for the 3:15–3:30 PM window.
4. Staff confirm the party left the physical queue (counted once in the forecast).
5. Staff advance the simulation clock to 3:20 PM and check the party in.
6. A second check-in attempt is rejected; walk-in capacity remains at 8.

## Prerequisites

- Node.js 22+ (for running the server and tests)
- The project built with `npm run build` (produces `out/`)
- Two devices on the same network (laptop + phone), or use the Cloudflare Tunnel for remote access

## Starting the server

```bash
npm run build
npm start
```

The server listens on `0.0.0.0:4387` (all interfaces, so a phone on the same Wi-Fi can reach it).

### Cloudflare Tunnel

If the tunnel is already set up, the public URL is what the QR code encodes. The visitor link is generated from `window.location.origin`, so it automatically uses whatever URL the dashboard is opened on — local or tunnel.

To set a custom staff token for a public tunnel:

```bash
STAFF_TOKEN=your-secret-token npm start
```

The default token is `demo-staff-2026`. All mutating endpoints (approve, reset, check-in, departure, sim-clock) require this token.

## Two-device testing steps

### Device 1: Laptop (Decision Desk)

1. Open `http://localhost:4387` (or the tunnel URL) in your browser.
2. Go to the **Decision desk** tab.
3. Scroll to the **Timed Entry** panel (below the alert bar, above the 3D forecast).
4. Enter the staff token (default: `demo-staff-2026`) and click **Approve timed entry**.
5. A QR code and copyable visitor link appear.

### Device 2: Phone (Visitor)

6. Scan the QR code with the phone's camera, or open the visitor link manually.
7. The phone shows the **Timed Entry** booking page with the 3:15–3:30 PM window and 12 places available.
8. Tap **4** for party size, then tap **Confirm booking for 4**.
9. The phone shows the check-in code (e.g., `TIQ-A1B2C3D4`), party size, return window, and a **Simulated SMS** on the confirmation screen.
10. Refresh the page — the same booking is preserved (no duplicate created).

### Back on the laptop

11. The dashboard updates within 1 second (polling) to show:
    - **Expected returns: 4**
    - **Places remaining: 8**
    - The booking in the bookings list with status **Booked**
12. Click **Confirm left** next to the booking to confirm the party physically left the queue. Status changes to **Departed**. This counts the departure once — clicking again is rejected.
13. In the **Sim clock** row, click **3:20 PM (in window)** to advance the simulation clock.
14. Click **Check in** next to the booking (or use the lookup field to enter the code and check in).
15. The booking status changes to **Checked in**. Expected returns drops to 0.
16. Click **Check in** again — it is rejected with "This booking was already checked in."
17. Verify **Places remaining** is still **8** (checked-in places are not released to walk-ins).

### Testing edge cases

18. Reset the demo with **Reset demo**. Set the clock to **2:15 PM (before open)** and try to check in — it should say the window opens at 3:15 PM.
19. Set the clock to **3:35 PM (after window)** and try to check in — it should say the window closed at 3:30 PM. The window also **rolls over** at this point: see below.
20. Reset and approve again. Open the visitor link in two browser tabs. In both, select party size 8 and click Confirm at the same time. Only one should succeed; the other should get "Only 4 places left" (or similar). Reserved never exceeds 12.

## Window roll-over

Timed entry no longer needs a manual reset when a slot passes. Every API call first rolls the schedule forward to the simulation clock:

- A window whose end has passed is **closed** and archived together with its bookings. It appears in the panel under **Closed windows**, showing how many places were booked, checked in, or missed.
- A window that never had a booking is **dropped**, so jumping the clock far ahead does not leave a trail of empty slots.
- A fresh 15-minute window is then **opened** with full capacity (12). Timed entry stays approved — the supervisor does not need to re-approve each slot.
- Capacity is released **per window, never within a window**: checked-in places are still not handed back to walk-ins inside the same slot.
- A booking belongs to the window it was made in. Once that window is closed, check-in is rejected with "Window closed at … This booking missed its slot." — even if the clock is moved backwards afterwards.
- On the phone, a visitor whose slot has passed sees **Your return slot has passed** with a **Book a new slot** button, and their old code is badged **Slot missed**.

Use the **3:35 PM (window ends)** preset to trigger a roll-over and the **3:40 PM (next window)** preset to check someone into the new slot. **Reset demo** still wipes everything back to the seed 3:15–3:30 PM window.

Expected returns and places remaining are scoped to the **current** window, so the Decision Desk forecast only counts returnees for the slot that is open now.

## Concurrency safety

The booking API runs in Node.js's single-threaded event loop. Each `POST /api/book` request is handled synchronously — the reserved count is checked and updated atomically before the next request is processed. Two concurrent requests cannot interleave, so the 12-person capacity can never be exceeded.

The test `tests/timed-entry.mjs` verifies this by firing 20 simultaneous booking requests after 4 places are already reserved: exactly 8 succeed and 12 fail.

## Idempotency

Each visitor page generates a random `requestId` stored in `localStorage`. If the visitor refreshes or double-taps Confirm, the same `requestId` is sent and the server returns the existing booking instead of creating a new one.

## Forecast integration

The existing arrivals forecast in the Decision Desk does **not** include returnees from timed entry. The Timed Entry panel tracks expected returns separately:

- **Before departure confirmation**: the party is counted as "expected to return" in the window.
- **After departure confirmation**: the departure is counted once. The party is still expected to return (they left the queue and will come back).
- **After check-in**: the party is no longer expected to arrive. Expected returns drops by the party size.

This means booked returns are counted exactly once — when the booking is created — and stop being counted when the party checks in. All of these numbers are scoped to the **current** window; once a window closes, its unchecked-in bookings move to the archive as "missed" and no longer count towards expected returns.

## Does the booking survive a server restart?

**No.** Booking state is held in memory in the Node.js process. Restarting the server (`npm start`) clears all bookings, approvals, departures, and check-ins. This is documented in the server startup log:

```
Booking state is in-memory: does NOT survive a server restart.
```

For a production system, the state would be persisted to a database (e.g., Cloudflare D1, KV, or Durable Objects). For the demo, in-memory state is sufficient and keeps the setup simple.

## Troubleshooting

**`/timed-entry` returns 404 (the QR code scans to a dead page).**
`next build` with `output: "export"` writes both `out/timed-entry.html` and an `out/timed-entry/` directory holding RSC payloads. `server.cjs` resolves extension-less URLs, so a bare `existsSync()` check on `out/timed-entry` matched the directory and skipped the `.html` sibling, producing a 404. Fixed in `serveStatic()`: directories now fall through to `foo.html`, then `foo/index.html`, then the SPA fallback.

## Product check (shelf)

Once a visitor has a booking, the confirmation screen shows **What's left when you come back**, built from the forecast run files (`public/data/run_<scenario>__<policy>.json`):

- a status pill — **In stock** / **Running low** (≤10% left) / **Sold out** — and the unit count at the moment their window opens;
- predicted sell-out time, current selling rate, people already holding a slot, and slots left to issue;
- a **How the shelf emptied** bar strip (hourly checkpoints from store open, plus the sell-out moment);
- a warning when stock is predicted to run out before their slot, or when the slot falls outside the forecast day;
- the same honesty line as the shelf reference: "A guide, not a promise — stock can run out before you walk over."

The dataset has a single aggregate `stock_left` counter per minute (one launch item, 600 units) — there is **no per-product or per-shelf breakdown**, so nothing is invented to fill a shelf list.

Note: with the demo clock starting at 2:15 PM, every slot the demo offers (3:15 PM onwards) is **after** the forecast day ends (14:00) and after sell-out (13:44), so the card correctly reports Sold out with a warning. That is the data, not a bug — see the clock re-anchoring question.

## Files changed

| File | Change |
|------|--------|
| `server.cjs` | Rewritten to serve static files + API endpoints for booking state, approval, booking, check-in, departure, reset, sim-clock |
| `app/timed-entry/page.tsx` | New visitor booking page (mobile-friendly) |
| `components/TimedEntryPanel.tsx` | New panel in the Decision Desk for approval, QR display, booking list, departure, check-in, sim clock, reset |
| `components/QRCode.tsx` | New QR code SVG component |
| `components/DecideView.tsx` | Added `<TimedEntryPanel />` to the Decision Desk layout |
| `lib/qrcode.ts` | New minimal QR code encoder (byte mode, Reed-Solomon ECC, no dependencies) |
| `tests/timed-entry.mjs` | New concurrency + check-in + departure + token tests |
| `RUNBOOK.md` | This file |

## Tests

```bash
# Build
npm run build

# Start server (in a separate terminal)
npm start

# Run timed-entry tests (concurrency, check-in, departure, token protection)
node tests/timed-entry.mjs

# Run existing kaizen tests (verify no regression)
node tests/kaizen.mjs
```

## API reference

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/state` | Public | Current booking state (window, bookings, expected returns, remaining) |
| GET | `/api/windows` | Public | Available windows with capacity |
| GET | `/api/stock?minutes=&scenario=&policy=` | Public | Forecast stock, slot pressure and shelf timeline at a time of day (defaults: `big_launch` / `laluaniq`) |
| POST | `/api/approve` | Staff | Open timed entry |
| POST | `/api/book` | Public | Book a party (idempotent via `requestId`) |
| POST | `/api/checkin` | Staff | Check in a booking by code |
| POST | `/api/departure` | Staff | Confirm a party left the queue (once only) |
| POST | `/api/sim-clock` | Staff | Set the simulation clock |
| POST | `/api/reset` | Staff | Reset all demo state |
| GET | `/api/booking/:code` | Staff | Look up a booking by code |
