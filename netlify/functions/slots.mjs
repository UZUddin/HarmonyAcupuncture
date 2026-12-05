import { handleSlots } from '../../lib/bookings.mjs';
import { withErrors } from '../../lib/http.mjs';

// Patients click through several dates while browsing, so this limit is
// generous. Netlify enforces it per visitor IP before the function runs.
export default withErrors((req) => handleSlots(req));

export const config = {
  path: '/api/bookings/slots',
  method: 'GET',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
