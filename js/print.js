/* MIRAI — print.js: order summary (non-fiscal) and kitchen slips, for 58 mm / 80 mm thermal or A4. */
window.Print = (function () {
    'use strict';
    var esc = function (s) { return UI.esc(s); };

    function run(html, cls) {
        var area = document.getElementById('printArea');
        var paper = (Store.data().settings.paper || '58');
        area.className = 'paper-' + paper + ' ' + (cls || '');
        area.innerHTML = html;
        document.body.classList.add('printing');
        var done = false;
        function cleanup() {
            if (done) return; done = true;
            document.body.classList.remove('printing');
            area.innerHTML = '';
        }
        window.addEventListener('afterprint', cleanup, { once: true });
        // let images (logo) decode before the print dialog snapshots the page
        setTimeout(function () { window.print(); setTimeout(cleanup, 1500); }, 120);
    }

    function head() {
        var s = Store.data().settings;
        return '<div class="pr-head">' +
            (s.logo ? '<img class="pr-logo" src="' + s.logo + '" alt="">' : '') +
            '<div class="pr-biz">' + esc(s.bizName || 'My Business') + '</div>' +
            (s.address ? '<div>' + esc(s.address) + '</div>' : '') +
            (s.contact ? '<div>' + esc(s.contact) + '</div>' : '') +
            (s.email ? '<div>' + esc(s.email) + '</div>' : '') +
            (s.tin ? '<div>TIN ' + esc(s.tin) + '</div>' : '') + '</div>';
    }
    function row(l, r, cls) { return '<div class="pr-row ' + (cls || '') + '"><span>' + l + '</span><span>' + r + '</span></div>'; }
    function typeLine(o) {
        var t = UI.typeLabel(o.type);
        if (o.type === 'dine-in' && o.table) t += ' · Table ' + esc(o.table);
        return t;
    }

    function receiptHtml(o, copy) {
        var s = Store.data().settings;
        var h = head() +
            '<div class="pr-title">ORDER SUMMARY</div>' +
            '<div class="pr-note">This is not an official receipt.</div>' +
            (copy ? '<div class="pr-note">REPRINT</div>' : '') +
            (o.status === 'voided' ? '<div class="pr-void">VOIDED</div>' : '') +
            row('Order', Store.orderNo(o)) + row('Date', esc(UI.dt(o.at))) + row('Cashier', esc(o.by)) + row('Type', typeLine(o)) +
            (o.customer ? row('Customer', esc(o.customer)) : '') +
            (o.type === 'delivery' && o.address ? '<div class="pr-addr">' + esc(o.address) + (o.phone ? '<br>' + esc(o.phone) : '') + '</div>' : '') +
            '<div class="pr-line"></div>' +
            o.items.map(function (it) {
                return '<div class="pr-item"><div>' + it.qty + ' × ' + esc(it.name) + (it.variant ? ' (' + esc(it.variant) + ')' : '') + '</div>' +
                    row('&nbsp;&nbsp;@ ' + UI.money(it.price), UI.money(it.price * it.qty)) +
                    (it.note ? '<div class="pr-sub">' + esc(it.note) + '</div>' : '') + '</div>';
            }).join('') +
            '<div class="pr-line"></div>' +
            row('Subtotal', UI.money(o.subtotal)) +
            (o.discount ? row('Discount' + (o.discount.label ? ' (' + esc(o.discount.label) + ')' : ''), '−' + UI.money(o.discount.amount)) : '') +
            row('TOTAL', UI.money(o.total), 'pr-total') +
            row('Paid via', esc(UI.methodLabel(o.payment.method))) +
            (o.payment.method === 'cash' ? row('Cash', UI.money(o.payment.tendered)) + row('Change', UI.money(o.payment.change)) : '') +
            (o.payment.ref ? row('Ref no.', esc(o.payment.ref)) : '') +
            (o.discount && o.discount.idNo ? row('ID no.', esc(o.discount.idNo)) : '') +
            '<div class="pr-line"></div>' +
            '<div class="pr-foot">' + esc(s.footer || '') + '</div>' +
            '<div class="pr-foot small">THIS DOCUMENT IS NOT VALID FOR CLAIMING INPUT TAX</div>';
        return h;
    }

    function kitchenHtml(o) {
        return '<div class="pr-title big">KITCHEN · ' + Store.orderNo(o) + '</div>' +
            row(esc(typeLine(o)), esc(UI.time(o.at))) +
            (o.customer ? row('Name', esc(o.customer)) : '') +
            '<div class="pr-line"></div>' +
            o.items.map(function (it) {
                return '<div class="pr-kitem"><b>' + it.qty + ' ×</b> ' + esc(it.name) + (it.variant ? ' <i>(' + esc(it.variant) + ')</i>' : '') +
                    (it.note ? '<div class="pr-sub">→ ' + esc(it.note) + '</div>' : '') + '</div>';
            }).join('') +
            (o.note ? '<div class="pr-line"></div><div class="pr-sub">Note: ' + esc(o.note) + '</div>' : '') +
            '<div class="pr-line"></div><div class="pr-foot small">' + esc(o.by) + '</div>';
    }

    function shiftHtml(sh) {
        var sum = sh.summary || Store.shiftSummary(sh);
        return head() + '<div class="pr-title">CASH DRAWER REPORT</div>' +
            row('Opened', esc(UI.dt(sh.openedAt))) + row('By', esc(sh.openedBy)) +
            (sh.closedAt ? row('Closed', esc(UI.dt(sh.closedAt))) + row('By', esc(sh.closedBy)) : '') +
            '<div class="pr-line"></div>' +
            row('Orders', sum.orders) + row('Total sales', UI.money(sum.sales)) +
            Store.METHODS.map(function (m) { return row('&nbsp;&nbsp;' + m.label, UI.money(sum.byMethod[m.id] || 0)); }).join('') +
            '<div class="pr-line"></div>' +
            row('Opening cash', UI.money(sh.opening)) + row('Cash sales', UI.money(sum.byMethod.cash || 0)) +
            row('Cash in', UI.money(sum.cashIn)) + row('Cash out', '−' + UI.money(sum.cashOut)) +
            row('Expected cash', UI.money(sum.expected), 'pr-total') +
            (sh.closedAt ? row('Counted cash', UI.money(sh.counted)) + row(sh.diff === 0 ? 'Balanced' : (sh.diff > 0 ? 'Over' : 'Short'), UI.money(Math.abs(sh.diff)), 'pr-total') : '') +
            (sh.note ? '<div class="pr-sub">Note: ' + esc(sh.note) + '</div>' : '') +
            '<div class="pr-line"></div><div class="pr-foot small">Printed ' + esc(UI.dt(new Date())) + '</div>';
    }

    function summaryHtml(title, sum, rangeLabel) {
        return head() + '<div class="pr-title">' + esc(title) + '</div><div class="pr-note">' + esc(rangeLabel) + '</div>' +
            '<div class="pr-line"></div>' +
            row('Gross sales', UI.money(sum.gross)) + row('Discounts', '−' + UI.money(sum.discounts)) + row('Net sales', UI.money(sum.net), 'pr-total') +
            row('Orders', sum.orders) + row('Average order', UI.money(sum.avg)) + row('Voided', sum.voided + ' · ' + UI.money(sum.voidedAmount)) +
            '<div class="pr-line"></div>' +
            Store.METHODS.map(function (m) { var b = sum.byMethod[m.id]; return row(m.label, UI.money(b ? b.amount : 0)); }).join('') +
            '<div class="pr-line"></div>' +
            row('Cost of goods (est.)', '−' + UI.money(sum.cogs)) + row('Gross profit', UI.money(sum.grossProfit)) +
            row('Expenses', '−' + UI.money(sum.expenses)) + row('Operating income', UI.money(sum.operating), 'pr-total') +
            '<div class="pr-line"></div><div class="pr-foot small">Printed ' + esc(UI.dt(new Date())) + '</div>';
    }

    return {
        receipt: function (o, copy) { run(receiptHtml(o, copy)); },
        kitchen: function (o) { run(kitchenHtml(o), 'kitchen'); },
        shift: function (sh) { run(shiftHtml(sh)); },
        summary: function (title, sum, label) { run(summaryHtml(title, sum, label)); },
        receiptHtml: receiptHtml, kitchenHtml: kitchenHtml
    };
})();
