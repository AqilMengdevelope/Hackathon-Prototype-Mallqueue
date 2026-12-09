// Concurrency test for the timed-entry booking API.
// Run with: node tests/timed-entry.mjs
// Requires an already-running isolated test deployment. Never run against live state.
// Fires concurrent booking requests to verify that the 12-person capacity is never exceeded.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:4387';
const STAFF_TOKEN = process.env.STAFF_TOKEN || 'demo-staff-2026';
if (!process.env.TEST_STATE_KEY?.startsWith('test-')) {
  throw new Error('Refusing mutating regression tests without a confirmed isolated test state key. Set TEST_STATE_KEY and use a deployment configured with the same LALUANIQ_STATE_KEY.');
}

async function api(path, opts = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...((opts.method || 'GET') === 'GET' ? { Authorization: `Bearer ${STAFF_TOKEN}` } : {}),
    ...(opts.headers || {}),
  };
  if (process.env.TEST_VERCEL_DEPLOYMENT) {
    const args = ['curl', path, '--deployment', process.env.TEST_VERCEL_DEPLOYMENT, '--scope', 'aqilmengdevelopes-projects', '--', '-sS', '-w', '\n%{http_code}', '--request', opts.method || 'GET'];
    for (const [name, value] of Object.entries(headers)) args.push('--header', `${name}: ${value}`);
    if (opts.body) args.push('--data', opts.body);
    const { stdout } = await exec('vercel', args, { cwd: new URL('..', import.meta.url), maxBuffer: 1024 * 1024, timeout: 90000 });
    const split = stdout.lastIndexOf('\n');
    return { status: Number(stdout.slice(split + 1)), data: JSON.parse(stdout.slice(0, split)) };
  }
  const res = await fetch(BASE + path, { ...opts, headers });
  return { status: res.status, data: await res.json() };
}

async function runTests() {
  const initial = await api('/api/state');
  assert.equal(initial.status, 200, 'Test deployment must be healthy');
  assert.equal(initial.data.testStateKey, process.env.TEST_STATE_KEY, 'Refusing to mutate: backend test state key does not match');

  // --- Reset ---
  const reset = await api('/api/reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: '{}',
  });
  assert.ok(reset.data.ok, 'Reset should succeed');

  // --- Before approval: booking should fail ---
  const bookBefore = await api('/api/book', {
    method: 'POST',
    body: JSON.stringify({ partySize: 4, requestId: 'test-1' }),
  });
  assert.equal(bookBefore.status, 409);
  assert.ok(bookBefore.data.error.includes('not open'), `Expected "not open" error, got: ${bookBefore.data.error}`);

  // --- Approve ---
  const approve = await api('/api/approve', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: '{}',
  });
  assert.ok(approve.data.ok, 'Approve should succeed');
  assert.ok(approve.data.approved, 'State should show approved');

  // --- Single booking of 4 ---
  const book1 = await api('/api/book', {
    method: 'POST',
    body: JSON.stringify({ partySize: 4, requestId: 'single-1' }),
  });
  assert.equal(book1.status, 200);
  assert.ok(book1.data.ok);
  assert.equal(book1.data.booking.partySize, 4);
  assert.ok(book1.data.booking.code.startsWith('TIQ-'), `Code should start with TIQ-, got: ${book1.data.booking.code}`);

  // --- Idempotent re-book with same requestId ---
  const book1Again = await api('/api/book', {
    method: 'POST',
    body: JSON.stringify({ partySize: 4, requestId: 'single-1' }),
  });
  assert.equal(book1Again.status, 200);
  assert.ok(book1Again.data.ok);
  assert.equal(book1Again.data.booking.code, book1.data.booking.code, 'Idempotent re-book should return same code');
  assert.ok(book1Again.data.idempotent, 'Should be marked idempotent');

  // --- Check state: 4 reserved, 8 remaining ---
  const state1 = await api('/api/state');
  assert.equal(state1.data.window.reserved, 4, 'Reserved should be 4');
  assert.equal(state1.data.window.remaining, 8, 'Remaining should be 8');
  assert.equal(state1.data.window.expectedReturns, 4, 'Expected returns should be 4');

  // --- Concurrency test: 20 simultaneous requests for 1 person each ---
  // Capacity is 12, 4 already reserved, so only 8 more should succeed.
  const concurrent = [];
  for (let i = 0; i < 20; i++) {
    concurrent.push(api('/api/book', {
      method: 'POST',
      body: JSON.stringify({ partySize: 1, requestId: `conc-${i}` }),
    }));
  }
  const results = await Promise.all(concurrent);
  const successes = results.filter(r => r.data.ok);
  const failures = results.filter(r => !r.data.ok);
  assert.equal(successes.length, 8, `Exactly 8 should succeed (12-4=8), got ${successes.length}`);
  assert.equal(failures.length, 12, `Exactly 12 should fail, got ${failures.length}`);

  // --- Final state: 12 reserved, 0 remaining ---
  const state2 = await api('/api/state');
  assert.equal(state2.data.window.reserved, 12, 'Reserved should be 12');
  assert.equal(state2.data.window.remaining, 0, 'Remaining should be 0');

  // --- Check-in tests ---
  // Set clock to before window (2:15 PM = 855)
  await api('/api/sim-clock', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ minutes: 855 }),
  });

  // Check-in before window should fail
  const checkInEarly = await api('/api/checkin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ code: book1.data.booking.code }),
  });
  assert.ok(!checkInEarly.data.ok, 'Early check-in should fail');
  assert.ok(checkInEarly.data.error.includes('opens'), `Expected "opens" error, got: ${checkInEarly.data.error}`);

  // Set clock to 3:20 PM (920) — inside the window
  await api('/api/sim-clock', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ minutes: 920 }),
  });

  // Check-in should succeed
  const checkIn1 = await api('/api/checkin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ code: book1.data.booking.code }),
  });
  assert.ok(checkIn1.data.ok, 'Check-in at 3:20 PM should succeed');
  assert.equal(checkIn1.data.booking.partySize, 4);

  // Repeat check-in should fail
  const checkIn2 = await api('/api/checkin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ code: book1.data.booking.code }),
  });
  assert.ok(!checkIn2.data.ok, 'Repeat check-in should fail');
  assert.ok(checkIn2.data.error.includes('already'), `Expected "already" error, got: ${checkIn2.data.error}`);

  // After check-in, expected returns should drop by 4 (from 8 to 4, since 4 were not checked in from concurrent)
  // Total bookings: book1(4, checked in) + 8 concurrent(1 each, not checked in) = 12 reserved
  // Expected returns = 12 - 4 = 8
  const state3 = await api('/api/state');
  assert.equal(state3.data.window.expectedReturns, 8, 'Expected returns should be 8 after checking in 4');
  assert.equal(state3.data.window.checkedIn, 4, 'Checked in should be 4');
  // Walk-in capacity (remaining) should still be 0 — the 4 checked-in places are NOT released
  assert.equal(state3.data.window.remaining, 0, 'Remaining should still be 0 (checked-in places not released)');

  // Set clock to 3:35 PM (935) — after window
  await api('/api/sim-clock', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ minutes: 935 }),
  });

  // Check-in after window should fail
  const checkInLate = await api('/api/checkin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ code: successes[0].data.booking.code }),
  });
  assert.ok(!checkInLate.data.ok, 'Late check-in should fail');
  assert.ok(checkInLate.data.error.includes('closed'), `Expected "closed" error, got: ${checkInLate.data.error}`);

  // --- Departure confirmation ---
  const depCode = successes[1].data.booking.code;
  const dep1 = await api('/api/departure', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ code: depCode }),
  });
  assert.ok(dep1.data.ok, 'First departure confirmation should succeed');

  // Repeat departure should fail (count once)
  const dep2 = await api('/api/departure', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ code: depCode }),
  });
  assert.ok(!dep2.data.ok || dep2.data.already, 'Repeat departure should be rejected');

  // --- Reset ---
  await api('/api/reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: '{}',
  });

  // After reset, state should be clean
  const stateAfterReset = await api('/api/state');
  assert.ok(!stateAfterReset.data.approved, 'Should be not approved after reset');
  assert.equal(stateAfterReset.data.window.reserved, 0, 'Reserved should be 0 after reset');

  // --- Staff token protection ---
  const noTokenReset = await api('/api/reset', {
    method: 'POST',
    body: '{}',
  });
  assert.equal(noTokenReset.status, 401, 'Reset without token should return 401');

  const wrongTokenApprove = await api('/api/approve', {
    method: 'POST',
    headers: { Authorization: 'Bearer wrong-token' },
    body: '{}',
  });
  assert.equal(wrongTokenApprove.status, 401, 'Approve with wrong token should return 401');

  // --- Window roll-over ---
  await api('/api/reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: '{}',
  });
  await api('/api/approve', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: '{}',
  });
  const rollBook = await api('/api/book', {
    method: 'POST',
    body: JSON.stringify({ partySize: 4, requestId: 'roll-1' }),
  });
  assert.ok(rollBook.data.ok, 'Booking in the first window should succeed');
  const oldCode = rollBook.data.booking.code;

  // Advance past the window end (3:35 PM) — the window must roll over
  await api('/api/sim-clock', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ minutes: 935 }),
  });

  const rolled = await api('/api/state');
  assert.equal(rolled.data.window.id, '15:30-15:45', 'A fresh window should be open');
  assert.equal(rolled.data.window.status, 'open');
  assert.equal(rolled.data.window.reserved, 0, 'New window starts empty');
  assert.equal(rolled.data.window.remaining, 12, 'New window starts with full capacity');
  assert.equal(rolled.data.closedWindows.length, 1, 'Old window should be archived');
  assert.equal(rolled.data.closedWindows[0].id, '15:15-15:30');
  assert.equal(rolled.data.closedWindows[0].reserved, 4, 'Archived window keeps its bookings');
  assert.equal(rolled.data.closedWindows[0].bookings.length, 1);

  // The archived booking can no longer check in
  const missedCheckIn = await api('/api/checkin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ code: oldCode }),
  });
  assert.ok(!missedCheckIn.data.ok, 'Check-in against a closed window should fail');
  assert.ok(missedCheckIn.data.error.includes('closed'), `Expected "closed" error, got: ${missedCheckIn.data.error}`);

  // Booking in the new window works and leaves the archive untouched
  const newBook = await api('/api/book', {
    method: 'POST',
    body: JSON.stringify({ partySize: 2, requestId: 'roll-2' }),
  });
  assert.ok(newBook.data.ok, 'Booking in the new window should succeed');
  assert.equal(newBook.data.booking.windowId, '15:30-15:45');
  const afterNewBook = await api('/api/state');
  assert.equal(afterNewBook.data.window.remaining, 10, 'New window should have 10 places left');
  assert.equal(afterNewBook.data.closedWindows[0].reserved, 4, 'Archived window must not change');

  // Check-in inside the new window
  await api('/api/sim-clock', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ minutes: 940 }),
  });
  const newCheckIn = await api('/api/checkin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ code: newBook.data.booking.code }),
  });
  assert.ok(newCheckIn.data.ok, 'Check-in inside the new window should succeed');

  // A large clock jump must not archive empty slots
  await api('/api/sim-clock', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: JSON.stringify({ minutes: 17 * 60 }),
  });
  const jumped = await api('/api/state');
  assert.equal(jumped.data.window.start, 17 * 60, 'Open window should cover the new clock time');
  assert.equal(jumped.data.window.remaining, 12);
  assert.equal(jumped.data.closedWindows.length, 2, 'Only windows with bookings are archived');

  // Reset restores the seed window
  await api('/api/reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STAFF_TOKEN}` },
    body: '{}',
  });
  const seedState = await api('/api/state');
  assert.equal(seedState.data.window.id, '15:15-15:30', 'Reset restores the seed window');
  assert.equal(seedState.data.closedWindows.length, 0, 'Reset clears the archive');

  await api('/api/approve', { method: 'POST', headers: { Authorization: `Bearer ${STAFF_TOKEN}` }, body: '{}' });
  const duplicates = await Promise.all(Array.from({ length: 8 }, () => api('/api/book', { method: 'POST', body: JSON.stringify({ partySize: 2, requestId: 'same-concurrent-id' }) })));
  assert.ok(duplicates.every(result => result.data.ok));
  assert.equal(new Set(duplicates.map(result => result.data.booking.code)).size, 1, 'Concurrent identical request IDs must create just one booking');
  const deduped = await api('/api/state');
  assert.equal(deduped.data.window.reserved, 2);
  const publicState = await api('/api/state', { headers: { Authorization: '' } });
  assert.equal(publicState.data.bookings.length, 0, 'Anonymous visitors must not see other booking codes');
  const ownState = await api('/api/state', { headers: { Authorization: '', 'X-Booking-Request-Id': 'same-concurrent-id' } });
  assert.equal(ownState.data.bookings.length, 1, 'Visitor must recover own booking');
  const malformed = await api('/api/book', { method: 'POST', body: '{broken' });
  assert.equal(malformed.status, 400);
  const invalidClock = await api('/api/sim-clock', { method: 'POST', headers: { Authorization: `Bearer ${STAFF_TOKEN}` }, body: JSON.stringify({ minutes: -1 }) });
  assert.equal(invalidClock.status, 400);
  await api('/api/reset', { method: 'POST', headers: { Authorization: `Bearer ${STAFF_TOKEN}` }, body: '{}' });
  console.log('All timed-entry tests passed:');
  console.log('  - Booking before approval rejected');
  console.log('  - Single booking of 4 succeeds, shows 4 reserved / 8 remaining');
  console.log('  - Idempotent re-book returns same code');
  console.log('  - 20 concurrent requests for 1 place each: exactly 8 succeed, 12 fail');
  console.log('  - No oversell: reserved never exceeds 12');
  console.log('  - Check-in before window rejected');
  console.log('  - Check-in at 3:20 PM succeeds');
  console.log('  - Repeat check-in rejected');
  console.log('  - Checked-in places not released to walk-ins');
  console.log('  - Check-in after window rejected');
  console.log('  - Departure confirmed once, repeat rejected');
  console.log('  - Reset clears all state');
  console.log('  - Staff token required for mutations');
  console.log('  - Window rolls over when the clock passes its end, with fresh capacity');
  console.log('  - Closed windows are archived with their bookings and reject check-in');
  console.log('  - Large clock jumps do not archive empty slots');
  console.log('  - 8 concurrent identical request IDs produce one booking and one capacity charge');
  console.log('  - Public state hides other tickets; visitors can recover only their own booking');
  console.log('  - Malformed JSON and invalid clock input return HTTP 400');
}

runTests().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
