import crypto from 'node:crypto';
import { z } from 'zod';
import {
  listEvents,
  getOpenWindows,
  getBusyIntervals,
  getEvent,
  createBlock,
  createOpenWindow,
  moveEvent,
  deleteEvent,
} from './calendar.mjs';
import { json, readJson, assertSameOrigin, HttpError } from './http.mjs';
import { isValidDateStr, isValidTimeStr, dayBounds, zonedToUtc } from './time.mjs';
import { subtractIntervals, overlaps } from './windows.mjs';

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

// end_time is optional: leave it out to keep the appointment's length.
const rescheduleSchema = z.object({
  new_date: dateStr,
  start_time: timeStr,
  end_time: timeStr.optional(),
});

const editWindowSchema = z.object({
  date: dateStr,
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
//   PATCH  /open-time/:eventId   { date, start_time, end_time }  (change free-time hours)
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

    // Adding free time skips anything already busy: free 9-5 over a 12-1
    // lunch becomes 9-12 and 1-5. Overlapping free time is fine and left as is.
    case 'POST /open-time': {
      const body = parseOrThrow(windowSchema, await readJson(req));
      const added = toRange(body.date, body.start_time, body.end_time);
      const day = dayBounds(body.date);
      const busy = await getBusyIntervals(day.start, day.end);

      const pieces = subtractIntervals([added], busy);
      if (pieces.length === 0) {
        throw new HttpError(409, 'That time is already busy, so there was nothing to open.');
      }
      const ids = [];
      for (const p of pieces) ids.push(await createOpenWindow({ summary: body.label, start: p.start, end: p.end }));
      return json(201, { eventIds: ids, windows: pieces });
    }

    // Adding busy time cuts it out of any free time it overlaps, leaving the
    // part before and the part after (free 9-5 + busy 12-1 -> 9-12 and 1-5).
    case 'POST /block': {
      const body = parseOrThrow(windowSchema, await readJson(req));
      const block = toRange(body.date, body.start_time, body.end_time);
      const day = dayBounds(body.date);
      const windows = await getOpenWindows(day.start, day.end);
      const id = await createBlock({ summary: body.label, start: block.start, end: block.end });

      let split = 0;
      for (const w of windows.filter((w) => overlaps(w, block))) {
        const pieces = subtractIntervals([w], [block]);
        await deleteEvent(w.id);
        for (const p of pieces) await createOpenWindow({ summary: w.summary, start: p.start, end: p.end });
        split++;
      }
      return json(201, { eventId: id, splitWindows: split });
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

    // Change the hours of a free-time block ("Work 9:00am" on the Staff page).
    // Works for Staff page free time and Google "Work" events alike. Only
    // free-time blocks can be edited here; appointments use Reschedule.
    case 'PATCH /open-time/:id': {
      const body = parseOrThrow(editWindowSchema, await readJson(req));
      const event = await loadEventOr404(eventId, 'That free time was not found.');
      if (!event.isOpenOverride) {
        throw new HttpError(403, 'Only free time can be edited here.');
      }
      const { start, end } = toRange(body.date, body.start_time, body.end_time);
      await moveEvent(eventId, start, end);
      return json(200, { ok: true });
    }

    case 'PATCH /appointment/:id': {
      const body = parseOrThrow(rescheduleSchema, await readJson(req));
      const event = await loadEventOr404(eventId, 'That appointment was not found.');
      if (!event.isPatientBooking) {
        throw new HttpError(403, 'This is not a patient appointment. Use the delete (✕) button instead.');
      }
      let start, end;
      if (body.end_time) {
        ({ start, end } = toRange(body.new_date, body.start_time, body.end_time));
      } else {
        start = zonedToUtc(body.new_date, body.start_time);
        end = new Date(start.getTime() + (new Date(event.end) - new Date(event.start)));
      }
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
