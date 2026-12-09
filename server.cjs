// LaluanIQ static + timed-entry API server.
// Serves the Next.js static export from /out AND provides a small JSON API
// for the QR timed-entry demo. Booking state lives in memory (process-level),
// so it survives client reconnects but NOT a server restart (documented).

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const dir = path.resolve(__dirname, "out");
const port = Number(process.env.PORT || 4387);

// --- Staff token -----------------------------------------------------------
// Set STAFF_TOKEN env var for production/tunnel. Default is a fixed demo token
// so the runbook works without extra setup. All mutating endpoints require it.
const STAFF_TOKEN = process.env.STAFF_TOKEN || "demo-staff-2026";

function checkStaff(req) {
  const auth = req.headers["authorization"] || "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  const url = new URL(req.url, "http://localhost");
  const queryToken = url.searchParams.get("token");
  const token = bearer || queryToken;
  return token === STAFF_TOKEN;
}

// --- MIME -------------------------------------------------------------------
const mime = {
  ".html": "text/html; charset=utf-8",
  ".txt": "text/plain",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

// --- Timed-entry state ------------------------------------------------------
// All times are minutes-after-midnoon for the simulation clock.
// Seed window: 3:15 PM – 3:30 PM (15:15–15:30) with capacity 12.
const WINDOW_START = 15 * 60 + 15; // 915
const WINDOW_END = 15 * 60 + 30;   // 930
const SLOT_MIN = WINDOW_END - WINDOW_START; // 15-minute return slots
const WINDOW_CAPACITY = 12;

function hhmm(m) {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

function clockLabel(m) {
  return minToClock(m).replace(/\b(am|pm)$/, (s) => s.toUpperCase());
}

function makeWindow(start) {
  const end = start + SLOT_MIN;
  return {
    id: `${hhmm(start)}-${hhmm(end)}`,
    start,
    end,
    label: `${clockLabel(start)} – ${clockLabel(end)}`,
    capacity: WINDOW_CAPACITY,
    status: "open",     // "open" | "closed"
    closedAt: null,     // sim minutes when the window rolled over
  };
}

function freshWindows() {
  return [makeWindow(WINDOW_START)];
}

let state = freshState();

function freshState() {
  return {
    approved: false,          // supervisor opened timed entry
    approvedAt: null,         // sim minutes when approved
    // Simulation clock: starts at 2:15 PM (135 min) matching the dashboard baseline.
    simMinutes: 14 * 60 + 15, // 2:15 PM = 855
    windows: freshWindows(),
    bookings: {},             // code -> booking
    departuresConfirmed: {},  // code -> true
  };
}

function windowBookings(windowId) {
  return Object.values(state.bookings).filter((b) => b.windowId === windowId);
}

function currentWindow() {
  for (let i = state.windows.length - 1; i >= 0; i--) {
    if (state.windows[i].status === "open") return state.windows[i];
  }
  return null;
}

function windowStats(w) {
  const list = windowBookings(w.id);
  const reserved = list.reduce((s, b) => s + b.partySize, 0);
  const checkedIn = list.filter((b) => b.checkedIn).reduce((s, b) => s + b.partySize, 0);
  const expectedReturns = list.filter((b) => !b.checkedIn).reduce((s, b) => s + b.partySize, 0);
  return { ...w, reserved, checkedIn, expectedReturns, remaining: Math.max(0, w.capacity - reserved) };
}

// Roll the schedule forward to the simulation clock.
// A window whose end has passed is closed and archived with its bookings; a
// window that never had a booking is dropped, so a big clock jump does not
// leave a trail of empty slots. A fresh window is then opened, so there is
// always exactly one open slot. Capacity is released per window, never within
// a window — checked-in places are not handed back to walk-ins.
function rollWindows() {
  const now = state.simMinutes;

  state.windows = state.windows.filter((w) => {
    if (w.status !== "open" || now < w.end) return true;
    if (windowBookings(w.id).length === 0) return false; // nothing to archive
    w.status = "closed";
    w.closedAt = now;
    return true;
  });

  let last = state.windows[state.windows.length - 1];
  if (!last) {
    last = makeWindow(WINDOW_START);
    state.windows.push(last);
  }
  // Walk forward to the slot that covers "now". Empty slots in between are
  // skipped rather than stored, so a large clock jump leaves no clutter.
  while (last.status !== "open" || now >= last.end) {
    const next = makeWindow(last.end);
    if (now < next.end) state.windows.push(next);
    last = next;
  }
  return state.windows;
}

function bookingSummary() {
  const win = currentWindow();
  return {
    approved: state.approved,
    approvedAt: state.approvedAt,
    simMinutes: state.simMinutes,
    simClock: minToClock(state.simMinutes),
    window: win ? windowStats(win) : null,
    closedWindows: state.windows
      .filter((w) => w.status === "closed")
      .map((w) => ({ ...windowStats(w), bookings: windowBookings(w.id) })),
    bookings: Object.values(state.bookings),
    departuresConfirmed: Object.keys(state.departuresConfirmed),
  };
}

function minToClock(m) {
  const t = ((Math.round(m) % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60);
  const mm = t % 60;
  return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

// --- Forecast stock lookup --------------------------------------------------
// The run files are the only place product data exists: a single `stock_left`
// counter per minute (one launch item, 600 units). There is no per-product or
// per-shelf breakdown in the dataset, so nothing here invents one.
const dataDir = path.resolve(dir, "data");
const runCache = new Map();
let dataIndex = null;

function loadIndex() {
  if (dataIndex) return dataIndex;
  try {
    dataIndex = JSON.parse(fs.readFileSync(path.join(dataDir, "index.json"), "utf8"));
  } catch {
    dataIndex = { scenarios: {}, policies: {}, data_label: "SIMULATED", notice: "" };
  }
  return dataIndex;
}

function loadRun(scenario, policy) {
  const file = loadIndex().scenarios?.[scenario]?.runs?.[policy];
  if (!file) return null;
  if (runCache.has(file)) return runCache.get(file);
  try {
    const run = JSON.parse(fs.readFileSync(path.join(dataDir, file), "utf8"));
    runCache.set(file, run);
    return run;
  } catch {
    return null;
  }
}

function rowMinutes(row) {
  const m = /T(\d{2}):(\d{2})/.exec(row.time || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
}

function stockAt(scenario, policy, minutes) {
  const run = loadRun(scenario, policy);
  const rows = run && Array.isArray(run.truth) ? run.truth : null;
  if (!rows || rows.length === 0) return null;

  const firstMin = rowMinutes(rows[0]);
  const lastMin = rowMinutes(rows[rows.length - 1]);
  let clamped = null;
  let target = minutes;
  if (minutes < firstMin) { clamped = "before"; target = firstMin; }
  else if (minutes > lastMin) { clamped = "after"; target = lastMin; }

  let idx = 0;
  for (let i = 0; i < rows.length; i++) {
    if (rowMinutes(rows[i]) <= target) idx = i; else break;
  }
  const row = rows[idx];
  const prev = rows[Math.max(0, idx - 15)];
  const span = Math.max(1, rowMinutes(row) - rowMinutes(prev));
  const perMin = idx > 0 ? Math.max(0, ((prev.stock_left ?? 0) - (row.stock_left ?? 0)) / span) : 0;

  const total = Math.max(...rows.map((r) => r.stock_left ?? 0));
  const soldOutRow = rows.find((r) => r.stock_left === 0);
  const left = row.stock_left ?? 0;
  const status = left === 0 ? "sold_out" : left <= total * 0.1 ? "low" : "in_stock";

  // Hourly checkpoints from store open, plus the sell-out moment, so the shelf
  // can be shown emptying even when the requested time sits outside the day.
  const openMatch = /^(\d{2}):(\d{2})$/.exec(loadIndex().clock?.store_open || "");
  const storeOpen = openMatch ? Number(openMatch[1]) * 60 + Number(openMatch[2]) : firstMin;
  const timeline = [];
  for (const r of rows) {
    const m = rowMinutes(r);
    if (m % 60 === 0 && m >= storeOpen) timeline.push({ minutes: m, left: r.stock_left ?? 0 });
  }
  if (soldOutRow) {
    const m = rowMinutes(soldOutRow);
    if (!timeline.some((t) => t.minutes === m)) timeline.push({ minutes: m, left: 0 });
    timeline.sort((a, b) => a.minutes - b.minutes);
  }

  const index = loadIndex();
  return {
    scenario,
    policy,
    minutes: target,
    clamped,
    forecastStart: firstMin,
    forecastEnd: lastMin,
    stock: {
      left,
      total,
      status,
      soldOutAt: soldOutRow ? rowMinutes(soldOutRow) : null,
      perMin: Math.round(perMin * 10) / 10,
    },
    slot: {
      deferred: row.deferred_waiting ?? 0,
      slotsLeft: row.slots_left_to_issue ?? null,
      queue: row.queue ?? 0,
      servedPerMin: row.served_per_min ?? 0,
    },
    timeline,
    label: index.data_label || "SIMULATED",
    notice: index.notice || "",
  };
}

// --- API --------------------------------------------------------------------
function sendJSON(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 64 * 1024) reject(new Error("Body too large"));
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function genCode() {
  return "TIQ-" + crypto.randomBytes(4).toString("hex").toUpperCase();
}

// Atomic booking: synchronous in Node's single-threaded event loop.
// Two concurrent POST /api/book calls cannot interleave — the second sees
// the updated reserved count from the first.
function tryBook(partySize) {
  if (!state.approved) return { ok: false, error: "Timed entry is not open yet." };
  const win = currentWindow();
  if (!win) return { ok: false, error: "No return window is open right now." };
  const reserved = windowBookings(win.id).reduce((s, b) => s + b.partySize, 0);
  if (reserved + partySize > win.capacity) {
    return { ok: false, error: `Only ${win.capacity - reserved} places left; cannot book ${partySize}.` };
  }
  const code = genCode();
  const booking = {
    code,
    partySize,
    windowId: win.id,
    windowLabel: win.label,
    windowStart: win.start,
    windowEnd: win.end,
    createdAt: Date.now(),
    checkedIn: false,
    checkedInAt: null,
  };
  state.bookings[code] = booking;
  return { ok: true, booking };
}

// Idempotent booking: if the same client already has a booking, return it
// instead of creating a duplicate. We use a client-supplied requestId
// (persisted in the browser) to deduplicate.
function bookOrReturnExisting(partySize, requestId) {
  if (!state.approved) return { ok: false, error: "Timed entry is not open yet." };
  // Check for existing booking by requestId
  if (requestId) {
    const existing = Object.values(state.bookings).find((b) => b.requestId === requestId);
    if (existing) return { ok: true, booking: existing, idempotent: true };
  }
  const result = tryBook(partySize);
  if (result.ok) {
    result.booking.requestId = requestId || null;
  }
  return result;
}

function tryCheckIn(code) {
  const booking = state.bookings[code];
  if (!booking) return { ok: false, error: "Booking code not found." };
  if (booking.checkedIn) return { ok: false, error: "This booking was already checked in." };
  // A booking belongs to the window it was made in. Once that window has
  // rolled over the slot is gone, even if the clock was moved back afterwards.
  const win = state.windows.find((w) => w.id === booking.windowId);
  if (win && win.status === "closed") {
    return { ok: false, error: `Window closed at ${minToClock(booking.windowEnd)}. This booking missed its slot.` };
  }
  // Validate against simulation clock
  if (state.simMinutes < booking.windowStart) {
    return { ok: false, error: `Window opens at ${minToClock(booking.windowStart)}. It is ${minToClock(state.simMinutes)} now.` };
  }
  if (state.simMinutes >= booking.windowEnd) {
    return { ok: false, error: `Window closed at ${minToClock(booking.windowEnd)}. It is ${minToClock(state.simMinutes)} now.` };
  }
  booking.checkedIn = true;
  booking.checkedInAt = state.simMinutes;
  return { ok: true, booking };
}

function confirmDeparture(code) {
  const booking = state.bookings[code];
  if (!booking) return { ok: false, error: "Booking code not found." };
  if (state.departuresConfirmed[code]) return { ok: false, error: "Departure already confirmed.", already: true };
  state.departuresConfirmed[code] = true;
  return { ok: true };
}

async function handleAPI(req, res, pathname) {
  // Keep the window schedule aligned with the simulation clock before anything
  // reads or writes it.
  rollWindows();

  // CORS preflight
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    return res.end();
  }

  // --- Public GET endpoints ---
  if (pathname === "/api/state" && req.method === "GET") {
    return sendJSON(res, 200, bookingSummary());
  }

  if (pathname === "/api/windows" && req.method === "GET") {
    return sendJSON(res, 200, {
      approved: state.approved,
      windows: state.windows.map((w) => windowStats(w)),
    });
  }

  // --- Forecast stock for a point in the day (public) ---
  if (pathname === "/api/stock" && req.method === "GET") {
    const q = new URL(req.url, "http://localhost").searchParams;
    const scenario = q.get("scenario") || "big_launch";
    const policy = q.get("policy") || "laluaniq";
    const minutes = Number(q.get("minutes"));
    if (!Number.isFinite(minutes)) return sendJSON(res, 400, { error: "minutes is required." });
    const out = stockAt(scenario, policy, minutes);
    if (!out) return sendJSON(res, 404, { error: "Unknown scenario or policy." });
    return sendJSON(res, 200, out);
  }

  // --- Staff-only mutating endpoints ---
  if (pathname === "/api/approve" && req.method === "POST") {
    if (!checkStaff(req)) return sendJSON(res, 401, { error: "Staff token required." });
    state.approved = true;
    state.approvedAt = state.simMinutes;
    return sendJSON(res, 200, { ok: true, ...bookingSummary() });
  }

  if (pathname === "/api/reset" && req.method === "POST") {
    if (!checkStaff(req)) return sendJSON(res, 401, { error: "Staff token required." });
    state = freshState();
    return sendJSON(res, 200, { ok: true, ...bookingSummary() });
  }

  if (pathname === "/api/sim-clock" && req.method === "POST") {
    if (!checkStaff(req)) return sendJSON(res, 401, { error: "Staff token required." });
    const body = await readBody(req);
    if (typeof body.minutes === "number") {
      state.simMinutes = body.minutes;
    }
    return sendJSON(res, 200, { ok: true, simMinutes: state.simMinutes, simClock: minToClock(state.simMinutes) });
  }

  if (pathname === "/api/departure" && req.method === "POST") {
    if (!checkStaff(req)) return sendJSON(res, 401, { error: "Staff token required." });
    const body = await readBody(req);
    if (!body.code) return sendJSON(res, 400, { error: "code required." });
    const result = confirmDeparture(body.code);
    return sendJSON(res, result.ok ? 200 : 400, result);
  }

  // --- Visitor booking (public, but only works when approved) ---
  if (pathname === "/api/book" && req.method === "POST") {
    const body = await readBody(req);
    const partySize = Number(body.partySize);
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 12) {
      return sendJSON(res, 400, { error: "partySize must be 1–12." });
    }
    const result = bookOrReturnExisting(partySize, body.requestId || null);
    return sendJSON(res, result.ok ? 200 : 409, result);
  }

  // --- Staff check-in ---
  if (pathname === "/api/checkin" && req.method === "POST") {
    if (!checkStaff(req)) return sendJSON(res, 401, { error: "Staff token required." });
    const body = await readBody(req);
    if (!body.code) return sendJSON(res, 400, { error: "code required." });
    const result = tryCheckIn(body.code);
    return sendJSON(res, result.ok ? 200 : 400, result);
  }

  // --- Staff lookup ---
  if (pathname.startsWith("/api/booking/") && req.method === "GET") {
    if (!checkStaff(req)) return sendJSON(res, 401, { error: "Staff token required." });
    const code = decodeURIComponent(pathname.slice("/api/booking/".length));
    const booking = state.bookings[code];
    if (!booking) return sendJSON(res, 404, { error: "Booking code not found." });
    const departed = !!state.departuresConfirmed[code];
    const win = state.windows.find((w) => w.id === booking.windowId);
    return sendJSON(res, 200, { ...booking, departed, windowStatus: win ? win.status : "closed" });
  }

  return sendJSON(res, 404, { error: "Unknown API endpoint." });
}

// --- Static file serving ----------------------------------------------------
function serveStatic(req, res) {
  try {
    const url = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    let filePath = path.resolve(dir, "." + (url === "/" ? "/index.html" : url));

    // Extension-less routes: resolve to a real HTML file.
    // `next build` (output: "export") emits BOTH `foo.html` and a `foo/`
    // directory holding RSC payloads, so a plain existsSync() is not enough —
    // a directory must fall through to the sibling `.html` file, otherwise
    // clean URLs like /timed-entry 404 even though timed-entry.html exists.
    if (!path.extname(filePath)) {
      const isFile = fs.existsSync(filePath) && fs.statSync(filePath).isFile();
      if (!isFile) {
        const htmlPath = filePath + ".html";
        const indexPath = path.join(filePath, "index.html");
        if (fs.existsSync(htmlPath) && fs.statSync(htmlPath).isFile()) {
          filePath = htmlPath;
        } else if (fs.existsSync(indexPath) && fs.statSync(indexPath).isFile()) {
          filePath = indexPath;
        } else {
          // SPA fallback
          filePath = path.resolve(dir, "index.html");
        }
      }
    }

    if (!filePath.startsWith(dir + path.sep) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return serve404(res);
    }

    const size = fs.statSync(filePath).size;
    let first = 0, last = size - 1, code = 200;
    if (req.headers.range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (!m || (!m[1] && !m[2])) return serve416(res);
      first = m[1] ? +m[1] : Math.max(size - Number(m[2]), 0);
      if (m[2] && m[1]) last = Math.min(+m[2], last);
      if (first > last || first >= size) return serve416(res);
      res.setHeader("Content-Range", "bytes " + first + "-" + last + "/" + size);
      code = 206;
    }
    res.writeHead(code, {
      "Content-Type": mime[path.extname(filePath)] || "application/octet-stream",
      "Content-Length": last - first + 1,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(filePath, { start: first, end: last }).on("error", () => res.destroy()).pipe(res);
  } catch {
    if (!res.headersSent) serve404(res);
    else res.destroy();
  }
}

function serve404(res) {
  const f = path.resolve(dir, "404.html");
  if (fs.existsSync(f)) {
    const body = fs.readFileSync(f);
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8", "Content-Length": body.length });
    res.end(body);
  } else {
    res.writeHead(404);
    res.end("Not found");
  }
}
function serve416(res) {
  res.writeHead(416);
  res.end();
}

// --- Main handler -----------------------------------------------------------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const pathname = url.pathname;

    // API routes
    if (pathname.startsWith("/api/")) {
      return await handleAPI(req, res, pathname);
    }

    // Static routes (GET/HEAD only)
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405);
      return res.end("Method Not Allowed");
    }

    return serveStatic(req, res);
  } catch (err) {
    if (!res.headersSent) {
      sendJSON(res, 500, { error: "Internal server error" });
    } else {
      res.destroy();
    }
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`LaluanIQ running on http://0.0.0.0:${port}`);
  console.log(`Staff token: ${STAFF_TOKEN === process.env.STAFF_TOKEN ? "(from env)" : "(default demo token)"} ${STAFF_TOKEN}`);
  console.log("Booking state is in-memory: does NOT survive a server restart.");
});
