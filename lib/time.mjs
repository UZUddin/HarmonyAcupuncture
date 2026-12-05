// All dates and times in this app are in the CLINIC's timezone, not the
// server's. Netlify Functions run in UTC, so "9:00 on 2026-12-07" has to be
// converted to the right UTC instant explicitly. Without this, open time
// she adds for 9am would land at 4am Georgia time.

export const CLINIC_TZ = process.env.CLINIC_TIMEZONE || 'America/New_York';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidDateStr(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTimeStr(s) {
  return typeof s === 'string' && TIME_RE.test(s);
}

// How far ahead of UTC the timezone is at this instant, in ms (negative for
// the US). Handles daylight saving automatically via Intl.
function tzOffsetMs(date, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUTC - Math.floor(date.getTime() / 1000) * 1000;
}

// "2026-12-07" + "09:00" in the clinic timezone -> the matching UTC Date.
export function zonedToUtc(dateStr, timeStr = '00:00', tz = CLINIC_TZ) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  const off1 = tzOffsetMs(new Date(naive), tz);
  let t = naive - off1;
  const off2 = tzOffsetMs(new Date(t), tz);
  if (off2 !== off1) t = naive - off2; // crossed a DST change
  return new Date(t);
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// Midnight-to-midnight for one calendar day in the clinic timezone.
export function dayBounds(dateStr) {
  return { start: zonedToUtc(dateStr, '00:00'), end: zonedToUtc(addDays(dateStr, 1), '00:00') };
}

// Which clinic calendar day an instant falls on, as YYYY-MM-DD.
export function clinicDateOf(date, tz = CLINIC_TZ) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}
