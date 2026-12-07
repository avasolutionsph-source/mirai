/* MIRAI — Transaction history: search, filter, void, reprint. */
(function () {
    'use strict';
    var f = { q: '', when: 'today', from: '', to: '', type: '', method: '', status: '' };
    var limit = 60;

    function bounds() {
        var today = Store.startOfDay(new Date());
        if (f.when === 'today') return [today, Store.addDays(today, 1)];
        if (f.when === 'yesterday') return [Store.addDays(today, -1), today];
        if (f.when === '7d') return [Store.addDays(today, -6), Store.addDays(today, 1)];
        if (f.when === '30d') return [Store.addDays(today, -29), Store.addDays(today, 1)];
        if (f.when === 'custom') {
            var a = f.from ? Store.parseDay(f.from) : new Date(2000, 0, 1), b = f.to ? Store.addDays(Store.parseDay(f.to), 1) : Store.addDays(today, 1);
            return [a, b];
        }
        return [new Date(2000, 0, 1), new Date(2999, 0, 1)];
    }
    function filtered() {
        var b = bounds(), q = f.q.toLowerCase().trim();
        return Store.data().orders.filter(function (o) {
            var t = new Date(o.at);
            if (t < b[0] || t >= b[1]) return false;
            if (f.type && o.type !== f.type) return false;
            if (f.method && o.payment.method !== f.method) return false;
            if (f.status && o.status !== f.status) return false;
            if (q) {
                var hay = [Store.orderNo(o), String(o.no), o.customer, o.table, o.by, o.payment.ref].concat(o.items.map(function (i) { return i.name; })).join(' ').toLowerCase();
                if (hay.indexOf(q.replace(/^#0*/, '')) === -1 && hay.indexOf(q) === -1) return false;
            }
            return true;
        }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    }

    Views.transactions = {
        nav: 'Transactions', title: 'Transactions', icon: 'transactions', sub: 'Search, reprint or void a sale',
        render: function (root, top) {
            top.innerHTML = App.isOwner() ? '<button class="btn" id="txCsv">' + UI.icon('download', 16) + ' Export CSV</button>' : '';
            root.innerHTML = '<div class="card filters">' +
                '<div class="search grow">' + UI.icon('search') + '<input id="txQ" type="search" placeholder="Order no., customer, item, ref no.…" value="' + UI.esc(f.q) + '"></div>' +
                sel('txWhen', 'when', [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['all', 'All time'], ['custom', 'Custom dates']]) +
                '<span id="txCustom"' + (f.when === 'custom' ? '' : ' hidden') + ' class="dates"><input type="date" id="txFrom" value="' + f.from + '"> – <input type="date" id="txTo" value="' + f.to + '"></span>' +
                sel('txType', 'type', [['', 'All types']].concat(Store.TYPES.map(function (t) { return [t.id, t.label]; }))) +
                sel('txMethod', 'method', [['', 'All payments']].concat(Store.METHODS.map(function (t) { return [t.id, t.label]; }))) +
                sel('txStatus', 'status', [['', 'All status'], ['completed', 'Completed'], ['voided', 'Voided']]) +
                '</div><div id="txOut"></div>';
            UI.$('#txQ').addEventListener('input', function (e) { f.q = e.target.value; limit = 60; draw(); });
            [['txWhen', 'when'], ['txType', 'type'], ['txMethod', 'method'], ['txStatus', 'status']].forEach(function (x) {
                UI.$('#' + x[0]).addEventListener('change', function (e) { f[x[1]] = e.target.value; limit = 60; UI.$('#txCustom').hidden = f.when !== 'custom'; draw(); });
            });
            UI.$('#txFrom').addEventListener('change', function (e) { f.from = e.target.value; draw(); });
            UI.$('#txTo').addEventListener('change', function (e) { f.to = e.target.value; draw(); });
            var c = UI.$('#txCsv'); if (c) c.addEventListener('click', exportCsv);
            draw();
        },
        open: open
    };
    function sel(id, key, opts) {
        return '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (f[key] === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    }

    function draw() {
        var list = filtered(), done = list.filter(function (o) { return o.status === 'completed'; });
        var total = done.reduce(function (s, o) { return s + o.total; }, 0);
        var out = UI.$('#txOut');
        if (!out) return;
        out.innerHTML = '<div class="summary-strip"><span><b>' + list.length + '</b> transactions</span><span><b>' + done.length + '</b> completed</span><span>Total <b>' + UI.money(total) + '</b></span></div>' +
            (list.length ? '<div class="card flush"><div class="table-wrap"><table class="tbl"><thead><tr><th>Order</th><th>Date &amp; time</th><th>Type</th><th>Items</th><th>Payment</th><th class="r">Amount</th><th>Status</th><th>Cashier</th></tr></thead><tbody>' +
                list.slice(0, limit).map(function (o) {
                    var n = o.items.reduce(function (s, i) { return s + i.qty; }, 0);
                    return '<tr class="click' + (o.status === 'voided' ? ' voided' : '') + '" data-oid="' + o.id + '"><td><b>' + Store.orderNo(o) + '</b>' + (o.customer ? '<div class="muted xs">' + UI.esc(o.customer) + '</div>' : '') + '</td>' +
                        '<td>' + UI.esc(UI.dt(o.at)) + '</td><td>' + UI.typeLabel(o.type) + (o.table ? ' · T' + UI.esc(o.table) : '') + '</td><td>' + n + '</td>' +
                        '<td>' + UI.methodLabel(o.payment.method) + '</td><td class="r">' + UI.money(o.total) + '</td>' +
                        '<td>' + (o.status === 'voided' ? UI.chip('Voided', 'red') : UI.chip('Completed', 'green')) + '</td><td>' + UI.esc(o.by) + '</td></tr>';
                }).join('') + '</tbody></table></div></div>' +
                (list.length > limit ? '<div class="center"><button class="btn" id="txMore">Show more (' + (list.length - limit) + ' left)</button></div>' : '')
                : UI.empty('No transactions found', 'Change the dates or the filters.', 'transactions'));
        UI.$$('[data-oid]', out).forEach(function (tr) { tr.addEventListener('click', function () { open(tr.getAttribute('data-oid')); }); });
        var more = UI.$('#txMore'); if (more) more.addEventListener('click', function () { limit += 100; draw(); });
    }

    function open(id) {
        var o = Store.findOrder(id);
        if (!o) return;
        var m = UI.modal({
            title: 'Order ' + Store.orderNo(o), size: 'md',
            body: '<div class="receipt-preview">' + Print.receiptHtml(o) + '</div>' +
                (o.status === 'voided' ? '<div class="alert danger">' + UI.icon('alert') + '<span>Voided ' + UI.esc(UI.dt(o.voidedAt)) + ' by ' + UI.esc(o.voidBy) + (o.voidReason ? ' — ' + UI.esc(o.voidReason) : '') + '</span></div>' : ''),
            footer: (o.status !== 'voided' ? '<button class="btn btn-danger-ghost" id="oVoid">' + UI.icon('x', 16) + ' Void</button>' : '') +
                '<button class="btn" id="oKit">' + UI.icon('print', 16) + ' Kitchen slip</button><button class="btn btn-primary" id="oRe">' + UI.icon('print', 16) + ' Reprint</button>'
        });
        UI.$('#oRe', m.el).addEventListener('click', function () { Print.receipt(o, true); });
        UI.$('#oKit', m.el).addEventListener('click', function () { Print.kitchen(o); });
        var v = UI.$('#oVoid', m.el);
        if (v) v.addEventListener('click', function () { m.close(); voidFlow(o); });
    }

    function voidFlow(o) {
        var m = UI.modal({
            title: 'Void ' + Store.orderNo(o), size: 'sm',
            body: '<p class="muted">The sale is removed from every report and its stock is returned. ' +
                (o.payment.method === 'cash' ? 'Give back <b>' + UI.money(o.total) + '</b> from the drawer.' : 'Refund <b>' + UI.money(o.total) + '</b> through ' + UI.methodLabel(o.payment.method) + '.') + '</p>' +
                '<label>Reason<select id="vReason"><option>Wrong item / wrong order</option><option>Customer cancelled</option><option>Duplicate entry</option><option>Wrong payment method</option><option>Other</option></select></label>' +
                '<label>Details (optional)<input id="vNote" maxlength="80"></label>',
            footer: '<button class="btn" data-close>Cancel</button><button class="btn btn-danger" id="vOk">Void sale</button>'
        });
        UI.$('#vOk', m.el).addEventListener('click', function () {
            var reason = UI.$('#vReason', m.el).value + (UI.$('#vNote', m.el).value.trim() ? ' — ' + UI.$('#vNote', m.el).value.trim() : '');
            m.close();
            App.ownerOk('Voiding a sale needs the owner\'s PIN.').then(function (approver) {
                if (!approver) return;
                Store.voidOrder(o.id, reason + (approver.id !== App.user.id ? ' (approved by ' + approver.name + ')' : ''), App.user);
                UI.toast(Store.orderNo(o) + ' voided. Stock returned.', 'success');
                App.refresh();
            });
        });
    }

    function exportCsv() {
        var rows = [['Order no', 'Date', 'Time', 'Status', 'Type', 'Table', 'Customer', 'Item', 'Variant', 'Qty', 'Unit price', 'Line total', 'Unit cost', 'Order subtotal', 'Discount', 'Order total', 'Payment', 'Ref no', 'Cashier', 'Void reason']];
        filtered().slice().reverse().forEach(function (o) {
            o.items.forEach(function (it, i) {
                rows.push([Store.orderNo(o), Store.dayKey(o.at), UI.time(o.at), o.status, UI.typeLabel(o.type), o.table, o.customer, it.name, it.variant, it.qty, it.price, Store.r2(it.price * it.qty), it.cost,
                    i === 0 ? o.subtotal : '', i === 0 && o.discount ? o.discount.amount : '', i === 0 ? o.total : '', UI.methodLabel(o.payment.method), o.payment.ref, o.by, o.voidReason || '']);
            });
        });
        UI.download('mirai-transactions-' + Store.dayKey() + '.csv', UI.csv(rows), 'text/csv');
    }
})();
