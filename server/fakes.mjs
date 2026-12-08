// In-memory stand-ins for the database and NextPay — used by the dev server and the tests.
// ---------------------------------------------------------------- in-memory db
export function memDb() {
    const T = { mirai_orders: [], mirai_licenses: [], mirai_activations: [], mirai_refunds: [] };
    const UNIQUE = { mirai_licenses: ['key', 'order_id'] };
    const match = (r, f) => Object.entries(f || {}).every(([k, v]) => k === 'created_after' ? r.created_at > v : (v === null ? r[k] == null : r[k] === v));
    return {
        T,
        async one(t, f) { return structuredClone(T[t].find((r) => match(r, f)) || null); },
        async many(t, f) { return structuredClone(T[t].filter((r) => match(r, f))); },
        async count(t, f) { return T[t].filter((r) => match(r, f)).length; },
        async insert(t, row) {
            for (const u of UNIQUE[t] || []) if (row[u] != null && T[t].some((r) => r[u] === row[u])) throw new Error('duplicate ' + u);
            T[t].push(structuredClone(row)); return structuredClone(row);
        },
        async patch(t, f, p) { T[t].filter((r) => match(r, f)).forEach((r) => Object.assign(r, p)); },
        async patchIf(t, f, p) { const rows = T[t].filter((r) => match(r, f)); rows.forEach((r) => Object.assign(r, p)); return rows.length > 0; }
    };
}
// Fake NextPay payouts for refunds. `fail` makes the next N sends throw (gateway down / insufficient funds).
export function fakePayouts(opts = {}) {
    const sent = []; let fail = opts.fail || 0;
    return {
        sent,
        failNext(n) { fail = n; },
        async banks() { return [{ code: 'GXCHPHM2XXX', name: 'G-Xchange' }, { code: 'BOPIPHMMXXX', name: 'BPI' }, { code: 'PAPHPHM1XXX', name: 'Maya' }]; },
        async send(a) {
            if (fail-- > 0) throw new Error('INSUFFICIENT_FUNDS');
            if (sent.some((x) => x.externalId === a.externalId)) return { id: 'po_' + a.externalId, status: 'published' };   // idempotent
            sent.push({ ...a }); return { id: 'po_' + a.externalId, status: 'published' };
        }
    };
}
export function memRate() {
    const B = new Map();
    return { B, async hit(bucket, max, win) { const now = Date.now(), b = B.get(bucket); if (!b || now - b.at > win * 1000) { B.set(bucket, { at: now, n: 1 }); return 1 <= max; } b.n++; return b.n <= max; } };
}
export function fakePayments() {
    const I = new Map();
    const qr = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29" shape-rendering="crispEdges"><rect width="29" height="29" fill="#fff"/>' +
        Array.from({ length: 29 * 29 }, (_, i) => ((i * 7919) % 13 < 6 ? `<rect x="${i % 29}" y="${Math.floor(i / 29)}" width="1" height="1"/>` : '')).join('') +
        '<rect x="1" y="1" width="7" height="7" fill="none" stroke="#000"/><rect x="21" y="1" width="7" height="7" fill="none" stroke="#000"/><rect x="1" y="21" width="7" height="7" fill="none" stroke="#000"/></svg>');
    return {
        I,
        async create(a) { const id = 'pi_' + a.externalId; const it = { id, status: 'pending', amountCentavos: a.amountCentavos, expiresAt: new Date(Date.now() + a.expiresInSeconds * 1000).toISOString(), qrImageDataUrl: qr, qrString: 'TEST-QRPH-' + a.externalId }; I.set(id, it); return { ...it }; },
        async get(id) { const it = I.get(id); if (!it) throw new Error('no intent'); return { ...it }; },
        pay(orderId) { const it = I.get('pi_mirai-' + orderId); if (it) it.status = 'succeeded'; return !!it; },
        expire(orderId) { const it = I.get('pi_mirai-' + orderId); if (it) it.status = 'expired'; return !!it; }
    };
}

