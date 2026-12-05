import { getBusyIntervals, ConfigError } from '../../lib/calendar.mjs';
import { json } from '../../lib/http.mjs';

// Visit /api/health to check the setup. It says whether the Google
// connection works and, if not, which step is missing. It never shows
// secret values.
export default async () => {
  try {
    const now = new Date();
    await getBusyIntervals(now, new Date(now.getTime() + 60 * 60 * 1000));
    return json(200, { ok: true, calendar: 'connected', passcodeSet: Boolean(process.env.ADMIN_PASSCODE) });
  } catch (err) {
    console.error('[health]', err);
    const known = err instanceof ConfigError;
    return json(503, {
      ok: false,
      calendar: 'not connected',
      problem: known ? err.message : 'Google rejected the request. Check the service account key and that the Google Calendar API is enabled.',
      passcodeSet: Boolean(process.env.ADMIN_PASSCODE),
    });
  }
};

export const config = {
  path: '/api/health',
  method: 'GET',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
