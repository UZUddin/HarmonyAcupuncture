import { calendar as googleCalendar, auth as googleAuth } from '@googleapis/calendar';
import { CLINIC_TZ } from './time.mjs';

// ============================================================
// Her Google Calendar IS the database. Nothing else to back up or log into.
//
// AUTH: a Google Cloud Service Account (server-to-server), not user OAuth,
// so there's no consent screen, no 7-day token expiry, and nothing for her
// to re-approve. See HANDOFF.md for setup.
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

function toPublicEvent(event) {
  const tag = event.extendedProperties?.private?.[TAG];
  const allDay = !event.start?.dateTime;
  return {
    id: event.id,
    summary: event.summary || '(no title)',
    start: event.start?.dateTime || event.start?.date,
    end: event.end?.dateTime || event.end?.date,
    allDay,
    // New bookings are tagged. Older bookings (made before the tag existed)
    // are recognized by having an attendee.
    isPatientBooking: tag === PATIENT || Boolean(event.attendees && event.attendees.length > 0),
    isOpenOverride: tag === OPEN,
  };
}

// Busy times from her real calendar. Anything she puts in Google Calendar
// herself (dentist, vacation) automatically blocks booking.
export async function getBusyIntervals(start, end) {
  const id = calendarId();
  const res = await cal().freebusy.query({
    requestBody: {
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      timeZone: CLINIC_TZ,
      items: [{ id }],
    },
  });
  const entry = res.data.calendars?.[id];
  if (!entry || (entry.errors && entry.errors.length)) {
    // Google reports "notFound" here (instead of throwing) when the calendar
    // hasn't been shared with the service account.
    const reason = entry?.errors?.[0]?.reason || 'unknown';
    throw new ConfigError(
      `Cannot read the calendar set in GOOGLE_CALENDAR_ID (${reason}). Has it been shared with the service account email with "Make changes to events"?`
    );
  }
  return (entry.busy || []).map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
}

// All open windows she added for this range. Empty means closed.
export async function getOpenWindows(start, end) {
  const res = await cal().events.list({
    calendarId: calendarId(),
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    privateExtendedProperty: `${TAG}=${OPEN}`,
  });
  return (res.data.items || [])
    .filter((e) => e.start?.dateTime && e.end?.dateTime)
    .map((e) => ({ id: e.id, summary: e.summary, start: new Date(e.start.dateTime), end: new Date(e.end.dateTime) }));
}

export async function listEvents(start, end) {
  const res = await cal().events.list({
    calendarId: calendarId(),
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
  });
  return (res.data.items || []).filter((e) => e.status !== 'cancelled').map(toPublicEvent);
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
