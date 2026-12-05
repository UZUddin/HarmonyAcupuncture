// Run with: npm test
// Uses an in-memory fake Google Calendar, so no credentials are needed.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.GOOGLE_CALENDAR_ID = 'clinic@example.com';
process.env.ADMIN_PASSCODE = 'correct horse battery staple';

const { _setClientForTests } = await import('../lib/calendar.mjs');
const { handleSlots, handleBook, computeSlots } = await import('../lib/bookings.mjs');
const { handleAdmin } = await import('../lib/admin.mjs');
const { withErrors } = await import('../lib/http.mjs');
const { zonedToUtc, dayBounds, clinicDateOf } = await import('../lib/time.mjs');

const ORIGIN = 'https://hatcm.com';

// ---------- fake calendar ----------
let events;
let nextId;
function makeFake() {
  const t = (x) => (x.dateTime ? new Date(x.dateTime) : zonedToUtc(x.date, '00:00'));
  const inRange = (e, min, max) => t(e.start) < new Date(max) && t(e.end) > new Date(min);
  return {
    freebusy: {
      query: async ({ requestBody }) => {
        const busy = events
          .filter((e) => e.transparency !== 'transparent' && inRange(e, requestBody.timeMin, requestBody.timeMax))
          .map((e) => ({ start: e.start.dateTime, end: e.end.dateTime }));
        return { data: { calendars: { [requestBody.items[0].id]: { busy } } } };
      },
    },
    events: {
      list: async ({ timeMin, timeMax, privateExtendedProperty }) => {
        let items = events.filter((e) => inRange(e, timeMin, timeMax));
        if (privateExtendedProperty) {
          const [k, v] = privateExtendedProperty.split('=');
          items = items.filter((e) => e.extendedProperties?.private?.[k] === v);
        }
        return { data: { items: items.sort((a, b) => t(a.start) - t(b.start)) } };
      },
      get: async ({ eventId }) => {
        const e = events.find((x) => x.id === eventId);
        if (!e) throw Object.assign(new Error('Not Found'), { code: 404 });
        return { data: e };
      },
      insert: async ({ requestBody }) => {
        const e = { id: `ev${nextId++}`, ...requestBody };
        events.push(e);
        return { data: e };
      },
      patch: async ({ eventId, requestBody }) => {
        Object.assign(events.find((x) => x.id === eventId), requestBody);
        return { data: {} };
      },
      delete: async ({ eventId }) => {
        events = events.filter((x) => x.id !== eventId);
      },
    },
  };
}

beforeEach(() => {
  events = [];
  nextId = 1;
  _setClientForTests(makeFake());
});

// A fixed "now": Monday Dec 7 2026, 8:00 AM in Georgia.
const NOW = zonedToUtc('2026-12-07', '08:00');
const DAY = '2026-12-08';

function openWindow(date, start, end) {
  events.push({
    id: `open-${date}-${start.replace(":", "")}`,
    summary: 'Available',
    start: { dateTime: zonedToUtc(date, start).toISOString() },
    end: { dateTime: zonedToUtc(date, end).toISOString() },
    transparency: 'transparent',
    extendedProperties: { private: { harmonyType: 'open_override' } },
  });
}
function busyBlock(date, start, end, extra = {}) {
  events.push({
    id: `busy-${date}-${start.replace(":", "")}`,
    summary: 'Dentist',
    start: { dateTime: zonedToUtc(date, start).toISOString() },
    end: { dateTime: zonedToUtc(date, end).toISOString() },
    ...extra,
  });
}
const fmt = (iso) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

function req(method, path, { body, headers = {} } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const admin = (method, path, opts = {}) =>
  withErrors(handleAdmin)(
    req(method, `/api/admin${path}`, { ...opts, headers: { 'x-admin-passcode': process.env.ADMIN_PASSCODE, origin: ORIGIN, ...opts.headers } })
  );
const booking = (overrides = {}) => ({
  full_name: 'Mei Lin',
  phone: '(770) 555-0101',
  service_type: 'follow_up',
  consent_given: true,
  ...overrides,
});

// ---------- timezone ----------
test('clinic times convert to the right UTC instant, across daylight saving', () => {
  assert.equal(zonedToUtc('2026-12-07', '09:00').toISOString(), '2026-12-07T14:00:00.000Z'); // EST
  assert.equal(zonedToUtc('2026-07-07', '09:00').toISOString(), '2026-07-07T13:00:00.000Z'); // EDT
  const { start, end } = dayBounds('2026-11-01'); // fall-back day is 25 hours long
  assert.equal((end - start) / 3600000, 25);
  assert.equal(clinicDateOf(new Date('2026-12-08T03:00:00Z')), '2026-12-07'); // 10pm Dec 7 in GA
});

// ---------- slots ----------
test('slots fall inside open windows, skip busy time, and fit the full appointment', async () => {
  openWindow(DAY, '09:00', '12:00');
  busyBlock(DAY, '10:00', '10:30');
  const res = await handleSlots(req('GET', `/api/bookings/slots?date=${DAY}&service=follow_up`), NOW);
  const { openSlots } = await res.json();
  // 45-min follow-up: 9:00 (ends 9:45, clear). 9:30 would hit 10:00 busy. 10:30, 11:00 fit; 11:30 would run past noon.
  assert.deepEqual(openSlots.map(fmt), ['9:00 AM', '10:30 AM', '11:00 AM']);
});

test('no open window means no slots', async () => {
  const res = await handleSlots(req('GET', `/api/bookings/slots?date=${DAY}`), NOW);
  assert.deepEqual((await res.json()).openSlots, []);
});

test('past times today are not offered', () => {
  const w = [{ start: zonedToUtc('2026-12-07', '07:00'), end: zonedToUtc('2026-12-07', '10:00') }];
  assert.deepEqual(computeSlots(w, [], 30, NOW).map(fmt), ['8:30 AM', '9:00 AM', '9:30 AM']);
});

test('bad dates are rejected', async () => {
  for (const q of ['date=2026-02-31', 'date=tomorrow', 'date=2026-12-01', `date=${DAY}&service=massage`]) {
    const res = await withErrors((r) => handleSlots(r, NOW))(req('GET', `/api/bookings/slots?${q}`));
    assert.equal(res.status, 400, q);
  }
});

// ---------- booking ----------
test('a valid booking is created, tagged as a patient booking, at the right time', async () => {
  openWindow(DAY, '09:00', '12:00');
  const startsAt = zonedToUtc(DAY, '09:30').toISOString();
  const res = await handleBook(req('POST', '/api/bookings', { body: booking({ starts_at: startsAt }), headers: { origin: ORIGIN } }), NOW);
  assert.equal(res.status, 201);
  const created = events.find((e) => e.extendedProperties?.private?.harmonyType === 'patient_booking');
  assert.equal(created.start.dateTime, startsAt);
  assert.equal(fmt(created.end.dateTime), '10:15 AM');
  assert.deepEqual(created.attendees, []);
});

test('booking outside her open windows is refused (cannot bypass the page)', async () => {
  openWindow(DAY, '09:00', '12:00');
  const book = withErrors((r) => handleBook(r, NOW));
  for (const t of ['13:00', '11:30', '09:15']) {
    const res = await book(req('POST', '/api/bookings', { body: booking({ starts_at: zonedToUtc(DAY, t).toISOString() }) }));
    assert.equal(res.status, 409, t);
  }
  assert.equal(events.length, 1);
});

test('the same slot cannot be booked twice', async () => {
  openWindow(DAY, '09:00', '12:00');
  const book = withErrors((r) => handleBook(r, NOW));
  const body = booking({ starts_at: zonedToUtc(DAY, '09:00').toISOString() });
  assert.equal((await book(req('POST', '/api/bookings', { body }))).status, 201);
  assert.equal((await book(req('POST', '/api/bookings', { body }))).status, 409);
});

test('booking validation: angle brackets, consent, email for reminders, other websites', async () => {
  openWindow(DAY, '09:00', '12:00');
  const book = withErrors((r) => handleBook(r, NOW));
  const startsAt = zonedToUtc(DAY, '09:00').toISOString();
  const cases = [
    [booking({ starts_at: startsAt, full_name: '<script>x</script>' }), {}, 400],
    [booking({ starts_at: startsAt, consent_given: false }), {}, 400],
    [booking({ starts_at: startsAt, calendar_opt_in: true }), {}, 400],
    [booking({ starts_at: startsAt }), { origin: 'https://evil.example' }, 403],
  ];
  for (const [body, headers, status] of cases) {
    assert.equal((await book(req('POST', '/api/bookings', { body, headers }))).status, status);
  }
  assert.equal(events.length, 1);
});

// ---------- admin ----------
test('wrong or missing passcode is refused', async () => {
  for (const pass of ['wrong', '']) {
    const res = await admin('GET', '/verify', { headers: { 'x-admin-passcode': pass } });
    assert.equal(res.status, 401);
  }
  assert.equal((await admin('GET', '/verify')).status, 200);
});

test('"Add free time 9:00 to 12:00" lands at 9 to 12 Georgia time', async () => {
  const res = await admin('POST', '/open-time', { body: { date: DAY, start_time: '09:00', end_time: '12:00' } });
  assert.equal(res.status, 201);
  const day = await (await admin('GET', `/day?date=${DAY}`)).json();
  assert.equal(day.openWindows.length, 1);
  assert.equal(fmt(day.openWindows[0].start), '9:00 AM');
  assert.equal(fmt(day.openWindows[0].end), '12:00 PM');
  assert.equal(day.events[0].isOpenOverride, true);
});

test('patient bookings WITHOUT an email are still protected and reschedulable', async () => {
  openWindow(DAY, '09:00', '12:00');
  await handleBook(req('POST', '/api/bookings', { body: booking({ starts_at: zonedToUtc(DAY, '09:00').toISOString() }) }), NOW);
  const patient = events.find((e) => e.summary.includes('Mei Lin'));

  assert.equal((await admin('DELETE', `/block/${patient.id}`)).status, 403);
  const moved = await admin('PATCH', `/appointment/${patient.id}`, {
    body: { new_date: DAY, start_time: '10:00', end_time: '10:45' },
  });
  assert.equal(moved.status, 200);
  assert.equal(fmt(patient.start.dateTime), '10:00 AM');
  assert.equal((await admin('DELETE', `/appointment/${patient.id}`)).status, 204);
  assert.equal(events.some((e) => e.id === patient.id), false);
});

test('her own blocks can be deleted but not "cancelled" as appointments', async () => {
  busyBlock(DAY, '13:00', '14:00');
  assert.equal((await admin('DELETE', `/appointment/busy-${DAY}-1300`)).status, 403);
  assert.equal((await admin('DELETE', `/block/busy-${DAY}-1300`)).status, 204);
  assert.equal((await admin('DELETE', '/block/does-not-exist')).status, 404);
});

test('missing Google setup gives a friendly 503, not a crash', async () => {
  _setClientForTests(null);
  const saved = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  const res = await withErrors((r) => handleSlots(r, NOW))(req('GET', `/api/bookings/slots?date=${DAY}`));
  assert.equal(res.status, 503);
  assert.match((await res.json()).error, /call \(770\) 310-8070/);
  if (saved) process.env.GOOGLE_SERVICE_ACCOUNT_KEY = saved;
});

// ---------- free/busy tidy-up in the Schedule Helper ----------
const openWindowsOn = async (date) =>
  (await (await admin('GET', `/day?date=${date}`)).json()).openWindows.map((w) => `${fmt(w.start)}-${fmt(w.end)}`);
const addOpen = (start_time, end_time) => admin('POST', '/open-time', { body: { date: DAY, start_time, end_time } });
const addBusy = (start_time, end_time) => admin('POST', '/block', { body: { date: DAY, start_time, end_time, label: 'Lunch' } });

test('overlapping free time is kept as separate windows', async () => {
  await addOpen('09:00', '12:00');
  await addOpen('11:00', '14:00');
  assert.deepEqual(await openWindowsOn(DAY), ['9:00 AM-12:00 PM', '11:00 AM-2:00 PM']);
  // Slots from both windows, with no duplicates where they overlap.
  const res = await handleSlots(req('GET', `/api/bookings/slots?date=${DAY}&service=follow_up`), NOW);
  const slots = (await res.json()).openSlots.map(fmt);
  assert.equal(slots.length, new Set(slots).size);
  assert.deepEqual(slots.slice(0, 2), ['9:00 AM', '9:30 AM']);
  assert.equal(slots.at(-1), '1:00 PM');
});

test('busy time cuts free time into before and after', async () => {
  await addOpen('09:00', '17:00');
  const res = await addBusy('12:00', '13:00');
  assert.equal((await res.json()).splitWindows, 1);
  assert.deepEqual(await openWindowsOn(DAY), ['9:00 AM-12:00 PM', '1:00 PM-5:00 PM']);
});

test('busy at the edge trims; fully covered free time is removed; tiny leftovers dropped', async () => {
  await addOpen('09:00', '12:00');
  await addBusy('08:00', '10:00'); // trims the start
  assert.deepEqual(await openWindowsOn(DAY), ['10:00 AM-12:00 PM']);
  await addBusy('10:15', '12:00'); // leaves only 15 min: dropped
  assert.deepEqual(await openWindowsOn(DAY), []);
});

test('adding free time over existing busy time skips the busy part', async () => {
  busyBlock(DAY, '12:00', '13:00'); // e.g. lunch already on her Google Calendar
  await addOpen('09:00', '17:00');
  assert.deepEqual(await openWindowsOn(DAY), ['9:00 AM-12:00 PM', '1:00 PM-5:00 PM']);
  const res = await addOpen('12:00', '13:00'); // entirely busy
  assert.equal(res.status, 409);
});

test('free time keeps working for booking after a split', async () => {
  await addOpen('09:00', '12:00');
  await addBusy('10:00', '10:30');
  const res = await handleSlots(req('GET', `/api/bookings/slots?date=${DAY}&service=follow_up`), NOW);
  assert.deepEqual((await res.json()).openSlots.map(fmt), ['9:00 AM', '10:30 AM', '11:00 AM']);
});

// ---------- "Work" events from Google Calendar count as free time ----------
function googleEvent(summary, date, start, end, extra = {}) {
  events.push({
    id: `g${nextId++}`,
    summary,
    start: { dateTime: zonedToUtc(date, start).toISOString() },
    end: { dateTime: zonedToUtc(date, end).toISOString() },
    ...extra, // Google Calendar events are Busy unless set to Free
  });
}
const slotsFor = async (service = 'follow_up') =>
  (await (await handleSlots(req('GET', `/api/bookings/slots?date=${DAY}&service=${service}`), NOW)).json()).openSlots.map(fmt);

test('an event titled "Work" in Google Calendar opens time and does not block itself', async () => {
  googleEvent('Work', DAY, '09:00', '11:00');
  assert.deepEqual(await slotsFor(), ['9:00 AM', '9:30 AM', '10:00 AM']);
  const day = await (await admin('GET', `/day?date=${DAY}`)).json();
  assert.equal(day.events[0].isOpenOverride, true);
});

test('title match ignores case and spaces, and works in Chinese', async () => {
  for (const title of ['  WORK ', 'work', '工作']) {
    events = [];
    googleEvent(title, DAY, '09:00', '10:00');
    assert.deepEqual(await slotsFor(), ['9:00 AM'], title);
  }
});

test('"Work dinner" or "Work call" do NOT open time (they stay busy)', async () => {
  googleEvent('Work dinner', DAY, '09:00', '11:00');
  assert.deepEqual(await slotsFor(), []);
  openWindow(DAY, '09:00', '12:00');
  googleEvent('Work call', DAY, '11:00', '11:30');
  // Free 9-12, but 9-11 dinner and 11-11:30 call are busy; 11:30-12 is too short for 45 min.
  assert.deepEqual(await slotsFor(), []);
  assert.deepEqual(await slotsFor('initial_consultation'), []);
});

test('busy events inside a "Work" block still block those times', async () => {
  googleEvent('Work', DAY, '09:00', '12:00');
  googleEvent('Dentist', DAY, '10:00', '10:30');
  assert.deepEqual(await slotsFor(), ['9:00 AM', '10:30 AM', '11:00 AM']);
});

test('Free, all-day, and declined events do not block booking', async () => {
  openWindow(DAY, '09:00', '10:00');
  googleEvent('Optional webinar', DAY, '09:00', '10:00', { transparency: 'transparent' });
  googleEvent('Meeting I declined', DAY, '09:00', '10:00', { attendees: [{ self: true, responseStatus: 'declined' }] });
  events.push({ id: 'bday', summary: "Baba's Birthday", start: { date: DAY }, end: { date: '2026-12-09' }, transparency: 'transparent' });
  assert.deepEqual(await slotsFor(), ['9:00 AM']);
});

test('an all-day "Work" event does not open the whole day', async () => {
  events.push({ id: 'allday', summary: 'Work', start: { date: DAY }, end: { date: '2026-12-09' } });
  assert.deepEqual(await slotsFor(), []);
});

test('a booking inside a "Work" block is accepted', async () => {
  googleEvent('Work', DAY, '09:00', '12:00');
  const res = await handleBook(req('POST', '/api/bookings', { body: booking({ starts_at: zonedToUtc(DAY, '09:00').toISOString() }) }), NOW);
  assert.equal(res.status, 201);
  assert.deepEqual(await slotsFor(), ['10:00 AM', '10:30 AM', '11:00 AM']);
});

test('Staff page busy time splits a Google "Work" event too, keeping the name', async () => {
  googleEvent('Work', DAY, '09:00', '17:00');
  await addBusy('12:00', '13:00');
  const day = await (await admin('GET', `/day?date=${DAY}`)).json();
  const work = day.events.filter((e) => e.summary === 'Work').map((e) => `${fmt(e.start)}-${fmt(e.end)}`);
  assert.deepEqual(work, ['9:00 AM-12:00 PM', '1:00 PM-5:00 PM']);
});

// ---------- patient details + reschedule keeps length ----------
test('patient details (name, phone, email, visit, concern) come back for the Staff page', async () => {
  openWindow(DAY, '09:00', '12:00');
  await handleBook(req('POST', '/api/bookings', {
    body: booking({ starts_at: zonedToUtc(DAY, '09:00').toISOString(), service_type: 'initial_consultation', email: 'mei@example.com', chief_complaint: 'Lower back pain' }),
  }), NOW);
  const day = await (await admin('GET', `/day?date=${DAY}`)).json();
  const appt = day.events.find((e) => e.isPatientBooking);
  assert.deepEqual(appt.patient, {
    name: 'Mei Lin',
    service: { en: 'Initial Consultation', zh: '初次问诊' },
    phone: '(770) 555-0101',
    email: 'mei@example.com',
    concern: 'Lower back pain',
  });
  const other = day.events.find((e) => !e.isPatientBooking);
  assert.equal(other.patient, undefined); // her own events carry no patient info
});

test('reschedule with only a start time keeps the appointment length', async () => {
  openWindow(DAY, '09:00', '12:00');
  await handleBook(req('POST', '/api/bookings', { body: booking({ starts_at: zonedToUtc(DAY, '09:00').toISOString(), service_type: 'initial_consultation' }) }), NOW);
  const appt = events.find((e) => e.summary.includes('Mei Lin'));
  const res = await admin('PATCH', `/appointment/${appt.id}`, { body: { new_date: '2026-12-09', start_time: '14:00' } });
  assert.equal(res.status, 200);
  assert.equal(fmt(appt.start.dateTime), '2:00 PM');
  assert.equal(fmt(appt.end.dateTime), '3:15 PM'); // still 75 minutes
  assert.equal(clinicDateOf(new Date(appt.start.dateTime)), '2026-12-09');
});

// ---------- editing free-time hours ----------
test('free-time hours can be edited (Staff page free time and Google "Work" events)', async () => {
  await addOpen('09:00', '15:00');
  googleEvent('Work', '2026-12-09', '10:00', '14:00');
  const staffWin = events.find((e) => e.extendedProperties?.private?.harmonyType === 'open_override');
  const workEv = events.find((e) => e.summary === 'Work');

  let res = await admin('PATCH', `/open-time/${staffWin.id}`, { body: { date: DAY, start_time: '08:30', end_time: '16:00' } });
  assert.equal(res.status, 200);
  assert.deepEqual(await openWindowsOn(DAY), ['8:30 AM-4:00 PM']);

  res = await admin('PATCH', `/open-time/${workEv.id}`, { body: { date: '2026-12-09', start_time: '11:00', end_time: '13:00' } });
  assert.equal(res.status, 200);
  assert.equal(fmt(workEv.start.dateTime), '11:00 AM');
  assert.equal(workEv.summary, 'Work'); // name kept
});

test('editing free time: end before start is refused; appointments and busy events cannot be edited this way', async () => {
  await addOpen('09:00', '12:00');
  const win = events.find((e) => e.extendedProperties?.private?.harmonyType === 'open_override');
  assert.equal((await admin('PATCH', `/open-time/${win.id}`, { body: { date: DAY, start_time: '12:00', end_time: '09:00' } })).status, 400);

  await handleBook(req('POST', '/api/bookings', { body: booking({ starts_at: zonedToUtc(DAY, '09:00').toISOString() }) }), NOW);
  const appt = events.find((e) => e.summary.includes('Mei Lin'));
  assert.equal((await admin('PATCH', `/open-time/${appt.id}`, { body: { date: DAY, start_time: '10:00', end_time: '11:00' } })).status, 403);
  busyBlock(DAY, '13:00', '14:00');
  assert.equal((await admin('PATCH', `/open-time/busy-${DAY}-1300`, { body: { date: DAY, start_time: '13:00', end_time: '15:00' } })).status, 403);
});
