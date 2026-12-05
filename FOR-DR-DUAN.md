# Your Booking Website: A Simple Guide

Dr. Duan, this guide has three parts:
- **Part 1** is a one-time setup (about 30 minutes) that puts the website and its booking connection in your own accounts.
- **Part 2** is how to use it day to day.
- **Part 3** is what's on your website, what to double-check, and how to update your Google and Yelp listings.

Patients can only book times you've opened. Every booking goes straight onto
your Google Calendar.

---

# Part 1: One-time setup

This takes about 30 minutes on a computer (not a phone). Everything is created
in **your own** accounts, so the website depends on no one else. It's easiest
to do over a screen share with Umamah the first time.

## Step 1: Make two free accounts (5 minutes)

**GitHub** (this stores your website's code)
1. Go to **github.com** and click **Sign up**
2. Use your email and make a password
3. Send Umamah your **username**

**Netlify** (this runs your website)
1. Go to **app.netlify.com**
2. Click **Sign up with GitHub**, then **Authorize**. No new password needed.
3. Send Umamah the email address you used

Umamah will then move the website into these accounts. You'll get an email from
**GitHub**: click **Accept transfer** the same day (it expires). If **Netlify**
emails you, reply **"Yes, I agree."**

## Step 2: Create the booking connection in Google Cloud (15 minutes)

This makes a "booking robot" that belongs to you. The website uses it to read
and add appointments on your calendar.

1. Go to **console.cloud.google.com** and sign in with the Google account that
   has your calendar. Accept the terms if asked. **No credit card is needed.**
2. **Make a project:** click the project menu at the top left, then
   **New Project**. Name it `harmony-booking` and click **Create**. Make sure
   it's selected at the top once it's ready.
3. **Turn on Google Calendar:** in the search bar at the top, type
   **Google Calendar API**, open it, and click **Enable**.
4. **Make the robot:** search for **Service Accounts**, open it, and click
   **+ Create service account**. Name it `booking`, click **Create and
   continue**, then **Done** (skip the other steps).
5. **Copy the robot's address:** you'll see it in the list, ending in
   `.iam.gserviceaccount.com`. Copy it. You'll need it in Step 3.
6. **Download the robot's key:** click the robot, open the **Keys** tab, click
   **Add key → Create new key**, choose **JSON**, and click **Create**. A small
   file downloads. **This key is like a password: never email or text it to anyone.**

## Step 3: Let the robot use your calendar (2 minutes)

This works like sharing your calendar with an assistant.

1. Go to **calendar.google.com**
2. Click the **⚙️ gear** at the top right, then **Settings**
3. On the left, under **Settings for my calendars**, click your name
4. Find **Share with specific people or groups** and click **Add people and groups**
5. Paste the robot's address from Step 2
6. Change the permission to **Make changes to events**, then click **Send**

## Step 4: Give the website its settings (5 minutes)

1. Go to **app.netlify.com** and open your website
2. Click **Project configuration**, then **Environment variables**
3. For each line below, click **Add a variable → Add a single variable**, type
   the **Key** exactly as shown, check **Contains secret values** where it
   says so, enter the **Value**, and click **Create variable**:

| Key | Value | Secret? |
|---|---|---|
| `GOOGLE_SERVICE_ACCOUNT_KEY` | Open the key file from Step 2 in a text editor, select everything, copy, and paste | Yes |
| `GOOGLE_CALENDAR_ID` | Your Gmail address (the calendar you shared in Step 3) | No |
| `ADMIN_PASSCODE` | A passcode for your Staff page, like 3 or 4 words with dashes (`lotus-river-morning-tea`). Write it down. | Yes |

   If a variable with the same name is already there, click it and choose
   **Edit** to replace the value instead.
4. Click **Deploys**, then **Trigger deploy → Deploy project**
5. When it says **Published**, visit **hatcm.com/api/health**. If it says
   `"connected"`, you're done.
6. Delete the key file from your computer (and your Downloads folder). The
   website already has its own copy.

That's it. Everything is now in your name and connected only to your accounts.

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

**To change your hours** on the Staff page, tap the time label (for example
*Work 9:00am ✎*), pick the new start and end, and tap **Save hours**. You can
also just drag the event in Google Calendar.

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

---

# Part 3: Your website and your online listings

## What's on your website
- **Name:** Harmony Acupuncture & TCM (the same name as on Google, Yelp and LinkedIn)
- **Practitioner:** Dr. Azure Duan, with your photo in the About section
- **Address:** 2760 Peachtree Industrial Blvd, Suite E, Duluth, GA 30097,
  in the Village at Rogers Bridge, with a "Get directions" button
- **Phone:** (770) 310-8070
- **Services:** acupuncture, herbal medicine, tui na, cupping, gua sha
  (scraping), and tai ji quan classes (the website says to call about class times)
- **Photos:** the outside of the clinic, the waiting room and the treatment room
- **Reviews:** three patient reviews, plus a link to all your reviews on Yelp
- **Languages:** everything is in English and Chinese (the 中文 button at the top)

## Please check these are correct
Because this is a licensed practice, everything on the website should be accurate.
Please read these and tell Umamah if anything needs to change:

- [ ] "15+ years of practice" (you've owned the clinic since 2010)
- [ ] "2000+ patients treated"
- [ ] Your credentials list:
  - Licensed Acupuncturist (L.Ac.), State of Georgia
  - NCCAOM Board Certified, Acupuncture & Oriental Medicine
  - Certified Herbalist, Chinese Herbal Medicine
  - Advanced training in cupping, moxibustion & gua sha
  - Member, American Society of Acupuncturists
- [ ] The email address **info@hatcm.com**: is this an inbox you check?
- [ ] The Chinese text reads naturally to you
- [ ] Tai ji quan classes: should the website list days and times?

## Update your online listings (after the website is live)
These are free and help new patients find you. Each one takes a few minutes.

1. **Google (most important).** Your Google listing has 5.0 stars, but no
   website attached. Go to **business.google.com**, sign in, and add
   **hatcm.com** as your website. Also check your hours there; Google
   currently shows "Opens 10 AM Monday."
2. **Yelp.** Sign in at **biz.yelp.com** and add **hatcm.com** as your website.
3. **LinkedIn.** Your profile still shows an older address (3784 Satellite
   Blvd, Suite 101). Update it to 2760 Peachtree Industrial Blvd, Suite E.
4. **Other listing sites.** MapQuest shows an old address
   (1838 Old Norcross Rd, Suite 300) next to the correct one. If you have time,
   use "Suggest an edit" there. Listings that agree with each other help you
   show up in search.
5. **NPI registry.** Your provider record lists the business name as
   "HARMONY ACUPUNCTURE & TOM." If that's a typo, you can correct it at
   **nppes.cms.hhs.gov**.

## Changing something on the website later
Your hours, availability and appointments are all managed through Google
Calendar and the Staff page (Part 2), so you never need to touch the website itself.

For anything else (new photos, new services, different wording), a web
developer can make the change using your GitHub and Netlify accounts. Keep
those logins somewhere safe.
