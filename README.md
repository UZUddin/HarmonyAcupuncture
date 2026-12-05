# Harmony Acupuncture & TCM (hatcm.com)

Bilingual (English / 中文) website for Dr. Duan's acupuncture clinic in Duluth, GA,
with online booking that reads and writes her Google Calendar.

| Doc | For |
|---|---|
| `README.md` (this file) | Developers: how it works, setup, security |
| `FOR-DR-DUAN.md` | Dr. Duan: one-time setup, day-to-day use, what to verify, and her online listings |

## Stack
- **One Netlify site** serves both the static website and the booking API.
- **Website:** static HTML/CSS/JS in `frontend/` (bilingual EN/中文).
- **API:** Netlify Functions in `netlify/functions/`, logic in `lib/`.
  Same domain as the website, so there's no CORS and no separate backend URL.
- **Data store:** none. Her Google Calendar is the database.
- **Calendar auth:** Google Cloud Service Account (server-to-server). No OAuth
  consent screen, no token expiry, nothing for her to re-approve.

## Files
```
├── netlify.toml                 build config, security headers
├── package.json                 deps: @googleapis/calendar, zod
├── frontend/
│   ├── index.html               public site + 3-step booking form + confirmation
│   └── harmony-calendar-helper.html   "Staff" page (footer link): schedule + patient details
├── netlify/functions/           one file per endpoint, each with its own rate limit
│   ├── slots.mjs                GET  /api/bookings/slots   60 req/min per IP
│   ├── book.mjs                 POST /api/bookings         5 req/3 min per IP
│   ├── admin.mjs                     /api/admin/*          90 req/min per IP
│   └── health.mjs               GET  /api/health           20 req/min per IP
├── lib/
│   ├── calendar.mjs             all Google Calendar calls; what counts as free/busy
│   ├── bookings.mjs             slot math + public booking
│   ├── admin.mjs                Staff page routes
│   ├── windows.mjs              interval math (busy time splits free time)
│   ├── time.mjs                 clinic-timezone conversions
│   └── http.mjs                 JSON responses, origin check, error handling
└── test/api.test.mjs            runs on every deploy (fake calendar, no credentials)
```

## How booking works
- She has **no fixed weekly hours**. Availability comes only from free-time
  events: ones added in the Staff page (tagged
  `harmonyType=open_override`, marked Free/transparent), or any timed event
  titled exactly "Work" / "工作" (`OPEN_TITLES` in `lib/calendar.mjs`), so
  she can open time from Google Calendar alone. Free-time events never count
  as busy.
- Busy = every other timed or all-day event shown as Busy that she hasn't
  declined (same rules as Google free/busy), computed from `events.list`.
- A slot is offered when it's on the half hour, the **whole appointment**
  fits inside an open window, it doesn't overlap anything busy on her
  calendar, and it isn't in the past.
- `POST /api/bookings` recomputes the offered slots server-side and refuses
  anything not on that list. So you can't book outside her hours by calling
  the API directly, and two people grabbing the same slot get a clear 409.
- Patient bookings are tagged `harmonyType=patient_booking`, so the Staff
  page protects them even when the patient gave no email. (Older bookings
  are recognized by having an attendee.) Patient details (phone, email,
  concern) are read from the event description, so edits she makes in
  Google Calendar show up on the Staff page.
- Staff page: adding busy time cuts it out of overlapping free time (before
  and after pieces); adding free time skips anything already busy.
  Overlapping free time is allowed. Tapping a free-time label edits its
  hours (`PATCH /api/admin/open-time/:id`, free-time events only).

## Timezone
Netlify Functions run in UTC. All dates and times are converted to/from the
clinic timezone (`America/New_York`, override with `CLINIC_TIMEZONE`) in
`lib/time.mjs`, including daylight saving. The pages also display times in
the clinic timezone regardless of the visitor's device.

## Environment variables (Netlify, project level)
| Key | Notes |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_KEY` | Full JSON key file, pasted as-is |
| `GOOGLE_CALENDAR_ID` | Her calendar's email address. Never `primary`. |
| `ADMIN_PASSCODE` | Staff page passcode. Use 3-4 random words. |
| `GOOGLE_CLIENT_EMAIL` + `GOOGLE_PRIVATE_KEY` | Optional alternative to the JSON key if env size is an issue |
| `CLINIC_TIMEZONE` | Optional, defaults to `America/New_York` |
| `ALLOWED_ORIGINS` | Optional extra origins allowed to call the API (comma-separated) |

If anything is missing, the API doesn't crash. Patients see "please call
(770) 310-8070" and `/api/health` names the missing piece.

## Local development
```
npm install
npm test            # unit tests against a fake calendar
npx netlify dev     # site + functions at http://localhost:8888 (uses a local .env)
```
Copy `.env.example` to `.env` for `netlify dev`. Never commit `.env`.

## Security
- **No database.** Nothing to back up or breach beyond her calendar.
- **Credentials stay server-side** in Netlify env vars, never in the browser or repo.
- **Validation (zod)** on every input. `<` and `>` are refused in names,
  notes, and labels, since those become calendar text shown in the Schedule
  Helper.
- **Output escaping** in the Staff page (`escapeHtml`) as a second,
  independent layer.
- **Rate limits** enforced by Netlify per IP before the function runs (see table above).
- **Origin check:** browser requests from other websites are refused (403).
- **Admin passcode** compared in constant time (`crypto.timingSafeEqual`).
  It's a single shared passcode, a deliberate tradeoff since the page only
  manages scheduling, not health records. Stored in her browser's
  localStorage after first entry.
- **Security headers** in `netlify.toml`; Staff page is `noindex`.
- **Generic errors** to visitors; details only in Netlify function logs.

If the passcode leaks: change `ADMIN_PASSCODE` in Netlify and redeploy.
Saved passcodes stop working and she re-enters the new one.
If the key leaks: Google Cloud → the service account → Keys → delete it,
create a new one, update Netlify.
