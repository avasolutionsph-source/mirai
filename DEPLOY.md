# Going live: website + payment + license keys

Three things must exist before anyone can buy: the **license service** (Supabase), **email sending** (Resend),
and the **website** (Netlify). Do them in this order. Everything below is copy-paste.

## 1. Database tables (Supabase SQL editor)

Use the AVA Supabase project (not the shared QUEBO one). Paste and run `server/sql/mirai-license-setup.sql`.

## 2. Email sender (Resend)

1. Sign up at resend.com, add your domain (e.g. `mirai.ph`), add the DNS records it shows.
2. Create an API key.

## 3. License service (Supabase Edge Function)

```bash
cd server
npx supabase login
npx supabase link --project-ref wclxeglgxblfxfykhzrg
npx supabase secrets set \
  NEXTPAY_CLIENT_ID=pk_live_... NEXTPAY_CLIENT_SECRET=... NEXTPAY_ACCOUNT_ID=<AVA collections account> \
  MIRAI_SIGNING_JWK="$(cat ../secrets/mirai-signing-key.json)" \
  RESEND_API_KEY=re_... MIRAI_EMAIL_FROM="MIRAI <license@mirai.ph>" \
  MIRAI_SITE_URL=https://mirai.ph/ MIRAI_APP_URL=https://mirai.ph/app/ MIRAI_SUPPORT_EMAIL=support@mirai.ph \
  MIRAI_ALLOWED_ORIGINS=https://mirai.ph
npx supabase functions deploy mirai-license --no-verify-jwt
```

The payment is NextPay QR Ph, the same integration QUEBO's subscription already uses (GCash, Maya and every
bank app can pay it). The money lands in `NEXTPAY_ACCOUNT_ID`.

## 4. Point the website and the app at it

In **both** `site/js/config.js` and `app/js/config.js`, set
`API: 'https://wclxeglgxblfxfykhzrg.supabase.co/functions/v1/mirai-license'`
(and `SITE` in the app, `SUPPORT_EMAIL` in the site). Then bump `?v=` in `app/index.html` and `VERSION` in `app/sw.js`.

## 5. Website

```bash
python scripts/build_site.py      # → dist/site/
```

Drag `dist/site/` onto Netlify (Sites → Add new site → Deploy manually), then attach the domain.

## 6. Test with real money once

Buy with your own GCash (₱499), check the email, activate on a tablet. Refund it if you like:
`update mirai_licenses set revoked = true where key = 'MIRAI-…';` then return the money from NextPay.

## 🔴 The signing key

`secrets/mirai-signing-key.json` signs every activation; every installed copy trusts its public half.
**Back it up somewhere safe (not git).** If it leaks, anyone can make activations. If it is lost, new
activations need a new key AND a new app release.
