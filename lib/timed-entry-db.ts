import { neon, Pool } from "@neondatabase/serverless";
import { freshState, rollWindows, type TimedEntryState } from "./timed-entry-state";

export class BookingServiceError extends Error {}
let schemaReady: Promise<void> | undefined;
function connectionString() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url || url === "[SENSITIVE]") throw new BookingServiceError("Booking service is not configured. Set DATABASE_URL in the Vercel project and redeploy.");
  return url;
}
export function stateKey() {
  return process.env.LALUANIQ_STATE_KEY || "laluaniq-demo";
}
async function ensureSchema(url: string) {
  // Idempotent, non-destructive schema initialization; never clears existing data.
  if (!schemaReady) {
    const sql = neon(url);
    schemaReady = sql.transaction([
      sql.query("SELECT pg_advisory_xact_lock(hashtext('laluaniq_schema_v1'))"),
      sql.query(`CREATE TABLE IF NOT EXISTS laluaniq_timed_entry_state (
        state_key text PRIMARY KEY,
        payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`),
    ]).then(() => undefined).catch((error: unknown) => {
      schemaReady = undefined;
      throw error;
    });
  }
  await schemaReady;
}

/** PostgreSQL is the source of truth, never a process-local booking cache.
 * The primary-key row lock serializes read/modify/write across all Vercel instances.
 * Capacity and requestId deduplication are checked while holding the SAME lock.
 */
export async function withBookingState<T>(operation: (state: TimedEntryState) => T): Promise<T> {
  const url = connectionString();
  await ensureSchema(url);
  const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 10000 });
  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL lock_timeout = '10s'");
      await client.query("SET LOCAL statement_timeout = '15s'");
      await client.query(
        "INSERT INTO laluaniq_timed_entry_state (state_key, payload) VALUES ($1, $2::jsonb) ON CONFLICT (state_key) DO NOTHING",
        [stateKey(), JSON.stringify(freshState())],
      );
      const result = await client.query<{ payload: TimedEntryState }>(
        "SELECT payload FROM laluaniq_timed_entry_state WHERE state_key = $1 FOR UPDATE", [stateKey()],
      );
      const state = result.rows[0].payload;
      const before = JSON.stringify(state);
      rollWindows(state);
      const response = operation(state);
      const after = JSON.stringify(state);
      if (after !== before) {
        await client.query(
          "UPDATE laluaniq_timed_entry_state SET payload = $2::jsonb, updated_at = now() WHERE state_key = $1",
          [stateKey(), after],
        );
      }
      await client.query("COMMIT");
      return response;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}
