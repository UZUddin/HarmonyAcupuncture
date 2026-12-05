import { calendar as googleCalendar, auth as googleAuth } from '@googleapis/calendar';
import { CLINIC_TZ, zonedToUtc } from './time.mjs';

// ============================================================
// Her Google Calendar IS the database. Nothing else to back up or log into.
//
// AUTH: a Google Cloud Service Account (server-to-server), not user OAuth,
// so there's no consent screen, no 7-day token expiry, and nothing for her
// to re-approve. See README.md and HANDOFF.md for setup.
//
// HER ONLY STEP: share her calendar with the service account's email and
// give it "Make changes to events".
// ============================================================

export class ConfigError extends Error {}

let client = null;

function loadCredentials() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      throw new ConfigError(
        'GOOGLE_SERVICE_ACCOUNT_KEY is set but is not valid JSON. Paste the downloaded key file contents exactly as-is.'
      );
    }
  }
  // Alternative for when the full JSON is too long for the environment
  // (Netlify Functions share a ~4 KB limit across all env vars).
  const clientEmail = process.env.GOOGLE_CLIENT_EMAIL;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY;
  if (clientEmail && privateKey) {
    return { client_email: clientEmail, private_key: privateKey.replace(/\\n/g, '\n') };
  }
  throw new ConfigError(
    'Google credentials are not set. Add GOOGLE_SERVICE_ACCOUNT_KEY (or GOOGLE_CLIENT_EMAIL + GOOGLE_PRIVATE_KEY) in Netlify environment variables.'
  );
}

export function calendarId() {
  const id = process.env.GOOGLE_CALENDAR_ID;
  if (!id) {
    throw new ConfigError(
      'GOOGLE_CALENDAR_ID is not set. It should be her calendar email address, never "primary".'
    );
  }
  return id;
}

// Created on first use, not at import, so a missing env var gives a clear
// "call the office" message to patients instead of crashing every request.
function cal() {
  if (client) return client;
  const credentials = loadCredentials();
  calendarId();
  if (!credentials.client_email || !credentials.private_key) {
    throw new ConfigError('The Google service account key is missing client_email or private_key.');
  }
  const auth = new googleAuth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ['https://www.googleapis.com/auth/calendar'],
  });
  client = googleCalendar({ version: 'v3', auth });
  return client;
}

// Lets tests swap in a fake calendar.
export function _setClientForTests(fake) {
  client = fake;
}

// Tags written into extendedProperties.private so the app can tell its own
// events apart without guessing from titles or attendees.
const TAG = 'harmonyType';
const OPEN = 'open_override';
const PATIENT = 'patient_booking';

// Event titles that also count as free time, so she can open booking
// straight from Google Calendar without the Staff page. Exact title only
// (case and spaces ignored): "Work" counts, "Work dinner" does not.
export const OPEN_TITLES = ['work', '工作'];

function isOpenEvent(event) {
  if (!event.start?.dateTime) return false; // all-day events never open time
  if (event.extendedProperties?.private?.[TAG] === OPEN) return true;
  return OPEN_TITLES.includes((event.summary || '').trim().toLowerCase());
}

// Same rules Google uses for "busy": shown as Busy (not Free), and not an
// invitation she declined. Free-time events never count as busy.
function isBusyEvent(event) {
  if (isOpenEvent(event)) return false;
  if (event.transparency === 'transparent') return false;
  const me = event.attendees?.find((a) => a.self);
  if (me && me.responseStatus === 'declined') return false;
  return true;
}

function eventTimes(event) {
  const toDate = (t) => (t.dateTime ? new Date(t.dateTime) : zonedToUtc(t.date, '00:00'));
  return { start: toDate(event.start), end: toDate(event.end) };
}

async function listRawEvents(start, end) {
  try {
    const res = await cal().events.list({
      calendarId: calendarId(),
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 2500,
    });
    return (res.data.items || []).filter((e) => e.status !== 'cancelled' && e.start && e.end);
  } catch (err) {
    const code = err?.code || err?.response?.status;
    if (code === 404 || code === 403) {
      throw new ConfigError(
        'Cannot read the calendar set in GOOGLE_CALENDAR_ID. Has it been shared with the service account email with "Make changes to events"?'
      );
    }
    throw err;
  }
}

// Patient details for the Schedule Helper, read from the event the booking
// page created. Reading the description (not hidden fields) means any edits
// she makes to the event in Google Calendar show up here too.
const SERVICE_NAMES = {
  'initial consultation': { en: 'Initial Consultation', zh: '初次问诊' },
  'follow up': { en: 'Follow-up Visit', zh: '复诊' },
  special: { en: 'Special Appointment', zh: '特殊预约' },
};

function patientDetails(event) {
  const summary = event.summary || '';
  const colon = summary.indexOf(':');
  const serviceKey = colon > 0 ? summary.slice(0, colon).trim().toLowerCase() : '';
  const field = (label) => {
    const m = (event.description || '').match(new RegExp(`^${label}:\\s*(.+)$`, 'mi'));
    return m ? m[1].trim() : '';
  };
  return {
    name: colon > 0 ? summary.slice(colon + 1).trim() : summary,
    service: SERVICE_NAMES[serviceKey] || { en: serviceKey || '', zh: serviceKey || '' },
    phone: field('Phone'),
    email: field('Email') || event.attendees?.[0]?.email || '',
    concern: field('Concern'),
  };
}

function toPublicEvent(event) {
  const tag = event.extendedProperties?.private?.[TAG];
  const allDay = !event.start?.dateTime;
  const isPatient = tag === PATIENT || Boolean(event.attendees && event.attendees.length > 0);
  return {
    id: event.id,
    summary: event.summary || '(no title)',
    start: event.start?.dateTime || event.start?.date,
    end: event.end?.dateTime || event.end?.date,
    allDay,
    // New bookings are tagged. Older bookings (made before the tag existed)
    // are recognized by having an attendee.
    isPatientBooking: isPatient,
    patient: isPatient ? patientDetails(event) : undefined,
    isOpenOverride: isOpenEvent(event),
  };
}

// Used by /api/health to confirm the calendar is shared with the robot.
// Google reports "notFound" here (instead of throwing) when it isn't.
export async function checkCalendarAccess() {
  const id = calendarId();
  const now = new Date();
  const res = await cal().freebusy.query({
    requestBody: {
      timeMin: now.toISOString(),
      timeMax: new Date(now.getTime() + 3600000).toISOString(),
      items: [{ id }],
    },
  });
  const entry = res.data.calendars?.[id];
  if (!entry || (entry.errors && entry.errors.length)) {
    const reason = entry?.errors?.[0]?.reason || 'unknown';
    throw new ConfigError(
      `Cannot read the calendar set in GOOGLE_CALENDAR_ID (${reason}). Has it been shared with the service account email with "Make changes to events"?`
    );
  }
}

// Busy times from her real calendar. Anything she puts in Google Calendar
// herself (dentist, vacation) blocks booking, except "Work" events, which
// open time instead.
export async function getBusyIntervals(start, end) {
  return (await listRawEvents(start, end)).filter(isBusyEvent).map(eventTimes);
}

// Free-time windows for this range: added with the Staff page, or titled
// "Work" in Google Calendar. Empty means closed.
export async function getOpenWindows(start, end) {
  return (await listRawEvents(start, end))
    .filter(isOpenEvent)
    .map((e) => ({ id: e.id, summary: e.summary, ...eventTimes(e) }));
}

export async function listEvents(start, end) {
  return (await listRawEvents(start, end)).map(toPublicEvent);
}

// Returns null if the event doesn't exist on her calendar.
export async function getEvent(eventId) {
  try {
    const res = await cal().events.get({ calendarId: calendarId(), eventId });
    if (res.data.status === 'cancelled') return null;
    return toPublicEvent(res.data);
  } catch (err) {
    const code = err?.code || err?.response?.status;
    if (code === 404 || code === 410) return null;
    throw err;
  }
}

export async function createPatientBooking({ summary, description, start, end, attendeeEmail }) {
  const res = await cal().events.insert({
    calendarId: calendarId(),
    sendUpdates: attendeeEmail ? 'all' : 'none',
    requestBody: {
      summary,
      description,
      start: { dateTime: start.toISOString(), timeZone: CLINIC_TZ },
      end: { dateTime: end.toISOString(), timeZone: CLINIC_TZ },
      attendees: attendeeEmail ? [{ email: attendeeEmail }] : [],
      reminders: { useDefault: true },
      extendedProperties: { private: { [TAG]: PATIENT } },
    },
  });
  return res.data.id;
}

// A personal "busy" block (no attendees, nobody notified).
export async function createBlock({ summary, start, end }) {
  const res = await cal().events.insert({
    calendarId: calendarId(),
    requestBody: {
      summary: summary || 'Blocked',
      start: { dateTime: start.toISOString(), timeZone: CLINIC_TZ },
      end: { dateTime: end.toISOString(), timeZone: CLINIC_TZ },
      transparency: 'opaque',
    },
  });
  return res.data.id;
}

// Bookable time. "transparent" means the window itself never counts as busy;
// the tag is how getOpenWindows finds it.
export async function createOpenWindow({ summary, start, end }) {
  const res = await cal().events.insert({
    calendarId: calendarId(),
    requestBody: {
      summary: summary || 'Available',
      start: { dateTime: start.toISOString(), timeZone: CLINIC_TZ },
      end: { dateTime: end.toISOString(), timeZone: CLINIC_TZ },
      transparency: 'transparent',
      extendedProperties: { private: { [TAG]: OPEN } },
    },
  });
  return res.data.id;
}

export async function moveEvent(eventId, start, end) {
  await cal().events.patch({
    calendarId: calendarId(),
    eventId,
    sendUpdates: 'all',
    requestBody: {
      start: { dateTime: start.toISOString(), timeZone: CLINIC_TZ },
      end: { dateTime: end.toISOString(), timeZone: CLINIC_TZ },
    },
  });
}

// notify=true emails the patient (only matters if they're an attendee).
export async function deleteEvent(eventId, { notify = false } = {}) {
  await cal().events.delete({
    calendarId: calendarId(),
    eventId,
    sendUpdates: notify ? 'all' : 'none',
  });
}
