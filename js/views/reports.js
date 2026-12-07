/* MIRAI — Sales dashboard (daily/weekly/monthly/yearly) and profit monitoring. */
(function () {
    'use strict';
    var kind = 'day', ref = new Date();
    var KINDS = [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']];

    function label(k, d) {
        var r = Store.range(k, d);
        if (k === 'day') return UI.date(r.from) + ' (' + r.from.toLocaleDateString('en-PH', { weekday: 'long' }) + ')';
        if (k === 'week') return UI.date(r.from) + ' – ' + UI.date(Store.addDays(r.to, -1));
        if (k === 'month') return r.from.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
        return String(r.from.getFullYear());
    }
    function periodBar(k, d, id) {
        var isNow = Store.range(k, d).from.getTime() === Store.range(k, new Date()).from.getTime();
        return '<div class="period card" id="' + id + 'Bar"><div class="seg">' + KINDS.map(function (x) { return '<button data-k="' + x[0] + '" class="' + (x[0] === k ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
            '<div class="period-nav"><button class="icon-btn" data-dir="-1" aria-label="Previous">' + UI.icon('left') + '</button><b>' + UI.esc(label(k, d)) + '</b>' +
            '<button class="icon-btn" data-dir="1" aria-label="Next"' + (isNow ? ' disabled' : '') + '>' + UI.icon('right') + '</button>' +
            (isNow ? '' : '<button class="btn btn-sm" data-now>Today</button>') + '</div></div>';
    }
    function bindPeriod(id, cb) {
        var bar = document.getElementById(id + 'Bar');
        if (!bar) return;
        var curK = UI.$('.seg .on', bar).getAttribute('data-k');
        var st = bar._ref || null;
        UI.$$('[data-k]', bar).forEach(function (b) { b.addEventListener('click', function () { cb(b.getAttribute('data-k'), new Date()); }); });
        UI.$$('[data-dir]', bar).forEach(function (b) { b.addEventListener('click', function () { cb(curK, Store.shift(curK, bar.getAttribute('data-ref') ? new Date(bar.getAttribute('data-ref')) : new Date(), +b.getAttribute('data-dir'))); }); });
        var now = UI.$('[data-now]', bar); if (now) now.addEventListener('click', function () { cb(curK, new Date()); });
        return st;
    }

    Views.reports = {
        nav: 'Reports', title: 'Reports', icon: 'reports', sub: 'Sales and profit by day, week, month or year',
        periodBar: function (k, d, id) { return periodBar(k, d, id).replace('id="' + id + 'Bar"', 'id="' + id + 'Bar" data-ref="' + new Date(d).toISOString() + '"'); },
        bindPeriod: bindPeriod,
        render: function (root, top) {
            var r = Store.range(kind, ref), sum = Store.summary(r.from, r.to), prev = Store.summary(r.prev.from, r.prev.same);
            var ser = Store.series(kind, ref);
            if (kind === 'day') { // trim the empty night hours at both ends
                var first = ser.findIndex(function (b) { return b.value > 0; }), last = ser.length - 1 - ser.slice().reverse().findIndex(function (b) { return b.value > 0; });
                if (first >= 0) ser = ser.slice(Math.max(0, Math.min(first, 6)), Math.min(ser.length, Math.max(last + 1, 20)));
                else ser = ser.slice(6, 22);
            }
            top.innerHTML = '<button class="btn" id="rpCsv">' + UI.icon('download', 16) + ' CSV</button><button class="btn" id="rpPrint">' + UI.icon('print', 16) + ' Print summary</button>';
            var p = UI.pct(sum.net, prev.net);
            root.innerHTML = Views.reports.periodBar(kind, ref, 'rp') +
                '<div class="kpis">' +
                kpi('Net sales', UI.money(sum.net), p === null ? 'No sales in the previous period' : (p >= 0 ? '+' : '') + p + '% vs previous ' + ({ day: 'day', week: 'week', month: 'month', year: 'year' })[kind] + ' (same length)', p !== null && p < 0 ? 'down' : 'up') +
                kpi('Orders', sum.orders, 'Average ' + UI.money(sum.avg)) +
                kpi('Items sold', sum.items, sum.voided ? sum.voided + ' voided (' + UI.money(sum.voidedAmount) + ')' : 'No voids') +
                kpi('Discounts given', UI.money(sum.discounts), 'Gross sales ' + UI.money(sum.gross)) + '</div>' +
                '<div class="card"><div class="card-head"><h3>Sales</h3><span class="muted">' + UI.esc(label(kind, ref)) + '</span></div>' + UI.bars(ser, { highlight: kind === 'day' ? 'max' : 'current' }) + '</div>' +
                '<div class="rp-grid">' +
                '<div class="card"><div class="card-head"><h3>Profit monitoring</h3><span class="muted">Estimated</span></div>' +
                '<div class="pl">' +
                pl('Net sales', sum.net) + pl('Cost of goods sold', -sum.cogs, 'sub') +
                pl('Gross profit', sum.grossProfit, 'strong', sum.margin + '% margin') +
                pl('Operating expenses', -sum.expenses, 'sub') +
                pl('Operating income', sum.operating, 'total') + '</div>' +
                (Object.keys(sum.expByCat).length ? '<div class="muted xs pad-t">Expenses: ' + Object.keys(sum.expByCat).map(function (c) { return UI.esc(c) + ' ' + UI.money(sum.expByCat[c]); }).join(' · ') + '</div>' : '') +
                '<p class="muted xs pad-t">Cost of goods uses each product\'s cost (or its recipe cost) at the time of sale.</p></div>' +
                '<div class="card"><div class="card-head"><h3>By payment</h3></div>' + split(Store.METHODS, sum.byMethod, sum.net) +
                '<div class="card-head mt"><h3>By order type</h3></div>' + split(Store.TYPES, sum.byType, sum.net) + '</div>' +
                '</div>' +
                '<div class="card flush"><div class="card-head pad"><h3>Products sold</h3></div>' +
                (sum.best.length ? '<div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>Product</th><th class="r">Qty</th><th class="r">Sales</th><th class="r">Share</th></tr></thead><tbody>' +
                    sum.best.map(function (b, i) { return '<tr><td>' + (i + 1) + '</td><td>' + UI.esc(b.name) + '</td><td class="r">' + b.qty + '</td><td class="r">' + UI.money(b.sales) + '</td><td class="r">' + (sum.net ? Math.round(b.sales / sum.net * 1000) / 10 : 0) + '%</td></tr>'; }).join('') +
                    '</tbody></table></div>' : UI.empty('No sales in this period', '', 'reports')) + '</div>';
            bindPeriod('rp', function (k, d) { kind = k; ref = d; App.refresh(); });
            UI.$('#rpPrint').addEventListener('click', function () { Print.summary(KINDS.find(function (x) { return x[0] === kind; })[1].toUpperCase() + ' SALES SUMMARY', sum, label(kind, ref)); });
            UI.$('#rpCsv').addEventListener('click', function () {
                var rows = [['Report', label(kind, ref)], [], ['Net sales', sum.net], ['Gross sales', sum.gross], ['Discounts', sum.discounts], ['Orders', sum.orders], ['Average order', sum.avg],
                    ['Cost of goods (est.)', sum.cogs], ['Gross profit', sum.grossProfit], ['Expenses', sum.expenses], ['Operating income', sum.operating], [], ['Payment', 'Orders', 'Amount']];
                Store.METHODS.forEach(function (m) { var b = sum.byMethod[m.id] || { count: 0, amount: 0 }; rows.push([m.label, b.count, b.amount]); });
                rows.push([], ['Order type', 'Orders', 'Amount']);
                Store.TYPES.forEach(function (t) { var b = sum.byType[t.id] || { count: 0, amount: 0 }; rows.push([t.label, b.count, b.amount]); });
                rows.push([], ['Period', 'Net sales', 'Orders']);
                Store.series(kind, ref).forEach(function (b) { rows.push([b.label, b.value, b.count]); });
                rows.push([], ['Product', 'Qty', 'Sales']);
                sum.best.forEach(function (b) { rows.push([b.name, b.qty, b.sales]); });
                UI.download('mirai-report-' + kind + '-' + Store.dayKey(r.from) + '.csv', UI.csv(rows), 'text/csv');
            });
        }
    };
    function kpi(l, v, foot, cls) { return '<div class="kpi"><div class="kpi-label">' + l + '</div><div class="kpi-value">' + v + '</div><div class="kpi-foot"><span class="delta ' + (cls || '') + '">' + foot + '</span></div></div>'; }
    function pl(l, v, cls, note) {
        return '<div class="pl-row ' + (cls || '') + '"><span>' + l + (note ? ' <em>' + note + '</em>' : '') + '</span><span class="' + (v < 0 && cls === 'total' ? 'neg' : '') + '">' + UI.money(v) + '</span></div>';
    }
    function split(defs, map, total) {
        return '<div class="best">' + defs.map(function (d) {
            var b = map[d.id] || { count: 0, amount: 0 }, w = total ? Math.round(b.amount / total * 100) : 0;
            return '<div class="best-row"><div class="best-top"><span>' + d.label + ' <span class="muted xs">· ' + b.count + '</span></span><b>' + UI.money(b.amount) + '</b></div><div class="meter"><i style="width:' + Math.max(w ? 3 : 0, w) + '%"></i></div></div>';
        }).join('') + '</div>';
    }
})();
