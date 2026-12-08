// node server/core.test.mjs — license service rules, with the in-memory db and fake NextPay.
import { createService, makeSigner, normKey, newKey, KEY_ALPHABET } from './supabase/functions/mirai-license/core.js';
import { memDb, fakePayments } from './fakes.mjs';

let pass = 0, fail = 0;
const ok = (n, c, info) => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, '--', JSON.stringify(info)); } };
const rejects = async (p, code) => { try { await p; return false; } catch (e) { return e.code === code ? true : e.code || e.message; } };

const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const priv = await crypto.subtle.exportKey('jwk', kp.privateKey);
async function verify(token) {
    const [body, sig] = token.split('.');
    const b = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
    const good = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, b(sig), new TextEncoder().encode(body));
    return good ? JSON.parse(new TextDecoder().decode(b(body))) : null;
}
function setup(opts = {}) {
    const db = memDb(), pay = fakePayments(), mails = [];
    let failMail = opts.failMail || 0;
    const mailer = { async send(m) { if (failMail-- > 0) throw new Error('smtp down'); mails.push(m); } };
    return { db, pay, mails, svcP: makeSigner(priv).then((sign) => createService({ db, payments: pay, mailer, sign, config: Object.assign({ appUrl: 'https://x/app/', siteUrl: 'https://x/' }, opts.config || {}) })) };
}

console.log('keys');
{
    const keys = new Set(Array.from({ length: 2000 }, newKey));
    ok('2000 keys, all unique, MIRAI-XXXX-XXXX-XXXX-XXXX, no 0/O/1/I/L', keys.size === 2000 && [...keys].every((k) => /^MIRAI(-[2-9A-HJ-NP-Z]{4}){4}$/.test(k)), [...keys][0]);
    ok('normKey accepts lowercase, spaces, no dashes, no prefix', normKey(' mirai abcd-efgh jkmn pqrs ') === 'MIRAI-ABCD-EFGH-JKMN-PQRS' && normKey('ABCDEFGHJKMNPQRS') === 'MIRAI-ABCD-EFGH-JKMN-PQRS' && normKey('MIRAI-ABC') === '', KEY_ALPHABET.length);
}

console.log('buy: start → poll → paid → one license, one email');
{
    const { db, pay, mails, svcP } = setup(); const svc = await svcP;
    ok('bad email refused', await rejects(svc.handle('start', { email: 'nope' }), 'bad_email'));
    const s = await svc.handle('start', { email: ' Ana@Example.com ', name: 'Ana' });
    ok('start returns order + QR + ₱499', s.orderId && s.qrImage && s.amountCentavos === 49900, s);
    ok('order stored lowercased, pending, with intent', db.T.mirai_orders[0].email === 'ana@example.com' && db.T.mirai_orders[0].status === 'pending' && db.T.mirai_orders[0].intent_id, db.T.mirai_orders[0]);
    ok('poll before paying: pending, no key', (await svc.handle('poll', { orderId: s.orderId })).status === 'pending');
    pay.pay(s.orderId);
    const [a, b] = await Promise.all([svc.handle('poll', { orderId: s.orderId }), svc.handle('poll', { orderId: s.orderId })]);
    ok('two polls at once after paying: same key', a.status === 'paid' && a.key && a.key === b.key, [a, b]);
    const c = await svc.handle('poll', { orderId: s.orderId });
    ok('later poll: same key again', c.key === a.key);
    ok('exactly one license, one email to the buyer', db.T.mirai_licenses.length === 1 && mails.length === 1 && mails[0].to === 'ana@example.com' && mails[0].html.includes(a.key), mails.length);
    ok('order marked paid + emailed', db.T.mirai_orders[0].status === 'paid' && db.T.mirai_orders[0].emailed_at);
    ok('unknown / malformed order refused', await rejects(svc.handle('poll', { orderId: 'x' }), 'bad_order') && await rejects(svc.handle('poll', { orderId: crypto.randomUUID() }), 'bad_order'));
}

console.log('expired payment, email outage, rate limit');
{
    const { db, pay, mails, svcP } = setup({ failMail: 1 }); const svc = await svcP;
    const s = await svc.handle('start', { email: 'b@x.com' });
    pay.expire(s.orderId);
    ok('expired intent → expired, no license', (await svc.handle('poll', { orderId: s.orderId })).status === 'expired' && db.T.mirai_licenses.length === 0);
    const s2 = await svc.handle('start', { email: 'b@x.com' });
    pay.pay(s2.orderId);
    const p1 = await svc.handle('poll', { orderId: s2.orderId });
    ok('email fails: key still shown, emailed=false, error saved', p1.status === 'paid' && p1.key && p1.emailed === false && db.T.mirai_orders[1].email_error, p1);
    const p2 = await svc.handle('poll', { orderId: s2.orderId });
    ok('next poll retries the email and succeeds', p2.emailed === true && mails.length === 1, p2);
    for (let i = 0; i < 5; i++) await svc.handle('start', { email: 'spam@x.com' });
    ok('6th unpaid attempt within an hour refused', await rejects(svc.handle('start', { email: 'spam@x.com' }), 'too_many'));
}

console.log('default: one computer only, no self-service moves');
{
    const { pay, svcP } = setup(); const svc = await svcP;
    const s = await svc.handle('start', { email: 'd@x.com' }); pay.pay(s.orderId);
    const { key } = await svc.handle('poll', { orderId: s.orderId });
    await svc.handle('activate', { key, email: 'd@x.com', deviceId: 'dev-1111111111111111' });
    ok('same computer again: fine', !!(await svc.handle('activate', { key, email: 'd@x.com', deviceId: 'dev-1111111111111111' })).token);
    ok('another device: refused outright', await rejects(svc.handle('activate', { key, email: 'd@x.com', deviceId: 'dev-2222222222222222' }), 'device_limit'));
    ok('another device even with move=true: refused', await rejects(svc.handle('activate', { key, email: 'd@x.com', deviceId: 'dev-2222222222222222', move: true }), 'device_limit'));
}

console.log('activate: signed token, one device, limited moves (MIRAI_SELF_MOVES=3)');
{
    const { db, pay, svcP } = setup({ config: { maxTransfers: 3 } }); const svc = await svcP;
    const s = await svc.handle('start', { email: 'c@x.com' }); pay.pay(s.orderId);
    const { key } = await svc.handle('poll', { orderId: s.orderId });
    const devA = 'dev-aaaaaaaaaaaaaaaa', devB = 'dev-bbbbbbbbbbbbbbbb';
    ok('wrong email refused', await rejects(svc.handle('activate', { key, email: 'z@x.com', deviceId: devA }), 'not_found'));
    ok('wrong key refused', await rejects(svc.handle('activate', { key: 'MIRAI-AAAA-BBBB-CCCC-DDDD', email: 'c@x.com', deviceId: devA }), 'not_found'));
    const r = await svc.handle('activate', { key: key.toLowerCase().replace(/-/g, ' '), email: 'C@X.com', deviceId: devA });
    const p = await verify(r.token);
    ok('token signature valid, bound to the device + email', p && p.dev === devA && p.email === 'c@x.com' && p.key === key.slice(-4), p);
    ok('tampered token fails verification', (await verify(r.token.replace(/^./, (ch) => (ch === 'e' ? 'f' : 'e')))) === null);
    ok('same device again: fine, no move used', !(await svc.handle('activate', { key, email: 'c@x.com', deviceId: devA })).moved && db.T.mirai_activations.length === 1);
    ok('second device: asks to move', await rejects(svc.handle('activate', { key, email: 'c@x.com', deviceId: devB }), 'in_use'));
    const m = await svc.handle('activate', { key, email: 'c@x.com', deviceId: devB, move: true });
    ok('move: B active, A off, 2 moves left', m.moved && m.movesLeft === 2 && db.T.mirai_activations.filter((x) => x.active).map((x) => x.device_id).join() === devB, m);
    await svc.handle('activate', { key, email: 'c@x.com', deviceId: devA, move: true });
    await svc.handle('activate', { key, email: 'c@x.com', deviceId: devB, move: true });
    ok('after 3 moves: no more', await rejects(svc.handle('activate', { key, email: 'c@x.com', deviceId: devA, move: true }), 'device_limit'));
    const act = (dev) => svc.handle('status', { lic: db.T.mirai_licenses[0].id, dev });
    ok('status: current device active, moved-away device not', (await act(devB)).active === true && (await act(devA)).active === false && (await act(devA)).reason === 'moved');
    db.T.mirai_licenses[0].revoked = true;
    ok('status: revoked → inactive', (await act(devB)).reason === 'revoked');
    ok('revoked (refunded) key refused', await rejects(svc.handle('activate', { key, email: 'c@x.com', deviceId: devB }), 'revoked'));
}

console.log('resend');
{
    const { pay, mails, svcP } = setup(); const svc = await svcP;
    const s = await svc.handle('start', { email: 'd@x.com' }); pay.pay(s.orderId); await svc.handle('poll', { orderId: s.orderId });
    const n = mails.length;
    ok('unknown address: same "ok" answer, no email', (await svc.handle('resend', { email: 'who@x.com' })).ok === true && mails.length === n);
    await svc.handle('resend', { email: 'D@x.com' });
    ok('known address: key emailed again', mails.length === n + 1 && mails[n].to === 'd@x.com');
    await svc.handle('resend', { email: 'd@x.com' });
    ok('second resend within 10 minutes: skipped', mails.length === n + 1);
}

console.log('\n' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
