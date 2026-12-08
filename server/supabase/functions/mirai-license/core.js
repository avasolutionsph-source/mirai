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

export function createService(deps) {
    const { db, payments, mailer, sign, now } = deps;
    const cfg = Object.assign({
        priceCentavos: 49900, maxDevices: 1, maxTransfers: 0, intentTtl: 900,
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
        return a ? { active: true } : { active: false, reason: 'moved' };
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

    async function handle(action, body) {
        if (action === 'start') return start(body || {});
        if (action === 'poll') return poll(body || {});
        if (action === 'activate') return activate(body || {});
        if (action === 'resend') return resend(body || {});
        if (action === 'status') return status(body || {});
        if (action === 'price') return { amountCentavos: cfg.priceCentavos };
        throw new HttpError(400, 'bad_action', 'Unknown action.');
    }
    return { handle, start, poll, activate, resend, status, cfg, peso };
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
