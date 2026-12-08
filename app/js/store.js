/* MIRAI — store.js
 * All data lives on this device (a file in the Windows app, localStorage in a browser; see kv.js). No server, no account, works offline.
 * Every business rule that touches money or stock is here, so the screens stay thin.
 */
window.Store = (function () {
    'use strict';
    var KEY = 'mirai_data_v1';
    var SNAP = 'mirai_snap_';
    var DEMO = false;          // + YYYY-MM-DD, one automatic copy per day, newest 3 kept
    var S = null;

    var EXPENSE_CATS = ['Ingredients', 'Utilities', 'Transportation', 'Rent', 'Salaries', 'Supplies', 'Other'];
    var METHODS = [
        { id: 'cash', label: 'Cash' }, { id: 'gcash', label: 'GCash' },
        { id: 'maya', label: 'Maya' }, { id: 'bank', label: 'Bank transfer' }
    ];
    var TYPES = [{ id: 'dine-in', label: 'Dine-in' }, { id: 'takeout', label: 'Takeout' }, { id: 'delivery', label: 'Delivery' }];
    var UNITS = ['pcs', 'g', 'kg', 'ml', 'L', 'pack', 'bottle', 'can', 'cup', 'box'];
    var OUT_REASONS = ['Spoiled', 'Used / consumed', 'Damaged', 'Adjustment', 'Other'];

    // ------------------------------------------------------------------ utils
    function uid(p) { return (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
    function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
    function r3(n) { return Math.round((Number(n) || 0) * 1000) / 1000; }
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function nowIso() { return new Date().toISOString(); }
    function dayKey(d) { d = d ? new Date(d) : new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
    function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
    function parseDay(s) { var p = String(s || '').split('-'); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); }

    // Local-only PIN hash. This is a convenience lock for a shared counter
    // device, not internet-grade security: the data never leaves this browser.
    function hashPin(pin) {
        var s = 'mirai|' + String(pin), h1 = 0x811c9dc5, h2 = 0x01000193;
        for (var i = 0; i < s.length; i++) {
            var c = s.charCodeAt(i);
            h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
            h2 = Math.imul(h2 + c, 2246822519) >>> 0;
        }
        return ('0000000' + h1.toString(16)).slice(-8) + ('0000000' + h2.toString(16)).slice(-8);
    }

    // ------------------------------------------------------------ persistence
    function blank() {
        return {
            v: 1,
            settings: {
                bizName: '', logo: '', address: '', contact: '', email: '', tin: '',
                footer: 'Thank you! Please come again.', paper: '58', lowDefault: 5,
                autoKitchenSlip: false
            },
            users: [], categories: [], products: [], stock: [], stockMoves: [],
            orders: [], expenses: [], shifts: [], seq: { order: 1 },
            createdAt: nowIso()
        };
    }
    function migrate(d) {
        var b = blank();
        Object.keys(b).forEach(function (k) { if (d[k] == null) d[k] = b[k]; });
        Object.keys(b.settings).forEach(function (k) { if (d.settings[k] == null) d.settings[k] = b.settings[k]; });
        if (!d.seq || !d.seq.order) d.seq = { order: (d.orders.length || 0) + 1 };
        return d;
    }
    function load() {
        try { var raw = KV.get(KEY); S = raw ? migrate(JSON.parse(raw)) : null; }
        catch (e) { S = null; }
        return S;
    }
    function init() { S = blank(); return S; }
    function data() { return S; }
    function save() {
        var ok = false;
        try { ok = KV.set(KEY, JSON.stringify(S)); } catch (e) { ok = false; }
        if (!ok) {
            if (window.UI) UI.toast(KV.durable ? 'Could not save to this computer. Check free disk space, then try again.' : 'This device is out of storage. Download a backup, then remove old product photos.', 'error');
            return false;
        }
        snapshot();
        return true;
    }
    // Demo (`?demo=1`): its own storage slot, no daily copies, never touches the real data.
    function useDemo() { DEMO = true; KEY = 'mirai_demo_v1'; KV.remove(KEY); }
    function snapshot() {
        if (DEMO) return;
        var k = SNAP + dayKey();
        try {
            if (localStorage.getItem(k)) return;
            localStorage.setItem(k, JSON.stringify(S));
        } catch (e) { return; }
        snapshots().slice(3).forEach(function (s) { try { localStorage.removeItem(s.key); } catch (e) {} });
    }
    function snapshots() {
        var out = [];
        try {
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (k && k.indexOf(SNAP) === 0) out.push({ key: k, day: k.slice(SNAP.length), size: (localStorage.getItem(k) || '').length });
            }
        } catch (e) {}
        return out.sort(function (a, b) { return a.day < b.day ? 1 : -1; });
    }
    function restoreSnapshot(key) {
        var raw = localStorage.getItem(key);
        if (!raw) return false;
        return importData(JSON.parse(raw));
    }
    function exportData() { return JSON.stringify({ app: 'MIRAI', exportedAt: nowIso(), data: S }, null, 1); }
    function importData(obj) {
        var d = obj && obj.data ? obj.data : obj;
        if (!d || typeof d !== 'object' || !Array.isArray(d.orders) || !Array.isArray(d.users) || !d.settings) return false;
        S = migrate(d);
        return save();
    }
    function wipe() {
        try {
            KV.remove(KEY);
            snapshots().forEach(function (s) { localStorage.removeItem(s.key); });
            localStorage.removeItem('mirai_cart');
        } catch (e) {}
        S = null;
    }
    function bytesUsed() {
        var n = 0;
        try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } } catch (e) {}
        return n * 2;
    }

    // ------------------------------------------------------------------ users
    function users() { return S.users; }
    function findUser(id) { return S.users.find(function (u) { return u.id === id; }) || null; }
    function addUser(name, role, pin) {
        var u = { id: uid('u_'), name: String(name).trim(), role: role === 'owner' ? 'owner' : 'cashier', pin: hashPin(pin), pinLen: String(pin).length, active: true, createdAt: nowIso() };
        S.users.push(u); save(); return u;
    }
    function setPin(user, pin) { user.pin = hashPin(pin); user.pinLen = String(pin).length; save(); }
    function checkPin(user, pin) { return !!user && user.active !== false && user.pin === hashPin(pin); }
    function userByPin(pin, roles) {
        var h = hashPin(pin);
        return S.users.find(function (u) { return u.active !== false && u.pin === h && (!roles || roles.indexOf(u.role) !== -1); }) || null;
    }
    function ownersActive() { return S.users.filter(function (u) { return u.role === 'owner' && u.active !== false; }).length; }

    // --------------------------------------------------------------- products
    function findProduct(id) { return S.products.find(function (p) { return p.id === id; }) || null; }
    function findStock(id) { return S.stock.find(function (s) { return s.id === id; }) || null; }
    function recipeCost(p) {
        return r2((p.recipe || []).reduce(function (sum, r) {
            var st = findStock(r.stockId); return sum + (st ? (Number(st.cost) || 0) * (Number(r.qty) || 0) : 0);
        }, 0));
    }
    // Cost of one unit sold: the variant's own cost, else the product's, else what its recipe costs.
    function productCost(p, v) {
        if (!p) return 0;
        if (v && v.cost !== '' && v.cost != null && Number(v.cost) > 0) return r2(v.cost);
        if (p.cost !== '' && p.cost != null && Number(p.cost) > 0) return r2(p.cost);
        return recipeCost(p);
    }
    // How many of this product the stock can still make (Infinity when it uses no stock).
    function canMake(p) {
        var best = Infinity;
        (p.recipe || []).forEach(function (r) {
            var st = findStock(r.stockId), q = Number(r.qty) || 0;
            if (!st || q <= 0) return;
            best = Math.min(best, Math.floor(Math.max(0, st.qty) / q + 1e-9));
        });
        return best;
    }

    // ------------------------------------------------------------------ stock
    function stockStatus(st) {
        var q = Number(st.qty) || 0, low = st.low != null && st.low !== '' ? Number(st.low) : Number(S.settings.lowDefault) || 0;
        return q <= 0 ? 'out' : (q <= low ? 'low' : 'ok');
    }
    function lowStock() { return S.stock.filter(function (s) { return !s.archived && stockStatus(s) !== 'ok'; }); }
    function stockMove(stockId, type, qty, note, by, ref, unitCost) {
        var st = findStock(stockId);
        if (!st) return null;
        var q = r3(Math.abs(Number(qty) || 0));
        if (!q) return null;
        var signed = (type === 'in' || type === 'void') ? q : -q;
        if (type === 'in' && Number(unitCost) > 0) {
            var have = Math.max(0, Number(st.qty) || 0);
            st.cost = r2(have > 0 ? (have * (Number(st.cost) || 0) + q * Number(unitCost)) / (have + q) : Number(unitCost));
        }
        st.qty = r3((Number(st.qty) || 0) + signed);
        var m = { id: uid('m_'), at: nowIso(), stockId: stockId, type: type, qty: signed, after: st.qty, note: note || '', by: by || '', ref: ref || '' };
        S.stockMoves.push(m);
        return m;
    }
    function needsFor(items) {
        var need = {};
        items.forEach(function (it) {
            var p = findProduct(it.pid);
            if (!p) return;
            (p.recipe || []).forEach(function (r) {
                var q = (Number(r.qty) || 0) * (Number(it.qty) || 0);
                if (q > 0) need[r.stockId] = (need[r.stockId] || 0) + q;
            });
        });
        return need;
    }
    // Stock that would go below zero if these lines were sold.
    function shortages(items) {
        var need = needsFor(items), out = [];
        Object.keys(need).forEach(function (id) {
            var st = findStock(id);
            if (st && (Number(st.qty) || 0) < need[id] - 1e-9) out.push({ name: st.name, have: st.qty, need: r3(need[id]), unit: st.unit });
        });
        return out;
    }

    // ----------------------------------------------------------------- orders
    function totals(items, discount) {
        var sub = r2(items.reduce(function (s, it) { return s + (Number(it.price) || 0) * (Number(it.qty) || 0); }, 0));
        var d = null, amt = 0;
        if (discount && Number(discount.value) > 0) {
            amt = discount.kind === 'pct' ? r2(sub * Number(discount.value) / 100) : r2(discount.value);
            amt = Math.min(amt, sub);
            d = { kind: discount.kind, value: Number(discount.value), label: discount.label || '', idNo: discount.idNo || '', amount: amt };
        }
        return { subtotal: sub, discount: d, total: r2(sub - amt) };
    }
    function orderNo(o) { return '#' + ('000' + o.no).slice(-4); }
    function findOrder(id) { return S.orders.find(function (o) { return o.id === id; }) || null; }

    function placeOrder(p) {
        var items = p.items.map(function (l) {
            var prod = findProduct(l.pid);
            var v = prod && l.vid ? (prod.variants || []).find(function (x) { return x.id === l.vid; }) : null;
            return {
                pid: l.pid, vid: l.vid || null, name: prod ? prod.name : l.name, variant: v ? v.name : '',
                category: prod ? prod.category : '', price: r2(v ? v.price : (prod ? prod.price : l.price)),
                cost: productCost(prod, v), qty: Math.max(1, Math.floor(Number(l.qty) || 1)), note: l.note || ''
            };
        });
        var t = totals(items, p.discount);
        var pay = p.payment || {};
        var sh = currentShift();
        var o = {
            id: uid('o_'), no: S.seq.order++, at: nowIso(),
            type: p.type || 'dine-in', table: p.table || '', customer: p.customer || '', phone: p.phone || '',
            address: p.address || '', note: p.note || '',
            items: items, subtotal: t.subtotal, discount: t.discount, total: t.total,
            payment: {
                method: pay.method || 'cash', ref: pay.ref || '',
                tendered: pay.method === 'cash' ? r2(pay.tendered) : t.total,
                change: pay.method === 'cash' ? r2(Math.max(0, r2(pay.tendered) - t.total)) : 0
            },
            status: 'completed', by: p.by ? p.by.name : '', byId: p.by ? p.by.id : '', shiftId: sh ? sh.id : null
        };
        var need = needsFor(items);
        Object.keys(need).forEach(function (id) { stockMove(id, 'sale', need[id], 'Order ' + orderNo(o), o.by, o.id); });
        S.orders.push(o);
        save();
        return o;
    }
    // Void = the sale never happened: it leaves every report and its stock comes back.
    function voidOrder(id, reason, by) {
        var o = findOrder(id);
        if (!o || o.status === 'voided') return null;
        o.status = 'voided'; o.voidedAt = nowIso(); o.voidReason = reason || ''; o.voidBy = by ? by.name : '';
        S.stockMoves.filter(function (m) { return m.ref === o.id && m.type === 'sale'; }).forEach(function (m) {
            stockMove(m.stockId, 'void', -m.qty, 'Void ' + orderNo(o), o.voidBy, o.id);
        });
        save();
        return o;
    }

    // ------------------------------------------------------------- cash drawer
    function currentShift() {
        for (var i = S.shifts.length - 1; i >= 0; i--) if (!S.shifts[i].closedAt) return S.shifts[i];
        return null;
    }
    function openShift(amount, by) {
        if (currentShift()) return currentShift();
        var sh = { id: uid('sh_'), openedAt: nowIso(), openedBy: by ? by.name : '', opening: r2(amount), moves: [] };
        S.shifts.push(sh); save(); return sh;
    }
    function cashMove(type, amount, note, by, expenseId) {
        var sh = currentShift();
        if (!sh) return null;
        var m = { id: uid('c_'), at: nowIso(), type: type === 'in' ? 'in' : 'out', amount: r2(Math.abs(amount)), note: note || '', by: by ? by.name : '', expenseId: expenseId || null };
        sh.moves.push(m); save(); return m;
    }
    function shiftSummary(sh) {
        var orders = S.orders.filter(function (o) { return o.shiftId === sh.id; });
        var done = orders.filter(function (o) { return o.status === 'completed'; });
        var byMethod = {};
        METHODS.forEach(function (m) { byMethod[m.id] = 0; });
        done.forEach(function (o) { byMethod[o.payment.method] = r2((byMethod[o.payment.method] || 0) + o.total); });
        var cin = r2(sh.moves.filter(function (m) { return m.type === 'in'; }).reduce(function (s, m) { return s + m.amount; }, 0));
        var cout = r2(sh.moves.filter(function (m) { return m.type === 'out'; }).reduce(function (s, m) { return s + m.amount; }, 0));
        var expected = r2(sh.opening + byMethod.cash + cin - cout);
        return {
            orders: done.length, voided: orders.length - done.length, sales: r2(done.reduce(function (s, o) { return s + o.total; }, 0)),
            byMethod: byMethod, cashIn: cin, cashOut: cout, expected: expected
        };
    }
    function closeShift(counted, note, by) {
        var sh = currentShift();
        if (!sh) return null;
        var sum = shiftSummary(sh);
        sh.closedAt = nowIso(); sh.closedBy = by ? by.name : '';
        sh.counted = r2(counted); sh.expected = sum.expected; sh.diff = r2(sh.counted - sum.expected); sh.note = note || '';
        sh.summary = sum;
        save(); return sh;
    }

    // --------------------------------------------------------------- expenses
    function addExpense(e, by) {
        var x = {
            id: uid('e_'), date: e.date || dayKey(), category: e.category || 'Other', amount: r2(e.amount), note: e.note || '',
            by: by ? by.name : '', at: nowIso(), drawer: !!e.drawer
        };
        if (x.drawer) {
            var m = cashMove('out', x.amount, 'Expense: ' + x.category + (x.note ? ' — ' + x.note : ''), by, x.id);
            if (!m) x.drawer = false;
        }
        S.expenses.push(x); save(); return x;
    }
    function deleteExpense(id) {
        var i = S.expenses.findIndex(function (e) { return e.id === id; });
        if (i < 0) return;
        var sh = currentShift();
        if (sh) sh.moves = sh.moves.filter(function (m) { return m.expenseId !== id; });
        S.expenses.splice(i, 1); save();
    }

    // ---------------------------------------------------------------- reports
    function range(kind, ref) {
        ref = ref ? new Date(ref) : new Date();
        var from, to, prev, y = ref.getFullYear(), m = ref.getMonth();
        if (kind === 'week') {
            from = startOfDay(ref); from = addDays(from, -((from.getDay() + 6) % 7));
            to = addDays(from, 7); prev = addDays(from, -7);
        } else if (kind === 'month') {
            from = new Date(y, m, 1); to = new Date(y, m + 1, 1); prev = new Date(y, m - 1, 1);
        } else if (kind === 'year') {
            from = new Date(y, 0, 1); to = new Date(y + 1, 0, 1); prev = new Date(y - 1, 0, 1);
        } else {
            kind = 'day'; from = startOfDay(ref); to = addDays(from, 1); prev = addDays(from, -1);
        }
        // `prev.same`: the previous period cut to the same length as what has passed of this one,
        // so the 7th of this month is compared with the first 7 days of last month, not all of it.
        var now = Date.now(), elapsed = (now > from.getTime() && now < to.getTime()) ? now - from.getTime() : to.getTime() - from.getTime();
        var same = new Date(Math.min(from.getTime(), prev.getTime() + elapsed));
        return { kind: kind, from: from, to: to, prev: { from: prev, to: from, same: same } };
    }
    function shift(kind, ref, dir) {
        var d = new Date(ref);
        if (kind === 'week') d = addDays(d, 7 * dir);
        else if (kind === 'month') d = new Date(d.getFullYear(), d.getMonth() + dir, 1);
        else if (kind === 'year') d = new Date(d.getFullYear() + dir, 0, 1);
        else d = addDays(d, dir);
        return d;
    }
    function inRange(iso, from, to) { var t = new Date(iso).getTime(); return t >= from.getTime() && t < to.getTime(); }

    function summary(from, to) {
        var out = {
            gross: 0, discounts: 0, net: 0, orders: 0, items: 0, cogs: 0, voided: 0, voidedAmount: 0,
            byMethod: {}, byType: {}, best: [], expenses: 0, expByCat: {}
        };
        METHODS.forEach(function (m) { out.byMethod[m.id] = { count: 0, amount: 0 }; });
        TYPES.forEach(function (t) { out.byType[t.id] = { count: 0, amount: 0 }; });
        var best = {};
        S.orders.forEach(function (o) {
            if (!inRange(o.at, from, to)) return;
            if (o.status !== 'completed') { out.voided++; out.voidedAmount += o.total; return; }
            out.orders++; out.gross += o.subtotal; out.discounts += o.discount ? o.discount.amount : 0; out.net += o.total;
            var bm = out.byMethod[o.payment.method] || (out.byMethod[o.payment.method] = { count: 0, amount: 0 });
            bm.count++; bm.amount += o.total;
            var bt = out.byType[o.type] || (out.byType[o.type] = { count: 0, amount: 0 });
            bt.count++; bt.amount += o.total;
            // the discount is spread over the lines by value, so best-seller sales add up to net sales
            var k = o.subtotal > 0 ? o.total / o.subtotal : 0;
            o.items.forEach(function (it) {
                out.items += it.qty; out.cogs += (Number(it.cost) || 0) * it.qty;
                var b = best[it.name] || (best[it.name] = { name: it.name, qty: 0, sales: 0 });
                b.qty += it.qty; b.sales += it.price * it.qty * k;
            });
        });
        S.expenses.forEach(function (e) {
            var d = parseDay(e.date);
            if (d < from || d >= to) return;
            out.expenses += e.amount; out.expByCat[e.category] = (out.expByCat[e.category] || 0) + e.amount;
        });
        ['gross', 'discounts', 'net', 'cogs', 'voidedAmount', 'expenses'].forEach(function (k2) { out[k2] = r2(out[k2]); });
        Object.keys(out.byMethod).forEach(function (k2) { out.byMethod[k2].amount = r2(out.byMethod[k2].amount); });
        Object.keys(out.byType).forEach(function (k2) { out.byType[k2].amount = r2(out.byType[k2].amount); });
        out.best = Object.keys(best).map(function (k2) { best[k2].sales = r2(best[k2].sales); return best[k2]; })
            .sort(function (a, b) { return b.sales - a.sales || b.qty - a.qty; });
        out.grossProfit = r2(out.net - out.cogs);
        out.operating = r2(out.grossProfit - out.expenses);
        out.margin = out.net > 0 ? Math.round(out.grossProfit / out.net * 1000) / 10 : 0;
        out.avg = out.orders ? r2(out.net / out.orders) : 0;
        return out;
    }

    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    // Net sales per bucket. kind: day (hours) | week (7 days) | month (days) | year (months) | last7
    function series(kind, ref) {
        ref = ref ? new Date(ref) : new Date();
        var buckets = [], today = dayKey(), i, r;
        if (kind === 'last7') {
            var end = startOfDay(ref);
            for (i = 6; i >= 0; i--) {
                var d = addDays(end, -i);
                buckets.push({ label: DOW[d.getDay()], from: d, to: addDays(d, 1), current: dayKey(d) === today });
            }
        } else if (kind === 'day') {
            r = range('day', ref);
            for (i = 0; i < 24; i++) {
                var h = new Date(r.from); h.setHours(i);
                buckets.push({ label: (i % 12 || 12) + (i < 12 ? 'a' : 'p'), from: h, to: new Date(h.getTime() + 3600000), current: false });
            }
        } else if (kind === 'week') {
            r = range('week', ref);
            for (i = 0; i < 7; i++) { var wd = addDays(r.from, i); buckets.push({ label: DOW[wd.getDay()], from: wd, to: addDays(wd, 1), current: dayKey(wd) === today }); }
        } else if (kind === 'month') {
            r = range('month', ref);
            for (var md = new Date(r.from); md < r.to; md = addDays(md, 1)) buckets.push({ label: String(md.getDate()), from: new Date(md), to: addDays(md, 1), current: dayKey(md) === today });
        } else {
            r = range('year', ref);
            for (i = 0; i < 12; i++) {
                var mf = new Date(r.from.getFullYear(), i, 1);
                buckets.push({ label: MONTHS[i], from: mf, to: new Date(r.from.getFullYear(), i + 1, 1), current: mf.getMonth() === new Date().getMonth() && mf.getFullYear() === new Date().getFullYear() });
            }
        }
        var lo = buckets[0].from.getTime(), hi = buckets[buckets.length - 1].to.getTime();
        buckets.forEach(function (b) { b.value = 0; b.count = 0; });
        S.orders.forEach(function (o) {
            if (o.status !== 'completed') return;
            var t = new Date(o.at).getTime();
            if (t < lo || t >= hi) return;
            for (var j = 0; j < buckets.length; j++) {
                if (t >= buckets[j].from.getTime() && t < buckets[j].to.getTime()) { buckets[j].value += o.total; buckets[j].count++; break; }
            }
        });
        buckets.forEach(function (b) { b.value = r2(b.value); });
        return buckets;
    }

    // ------------------------------------------------------------- sample data
    function seedSample(owner) {
        var now = nowIso();
        S.users.push({ id: uid('u_'), name: 'Cashier', role: 'cashier', pin: hashPin('1111'), pinLen: 4, active: true, createdAt: now });
        S.categories = ['Coffee', 'Non-Coffee', 'Rice Meals', 'Snacks'];
        function st(name, unit, qty, cost, low) { var s = { id: uid('s_'), name: name, unit: unit, qty: qty, cost: cost, low: low, createdAt: now }; S.stock.push(s); return s.id; }
        var beans = st('Coffee beans', 'g', 2500, 1.2, 500), milk = st('Fresh milk', 'ml', 8000, 0.11, 2000),
            cups = st('16oz cups', 'pcs', 180, 4.5, 50), matcha = st('Matcha powder', 'g', 400, 3.2, 100),
            rice = st('Rice', 'g', 9000, 0.06, 2000), chicken = st('Chicken (portion)', 'pcs', 40, 38, 10),
            fries = st('Frozen fries', 'g', 3000, 0.22, 800), syrup = st('Condensed milk', 'ml', 900, 0.15, 400);
        function pr(name, cat, price, cost, recipe, variants) {
            S.products.push({ id: uid('p_'), name: name, category: cat, price: price, cost: cost, photo: '', active: true,
                variants: (variants || []).map(function (v) { return { id: uid('v_'), name: v[0], price: v[1], cost: v[2] || '' }; }),
                recipe: recipe || [], createdAt: now });
        }
        pr('Spanish Latte', 'Coffee', 140, '', [{ stockId: beans, qty: 18 }, { stockId: milk, qty: 180 }, { stockId: syrup, qty: 30 }, { stockId: cups, qty: 1 }], [['12 oz', 140], ['16 oz', 160]]);
        pr('Americano', 'Coffee', 110, '', [{ stockId: beans, qty: 18 }, { stockId: cups, qty: 1 }], [['Hot', 110], ['Iced', 120]]);
        pr('Caramel Macchiato', 'Coffee', 155, '', [{ stockId: beans, qty: 18 }, { stockId: milk, qty: 200 }, { stockId: cups, qty: 1 }]);
        pr('Iced Matcha', 'Non-Coffee', 150, '', [{ stockId: matcha, qty: 8 }, { stockId: milk, qty: 200 }, { stockId: cups, qty: 1 }]);
        pr('Chocolate', 'Non-Coffee', 120, 32, [{ stockId: milk, qty: 200 }, { stockId: cups, qty: 1 }]);
        pr('Chicken Rice Meal', 'Rice Meals', 189, '', [{ stockId: chicken, qty: 1 }, { stockId: rice, qty: 200 }]);
        pr('Tapsilog', 'Rice Meals', 175, 78, [{ stockId: rice, qty: 200 }]);
        pr('French Fries', 'Snacks', 95, '', [{ stockId: fries, qty: 150 }], [['Regular', 95], ['Large', 135]]);
        pr('Clubhouse Sandwich', 'Snacks', 165, 70, []);

        // 30 days of history (no stock moves: today's counts above are the starting counts)
        var cashier = S.users[S.users.length - 1], people = [owner, cashier], seed = 7;
        function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
        for (var d = 29; d >= 1; d--) {
            var day = addDays(startOfDay(new Date()), -d), n = 10 + Math.floor(rnd() * 14) + (day.getDay() === 6 ? 8 : 0);
            for (var k = 0; k < n; k++) {
                var at = new Date(day); at.setHours(7 + Math.floor(rnd() * 13), Math.floor(rnd() * 60));
                var lines = [], cnt = 1 + Math.floor(rnd() * 3);
                for (var j = 0; j < cnt; j++) {
                    var p = S.products[Math.floor(rnd() * S.products.length)], v = p.variants.length ? p.variants[Math.floor(rnd() * p.variants.length)] : null;
                    lines.push({ pid: p.id, vid: v ? v.id : null, name: p.name, variant: v ? v.name : '', category: p.category,
                        price: v ? v.price : p.price, cost: productCost(p, v), qty: 1 + (rnd() < 0.2 ? 1 : 0), note: '' });
                }
                var disc = rnd() < 0.08 ? { kind: 'pct', value: 20, label: 'Senior Citizen' } : null;
                var t = totals(lines, disc), mr = rnd(), method = mr < 0.62 ? 'cash' : (mr < 0.85 ? 'gcash' : (mr < 0.95 ? 'maya' : 'bank'));
                var tr = rnd(), type = tr < 0.55 ? 'dine-in' : (tr < 0.88 ? 'takeout' : 'delivery');
                var tendered = method === 'cash' ? Math.ceil(t.total / 100) * 100 : t.total;
                var by = people[Math.floor(rnd() * 2)];
                S.orders.push({ id: uid('o_'), no: S.seq.order++, at: at.toISOString(), type: type, table: type === 'dine-in' ? String(1 + Math.floor(rnd() * 8)) : '',
                    customer: '', phone: '', address: '', note: '', items: lines, subtotal: t.subtotal, discount: t.discount, total: t.total,
                    payment: { method: method, ref: method === 'cash' ? '' : String(100000 + Math.floor(rnd() * 899999)), tendered: tendered, change: r2(tendered - t.total) },
                    status: rnd() < 0.015 ? 'voided' : 'completed', by: by.name, byId: by.id, shiftId: null });
            }
            if (d % 3 === 0) S.expenses.push({ id: uid('e_'), date: dayKey(day), category: 'Ingredients', amount: 900 + Math.round(rnd() * 1400), note: 'Market run', by: owner.name, at: day.toISOString(), drawer: false });
            if (d % 7 === 2) S.expenses.push({ id: uid('e_'), date: dayKey(day), category: 'Transportation', amount: 150 + Math.round(rnd() * 200), note: 'Delivery rider', by: owner.name, at: day.toISOString(), drawer: false });
            if (d === 15) S.expenses.push({ id: uid('e_'), date: dayKey(day), category: 'Utilities', amount: 4850, note: 'Electricity', by: owner.name, at: day.toISOString(), drawer: false });
        }
        save();
    }

    return {
        EXPENSE_CATS: EXPENSE_CATS, METHODS: METHODS, TYPES: TYPES, UNITS: UNITS, OUT_REASONS: OUT_REASONS, MONTHS: MONTHS,
        uid: uid, r2: r2, r3: r3, dayKey: dayKey, parseDay: parseDay, startOfDay: startOfDay, addDays: addDays, hashPin: hashPin,
        load: load, init: init, useDemo: useDemo, isDemo: function () { return DEMO; }, data: data, save: save, snapshots: snapshots, restoreSnapshot: restoreSnapshot,
        exportData: exportData, importData: importData, wipe: wipe, bytesUsed: bytesUsed,
        users: users, findUser: findUser, addUser: addUser, setPin: setPin, checkPin: checkPin, userByPin: userByPin, ownersActive: ownersActive,
        findProduct: findProduct, findStock: findStock, productCost: productCost, recipeCost: recipeCost, canMake: canMake,
        stockStatus: stockStatus, lowStock: lowStock, stockMove: stockMove, shortages: shortages,
        totals: totals, orderNo: orderNo, findOrder: findOrder, placeOrder: placeOrder, voidOrder: voidOrder,
        currentShift: currentShift, openShift: openShift, cashMove: cashMove, shiftSummary: shiftSummary, closeShift: closeShift,
        addExpense: addExpense, deleteExpense: deleteExpense,
        range: range, shift: shift, summary: summary, series: series, seedSample: seedSample
    };
})();
