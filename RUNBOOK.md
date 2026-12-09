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
- Neon PostgreSQL `DATABASE_URL` configured privately in Vercel Production/Preview; for local use, set it in a git-ignored `.env.local`
- The project built with `npm run build` (produces the normal `.next/` build, not a static export)
- Two independent browsers/devices; use the public Vercel URL for phone access
- Optional server-side `STAFF_TOKEN`; the fixed default is for demonstration only, not production authentication

## Starting the server

```bash
npm run build
npm start
```

The compatibility launcher starts Next.js on `127.0.0.1:4387`. Local and Vercel APIs use the same Neon storage; do not use local tests to reset the shared live demo. A phone cannot open another device's localhost, so use Vercel or a tunnel URL.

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
3. Select **Timed tickets** in the intervention simulator, then **Use timed entry**. The approval and booking controls appear below the options.
4. Enter the staff token (default: `demo-staff-2026`) and click **Approve timed entry**.
5. A QR code and copyable visitor link appear.

### Device 2: Phone (Visitor)

6. Scan the QR code with the phone's camera, or open the visitor link manually.
7. The phone shows the **Timed Entry** booking page with the 3:15–3:30 PM window and 12 places available.
8. Tap **4** for party size, then tap **Confirm booking for 4**.
9. The phone shows the check-in code (e.g., `TIQ-A1B2C3D4`), party size, return window, and a **Simulated SMS** on the confirmation screen.
10. Refresh the page — the same booking is preserved (no duplicate created).

### Back on the laptop

11. The dashboard normally updates on the next 3-second polling cycle, plus network/database latency, to show:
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
20. Reset and approve again in an isolated demo. Open the visitor link in two independent browser profiles/devices (ordinary tabs share the same request ID). In both, select party size 8 and click Confirm at the same time. Only one should succeed; the other should get "Only 4 places left" (or similar). Reserved never exceeds 12.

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

The booking API runs as request-time Next.js Route Handlers on Vercel. A PostgreSQL row stores the shared demo state as JSONB. Every read/modify/write uses one transaction and `SELECT ... FOR UPDATE` on the primary-key state row. Capacity checks and request-ID deduplication happen while that lock is held, so independent serverless instances cannot oversell or create duplicate tickets. This intentionally simple model is suitable for the hackathon demo; a production-scale system should use normalized bookings/windows and real staff authentication.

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

**Yes.** Bookings, approvals, departures, check-ins and archived windows are persisted in Neon PostgreSQL. Restarting or redeploying does not clear them when `DATABASE_URL` and `LALUANIQ_STATE_KEY` stay the same. The default key is `laluaniq-demo`; isolated tests use keys beginning with `test-`. Schema initialization creates only missing tables and never resets existing rows. **Reset demo** remains an explicitly confirmed staff action that clears the shared demo for all visitors.

## Troubleshooting

**The page loads but timed entry does not work.**
Check `/api/state`: it must return JSON with HTTP 200. Do not enable `output: "export"` or override Vercel's output directory to `out`; that omits the request-time booking functions. Keep the Next.js framework preset.

**Booking service is not configured / Neon rejected credentials.**
Confirm `DATABASE_URL` is saved in the correct Vercel project and environment, then redeploy. Credentials stay server-side; never use a `NEXT_PUBLIC_` variable. Refresh exposed or expired credentials in Neon. Vercel's Secret variables may download as `[SENSITIVE]` placeholders; these are not usable local credentials.

**Cannot reach the booking service.**
The UI distinguishes backend failures from supervisor approval. Check Neon availability and environment settings, then use Retry connection. Last-known dashboard figures are not live availability.

**Booth map does not load.**
The frontend uses `/vision/booth-map/hall`, rewritten by Next.js to the static `hall.html` asset. Preserve this rewrite and all sibling JavaScript assets.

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
| `server.cjs` | Compatibility launcher for the same Next.js application used on Vercel |
| `app/api/[...path]/route.ts` | Request-time booking, staff, state and stock endpoints with validation and JSON errors |
| `lib/timed-entry-db.ts` | Environment-only Neon connection and transactional locked shared state |
| `lib/timed-entry-state.ts` | Pure booking, capacity, check-in, departure and rollover logic |
| `lib/stock-server.ts` | Reads whitelisted simulation runs from `public/data` |
| `lib/api-client.ts` | Handles HTTP/JSON failures consistently in both screens |
| `next.config.ts` | Normal Next.js build, stock-data tracing and booth-map rewrite |
| `app/timed-entry/page.tsx` | New visitor booking page (mobile-friendly) |
| `components/TimedEntryPanel.tsx` | New panel in the Decision Desk for approval, QR display, booking list, departure, check-in, sim clock, reset |
| `components/QRCode.tsx` | New QR code SVG component |
| `components/DecideView.tsx` | Added `<TimedEntryPanel />` to the Decision Desk layout |
| `lib/qrcode.ts` | Legacy unused encoder; the active QR component uses the tested `qrcode` package |
| `tests/timed-entry.mjs` | New concurrency + check-in + departure + token tests |
| `RUNBOOK.md` | This file |

## Tests

```bash
# Pure tests: no database mutations
node --experimental-strip-types tests/timed-entry-state.mjs
node --experimental-strip-types tests/shelf.mjs
node --experimental-strip-types tests/vision-tracking.mjs
node tests/kaizen.mjs

# Start an ISOLATED server (private DATABASE_URL already configured)
npm run build
LALUANIQ_STATE_KEY=test-local npm start

# In another terminal: backend verifies the matching test key before any reset
TEST_STATE_KEY=test-local node tests/timed-entry.mjs

# Or test an authenticated Vercel preview deployed with a test- state key
TEST_STATE_KEY=test-preview TEST_VERCEL_DEPLOYMENT=https://YOUR-PREVIEW.vercel.app node tests/timed-entry.mjs

# Multi-client browser test; provide a locally installed playwright module if needed
TEST_STATE_KEY=test-preview TEST_VERCEL_DEPLOYMENT=https://YOUR-PREVIEW.vercel.app node tests/timed-entry-ui.mjs
```

Never point mutating regressions at the live default state. The UI test retains its isolated booking for persistence checks. The real-model `tests/vision-ui.mjs` and shelf UI tests are read-only.

## API reference

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/state` | Public / staff bearer | Public window stats; visitor recovers own ticket via `X-Booking-Request-Id`; staff sees complete booking/archive state |
| GET | `/api/windows` | Public | Available windows with capacity |
| GET | `/api/stock?minutes=&scenario=&policy=` | Public | Forecast stock, slot pressure and shelf timeline at a time of day (defaults: `big_launch` / `laluaniq`) |
| POST | `/api/approve` | Staff | Open timed entry |
| POST | `/api/book` | Public | Book a party (idempotent via `requestId`) |
| POST | `/api/checkin` | Staff | Check in a booking by code |
| POST | `/api/departure` | Staff | Confirm a party left the queue (once only) |
| POST | `/api/sim-clock` | Staff | Set the simulation clock |
| POST | `/api/reset` | Staff | Reset all demo state |
| GET | `/api/booking/:code` | Staff | Look up a booking by code |
