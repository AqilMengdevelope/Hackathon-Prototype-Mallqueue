import { timingSafeEqual } from "node:crypto";
import { BookingServiceError, stateKey, withBookingState } from "@/lib/timed-entry-db";
import { bookingSummary, bookOrReturnExisting, confirmDeparture, freshState, minToClock, rollWindows, tryCheckIn, windowStats } from "@/lib/timed-entry-state";
import { stockAt } from "@/lib/stock-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Context = { params: Promise<{ path: string[] }> };
function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
function checkStaff(request: Request) {
  const expected = process.env.STAFF_TOKEN || "demo-staff-2026";
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "") || "";
  const a = Buffer.from(expected), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (Number(request.headers.get("content-length")) > 65536) throw new BookingServiceError("Request body is too large.");
  const text = await request.text();
  if (Buffer.byteLength(text) > 65536) throw new BookingServiceError("Request body is too large.");
  try {
    const body: unknown = text ? JSON.parse(text) : {};
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch { throw new BookingServiceError("Invalid JSON request body."); }
}
async function handle(request: Request, context: Context) {
  try {
    const { path } = await context.params;
    const endpoint = path.join("/");
    const method = request.method;
    const getEndpoint = ["state", "windows", "stock"].includes(endpoint) || (path[0] === "booking" && path.length === 2);
    const postEndpoint = ["approve", "reset", "sim-clock", "departure", "book", "checkin"].includes(endpoint);
    if (!getEndpoint && !postEndpoint) return json({ error: "Unknown API endpoint." }, 404);
    if ((getEndpoint && method !== "GET") || (postEndpoint && method !== "POST")) return json({ error: "Method not allowed." }, 405);
    const staffOnly = (postEndpoint && endpoint !== "book") || path[0] === "booking";
    if (staffOnly && !checkStaff(request)) return json({ error: "Staff token required." }, 401);
    // Block cross-origin browser mutations, without breaking command-line clients.
    if (method === "POST") {
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(request.url).origin) return json({ error: "Same-origin request required." }, 403);
    }
    if (endpoint === "stock") {
      const query = new URL(request.url).searchParams;
      const value = query.get("minutes");
      if (!value?.trim() || !Number.isFinite(Number(value))) return json({ error: "minutes is required." }, 400);
      const stock = await stockAt(query.get("scenario") || "big_launch", query.get("policy") || "laluaniq", Number(value));
      return stock ? json(stock) : json({ error: "Unknown scenario or policy." }, 404);
    }
    const body = method === "POST" ? await readBody(request) : {};
    if (endpoint === "book") {
      if (!Number.isInteger(body.partySize) || Number(body.partySize) < 1 || Number(body.partySize) > 12) return json({ error: "partySize must be 1–12." }, 400);
      if (body.requestId !== undefined && body.requestId !== null && (typeof body.requestId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.requestId))) return json({ error: "requestId must contain 1–128 letters, digits, underscores or hyphens." }, 400);
    }
    if (endpoint === "sim-clock" && (!Number.isInteger(body.minutes) || Number(body.minutes) < 0 || Number(body.minutes) > 10080)) return json({ error: "minutes must be an integer from 0 to 10080." }, 400);
    if (["departure", "checkin"].includes(endpoint) && (typeof body.code !== "string" || !/^TIQ-[A-F0-9]{8}$/.test(body.code))) return json({ error: "Valid booking code required." }, 400);
    const result = await withBookingState((state) => {
      switch (endpoint) {
        case "state": {
          const summary = bookingSummary(state);
          if (checkStaff(request)) return { data: { ...summary, ...(stateKey().startsWith("test-") ? { testStateKey: stateKey() } : {}) }, status: 200 };
          // A visitor can recover only their own booking; do not publish other codes/request IDs.
          const requestId = request.headers.get("x-booking-request-id");
          const own = summary.bookings.filter((booking) => !!requestId && booking.requestId === requestId);
          return { data: {
            ...summary, bookings: own,
            departuresConfirmed: summary.departuresConfirmed.filter((code) => own.some((booking) => booking.code === code)),
            closedWindows: summary.closedWindows.map((window) => ({ ...window, bookings: own.filter((booking) => booking.windowId === window.id) })),
          }, status: 200 };
        }
        case "windows": return { data: { approved: state.approved, windows: state.windows.map((window) => windowStats(state, window)) }, status: 200 };
        case "approve":
          if (!state.approved) { state.approved = true; state.approvedAt = state.simMinutes; }
          return { data: { ok: true, ...bookingSummary(state) }, status: 200 };
        case "reset":
          Object.assign(state, freshState());
          return { data: { ok: true, ...bookingSummary(state) }, status: 200 };
        case "sim-clock":
          state.simMinutes = Number(body.minutes);
          rollWindows(state);
          return { data: { ok: true, simMinutes: state.simMinutes, simClock: minToClock(state.simMinutes) }, status: 200 };
        case "book": {
          const data = bookOrReturnExisting(state, Number(body.partySize), typeof body.requestId === "string" ? body.requestId : null);
          return { data, status: data.ok ? 200 : 409 };
        }
        case "checkin": {
          const data = tryCheckIn(state, body.code as string);
          return { data, status: data.ok ? 200 : 400 };
        }
        case "departure": {
          const data = confirmDeparture(state, body.code as string);
          return { data, status: data.ok ? 200 : 400 };
        }
        default: {
          const booking = state.bookings[path[1]];
          if (!booking) return { data: { error: "Booking code not found." }, status: 404 };
          const window = state.windows.find((window) => window.id === booking.windowId);
          return { data: { ...booking, departed: !!state.departuresConfirmed[booking.code], windowStatus: window?.status || "closed" }, status: 200 };
        }
      }
    });
    return json(result.data, result.status);
  } catch (error) {
    if (error instanceof BookingServiceError) {
      const configured = error.message.includes("not configured");
      return json({ error: error.message }, configured ? 503 : 400);
    }
    // Database errors may contain credentials; never return or log raw errors.
    if (error instanceof Error && /password authentication failed/i.test(error.message)) {
      return json({ error: "Neon rejected the database credentials. Staff must refresh DATABASE_URL in Vercel and redeploy." }, 503);
    }
    return json({ error: "Booking service is temporarily unavailable. Please retry. Staff should check the Neon connection and Vercel environment settings." }, 503);
  }
}
export const GET = handle;
export const POST = handle;
