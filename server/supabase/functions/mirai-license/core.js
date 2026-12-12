// MIRAI license service — runtime-agnostic core (Deno edge function in production, Node in tests).
//
// Pay-first, poll-confirmed (the same pattern QUEBO's cafe-pay proved live):
//   start   → order row + NextPay QRPh intent → the buyer scans with GCash / Maya / any bank app
//   poll    → asks NextPay (the source of truth, not a webhook) → on `succeeded`:
//             issue ONE license per order (idempotent), email it ONCE, return the key
//   activate→ key + email + device id → a signed activation token the app checks OFFLINE
//   resend  → emails every license of an address again (never says whether the address exists)
//
// Everything outside this file is injected: db, payments, mailer, signer, config, now().
// No secret ever reaches the browser; the app only holds the PUBLIC half of the signing key.

export const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O, 1/I/L
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class HttpError extends Error {
    constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}

export function normEmail(s) { return String(s || '').trim().toLowerCase(); }
export function normKey(s) {
    const raw = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^MIRAI/, '');
    if (raw.length !== 16) return '';
    return 'MIRAI-' + raw.match(/.{4}/g).join('-');
}
export function newKey() {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    let s = '';
    for (let i = 0; i < 16; i++) s += KEY_ALPHABET[b[i] % 32];   // 256 % 32 == 0: no bias
    return 'MIRAI-' + s.match(/.{4}/g).join('-');
}
function b64url(bytes) {
    let bin = '';
    for (const x of bytes) bin += String.fromCharCode(x);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function utf8b64url(s) { return b64url(new TextEncoder().encode(s)); }

export async function makeSigner(privateJwk) {
    const jwk = typeof privateJwk === 'string' ? JSON.parse(privateJwk) : privateJwk;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    return async function sign(payload) {
        const body = utf8b64url(JSON.stringify(payload));
        const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body)));
        return body + '.' + b64url(sig);
    };
}

function peso(c) { return '₱' + (c / 100).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

export function licenseEmail(cfg, lic, name) {
    const hi = name ? 'Hi ' + esc(name) + ',' : 'Hi,';
    const html = `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Arial,sans-serif;color:#15171a">
<div style="max-width:560px;margin:0 auto;padding:28px 16px">
 <div style="background:#111214;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0;font-weight:800;letter-spacing:.12em;font-size:20px">MIRAI <span style="background:#d32030;padding:2px 7px;letter-spacing:0">未来</span></div>
 <div style="background:#fff;border:1px solid #e6e7ea;border-top:0;border-radius:0 0 12px 12px;padding:24px 22px">
  <p style="margin:0 0 12px">${hi}</p>
  <p style="margin:0 0 18px">Thank you for buying MIRAI Business Systems. This is your lifetime license key:</p>
  <div style="font-family:Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:.06em;text-align:center;background:#fdecee;color:#b01a28;border-radius:10px;padding:16px 10px">${esc(lic.key)}</div>
  <p style="margin:18px 0 6px"><b>How to start</b></p>
  <ol style="margin:0 0 18px;padding-left:20px;line-height:1.7">
   <li>Open MIRAI: <a href="${esc(cfg.appUrl)}" style="color:#d32030">${esc(cfg.appUrl)}</a> (or the app you downloaded).</li>
   <li>Enter this email (<b>${esc(lic.email)}</b>) and the key above.</li>
   <li>Activate once while online. After that it works without internet.</li>
  </ol>
  <p style="margin:0 0 8px;font-size:13px;color:#6b7078">${cfg.maxTransfers > 0 ? `One key is for one computer. Moving to a new computer is allowed ${cfg.maxTransfers} times; after that, reply to this email.` : 'One key works on one computer only. It will not open on any other device. Changing computers (for example, the old one broke)? Reply to this email.'}</p>
  <p style="margin:0;font-size:13px;color:#6b7078">Keep this email. Lost it? Use "Resend my key" on ${esc(cfg.siteUrl)}.</p>
 </div>
 <p style="text-align:center;font-size:12px;color:#9aa0a8;margin:16px 0 0">MIRAI Business Systems · ${esc(cfg.supportEmail)}</p>
</div></body></html>`;
    const text = `${hi}\n\nYour MIRAI license key: ${lic.key}\nEmail: ${lic.email}\n\nOpen ${cfg.appUrl}, enter your email and the key, and activate once while online.\n${cfg.maxTransfers > 0 ? `One key = one computer (${cfg.maxTransfers} moves allowed).` : 'One key = one computer only. Changing computers? Reply to this email.'}\n\nMIRAI Business Systems · ${cfg.supportEmail}`;
    return { to: lic.email, subject: 'Your MIRAI license key', html, text };
}

function mask(n) { n = String(n || ''); return n.length > 4 ? '•'.repeat(n.length - 4) + n.slice(-4) : n; }
function mailShell(cfg, title, inner) {
    return `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Arial,sans-serif;color:#111214">
<div style="max-width:520px;margin:0 auto;padding:28px 18px">
 <div style="font-size:22px;font-weight:800;letter-spacing:.04em">MIRAI <span style="background:#d32030;color:#fff;font-size:13px;padding:3px 6px;border-radius:2px">未来</span></div>
 <div style="background:#fff;border-radius:14px;padding:24px;margin-top:16px">
  <h2 style="margin:0 0 12px;font-size:18px">${esc(title)}</h2>${inner}
 </div>
 <p style="text-align:center;font-size:12px;color:#9aa0a8;margin:16px 0 0">MIRAI Business Systems · ${esc(cfg.supportEmail)}</p>
</div></body></html>`;
}
const php = (c) => '₱' + (c / 100).toFixed(2).replace(/\.00$/, '');
export function refundConfirmEmail(cfg, x) {
    const rows = `<table style="width:100%;font-size:14px;border-collapse:collapse;margin:0 0 18px">
<tr><td style="padding:4px 0;color:#6b7078">Refund</td><td style="text-align:right;font-weight:700">${php(x.refundCentavos)}</td></tr>
<tr><td style="padding:4px 0;color:#6b7078">Cancellation fee</td><td style="text-align:right">${php(x.feeCentavos)}</td></tr>
<tr><td style="padding:4px 0;color:#6b7078">Send to</td><td style="text-align:right">${esc(x.bankName)}<br>${esc(x.accountName)} · ${esc(mask(x.accountNumber))}</td></tr></table>`;
    const html = mailShell(cfg, 'Confirm your MIRAI refund', `<p style="margin:0 0 14px">Someone asked to refund the MIRAI license bought with <b>${esc(x.email)}</b>. If it was you, confirm below. The money is sent right away, and the license stops working.</p>${rows}
<p style="text-align:center;margin:0 0 16px"><a href="${esc(x.link)}" style="display:inline-block;background:#d32030;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">Confirm refund</a></p>
<p style="margin:0;font-size:13px;color:#6b7078">The link works for ${cfg.refundLinkHours} hours. Didn't ask for this? Ignore this email; nothing will happen.</p>`);
    const text = `Confirm your MIRAI refund\n\nRefund: ${php(x.refundCentavos)} (cancellation fee ${php(x.feeCentavos)})\nSend to: ${x.bankName}, ${x.accountName}, ${mask(x.accountNumber)}\n\nConfirm: ${x.link}\n\nThe link works for ${cfg.refundLinkHours} hours. Didn't ask for this? Ignore this email.`;
    return { to: x.email, subject: 'Confirm your MIRAI refund', html, text };
}
export function refundSentEmail(cfg, r) {
    const html = mailShell(cfg, 'Your MIRAI refund is on its way', `<p style="margin:0 0 12px">We sent <b>${php(r.amount_centavos)}</b> to ${esc(r.bank_name)} (${esc(r.account_name)} · ${esc(mask(r.account_number))}). It usually arrives within minutes.</p>
<p style="margin:0 0 12px">A cancellation fee of ${php(r.fee_centavos)} was deducted. Your MIRAI license is now cancelled.</p>
<p style="margin:0;font-size:13px;color:#6b7078">Not received after 1 business day? Reply to this email.</p>`);
    const text = `We sent ${php(r.amount_centavos)} to ${r.bank_name} (${r.account_name}, ${mask(r.account_number)}).\nCancellation fee: ${php(r.fee_centavos)}. Your MIRAI license is now cancelled.\nNot received after 1 business day? Reply to this email.`;
    return { to: r.email, subject: 'Your MIRAI refund is on its way', html, text };
}
export function refundSupportEmail(cfg, r, error) {
    const text = `A MIRAI refund could not be sent automatically. Send it by hand, then mark it done.\n\nRefund id: ${r.id}\nCustomer: ${r.email}\nAmount: ${php(r.amount_centavos)} (fee ${php(r.fee_centavos)})\nTo: ${r.bank_name} (${r.bank_code}), ${r.account_name}, ${r.account_number}\nError: ${error}\n\nFirst check the NextPay dashboard for a payout with external id mirai-refund-${r.id} (a timeout can still have gone through).\nWhen sent, in the Supabase SQL editor:\n  update mirai_refunds set status='sent', sent_at=now() where id='${r.id}';\n  update mirai_licenses set revoked=true where id='${r.license_id}';\n  update mirai_orders set status='refunded' where id='${r.order_id}';`;
    return { to: cfg.supportEmail, subject: 'ACTION: MIRAI refund to send by hand (' + php(r.amount_centavos) + ')', html: '<pre style="font:13px Consolas,monospace;white-space:pre-wrap">' + esc(text) + '</pre>', text };
}

export function createService(deps) {
    const { db, payments, mailer, sign, now } = deps;
    const payouts = deps.payouts || null;   // refunds: { banks(), send({...}) } — see index.ts
    const cfg = Object.assign({
        priceCentavos: 49900, maxDevices: 1, maxTransfers: 0, intentTtl: 1800,
        refundDays: 30, refundFeeCentavos: 15000, refundLinkHours: 24,
        appUrl: 'https://mirai.example/app/', siteUrl: 'https://mirai.example/', supportEmail: 'support@mirai.example',
        maxPendingPerHour: 5
    }, deps.config || {});
    const iso = () => new Date(now ? now() : Date.now()).toISOString();
    const ms = () => (now ? now() : Date.now());

    async function issueLicense(order) {
        if (order.license_id) return await db.one('mirai_licenses', { id: order.license_id });
        let key = newKey();
        for (let i = 0; i < 4 && await db.one('mirai_licenses', { key }); i++) key = newKey();
        try {
            const lic = await db.insert('mirai_licenses', {
                id: crypto.randomUUID(), key, email: order.email, name: order.name || '', order_id: order.id,
                max_devices: cfg.maxDevices, transfers_used: 0, revoked: false, created_at: iso()
            });
            await db.patch('mirai_orders', { id: order.id }, { license_id: lic.id });
            return lic;
        } catch (e) {
            // unique(order_id): a parallel poll issued it first — use that one.
            const lic = await db.one('mirai_licenses', { order_id: order.id });
            if (!lic) throw e;
            await db.patch('mirai_orders', { id: order.id }, { license_id: lic.id });
            return lic;
        }
    }
    // Exactly one email per order: whoever flips emailed_at from null wins.
    async function emailOnce(order, lic) {
        const won = await db.patchIf('mirai_orders', { id: order.id, emailed_at: null }, { emailed_at: iso() });
        if (!won) return false;
        try { await mailer.send(licenseEmail(cfg, lic, order.name)); return true; }
        catch (e) { await db.patch('mirai_orders', { id: order.id }, { emailed_at: null, email_error: String(e && e.message || e).slice(0, 300) }); return false; }
    }

    async function start(body) {
        const email = normEmail(body.email), name = String(body.name || '').trim().slice(0, 80);
        if (!EMAIL_RE.test(email)) throw new HttpError(400, 'bad_email', 'Enter a valid email address.');
        const since = new Date(ms() - 3600_000).toISOString();
        const recent = await db.count('mirai_orders', { email, status: 'pending', created_after: since });
        if (recent >= cfg.maxPendingPerHour) throw new HttpError(429, 'too_many', 'Too many unpaid attempts. Please wait an hour or contact support.');
        const id = crypto.randomUUID();
        await db.insert('mirai_orders', { id, email, name, amount_centavos: cfg.priceCentavos, status: 'pending', created_at: iso() });
        let intent;
        try {
            intent = await payments.create({ externalId: 'mirai-' + id, amountCentavos: cfg.priceCentavos, expiresInSeconds: cfg.intentTtl, metadata: { product: 'MIRAI', order_id: id } });
        } catch (e) {
            await db.patch('mirai_orders', { id }, { status: 'failed', note: String(e && e.message || e).slice(0, 300) });
            throw new HttpError(e && e.retryable ? 503 : 502, 'gateway', 'The payment gateway is not responding. Please try again in a few minutes.');
        }
        await db.patch('mirai_orders', { id }, { intent_id: intent.id, expires_at: intent.expiresAt });
        return { orderId: id, amountCentavos: cfg.priceCentavos, qrImage: intent.qrImageDataUrl, qrString: intent.qrString, expiresAt: intent.expiresAt };
    }

    async function poll(body) {
        const id = String(body.orderId || '');
        if (!UUID_RE.test(id)) throw new HttpError(400, 'bad_order', 'Unknown order.');
        let order = await db.one('mirai_orders', { id });
        if (!order) throw new HttpError(404, 'bad_order', 'Unknown order.');
        if (order.status === 'pending' && order.intent_id) {
            const it = await payments.get(order.intent_id);
            if (it.status === 'succeeded') {
                if (it.amountCentavos && it.amountCentavos !== order.amount_centavos) throw new HttpError(409, 'amount_mismatch', 'Payment amount does not match. Contact support.');
                await db.patchIf('mirai_orders', { id, status: 'pending' }, { status: 'paid', paid_at: iso() });
            } else if (['expired', 'canceled', 'failed'].includes(it.status)) {
                await db.patchIf('mirai_orders', { id, status: 'pending' }, { status: it.status });
            }
            order = await db.one('mirai_orders', { id });
        }
        if (order.status !== 'paid') return { status: order.status };
        const lic = await issueLicense(order);
        order = await db.one('mirai_orders', { id });
        const sent = order.emailed_at ? true : await emailOnce(order, lic);
        return { status: 'paid', key: lic.key, email: lic.email, emailed: !!sent };
    }

    async function activate(body) {
        const key = normKey(body.key), email = normEmail(body.email);
        const device = String(body.deviceId || '');
        if (!key || !EMAIL_RE.test(email)) throw new HttpError(400, 'bad_input', 'Enter your email and the 16-character key.');
        if (!/^[a-z0-9-]{16,64}$/i.test(device)) throw new HttpError(400, 'bad_device', 'This device could not be identified.');
        const lic = await db.one('mirai_licenses', { key });
        if (!lic || lic.email !== email) throw new HttpError(404, 'not_found', 'That email and key do not match. Check the email we sent you.');
        if (lic.revoked) throw new HttpError(403, 'revoked', 'This license is no longer active. Contact support.');
        const acts = await db.many('mirai_activations', { license_id: lic.id, active: true });
        let moved = false;
        if (!acts.some((a) => a.device_id === device)) {
            if (acts.length >= (lic.max_devices || 1)) {
                if ((lic.transfers_used || 0) >= cfg.maxTransfers) throw new HttpError(409, 'device_limit', cfg.maxTransfers > 0
                    ? 'This key is already used on another computer and has no moves left. Email ' + cfg.supportEmail + '.'
                    : 'This key is already activated on another computer. One key works on one computer only. Changing computers? Email ' + cfg.supportEmail + ' from the email you bought with.');
                if (!body.move) throw new HttpError(409, 'in_use', 'This key is active on another device. Move it to this device? (' + (cfg.maxTransfers - (lic.transfers_used || 0)) + ' moves left)');
                for (const a of acts) await db.patch('mirai_activations', { id: a.id }, { active: false, deactivated_at: iso() });
                await db.patch('mirai_licenses', { id: lic.id }, { transfers_used: (lic.transfers_used || 0) + 1 });
                moved = true;
            }
            await db.insert('mirai_activations', { id: crypto.randomUUID(), license_id: lic.id, device_id: device, label: String(body.label || '').slice(0, 120), active: true, activated_at: iso() });
        }
        const token = await sign({ v: 1, lic: lic.id, email: lic.email, key: lic.key.slice(-4), dev: device, iat: Math.floor(ms() / 1000) });
        return { token, moved, movesLeft: cfg.maxTransfers - (lic.transfers_used || 0) - (moved ? 1 : 0) };
    }

    // Daily background check from an activated app: is THIS device still the active one?
    // A device whose license moved elsewhere (or was refunded) locks itself on its next online start.
    async function status(body) {
        const lic = String(body.lic || ''), dev = String(body.dev || '');
        if (!UUID_RE.test(lic) || !/^[a-z0-9-]{16,64}$/i.test(dev)) throw new HttpError(400, 'bad_input', 'Bad request.');
        const l = await db.one('mirai_licenses', { id: lic });
        if (!l) return { active: false, reason: 'unknown' };
        if (l.revoked) return { active: false, reason: 'revoked' };
        const a = await db.one('mirai_activations', { license_id: lic, device_id: dev, active: true });
        if (!a) return { active: false, reason: 'moved' };
        // A signed note of this successful check (server time). During the refund period the app needs a
        // fresh one every 7 days; one dated after the period ends frees it to run offline for good.
        // v: 2 so it can never pass as a license token (those are v: 1).
        return { active: true, now: iso(), proof: await sign({ v: 2, t: 'chk', lic, dev, at: Math.floor(ms() / 1000) }) };
    }

    async function resend(body) {
        const email = normEmail(body.email);
        if (!EMAIL_RE.test(email)) throw new HttpError(400, 'bad_email', 'Enter a valid email address.');
        const lics = (await db.many('mirai_licenses', { email })).filter((l) => !l.revoked);
        for (const l of lics) {
            if (l.resent_at && ms() - Date.parse(l.resent_at) < 10 * 60_000) continue;
            await db.patch('mirai_licenses', { id: l.id }, { resent_at: iso() });
            try { await mailer.send(licenseEmail(cfg, l, l.name)); } catch (e) { /* the answer below never reveals anything */ }
        }
        return { ok: true };
    }

    // ------------------------------------------------------------ refunds
    // 30-day money-back: the customer asks on the site, confirms from their email, and the refund
    // (price minus the cancellation fee) is sent to their GCash/bank by NextPay payout. The license is
    // revoked once the payout is accepted, so the app locks at its next online start.
    // The amount is never taken from the request: it is the order's own amount minus the fee.
    let bankCache = null;
    async function banks() {
        if (!payouts) throw new HttpError(503, 'refunds_off', 'Refunds are not available right now. Email ' + cfg.supportEmail + '.');
        if (!bankCache || ms() - bankCache.at > 3600_000) bankCache = { at: ms(), list: await payouts.banks() };
        return bankCache.list;
    }
    async function sha256(s) {
        const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
        return b64url(new Uint8Array(d));
    }
    function refundAmounts(order) {
        const amount = Math.max(0, (order.amount_centavos || 0) - cfg.refundFeeCentavos);
        return { refundCentavos: amount, feeCentavos: (order.amount_centavos || 0) - amount };
    }
    function refundDeadline(order) { return Date.parse(order.paid_at || order.created_at) + cfg.refundDays * 86400_000; }

    // NextPay lists e-wallets by company name; show the names people know, most used first.
    const FRIENDLY = { GXCHPHM2XXX: 'GCash (G-Xchange)', PAPHPHM1XXX: 'Maya', MYDBPHM2XXX: 'Maya Bank', SHPHPHM2XXX: 'ShopeePay' };
    const FIRST = ['GXCHPHM2XXX', 'PAPHPHM1XXX', 'BOPIPHMMXXX', 'BNORPHMMXXX', 'MBTCPHMMXXX', 'UBPHPHMMXXX', 'LANDPHMMXXX', 'PNBMPHMMXXX', 'RCBCPHMMXXX', 'SETCPHMMXXX'];
    async function refundInfo() {
        const list = (await banks()).map((b) => ({ code: b.code, name: FRIENDLY[b.code] || b.name }))
            .sort((x, y) => { const i = FIRST.indexOf(x.code), j = FIRST.indexOf(y.code); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || x.name.localeCompare(y.name); });
        return { refundCentavos: Math.max(0, cfg.priceCentavos - cfg.refundFeeCentavos), feeCentavos: cfg.refundFeeCentavos, days: cfg.refundDays,
            banks: list.map((b) => ({ code: b.code, name: b.name })) };
    }

    async function refundRequest(body) {
        const email = normEmail(body.email), key = normKey(body.key);
        const bankCode = String(body.bankCode || '').trim();
        const accountName = String(body.accountName || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        const accountNumber = String(body.accountNumber || '').replace(/[\s-]/g, '');
        if (!key || !EMAIL_RE.test(email)) throw new HttpError(400, 'bad_input', 'Enter the email you bought with and your license key.');
        if (accountName.length < 3 || !/^[\p{L} .,'-]+$/u.test(accountName)) throw new HttpError(400, 'bad_name', 'Enter the account name exactly as it appears on your GCash or bank account.');
        if (!/^\d{6,20}$/.test(accountNumber)) throw new HttpError(400, 'bad_number', 'Enter the account or mobile number using digits only.');
        const bank = (await banks()).find((b) => b.code === bankCode);
        if (!bank) throw new HttpError(400, 'bad_bank', 'Choose your bank or e-wallet from the list.');
        const lic = await db.one('mirai_licenses', { key });
        if (!lic || lic.email !== email) throw new HttpError(404, 'not_found', 'That email and key do not match. Check the email we sent you.');
        if (lic.revoked) throw new HttpError(409, 'already_refunded', 'This license was already refunded or cancelled.');
        const order = lic.order_id ? await db.one('mirai_orders', { id: lic.order_id }) : null;
        if (!order || order.status !== 'paid') throw new HttpError(409, 'not_refundable', 'This purchase cannot be refunded online. Email ' + cfg.supportEmail + '.');
        if (ms() > refundDeadline(order)) throw new HttpError(409, 'too_late', 'The ' + cfg.refundDays + '-day refund period for this purchase has ended.');
        const rows = await db.many('mirai_refunds', { order_id: order.id });
        if (rows.some((r) => ['sending', 'sent', 'failed'].includes(r.status))) throw new HttpError(409, 'in_progress', 'A refund for this purchase is already being processed. Email ' + cfg.supportEmail + ' if you have questions.');
        if (rows.some((r) => r.status === 'awaiting' && ms() - Date.parse(r.created_at) < 10 * 60_000)) throw new HttpError(429, 'wait', 'We already emailed you a confirmation link. Check your inbox (and spam), or try again in 10 minutes.');
        const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
        const { refundCentavos, feeCentavos } = refundAmounts(order);
        const id = crypto.randomUUID();
        await db.insert('mirai_refunds', { id, order_id: order.id, license_id: lic.id, email, amount_centavos: refundCentavos, fee_centavos: feeCentavos,
            bank_code: bank.code, bank_name: bank.name, account_name: accountName, account_number: accountNumber,
            status: 'awaiting', token_hash: await sha256(token), expires_at: new Date(ms() + cfg.refundLinkHours * 3600_000).toISOString(), created_at: iso() });
        await mailer.send(refundConfirmEmail(cfg, { email, name: lic.name, refundCentavos, feeCentavos, bankName: bank.name, accountName, accountNumber, link: cfg.siteUrl + 'refund?t=' + token }));
        return { ok: true, refundCentavos, feeCentavos };
    }

    async function refundConfirm(body) {
        const token = String(body.token || '');
        if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new HttpError(400, 'bad_link', 'This refund link is not valid. Request the refund again.');
        const r = await db.one('mirai_refunds', { token_hash: await sha256(token) });
        if (!r) throw new HttpError(404, 'bad_link', 'This refund link is not valid. Request the refund again.');
        if (r.status === 'sent') return { status: 'sent', amountCentavos: r.amount_centavos };
        if (r.status !== 'awaiting') return { status: r.status, amountCentavos: r.amount_centavos };
        if (ms() > Date.parse(r.expires_at)) throw new HttpError(410, 'expired', 'This link has expired. Request the refund again.');
        const order = await db.one('mirai_orders', { id: r.order_id });
        const lic = await db.one('mirai_licenses', { id: r.license_id });
        if (!order || order.status !== 'paid' || !lic || lic.revoked) throw new HttpError(409, 'not_refundable', 'This purchase cannot be refunded online. Email ' + cfg.supportEmail + '.');
        // Exactly one payout per refund: whoever flips awaiting -> sending wins.
        if (!await db.patchIf('mirai_refunds', { id: r.id, status: 'awaiting' }, { status: 'sending', confirmed_at: iso() })) {
            const now2 = await db.one('mirai_refunds', { id: r.id });
            return { status: now2.status, amountCentavos: r.amount_centavos };
        }
        let po;
        try {
            po = await payouts.send({ externalId: 'mirai-refund-' + r.id, amountCentavos: r.amount_centavos,
                bankCode: r.bank_code, accountName: r.account_name, accountNumber: r.account_number, memo: 'MIRAI refund' });
        } catch (e) {
            const msg = String(e && e.message || e).slice(0, 300);
            await db.patch('mirai_refunds', { id: r.id }, { status: 'failed', error: msg });
            try { await mailer.send(refundSupportEmail(cfg, r, msg)); } catch (e2) { /* logged in the row */ }
            return { status: 'failed', amountCentavos: r.amount_centavos,
                message: 'We could not send the refund automatically. Your license still works, and we will send your refund by hand within 3 business days.' };
        }
        await db.patch('mirai_refunds', { id: r.id }, { status: 'sent', payout_id: po.id || null, payout_status: po.status || null, sent_at: iso() });
        await db.patch('mirai_licenses', { id: lic.id }, { revoked: true });
        await db.patch('mirai_orders', { id: order.id }, { status: 'refunded', note: 'refund ' + r.id });
        try { await mailer.send(refundSentEmail(cfg, r)); } catch (e) { /* the screen already says it */ }
        return { status: 'sent', amountCentavos: r.amount_centavos };
    }

    // Per-caller limits (per hour, keyed by a hash of the caller's IP, never the raw IP).
    // Generous for real use, tight enough that nobody can spam emails, payment QRs or guesses.
    const LIMITS = { start: 12, poll: 1500, activate: 20, status: 120, resend: 6, price: 600, refund_info: 120, refund_request: 6, refund_confirm: 30 };
    const rate = deps.rate || null;
    async function limit(action, ip) {
        if (!rate || !LIMITS[action]) return;
        let ok = true;
        try { ok = await rate.hit(action + ':' + await sha256('mirai|' + (ip || 'unknown')), LIMITS[action], 3600); }
        catch (e) { console.error('[mirai-license] rate limiter unavailable, allowing', String(e && e.message || e).slice(0, 120)); }   // never lock real buyers out
        if (!ok) throw new HttpError(429, 'slow_down', 'Too many requests from this connection. Please wait a while and try again.');
    }

    async function handle(action, body, ctx) {
        if (!LIMITS[action]) throw new HttpError(400, 'bad_action', 'Unknown action.');
        await limit(action, ctx && ctx.ip);
        if (action === 'start') return start(body || {});
        if (action === 'poll') return poll(body || {});
        if (action === 'activate') return activate(body || {});
        if (action === 'resend') return resend(body || {});
        if (action === 'status') return status(body || {});
        if (action === 'price') return { amountCentavos: cfg.priceCentavos };
        if (action === 'refund_info') return refundInfo();
        if (action === 'refund_request') return refundRequest(body || {});
        if (action === 'refund_confirm') return refundConfirm(body || {});
        throw new HttpError(400, 'bad_action', 'Unknown action.');
    }
    return { handle, start, poll, activate, resend, status, refundRequest, refundConfirm, cfg, peso };
}

// PostgREST adapter (service role) — the production `db` for createService.
export function restDb(url, serviceKey) {
    const base = url.replace(/\/+$/, '') + '/rest/v1/';
    const H = { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' };
    function q(filter) {
        const p = [];
        for (const [k, v] of Object.entries(filter || {})) {
            if (k === 'created_after') p.push('created_at=gt.' + encodeURIComponent(v));
            else if (v === null) p.push(k + '=is.null');
            else if (typeof v === 'boolean') p.push(k + '=is.' + v);
            else p.push(k + '=eq.' + encodeURIComponent(v));
        }
        return p.join('&');
    }
    async function call(method, path, body, extra) {
        const r = await fetch(base + path, { method, headers: Object.assign({}, H, extra || {}), body: body ? JSON.stringify(body) : undefined });
        const t = await r.text();
        if (!r.ok) throw new Error('db ' + r.status + ': ' + t.slice(0, 200));
        return t ? JSON.parse(t) : null;
    }
    return {
        async one(t, f) { const r = await call('GET', t + '?' + q(f) + '&limit=1'); return r && r[0] || null; },
        async many(t, f) { return (await call('GET', t + '?' + q(f) + '&order=created_at.asc')) || []; },
        async count(t, f) { const r = await call('GET', t + '?select=id&' + q(f)); return (r || []).length; },
        async insert(t, row) { const r = await call('POST', t, row, { Prefer: 'return=representation' }); return r[0]; },
        async patch(t, f, patch) { await call('PATCH', t + '?' + q(f), patch, { Prefer: 'return=minimal' }); },
        async patchIf(t, f, patch) { const r = await call('PATCH', t + '?' + q(f), patch, { Prefer: 'return=representation' }); return (r || []).length > 0; }
    };
}
// Rate limiter backed by the mirai_rate_hit() SQL function (atomic: one row per bucket, fixed window).
export function restRate(url, serviceKey) {
    const H = { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' };
    return {
        async hit(bucket, max, windowSeconds) {
            const r = await fetch(url.replace(/\/+$/, '') + '/rest/v1/rpc/mirai_rate_hit', { method: 'POST', headers: H,
                body: JSON.stringify({ p_bucket: bucket, p_max: max, p_window_seconds: windowSeconds }) });
            if (!r.ok) throw new Error('rate ' + r.status + ': ' + (await r.text()).slice(0, 120));
            return (await r.json()) === true;
        }
    };
}

// Resend (https://resend.com) — one POST per email.
export function resendMailer(apiKey, from) {
    return {
        async send(m) {
            const r = await fetch('https://api.resend.com/emails', {
                method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
                body: JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text })
            });
            if (!r.ok) throw new Error('email ' + r.status + ': ' + (await r.text()).slice(0, 200));
        }
    };
}
