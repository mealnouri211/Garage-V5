# HeroWorks tests

Browser tests (Playwright + Chromium) that click through the real site: customer pages, staff board, owner admin, receipts and the sales CSV, in Arabic and English, desktop and mobile.

Run everything from the repo root:

    bash tests/run_all.sh

| File | What it checks |
|---|---|
| `pages_smoke.py` | Every page loads in AR/EN x light/dark with no console errors and no raw translation keys |
| `receipts.py` | Receipt issue / void / numbering, owner vs customer copy, A4 + thermal print, Sales tab, CSV exports (daily/weekly/monthly/yearly), mobile |
| `admin_schedule.py` | Requests, appointments and schedule in the admin, mobile overflow |
| `catalog_home.py` | Catalog editor, home page slides/video, settings, publish bundle |
| `v5.py` | Back office tabs scroll, no cameras, no workshop Tools tab, home page motion, overflow at desktop/tablet/phone |

Output: `PASS` / `FAIL` lines. Screenshots go to `/tmp` and `/tmp/shots` (not committed).
Set `HW_BASE=https://mealnouri211.github.io/Garage-V4/` to test the live site instead of a local copy (the demo login still applies).

When you add a feature, add checks for it to the matching file (or a new one and list it in `run_all.sh`).
