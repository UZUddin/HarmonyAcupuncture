import { handleAdmin } from '../../lib/admin.mjs';
import { withErrors } from '../../lib/http.mjs';

// Schedule Helper API. One week view loads 7 days at once, so the limit
// allows normal use while slowing down passcode guessing.
export default withErrors((req) => handleAdmin(req));

export const config = {
  path: '/api/admin/*',
  rateLimit: { windowLimit: 90, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
