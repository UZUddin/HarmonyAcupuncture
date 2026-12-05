import { handleBook } from '../../lib/bookings.mjs';
import { withErrors } from '../../lib/http.mjs';

// The public, unauthenticated booking endpoint: the most likely spam target,
// so it gets the tightest limit (5 bookings per 3 minutes per IP).
export default withErrors((req) => handleBook(req));

export const config = {
  path: '/api/bookings',
  method: 'POST',
  rateLimit: { windowLimit: 5, windowSize: 180, aggregateBy: ['ip', 'domain'] },
};
