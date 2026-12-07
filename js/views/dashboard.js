/* MIRAI — Dashboard: today/week/month/year at a glance. */
(function () {
    'use strict';
    var period = 'day';
    var LABEL = { day: 'Today', week: 'This week', month: 'This month', year: 'This year' };
    var VS = { day: 'vs same time yesterday', week: 'vs same point last week', month: 'vs same point last month', year: 'vs same point last year' };

    function delta(now, before, inverse) {
        var p = UI.pct(now, before);
        if (p === null) return '<span class="delta up">new</span>';
        var good = inverse ? p <= 0 : p >= 0;
        return '<span class="delta ' + (good ? 'up' : 'down') + '">' + (p > 0 ? '+' : '') + p + '% ' + VS[period] + '</span>';
    }

    Views.dashboard = {
        nav: 'Dashboard', title: 'Dashboard', icon: 'dashboard',
        sub: function () { return 'Welcome back, ' + (App.user ? App.user.name : ''); },
        render: function (root, top) {
            top.innerHTML = '<div class="seg" id="dashSeg">' + Object.keys(LABEL).map(function (k) {
                return '<button data-p="' + k + '" class="' + (k === period ? 'on' : '') + '">' + LABEL[k] + '</button>';
            }).join('') + '</div>';
            UI.$$('#dashSeg button').forEach(function (b) { b.addEventListener('click', function () { period = b.getAttribute('data-p'); App.refresh(); }); });

            var r = Store.range(period), sum = Store.summary(r.from, r.to), prev = Store.summary(r.prev.from, r.prev.same);
            var series = Store.series(period === 'day' || period === 'week' ? (period === 'day' ? 'last7' : 'week') : period);
            var chartTitle = period === 'day' ? 'Last 7 days' : (period === 'week' ? 'This week' : (period === 'month' ? 'Days this month' : 'Months this year'));
            var best = sum.best.slice(0, 5), bestMax = best.length ? best[0].sales : 1;
            var recent = Store.data().orders.slice(-6).reverse();
            var low = Store.lowStock();
            var sh = Store.currentShift();

            root.innerHTML =
                '<div class="kpis">' +
                kpi('Total Sales', UI.money(sum.net), delta(sum.net, prev.net)) +
                kpi('Orders', sum.orders, '<span class="muted">Completed orders</span>') +
                kpi('Expenses', UI.money(sum.expenses), '<span class="muted">' + LABEL[period] + '\'s expenses</span>') +
                kpi('Est. Profit', UI.money(sum.operating), '<span class="muted">After cost of goods and expenses</span>', sum.operating < 0 ? 'neg' : '') +
                '</div>' +
                (low.length ? '<a class="alert warn" href="#/inventory">' + UI.icon('alert') + '<span><b>' + low.length + ' stock item' + (low.length > 1 ? 's' : '') + ' running low:</b> ' +
                    UI.esc(low.slice(0, 4).map(function (s) { return s.name; }).join(', ')) + (low.length > 4 ? '…' : '') + '</span><span class="alert-go">Restock</span></a>' : '') +
                (!sh ? '<a class="alert info" href="#/cash">' + UI.icon('cash') + '<span><b>The cash drawer is closed.</b> Open it with the starting cash before selling.</span><span class="alert-go">Open drawer</span></a>' : '') +
                '<div class="dash-grid">' +
                '<div class="card"><div class="card-head"><h3>Sales Overview</h3><span class="muted">' + chartTitle + '</span></div>' + UI.bars(series, { highlight: 'max' }) + '</div>' +
                '<div class="card"><div class="card-head"><h3>Best Sellers</h3><span class="muted">' + LABEL[period] + '</span></div>' +
                (best.length ? '<div class="best">' + best.map(function (b) {
                    return '<div class="best-row"><div class="best-top"><span>' + UI.esc(b.name) + '</span><b>' + b.qty + ' sold</b></div>' +
                        '<div class="meter"><i style="width:' + Math.max(4, Math.round(b.sales / bestMax * 100)) + '%"></i></div></div>';
                }).join('') + '</div>' : UI.empty('No sales yet', 'Sales appear here as soon as you ring up an order.', 'reports')) + '</div>' +
                '</div>' +
                '<div class="card"><div class="card-head"><h3>Recent Transactions</h3><a href="#/transactions" class="link">View all</a></div>' +
                (recent.length ? '<div class="table-wrap"><table class="tbl"><thead><tr><th>Order ID</th><th>Order Type</th><th>Payment</th><th class="r">Amount</th><th>Status</th></tr></thead><tbody>' +
                    recent.map(function (o) {
                        return '<tr class="click" data-oid="' + o.id + '"><td><b>' + Store.orderNo(o) + '</b><div class="muted xs">' + UI.esc(UI.dt(o.at)) + '</div></td><td>' + UI.typeLabel(o.type) + '</td><td>' + UI.methodLabel(o.payment.method) + '</td>' +
                            '<td class="r">' + UI.money(o.total) + '</td><td>' + (o.status === 'voided' ? UI.chip('Voided', 'red') : UI.chip('Completed', 'green')) + '</td></tr>';
                    }).join('') + '</tbody></table></div>' : UI.empty('No transactions yet', '', 'transactions')) + '</div>';

            UI.$$('[data-oid]', root).forEach(function (tr) {
                tr.addEventListener('click', function () { Views.transactions.open(tr.getAttribute('data-oid')); });
            });
        }
    };
    function kpi(label, value, foot, cls) {
        return '<div class="kpi ' + (cls || '') + '"><div class="kpi-label">' + label + '</div><div class="kpi-value">' + value + '</div><div class="kpi-foot">' + foot + '</div></div>';
    }
})();
