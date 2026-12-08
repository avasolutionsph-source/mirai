# MIRAI 未来 Business Systems — ₱499 tier

Offline point of sale for small food and retail businesses. No server, no account, no internet needed:
every record lives in the browser of the device that runs it.

Built from the QUEBO POS but cut down to exactly the ₱499 feature list.

## Layout

| Folder | What |
|---|---|
| `app/` | the POS itself (licensed) |
| `site/` | the website: buy with QR Ph, key on screen + email, download, resend key |
| `server/` | license service: `supabase/functions/mirai-license` (core.js holds every rule), SQL, dev server |
| `DEPLOY.md` | going live, step by step |

Licensing: the app is locked until activated with the buyer's email + key. Activation needs internet once and
returns a token signed with MIRAI's private key; the app checks it offline with the public key in
`app/js/config.js`, bound to that device. One device per key, 3 moves; a moved or refunded license locks the
old device at its next online start. `app/?demo=1` is a throwaway demo.

Local test of the whole buy → email → activate flow: `node server/dev-server.mjs` → http://127.0.0.1:8140/
(fake payment button, emails go to `.dev/outbox/`).

## Run it

- **Simplest:** double-click `app/index.html` (Chrome or Edge) — it asks for a license key.
- **Install as an app (works offline, own window):** host the folder on any static host (Netlify, GitHub Pages)
  or run `python -m http.server 8080` here, open `http://localhost:8080`, then the browser's **Install** button.

First run asks for the business name, the owner's name and a 4–6 digit PIN. Tick
*sample menu and 30 days of sample sales* to demo it (sample cashier PIN `1111`).

## What is included (₱499)

| Module | Where |
|---|---|
| Point of Sale — order taking, cart, quantity, discounts (Senior/PWD/promo/custom), change | Point of Sale |
| Menu Management — names, photos, categories, prices, variants | Products |
| Inventory — stock-in, stock-out, automatic deduction per sale (product recipe), low-stock alerts | Inventory |
| Order Management — dine-in (table), takeout, delivery (address) tagging | Point of Sale |
| Payment Management — Cash, GCash, Maya, bank transfer (with reference no.) | Point of Sale |
| Sales Dashboard — daily, weekly, monthly, yearly | Dashboard, Reports |
| Expense Tracker — ingredients, utilities, transportation, other | Expenses |
| Profit Monitoring — estimated gross profit and operating income | Reports, Dashboard |
| Transaction History — search, filter, void (owner PIN), reprint | Transactions |
| Cashiering — opening cash, cash-in, cash-out, end-of-day reconciliation | Cash Drawer |
| Printing — kitchen slips, non-fiscal order summary (58 mm / 80 mm / A4) | after each sale, Transactions |
| User Management — owner and cashier accounts (PIN) | Users |
| Data Management — local backup, restore, CSV export, 3 daily automatic copies | Settings |
| Business Settings — name, logo, address, contact | Settings |

Cashiers see only Point of Sale, Transactions and Cash Drawer. Voids need the owner's PIN.

## Important for the business owner

- **Back up weekly** (Settings → Download backup). Clearing the browser's site data erases everything.
- Data does not move between devices by itself: one device = one store copy. Use Backup / Restore to move it.
- The printout is an **order summary, not an official receipt**.

## For developers

Plain HTML/CSS/JS, no build step. `app/js/store.js` holds all data and business rules; each screen is
`app/js/views/<name>.js`. When you change any file, bump `?v=` in `app/index.html` **and** `VERSION` in `app/sw.js`.

```bash
node server/core.test.mjs        # license rules (29)
python scripts/test_purchase.py  # website buy → email → activation, offline, forgery, moving devices (26)
python scripts/test_app.py     # 46-check end-to-end test in headless Chrome, screenshots in scripts/shots/
python scripts/make_icons.py   # re-render the PNG icons from images/icon.svg
```
