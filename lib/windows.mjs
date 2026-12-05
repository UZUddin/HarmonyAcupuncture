// Pure interval math for her free-time windows. No Google calls here, so
// it's easy to test. An interval is { start: Date, end: Date }.

// Leftover free time shorter than this isn't worth keeping: no appointment
// can be booked in it, and tiny fragments clutter her calendar.
export const MIN_WINDOW_MS = 30 * 60 * 1000;

// Combine overlapping or touching intervals: 9-12 + 11-2 -> 9-2,
// and 9-12 + 12-3 -> 9-3.
export function mergeIntervals(list) {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.start <= last.end) {
      if (iv.end > last.end) last.end = new Date(iv.end);
    } else {
      out.push({ start: new Date(iv.start), end: new Date(iv.end) });
    }
  }
  return out;
}

// Remove busy time from free time: free 9-5 minus busy 12-1 -> 9-12 and 1-5.
// Drops leftover pieces shorter than MIN_WINDOW_MS.
export function subtractIntervals(free, busy) {
  let pieces = mergeIntervals(free);
  for (const b of mergeIntervals(busy)) {
    const next = [];
    for (const p of pieces) {
      if (b.end <= p.start || b.start >= p.end) {
        next.push(p);
        continue;
      }
      if (b.start > p.start) next.push({ start: p.start, end: new Date(b.start) });
      if (b.end < p.end) next.push({ start: new Date(b.end), end: p.end });
    }
    pieces = next;
  }
  return pieces.filter((p) => p.end - p.start >= MIN_WINDOW_MS);
}

export function overlapsOrTouches(a, b) {
  return a.start <= b.end && b.start <= a.end;
}

export function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}
