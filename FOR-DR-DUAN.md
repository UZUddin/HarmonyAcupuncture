# Your Booking Website: A Simple Guide

Dr. Duan, this guide has two parts:
- **Part 1** is a one-time setup (about 10 minutes) that puts the website in your name.
- **Part 2** is how to use it day to day.

Patients can only book times you've opened. Every booking goes straight onto
your Google Calendar.

---

# Part 1: One-time setup

You'll need a computer (not a phone) for Step 1.

## Step 1: Let the website use your calendar (2 minutes)

This works like sharing your calendar with an assistant.

1. Go to **calendar.google.com**
2. Click the **⚙️ gear** at the top right, then **Settings**
3. On the left, under **Settings for my calendars**, click your name
4. Find **Share with specific people or groups** and click **Add people and groups**
5. Paste this address (Umamah will send it to you):

   `______________________________________`

6. Change the permission to **Make changes to events**
7. Click **Send**

You will not see any sign-in screen or "Allow" button. That's normal.

## Step 2: Make two free accounts (5 minutes)

**GitHub** (this stores your website's code)
1. Go to **github.com** and click **Sign up**
2. Use your email and make a password
3. Send Umamah your **username**

**Netlify** (this runs your website)
1. Go to **app.netlify.com**
2. Click **Sign up with GitHub**
3. Click **Authorize**. You don't need a new password.

## Step 3: Accept the emails (3 minutes)

Over the next day or two you'll get these emails. Open each one and click the button:

| Email from | Button to click |
|---|---|
| Google Cloud | **Accept** |
| GitHub | **Accept transfer** (do this the same day, it expires) |
| Netlify | Reply **"Yes, I agree"** if they ask |

That's it. Everything is now in your name. Umamah will remove her own access
and give you your **Staff page passcode** in person or by phone.

**Keep your GitHub and Netlify logins safe.** You won't need them day to
day, but a future web developer would need them to make changes.

---

# Part 2: Using it day to day

## Opening times for patients

**Option A: Google Calendar (easiest)**
Make an event called **Work** for the hours you're available, for example
"Work, 9:00 to 3:00". The website treats it as bookable time.
- The title must be exactly **Work** (or **工作**). "Work dinner" is treated
  as a normal busy event.
- You can drag it, copy it to other days, or set it to repeat weekly.

**Option B: the Staff page**
1. Go to **hatcm.com**, scroll to the very bottom, and click **Staff**.
2. Enter your passcode. Your browser remembers it after the first time.
3. On any day, tap **+ Add free time**, choose a start and end time, and tap **Save**.
4. Use **Next →** to open times for future weeks.

A day with no free time shows as closed on the website.

## Blocking time
If something comes up during your open hours, add it to Google Calendar like
any normal event ("Lunch", "Dentist"), or tap **+ Add busy time** on the
Staff page. Patients can't book those times.

## Patient appointments
- On the Staff page, your open hours show as a bracket (for example
  *Work 9:00am ... 3:00pm*) with appointments inside.
- **Tap an appointment** to see the patient's name, phone, email, and reason
  for visit. Tap **Call patient** to call them.
- **Reschedule:** pick a new date and start time. The appointment keeps its length.
- **Cancel:** if the patient gave an email, Google emails them automatically.

## Appointment lengths
- Initial Consultation: 75 minutes
- Follow-up: 45 minutes
- Special: 60 minutes

A time is only offered if the whole appointment fits inside your open hours.
For example, if you're open 9 to 12, the last initial consultation offered is 10:30.

## If something looks wrong
- Visit **hatcm.com/api/health**. If it says `"connected"`, booking is working.
- If it says "not connected", check that your calendar is still shared with
  the booking address (Google Calendar → Settings → your calendar →
  Share with specific people).
- Patients can always call **(770) 310-8070**. If the system has a problem,
  the website tells them to call.

## Turning online booking off
Google Calendar → Settings → your calendar → Share with specific people,
and remove the booking address. The website stops taking bookings right away.
