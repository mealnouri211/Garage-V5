# HeroWorks back end (database) – what is done, what is left

## The honest status

| Part | Status |
|---|---|
| **Database design** (`schema.sql`): tables, who-can-see-what rules, safe booking and cancel functions, working-hours maths, payments, audit log, file-storage rules | **Written and tested** on a real PostgreSQL 16 (`tests/test_schema.py`, 80+ checks). The opening-hours function was also compared with the website's own JavaScript on 60 random cases: identical results. |
| **Payment webhook** (`edge-functions/payment-webhook/index.ts`) | **Template, not tested.** Every gateway (K-Net through MyFatoorah/Tap, Deema, Taly, Apple Pay) has its own format and needs your merchant account. |
| **Connecting the website to the database** (a `js/api-supabase.js` that replaces `js/store.js`) | **Not done yet.** I can write it, but I cannot test it from here: it needs your live Supabase project, and my workspace cannot reach Supabase. It is the next step once you create the project (below). |
| Server-side price check, WhatsApp/SMS/e-mail notifications, backups plan, privacy policy and terms pages | **Not done** – see "Still to do". |

Until the connection is made, the website keeps working exactly as today (data in the browser, content published with the zip from the back office).

## What you do (about 20 minutes, no coding)
1. Create a free account at supabase.com → **New project** (choose the region closest to Kuwait, e.g. Frankfurt or Bahrain-side if offered; set a strong database password and keep it in a password manager).
2. Open **SQL Editor → New query**, paste the whole of `schema.sql`, press **Run**. It is safe to run again.
3. **Authentication → Providers → Email**: turn *Confirm email* OFF (customers sign in with their phone number; the website turns it into a hidden e-mail such as `96599999999@phone.heroworkskw.com`). If you prefer real SMS codes instead, connect an SMS provider (extra cost) and I will adapt the sign-in.
4. Create your own account on the website (or in **Authentication → Users → Add user**), then in the SQL Editor run, with your own number:
   `update public.profiles set role = 'owner' where phone = '965XXXXXXXX';`
   Staff accounts the same way with `'staff'`. This is the only way to become owner – nobody can do it from the website.
5. **Project Settings → API**: copy the **Project URL** and the **anon public key** and send them to me (they are meant to be public). **Never** send or publish the `service_role` key.
6. For payments: open a merchant account with a gateway that supports K-Net (and Deema/Taly if you want them), then give me their API/webhook documentation.

## What I do after step 5
Write `js/api-supabase.js` (same functions as `HW.api`, so no page changes), load the catalog/hero from the `site_content` table (the Publish button becomes instant), upload pictures to the `media` bucket, and move customer sign-in, bookings, the workshop board and inquiries to the database. Then you test it on your site and I fix what you find.

## How the rules work (plain English)
* **Visitors** can read the published site content, the public settings and the free time slots. Nothing else. They can send an inquiry.
* **Customers** can read only their own bookings and payments. They can create a booking only through `create_booking`, which checks they are signed in, the day is open, the date is within the booking window, a bay is free (with a lock so two people cannot take the last bay together), and forces the status to *pending*. They can cancel only their own booking and only before work starts. They can never change their role, status or paid flag.
* **Staff** can read and update every booking, customer and inquiry, and add walk-ins.
* **Owner** can also edit site content and settings, delete bookings, read the audit log and upload files.
* **Payments** can only be written by the payment webhook (using the secret service key kept on the server). The webhook must verify the signature and the amount. A repeated notification cannot double-count (unique provider reference).
* Every status/paid change and every site-content change is written to an **audit log** the owner can read and nobody can edit.
* Run `python3 tests/test_schema.py` against any PostgreSQL to re-check all of this (needs `psycopg2`).

## Still to do (and why it matters)
1. **Server-side pricing.** Today the booking price is calculated in the customer's browser and sent up; a technically skilled customer could change it. The safety net: every online booking is *pending* and you see the price before approving. Before taking card payments, prices must be recomputed on the server (a function that reads the catalog and your price table).
2. **Notifications**: WhatsApp/SMS/e-mail when a request arrives, is approved, or a car is ready (needs a provider such as Twilio/WhatsApp Business API, with monthly cost).
3. **Backups**: use a Supabase plan with daily backups / point-in-time recovery for real customer data, and test a restore once.
4. **Spam protection** on the inquiry form and sign-up (CAPTCHA / rate limits).
5. **Legal pages**: privacy policy, terms of service and a refund policy, reviewed by your lawyer. Under Kuwait's data-protection rules you hold customers' names, phones and car details; the policy must say what you keep and why.
6. **Costs to expect** (check current prices): Supabase plan, domain, payment-gateway fees per transaction, SMS/WhatsApp messages.
