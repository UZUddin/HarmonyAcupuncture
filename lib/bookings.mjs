import { z } from 'zod';
import { getBusyIntervals, getOpenWindows, createPatientBooking } from './calendar.mjs';
import { json, readJson, assertSameOrigin, HttpError } from './http.mjs';
import { isValidDateStr, dayBounds, clinicDateOf, addDays } from './time.mjs';

export const SERVICE_DURATIONS_MIN = { initial_consultation: 75, follow_up: 45, special: 60 };
const SLOT_INCREMENT_MIN = 30;
const MAX_DAYS_AHEAD = 90;

// Angle brackets are refused in free text. These fields become calendar
// event text that the Schedule Helper renders, so this blocks HTML/script
// injection at the source (the helper page also escapes on render).
const noHtml = (schema) =>
  schema.refine((v) => !/[<>]/.test(v), { message: 'Please remove any < or > characters.' });

const bookingSchema = z
  .object({
    full_name: noHtml(z.string().trim().min(1).max(120)),
    email: z.string().trim().email().max(200).optional().or(z.literal('')),
    phone: z
      .string()
      .trim()
      .min(7)
      .max(20)
      .regex(/^[\d\s+()\-]+$/, { message: 'Please enter a valid phone number (digits and + ( ) - only).' }),
    service_type: z.enum(['initial_consultation', 'follow_up', 'special']),
    starts_at: z.string().datetime(),
    chief_complaint: noHtml(z.string().max(1000)).optional(),
    calendar_opt_in: z.boolean().default(false),
    consent_given: z.literal(true, {
      errorMap: () => ({ message: 'Please check the consent box to continue.' }),
    }),
  })
  .refine((d) => !d.calendar_opt_in || (d.email && d.email.length > 0), {
    message: 'An email address is required to send calendar reminders.',
    path: ['email'],
  });

function overlapsAny(start, end, intervals) {
  return intervals.some((b) => start < b.end && end > b.start);
}

// Every bookable start time for one day: on the half hour, inside one of
// her open windows for the FULL appointment length, not overlapping anything
// busy, and not in the past.
export function computeSlots(openWindows, busy, durationMin, now = new Date()) {
  const slots = [];
  for (const w of openWindows) {
    let cursor = new Date(w.start);
    while (cursor < w.end) {
      const end = new Date(cursor.getTime() + durationMin * 60000);
      if (end <= w.end && cursor > now && !overlapsAny(cursor, end, busy)) {
        slots.push(cursor.toISOString());
      }
      cursor = new Date(cursor.getTime() + SLOT_INCREMENT_MIN * 60000);
    }
  }
  return [...new Set(slots)].sort();
}

function checkDateInRange(dateStr, now) {
  const today = clinicDateOf(now);
  if (dateStr < today || dateStr > addDays(today, MAX_DAYS_AHEAD)) {
    throw new HttpError(400, 'That date is not available for online booking.');
  }
}

// GET /api/bookings/slots?date=YYYY-MM-DD&service=follow_up
export async function handleSlots(req, now = new Date()) {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
  const url = new URL(req.url);
  const date = url.searchParams.get('date');
  const service = url.searchParams.get('service');

  if (!isValidDateStr(date)) throw new HttpError(400, 'A valid date (YYYY-MM-DD) is required.');
  checkDateInRange(date, now);
  const durationMin = service ? SERVICE_DURATIONS_MIN[service] : SLOT_INCREMENT_MIN;
  if (!durationMin) throw new HttpError(400, 'Unknown appointment type.');

  const { start, end } = dayBounds(date);
  const openWindows = await getOpenWindows(start, end);
  if (openWindows.length === 0) return json(200, { openSlots: [] });

  const busy = await getBusyIntervals(start, end);
  return json(200, { openSlots: computeSlots(openWindows, busy, durationMin, now) });
}

// POST /api/bookings
export async function handleBook(req, now = new Date()) {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
  assertSameOrigin(req);

  const parsed = bookingSchema.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, parsed.error.errors[0].message);
  const input = parsed.data;

  const durationMin = SERVICE_DURATIONS_MIN[input.service_type];
  const startsAt = new Date(input.starts_at);
  const endsAt = new Date(startsAt.getTime() + durationMin * 60000);
  const date = clinicDateOf(startsAt);
  checkDateInRange(date, now);

  // The time must be one we would actually have offered. This re-checks
  // everything server-side (her open windows and her busy times), so nobody
  // can book outside her hours by calling the API directly, and two people
  // grabbing the same slot at once get a clear message.
  const { start, end } = dayBounds(date);
  const [openWindows, busy] = await Promise.all([getOpenWindows(start, end), getBusyIntervals(start, end)]);
  const offered = computeSlots(openWindows, busy, durationMin, now);
  if (!offered.includes(startsAt.toISOString())) {
    throw new HttpError(409, 'That time is no longer available. Please pick another time.');
  }

  const serviceLabel = input.service_type.replace('_', ' ');
  const eventId = await createPatientBooking({
    summary: `${serviceLabel}: ${input.full_name}`,
    description: [
      `Phone: ${input.phone}`,
      input.email ? `Email: ${input.email}` : null,
      input.chief_complaint ? `Concern: ${input.chief_complaint}` : null,
      'Booked online at hatcm.com',
    ]
      .filter(Boolean)
      .join('\n'),
    start: startsAt,
    end: endsAt,
    attendeeEmail: input.calendar_opt_in && input.email ? input.email : undefined,
  });

  return json(201, { confirmed: true, eventId });
}
