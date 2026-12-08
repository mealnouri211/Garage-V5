# HeroWorks V4

Static website (HTML/CSS/JS, no build). Open `index.html`, or upload the whole folder to GitHub Pages.
V4 keeps V3's storage keys (`hw3_*`), so orders and customers already in a browser carry over. New V4 data uses `hw4_content` (text) and an IndexedDB database `hw4_media` (pictures and videos).

## What's new in V4

### 1. Home page hero: logo, picture slideshow or video  (Admin → Home page)
- Pick what shows at the top of the home page: the **logo** (default), a **slideshow** of your pictures, or a **video**.
- Slideshow: add several pictures at once, reorder with the arrows, remove, optional caption in Arabic and English, seconds per picture. It fades, pauses on hover/touch, has arrows and dots, and swipes on phones. Pictures are shrunk automatically to 1600 px. Best size 1600×1200 (4:3).
- Video: upload an mp4/webm (up to 80 MB; a 10–20 second clip under 20 MB loads fastest) or paste a YouTube / Vimeo / .mp4 link. It plays muted and looping.
- A live preview is shown on the same page.

### 2. Products and categories: add, edit, remove  (Admin → Products & categories)
- **Add a product**: name (AR/EN), category, price, old price, work time, description, "what is included" list, notes, **picture upload**, and **options / add-ons** (groups such as package level, each option with a price change; "choose one" or "choose several"; "required"). Tick "show on the home page" to feature it.
- **Edit any product**, including the original ones (picture, text, options, price). Quick edits for price / old price / minutes / visible work right in the table.
- **Remove a product**: it disappears from the site and from search; old orders still show its name. Removed items are listed at the bottom and can be restored.
- **Categories**: add, rename, change the picture, choose Service or Product, and choose whether car size changes the price. Removing a category hides its products; restore brings them back.
- The website assistant, the quote page, the home page, the shop filters, the footer and the sitemap all follow the catalog automatically.

### 3. Publish  (Admin → Publish)
Because this site has no server yet, everything you change in the back office is a **preview that only your browser sees**. To show it to visitors:
1. Admin → Publish → **Download publish package** (a zip).
2. Unzip. You get a `content/` folder (your pictures + `site.js`) and a new `sitemap.xml`.
3. On GitHub: Add file → Upload files → drag in `content/` and `sitemap.xml` → Commit.
4. Wait 1–2 minutes and refresh. Visitors now see your hero, products and categories.
"Discard my changes" returns your browser to the published version. When the real database is connected (see `backend/`), this step disappears: changes are live at once.

### 4. Back end (database) – `backend/`
A tested PostgreSQL schema for Supabase with the access rules, a safe booking function, working-hours maths identical to the website's, payments table with replay protection, an audit trail and storage rules, plus a payment-webhook template and a step-by-step guide. **The website itself is not connected to it yet** – see `backend/README-backend.md` for exactly what is done and what is left.

### Also in V4
- Chat assistant uses your categories (including new ones).
- Dialogs in the back office are wider, with two-column forms.
- Cache-busting tags updated on every page (`?v=20261127a`).


Static website (HTML/CSS/JS, no build). Open `index.html`, or upload the whole folder to GitHub Pages.
V3 stores its data under `hw3_*` keys, so it does not mix with V1/V2 on the same address.

## What V3 added (still true)
- **Owner back office** (`admin.html`, not linked anywhere on the site)
  - How to get in: use the normal **Sign in** page (login.html). Type the owner username in the first box and the owner password in the second. A customer types a phone number and lands in their account; the owner types the username and lands on the back office. A wrong owner password shows the same "wrong phone number or password" message as for customers.
  - Opening `admin.html` directly without being signed in as owner sends you to the sign-in page. The page has no footer, WhatsApp button or assistant.
  - The workshop board has an "Owner back office" button (only when you are signed in as owner).
  - Login: `owner` / `owner1234` (demo). Change it in Settings -> Security (the username must contain a letter).
  - Overview: orders, booked value, collected, still to collect, new requests, "needs attention" list, today's cars, 14-day chart, top services, value by payment method.
  - Orders: search, filters (status / paid / dates), CSV export, detail drawer (customer + WhatsApp/call, change status, mark paid, payment-link message for Deema/Taly, internal note, print job sheet, cancel).
  - Schedule (next 14 days): **add** an appointment (phone/walk-in customer, car, services with editable prices, day and time), **edit** any appointment (customer, car, services, prices, day, time, payment, notes), **move** it, **cancel** it or **delete** it. Every row in the calendar has Edit and Delete buttons.
  - **Pending requests**: when a customer books online it arrives as a *pending request* (it holds its time slot) in Schedule -> Pending requests. Approve it (optionally changing the day/time first) or decline it. The customer sees "Awaiting confirmation" until you answer.
  - Customers (spend, history, cars, CSV, add an appointment for them), Inquiries (from the chat assistant), Products & categories, Settings.
  - Settings: opening hours, bays, booking window, closed days, About-us text (AR/EN), workshop PIN, owner password, full JSON export, demo reset.
  - Beep + alert when a new order arrives while the page is open.
- Logo in light mode now sits on the page background with black wording (`assets/logo-light.png`).
- Deema and Taly added next to K-Net and Apple Pay (checkout, footer, top banner, job page, search data).
- "Garage in your pocket" section removed. Empty "About us" section added (fill it in from the back office, or leave empty).

## Important: what is real and what is demo
All data (orders, customers, owner password) lives in the **browser's localStorage**. That means:
- The owner only sees orders made **in the same browser**. Orders placed on customers' own phones will NOT reach the owner's screen yet.
- The owner password is demo-level protection only (anyone with the browser's dev tools can read the data).
- Deema and Taly are options only: no payment is taken. The garage sends the payment link on WhatsApp and marks the order paid.

To go live, `js/store.js` (`HW.api`) must be replaced by a shared backend (Supabase/Firebase/own server). The rest of the site does not change.

## Demo accounts
Customer 9999 0001 / demo1234 · Workshop PIN 1234 · Owner owner / owner1234

## Search engines (SEO)
Sites are not ranked lower because they were built with Claude. Ranking comes from the usual things, and the technical part is already done here:
- A proper title and description for every public page (Arabic and English), canonical links, Open Graph preview image, business data (JSON-LD) on the home page and a service/product record on each product page.
- `sitemap.xml` (56 pages as shipped; the Publish package regenerates it so it also lists products and categories you add) and `robots.txt`. Private pages (login, account, job tracker, cart, checkout, workshop board) are marked `noindex`.
- The web address used in these files is **https://heroworkskw.com**. If you publish on a different address, replace it in `sitemap.xml`, `robots.txt`, the `<link rel="canonical">` / `og:url` lines in each page, and in `js/common.js` (`HW.setSeo`) and `js/product.js`.
After you publish: add the site to Google Search Console and submit `sitemap.xml`, and keep your Google Business Profile (Google Maps listing) up to date. That listing matters most for a local garage.


## V4.1: receipts and the sales report

- **Receipts.** Taking payment on an order (Orders > the order > Payment > *Take payment & issue receipt*, or the same button on the workshop board) issues a numbered receipt, `HW-2026-0001`, `HW-2026-0002`, ... (restarts each year). Choose the payment method, an optional discount and an optional note for the customer.
- **Two copies.** `receipt.html` shows the **customer copy** (clean, what the customer gets) and the **owner copy** (internal bar, who issued it, order dates, internal note, customer signature line). The owner copy opens only for a signed-in owner. Print or *Save as PDF* on A4, or choose *Thermal 80 mm* for a receipt printer. Arabic and English.
- **Customers** see their own receipt on their order page. Nobody else can open it.
- **A receipt is never deleted.** A wrong one is *voided* (owner only, reason required): it stays in the register marked VOID, is not counted in sales, the order becomes unpaid again, and a new receipt with a new number can be issued.
- **Sales & receipts tab** (after Orders): Daily / Weekly / Monthly / Yearly with previous / next / date picker, total sales, number of receipts, average, discounts, a breakdown by day (or month for a year) and by payment method, and the full register with search.
- **The CSV.** One file per period (`heroworks-sales-monthly-2026-12.csv` ...): summary, payment-method split, day/month breakdown, then **every customer with each of their receipts, a total after each customer, and the grand total**. Voided receipts are listed at the end and not counted. Weeks start on Sunday. Opens in Excel with Arabic text intact.
- **Removed:** the old orders CSV, customers CSV and the two JSON "export everything" buttons.
- **Settings > Receipt details:** business name, address, phone, commercial licence number and closing line printed on every receipt (fill these in).
- **Workshop board:** the footer (Services & Products, Contacts) is removed.
- Demo: the demo history now has older orders so the monthly and yearly reports have something to show. Existing paid orders get a receipt automatically; use *Reset demo* in Settings for the full new history.
- No VAT line: Kuwait has none. Payments are recorded in full (no part-payments or deposits yet).


## V5.0 (build 5)

- **Back office tabs scroll**: when the tabs do not fit the screen they slide sideways with the mouse wheel, by dragging, with a finger or the thin gold bar; fading edges show there is more; the strip keeps its place when you click a tab.
- **Cameras removed everywhere**: customer tracker, checkout consent box, staff board button, owner settings, store, config, backend schema (`camera_consent` column and `p_camera` argument), texts, styles and `js/camera.js`. Old browser data that still has camera fields is simply ignored.
- **Workshop board**: the "Tools" tab is gone. The **+ Walk-in** button now sits at the top of the Board tab.
- **Home page motion** (`js/motion.js`, all off for people who set "reduce motion" on their device): headline entrance, shimmering headline word, floating logo with a slow ring, pointer glow and tilt, drifting gold dust, count-up numbers, a sliding ticker (replaces the static trust strip), reveal-on-scroll, thin scroll bar.
- **Fixes**: gold bar over the shop results count (class clash with the staff badge), double box around the shop search, empty "About us" (now has default text, hides itself if the owner empties it), identical logo placeholders on cards (now use the category photo), hero numbers clipped on phones, quote block alignment.
- Tests: new `tests/v5.py`. The old smoke test never switched language or theme (wrong storage key); fixed, so English and light mode are now really tested.
- **Build 3**: hero motion made calmer and more premium. Removed the orbiting arc, speed streaks and drive-in. Now: slow drifting ambient light behind the car, soft blur-to-sharp arrival, gentle float, a warm shine through the lettering every few seconds, fine gold dust, pointer glow.
- **Build 4**: hero has three clearly visible effects. (1) Cinematic: four car photos slowly zoom and cross-fade behind the logo (only while the built-in logo hero is used; a custom hero from the back office replaces it). (2) Interactive: the logo tilts in 3D toward the mouse with a glow following; on touch screens it sways by itself. (3) Alive: bright twinkling gold dust, a breathing glow and a clear shine across the logo. `tests/v5.py` now measures that each one really moves.
- **Build 5**: if the device has "reduce motion" on (Windows: Animation effects off), the home page now says so and shows a **Play effects** button in the hero. It remembers the choice in the browser. Before this the effects silently stayed off.
- **Build 6**: removed the background photo slideshow behind the home-page logo. The gold dust, logo tilt, shine and glow stay. (The owner's own hero slideshow/video from Admin → Home page is unchanged.)
- **Build 7**: gold fog (soft gold clouds) drifts slowly behind the home-page logo, together with the gold dust. The sliding service band under the hero is kept and now has a test.
