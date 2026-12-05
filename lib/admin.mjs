import crypto from 'node:crypto';
import { z } from 'zod';
import {
  listEvents,
  getOpenWindows,
  getEvent,
  createBlock,
  createOpenWindow,
  moveEvent,
  deleteEvent,
} from './calendar.mjs';
import { json, readJson, assertSameOrigin, HttpError } from './http.mjs';
import { isValidDateStr, isValidTimeStr, dayBounds, zonedToUtc } from './time.mjs';

// A single shared passcode, not a full login system. It keeps the Schedule
// Helper from being usable by anyone who finds the URL. Netlify rate limits
// this function, so a long passcode (a few random words) is effectively
// unguessable.
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function requirePasscode(req) {
  const provided = req.headers.get('x-admin-passcode');
  const expected = process.env.ADMIN_PASSCODE;
  if (!provided || !expected || !safeEqual(provided, expected)) {
    throw new HttpError(401, 'Incorrect passcode.');
  }
}

const dateStr = z.string().refine(isValidDateStr, { message: 'A valid date is required.' });
const timeStr = z.string().refine(isValidTimeStr, { message: 'A valid time is required.' });

const windowSchema = z.object({
  date: dateStr,
  start_time: timeStr,
  end_time: timeStr,
  label: z
    .string()
    .max(100)
    .refine((v) => !/[<>]/.test(v), { message: 'Please remove any < or > characters.' })
    .optional(),
});

const rescheduleSchema = z.object({
  new_date: dateStr,
  start_time: timeStr,
  end_time: timeStr,
});

const EVENT_ID_RE = /^[A-Za-z0-9_\-]{1,1024}$/;

function parseOrThrow(schema, body) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.errors[0].message);
  return parsed.data;
}

function toRange(date, startTime, endTime) {
  const start = zonedToUtc(date, startTime);
  const end = zonedToUtc(date, endTime);
  if (end <= start) throw new HttpError(400, 'End time must be after start time.');
  return { start, end };
}

async function loadEventOr404(eventId, notFoundMessage) {
  if (!EVENT_ID_RE.test(eventId)) throw new HttpError(400, 'Invalid event.');
  const event = await getEvent(eventId);
  if (!event) throw new HttpError(404, notFoundMessage);
  return event;
}

// Routes under /api/admin. Paths:
//   GET    /verify
//   GET    /day?date=YYYY-MM-DD
//   POST   /open-time            { date, start_time, end_time, label? }
//   POST   /block                { date, start_time, end_time, label? }
//   DELETE /block/:eventId
//   PATCH  /appointment/:eventId { new_date, start_time, end_time }
//   DELETE /appointment/:eventId
export async function handleAdmin(req) {
  if (req.method !== 'GET') assertSameOrigin(req);
  requirePasscode(req);

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/admin/, '').replace(/\/+$/, '') || '/';
  const [, section, eventId] = path.split('/');
  const route = `${req.method} /${section || ''}${eventId !== undefined ? '/:id' : ''}`;

  switch (route) {
    case 'GET /verify':
      return json(200, { ok: true });

    case 'GET /day': {
      const date = url.searchParams.get('date');
      if (!isValidDateStr(date)) throw new HttpError(400, 'A valid date (YYYY-MM-DD) is required.');
      const { start, end } = dayBounds(date);
      const [events, openWindows] = await Promise.all([listEvents(start, end), getOpenWindows(start, end)]);
      return json(200, { openWindows, events });
    }

    case 'POST /open-time': {
      const body = parseOrThrow(windowSchema, await readJson(req));
      const { start, end } = toRange(body.date, body.start_time, body.end_time);
      const id = await createOpenWindow({ summary: body.label, start, end });
      return json(201, { eventId: id });
    }

    case 'POST /block': {
      const body = parseOrThrow(windowSchema, await readJson(req));
      const { start, end } = toRange(body.date, body.start_time, body.end_time);
      const id = await createBlock({ summary: body.label, start, end });
      return json(201, { eventId: id });
    }

    // Her own blocks and open windows only. Patient appointments are refused
    // here; they go through Cancel so the patient is notified.
    case 'DELETE /block/:id': {
      const event = await loadEventOr404(eventId, 'That event was not found.');
      if (event.isPatientBooking) {
        throw new HttpError(403, 'This is a patient appointment. Use "Cancel" instead.');
      }
      await deleteEvent(eventId);
      return json(204, null);
    }

    case 'PATCH /appointment/:id': {
      const body = parseOrThrow(rescheduleSchema, await readJson(req));
      const event = await loadEventOr404(eventId, 'That appointment was not found.');
      if (!event.isPatientBooking) {
        throw new HttpError(403, 'This is not a patient appointment. Use the delete (✕) button instead.');
      }
      const { start, end } = toRange(body.new_date, body.start_time, body.end_time);
      await moveEvent(eventId, start, end);
      return json(200, { ok: true });
    }

    case 'DELETE /appointment/:id': {
      const event = await loadEventOr404(eventId, 'That appointment was not found.');
      if (!event.isPatientBooking) {
        throw new HttpError(403, 'This is not a patient appointment. Use the delete (✕) button instead.');
      }
      await deleteEvent(eventId, { notify: true });
      return json(204, null);
    }

    default:
      throw new HttpError(404, 'Not found.');
  }
}
