import { ConfigError } from './calendar.mjs';

export const OFFICE_PHONE = '(770) 310-8070';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(status, body) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

const MAX_BODY_BYTES = 100 * 1024;

export async function readJson(req) {
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, 'Request is too large.');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid request.');
  }
}

// The site and the API are now on the same domain, so browsers only need
// same-origin access. Requests from other websites are refused. Requests
// with no Origin header (curl, server-to-server) carry no browser cookies or
// credentials, so they're allowed through to the normal validation.
export function assertSameOrigin(req) {
  const origin = req.headers.get('origin');
  if (!origin) return;
  const own = new URL(req.url).origin;
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (origin !== own && !extra.includes(origin)) {
    throw new HttpError(403, 'Not allowed.');
  }
}

// Wraps a handler so visitors never see stack traces. Full details go to the
// Netlify function logs only.
export function withErrors(fn) {
  return async (req, context) => {
    try {
      return await fn(req, context);
    } catch (err) {
      if (err instanceof HttpError) return json(err.status, { error: err.message });
      if (err instanceof ConfigError) {
        console.error('[config]', err.message);
        return json(503, {
          error: `Online booking is temporarily unavailable. Please call ${OFFICE_PHONE}.`,
        });
      }
      console.error(err);
      return json(500, { error: 'Something went wrong. Please try again.' });
    }
  };
}
