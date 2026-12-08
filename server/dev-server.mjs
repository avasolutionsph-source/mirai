// Local stand-in for production: serves the landing page (/), the app (/app/), the download (/downloads/)
// and the license API (/api/mirai-license?action=...) using the REAL core.js with an in-memory database,
// a fake NextPay (pay with the "Simulate payment" button or POST /api/dev/pay) and an outbox instead of email.
//
//   node server/dev-server.mjs [port]     → http://127.0.0.1:8140/
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService, HttpError, makeSigner } from './supabase/functions/mirai-license/core.js';
import { memDb, fakePayments, fakePayouts, memRate } from './fakes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.argv[2] || process.env.PORT || 8140);
const BASE = `http://127.0.0.1:${PORT}`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.zip': 'application/zip', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

const db = memDb(), payments = fakePayments(), payouts = fakePayouts(), outbox = [];
const priv = existsSync(join(ROOT, 'secrets', 'mirai-signing-key.json'))
    ? readFileSync(join(ROOT, 'secrets', 'mirai-signing-key.json'), 'utf8') : null;
if (!priv) { console.error('Missing secrets/mirai-signing-key.json — run: node server/make-signing-key.mjs'); process.exit(1); }
const sign = await makeSigner(priv);
const svc = createService({
    payouts,
    rate: process.env.MIRAI_DEV_RATE ? memRate() : null,   // off by default: the test suites call from one IP many times an hour
    db, payments, sign,
    mailer: { async send(m) { outbox.push(m); await mkdir(join(ROOT, '.dev', 'outbox'), { recursive: true }); await writeFile(join(ROOT, '.dev', 'outbox', Date.now() + '.html'), m.html); } },
    config: { siteUrl: BASE + '/', appUrl: BASE + '/app/', supportEmail: 'support@mirai.local' }
});

// The same security headers the live site sends (dist/site/_headers, written by scripts/build_site.py),
// so every test runs under the real Content-Security-Policy. HSTS is left out on plain http.
const SEC_HEADERS = {};
try {
    let on = false;
    for (const line of readFileSync(join(ROOT, 'dist', 'site', '_headers'), 'utf8').split(/\r?\n/)) {
        if (/^\S/.test(line)) { on = line.trim() === '/*'; continue; }
        const m = on && line.match(/^\s+([\w-]+):\s*(.+)$/);
        if (m && m[1] !== 'Strict-Transport-Security') SEC_HEADERS[m[1]] = m[2].replace(/ upgrade-insecure-requests;?/, '');
    }
} catch { console.error('dist/site/_headers missing — run python scripts/build_site.py (testing without security headers)'); }

function devConfig(forApp) {
    return `window.MIRAI_CONFIG = Object.assign(window.MIRAI_CONFIG || {}, { API: ${JSON.stringify(BASE + '/api/mirai-license')}, DEV: true${forApp ? '' : `, APP_URL: ${JSON.stringify(BASE + '/app/')}, DOWNLOAD_URL: ${JSON.stringify(BASE + '/downloads/MIRAI-Setup.exe')}`} });\n`;
}
async function body(req) { let s = ''; for await (const c of req) s += c; try { return s ? JSON.parse(s) : {}; } catch { return {}; } }
function send(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }

http.createServer(async (req, res) => {
    const u = new URL(req.url, BASE);
    try {
        if (u.pathname === '/api/mirai-license') {
            if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
            try { return send(res, 200, await svc.handle(u.searchParams.get('action'), await body(req), { ip: req.socket.remoteAddress })); }
            catch (e) { return send(res, e instanceof HttpError ? e.status : 500, { error: e.code || 'server', message: e.message }); }
        }
        if (u.pathname === '/api/dev/pay') { const b = await body(req); return send(res, 200, { ok: payments.pay(b.orderId) }); }
        if (u.pathname === '/api/dev/expire') { const b = await body(req); return send(res, 200, { ok: payments.expire(b.orderId) }); }
        if (u.pathname === '/api/dev/outbox') return send(res, 200, outbox.map((m) => ({ to: m.to, subject: m.subject, text: m.text })));
        if (u.pathname === '/api/dev/db') return send(res, 200, db.T);
        // Tests: a license token as if activated `daysAgo` days ago (same signing key as the real service).
        if (u.pathname === '/api/dev/oldtoken') { const b = await body(req); const lic = db.T.mirai_licenses.find((l) => l.id === b.lic);
            return send(res, 200, { token: await sign({ v: 1, lic: b.lic, email: lic.email, key: lic.key.slice(-4), dev: b.dev, iat: Math.floor(Date.now() / 1000) - Math.round(b.daysAgo * 86400) }) }); }
        if (u.pathname === '/api/dev/payouts') return send(res, 200, payouts.sent);
        if (u.pathname === '/api/dev/payout-fail') { const b = await body(req); payouts.failNext(b.n || 1); return send(res, 200, { ok: true }); }
        // What support does when a customer changes computers (same as the SQL in sql/mirai-license-setup.sql).
        if (u.pathname === '/api/dev/free') {
            const b = await body(req), lic = db.T.mirai_licenses.find((l) => l.key === b.key);
            let n = 0; for (const a of db.T.mirai_activations) if (lic && a.license_id === lic.id && a.active) { a.active = false; a.deactivated_at = new Date().toISOString(); n++; }
            return send(res, 200, { freed: n });
        }
        if (u.pathname === '/js/config.js') { res.writeHead(200, { 'Content-Type': TYPES['.js'] }); return res.end(devConfig(false)); }
        if (u.pathname === '/app/js/config.js') {
            const real = await readFile(join(ROOT, 'app', 'js', 'config.js'), 'utf8');
            res.writeHead(200, { 'Content-Type': TYPES['.js'] }); return res.end(real + '\n' + devConfig(true));
        }
        let file;
        if (u.pathname.startsWith('/app/')) file = join(ROOT, 'app', normalize(decodeURIComponent(u.pathname.slice(5))).replace(/^([.][.][\\/])+/, ''));
        else file = join(ROOT, 'site', normalize(decodeURIComponent(u.pathname)).replace(/^([.][.][\\/])+/, ''));
        // clean URLs like Netlify: /features → features.html
        if (!extname(file) && existsSync(file + '.html')) file = file + '.html';
        else if (file.endsWith('\\') || file.endsWith('/') || !extname(file)) file = join(file, 'index.html');
        const data = await readFile(file);
        res.writeHead(200, Object.assign({}, SEC_HEADERS, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }));
        res.end(data);
    } catch (e) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found');
    }
}).listen(PORT, '127.0.0.1', () => console.log('MIRAI dev server on ' + BASE + '/'));
