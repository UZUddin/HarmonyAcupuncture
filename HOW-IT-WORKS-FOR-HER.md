# How Your Booking Website Works

## The short version
Patients can only book times you've opened. Each week, you add your free
times, and patients choose from those. Every booking goes straight onto your
Google Calendar.

## Opening times for patients (do this each week)
1. Go to **hatcm.com**, scroll to the very bottom, and click **Staff**.
2. Enter your passcode. Your browser remembers it after the first time.
3. You'll see this week, Monday to Sunday. On any day, tap
   **+ Add free time**, choose a start and end time, and tap **Save**.
4. Use **Next →** to open times for future weeks.

**Or use Google Calendar directly:** make an event called **Work** for the
hours you're available (for example, Work 9:00 to 3:00). The website treats
it as free time. The title has to be exactly "Work" (or 工作); something like
"Work dinner" is treated as a normal busy event.

You can add more than one free window on the same day (for example, 9 to 12
and 2 to 5).

A day with no free time shows as closed on the website.

## Blocking time inside a free window
If something comes up during a window you've already opened, either tap
**+ Add busy time** on the Staff page, or add it to your Google Calendar like
any normal event (for example "Lunch" or "Dentist"). The website hides those
times automatically.

## Patient appointments
- Appointments show in the Staff page marked **Patient**.
- Tap **Reschedule** or **Cancel** to change one. If the patient gave an
  email for reminders, Google emails them automatically.
- Appointments also appear on your Google Calendar with the patient's name,
  phone, and reason for visit.

## Appointment lengths
- Initial Consultation: 75 minutes
- Follow-up: 45 minutes
- Special: 60 minutes

The website only offers a time if the whole appointment fits inside your
free window. For example, if you open 9 to 12, the last 75-minute initial
consultation offered is 10:30.

## If something looks wrong
- Visit **hatcm.com/api/health**. If it says `"connected"`, the booking
  system is working.
- If it says "not connected", check that your calendar is still shared with
  the booking address (Google Calendar → Settings → your calendar →
  Share with specific people).
- Patients can always call **(770) 310-8070**. If the system ever has a
  problem, the website tells them to call.

## If you ever want to turn online booking off
Go to Google Calendar → Settings → your calendar → Share with specific
people, and remove the booking address. The website immediately stops
taking bookings.
