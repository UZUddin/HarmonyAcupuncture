# Handoff Checklist (for Umamah)

Dr. Duan's side of this is in `FOR-DR-DUAN.md` (Part 1). Developer details are in `README.md`.

Goal: everything runs under Dr. Duan's own accounts, nothing depends on you,
and her part is as small as possible. **You do all the setup yourself first,
get it working, then transfer ownership.**

What she ends up owning:

| Thing | What it is | How it moves to her |
|---|---|---|
| Google Calendar | Her calendar, already hers | Nothing to move. She shares it with the booking robot once. |
| Google Cloud project | Holds the robot (service account) that reads her calendar | You add her as Owner, she accepts an email, you remove yourself |
| GitHub repo | The website's code | GitHub repo transfer, she accepts an email |
| Netlify site | Runs the website and the booking API | Netlify support moves it to her account (free plan has 1 member per team, so no self-serve transfer) |
| hatcm.com domain | The web address | Depends on where it's registered. Find out. |

---

## Phase 1: Get it working (you, ~30 min)

**Status (Dec 5, 2026):** steps 1 and 2 are done. The Netlify site is live,
env vars are set (marked secret), and `/api/health` says connected, using
Umamah's own calendar for testing. Next: step 3 (switch to her calendar)
and step 4 (delete Render).

### 1. Google Cloud project (this becomes HERS later, so name it well)
1. console.cloud.google.com, signed in as you → **New Project** → name it
   `harmony-acupuncture-booking`.
2. **APIs & Services → Library** → search "Google Calendar API" → **Enable**.
3. **IAM & Admin → Service Accounts → Create service account** → name
   `harmony-booking` → Done (no roles needed; access comes from calendar
   sharing, not IAM).
4. Click it → **Keys → Add key → Create new key → JSON**. A `.json` file downloads.
5. Copy the `client_email` from that file. This is the "robot email".

### 2. Test with your own calendar first
1. In your Google Calendar: Settings → your calendar → **Share with specific
   people** → add the robot email → **Make changes to events**.
2. In Netlify (your existing `harmonyacupuncture` site):
   - **Project configuration → Build & deploy → Build settings**: set
     **Base directory to empty** (repo root). `netlify.toml` handles the rest.
   - **Environment variables** (set at the *project* level, not team-shared,
     so they move with the site):

| Key | Value |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_KEY` | Paste the whole JSON file contents as-is (no minifying needed) |
| `GOOGLE_CALENDAR_ID` | Your Gmail address for now (never `primary`) |
| `ADMIN_PASSCODE` | A long passcode, e.g. 3-4 random words. Not `AzureDuan`. |

   Netlify Functions share a ~4 KB total limit for env vars. The JSON key is
   about 2.4 KB, so this fits. If a deploy ever complains, use
   `GOOGLE_CLIENT_EMAIL` + `GOOGLE_PRIVATE_KEY` instead of the JSON (the code
   supports both).
3. Deploy (Netlify deploys on every merge to `main`). The build runs
   `npm test` first, so a broken change can't go live.
4. Open `https://<site>/api/health`. You want `"calendar": "connected"`.
   If not, the `problem` field says which step is missing.
5. Smoke test (see bottom of this file).

### 3. Switch to her calendar
1. She shares her calendar with the robot email (`FOR-DR-DUAN.md`, Part 1, Step 1).
2. Change `GOOGLE_CALENDAR_ID` to her email → **Deploys → Trigger deploy**.
3. Check `/api/health` again, then do one real test booking and delete it.
4. Remove the robot from YOUR calendar's sharing.

### 4. Shut down Render
Once the Netlify version works: Render dashboard → the `harmonyacupuncture`
service → Settings → **Delete service**. Nothing uses it anymore.

---

## Phase 2: Transfer ownership

Do these in one sitting (screen share or in person is easiest), in this order.

### Her accounts (she makes these, ~5 min)
- **GitHub**: github.com → Sign up (free). Note her username.
- **Netlify**: app.netlify.com → **Sign up with GitHub** (no new password).

### Google Cloud
1. Your project → **IAM & Admin → IAM → Grant access** → her Gmail →
   role **Owner** → Save. She gets an email and clicks **Accept**.
2. After she's Owner: create a **fresh key** for the service account,
   put it in Netlify's `GOOGLE_SERVICE_ACCOUNT_KEY`, redeploy, confirm
   `/api/health`, then **delete the old key** and delete every local copy of
   both key files from your computer and Downloads.
3. Remove yourself from IAM.

### GitHub
1. Repo → **Settings → General → Danger Zone → Transfer ownership** → her
   username. She accepts the email (expires in about a day).
2. GitHub redirects the old URL, but Netlify's auto-deploy link may stop
   working after the move. That's OK: the live site keeps serving the last
   deploy. A future developer can relink it in Netlify under
   **Build & deploy → Link repository**.

### Netlify
Free-plan teams only allow one member, so the in-app "Transfer project"
won't work between your account and hers. Ask Netlify support to move it:
1. answers.netlify.com (or the support form) → request a project transfer.
   Include: project name, your team, her Netlify account email, and that
   both accounts consent. She may need to reply confirming.
2. Project-level environment variables and the custom domain move with
   the project. Check `/api/health` after the move.

### Domain (hatcm.com)
Find out where it's registered (whois lookup, or ask her who set it up).
If it's in her name already, just make sure DNS points at Netlify. If it's
in someone else's name, that's a separate transfer.

### Passcode
Give her the `ADMIN_PASSCODE` in person or by phone, not by text or email.
Ideally pick it with her so she can remember it.

---

## After transfer, you should have:
- [ ] No access to her Google Cloud project
- [ ] No service account key files on your machine
- [ ] Repo under her GitHub account
- [ ] Netlify site under her Netlify account
- [ ] Render service deleted
- [ ] Your contact info removed from the site and docs, since there's no
      ongoing support relationship

---

## Smoke test
- [ ] `/api/health` says `"calendar": "connected"`
- [ ] Staff page (footer "Staff" link): log in, **Add free time** 9:00 to
      12:00 tomorrow. It appears on Google Calendar at 9 to 12 (not shifted by hours).
- [ ] A Google Calendar event titled **Work** also opens booking for its hours.
- [ ] Booking page: tomorrow shows slots from 9:00. A 75-minute Initial
      Consultation shows no slots after 10:30 (it has to finish by noon).
- [ ] Book a test appointment without an email. The "You're booked!" screen
      appears, and both Add to calendar buttons work.
- [ ] On the Staff page it shows inside the free-time bracket. Tapping it
      shows phone and details; Reschedule keeps its length.
- [ ] Add a busy event in Google Calendar inside the window. Those times
      disappear from the booking page.
- [ ] Try booking the same slot in two tabs. The second gets "no longer available".
- [ ] Cancel the test booking from the Staff page.

## Content still to add
- [ ] Her photo for the About section (see the comment above `.about-photo` in `frontend/index.html`)
- [ ] Clinic / treatment room photos, if she has them
- [ ] About / bio and TCM philosophy copy (have her talk it through, you draft)
