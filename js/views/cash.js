/* MIRAI — Cashiering: opening cash, cash-in, cash-out, end-of-day reconciliation. */
(function () {
    'use strict';
    var DENOMS = [1000, 500, 200, 100, 50, 20, 10, 5, 1, 0.25];

    Views.cash = {
        nav: 'Cash Drawer', title: 'Cash Drawer', icon: 'cash', sub: 'Opening cash, cash in/out and end-of-day count',
        render: function (root) {
            var sh = Store.currentShift();
            var past = Store.data().shifts.filter(function (x) { return x.closedAt; }).slice(-15).reverse();
            if (!sh) {
                root.innerHTML = '<div class="card drawer-open-card">' + UI.icon('cash', 32) + '<h3>The drawer is closed</h3>' +
                    '<p class="muted">Count the starting cash (change fund) and open the drawer to start selling.</p>' +
                    '<button class="btn btn-primary btn-lg" id="openBtn">Open drawer</button></div>' + history(past);
                UI.$('#openBtn').addEventListener('click', function () { openModal(function () { App.refresh(); }); });
            } else {
                var s = Store.shiftSummary(sh);
                root.innerHTML = '<div class="kpis">' +
                    kpi('Opening cash', UI.money(sh.opening), 'Opened ' + UI.esc(UI.time(sh.openedAt)) + ' by ' + UI.esc(sh.openedBy)) +
                    kpi('Cash sales', UI.money(s.byMethod.cash || 0), s.orders + ' orders this shift') +
                    kpi('Cash in / out', '<span class="pos">+' + UI.money(s.cashIn) + '</span><br><span class="neg">−' + UI.money(s.cashOut) + '</span>', sh.moves.length + ' movement' + (sh.moves.length === 1 ? '' : 's'), '', true) +
                    kpi('Expected in drawer', UI.money(s.expected), 'Opening + cash sales + in − out', 'accent') + '</div>' +
                    '<div class="cash-actions"><button class="btn" id="cIn">' + UI.icon('arrowIn', 16) + ' Cash in</button><button class="btn" id="cOut">' + UI.icon('arrowOut', 16) + ' Cash out</button>' +
                    '<button class="btn" id="cPrint">' + UI.icon('print', 16) + ' X-report</button><button class="btn btn-primary" id="cClose">' + UI.icon('check', 16) + ' End of day: count & close</button></div>' +
                    '<div class="ex-grid"><div class="card"><div class="card-head"><h3>Sales this shift</h3><b>' + UI.money(s.sales) + '</b></div>' +
                    Store.METHODS.map(function (m) { return '<div class="tot-row"><span>' + m.label + '</span><span>' + UI.money(s.byMethod[m.id] || 0) + '</span></div>'; }).join('') +
                    (s.voided ? '<div class="tot-row muted"><span>Voided</span><span>' + s.voided + '</span></div>' : '') + '</div>' +
                    '<div class="card flush"><div class="card-head pad"><h3>Cash movements</h3></div>' +
                    (sh.moves.length ? '<div class="table-wrap"><table class="tbl"><thead><tr><th>Time</th><th>Type</th><th>Note</th><th class="r">Amount</th><th>By</th></tr></thead><tbody>' +
                        sh.moves.slice().reverse().map(function (m) {
                            return '<tr><td>' + UI.esc(UI.time(m.at)) + '</td><td>' + (m.type === 'in' ? UI.chip('Cash in', 'green') : UI.chip('Cash out', 'amber')) + '</td><td>' + UI.esc(m.note) + '</td>' +
                                '<td class="r ' + (m.type === 'in' ? 'pos' : 'neg') + '">' + (m.type === 'in' ? '+' : '−') + UI.money(m.amount) + '</td><td>' + UI.esc(m.by) + '</td></tr>';
                        }).join('') + '</tbody></table></div>' : '<p class="muted pad">No cash in or out yet.</p>') + '</div></div>' + history(past);
                UI.$('#cIn').addEventListener('click', function () { moveModal('in'); });
                UI.$('#cOut').addEventListener('click', function () { moveModal('out'); });
                UI.$('#cPrint').addEventListener('click', function () { Print.shift(sh); });
                UI.$('#cClose').addEventListener('click', closeModal);
            }
            UI.$$('[data-sh]', root).forEach(function (b) {
                b.addEventListener('click', function () { var x = Store.data().shifts.find(function (y) { return y.id === b.getAttribute('data-sh'); }); if (x) Print.shift(x); });
            });
        },
        openModal: openModal
    };
    function kpi(label, value, foot, cls, small) {
        return '<div class="kpi ' + (cls || '') + '"><div class="kpi-label">' + label + '</div><div class="kpi-value' + (small ? ' sm' : '') + '">' + value + '</div><div class="kpi-foot muted">' + foot + '</div></div>';
    }

    function history(past) {
        if (!past.length) return '';
        return '<div class="card flush"><div class="card-head pad"><h3>Past shifts</h3><span class="muted">End-of-day reconciliation</span></div><div class="table-wrap"><table class="tbl"><thead><tr><th>Opened</th><th>Closed</th><th class="r">Sales</th><th class="r">Expected cash</th><th class="r">Counted</th><th>Result</th><th></th></tr></thead><tbody>' +
            past.map(function (x) {
                var res = x.diff === 0 ? UI.chip('Balanced', 'green') : (x.diff > 0 ? UI.chip('Over ' + UI.money(x.diff), 'amber') : UI.chip('Short ' + UI.money(-x.diff), 'red'));
                return '<tr><td class="nowrap">' + UI.esc(UI.dt(x.openedAt)) + '<div class="muted xs">' + UI.esc(x.openedBy) + '</div></td><td class="nowrap">' + UI.esc(UI.dt(x.closedAt)) + '<div class="muted xs">' + UI.esc(x.closedBy) + '</div></td>' +
                    '<td class="r">' + UI.money(x.summary ? x.summary.sales : 0) + '</td><td class="r">' + UI.money(x.expected) + '</td><td class="r">' + UI.money(x.counted) + '</td><td>' + res + '</td>' +
                    '<td class="r"><button class="icon-btn" data-sh="' + x.id + '" title="Print report">' + UI.icon('print', 16) + '</button></td></tr>';
            }).join('') + '</tbody></table></div></div>';
    }

    function openModal(after) {
        var last = Store.data().shifts.filter(function (x) { return x.closedAt; }).slice(-1)[0];
        var m = UI.modal({
            title: 'Open cash drawer', size: 'sm',
            body: '<label>Opening cash / change fund (₱)<input id="oAmt" type="number" min="0" step="any" inputmode="decimal" autofocus value="' + (last && last.nextFund ? last.nextFund : '') + '"></label>' +
                '<div class="quick">' + [500, 1000, 1500, 2000, 3000].map(function (v) { return '<button class="chip-btn" data-v="' + v + '">' + UI.money(v) + '</button>'; }).join('') + '</div>',
            footer: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="oOk">Open drawer</button>'
        });
        UI.$$('[data-v]', m.el).forEach(function (b) { b.addEventListener('click', function () { UI.$('#oAmt', m.el).value = b.getAttribute('data-v'); }); });
        UI.$('#oOk', m.el).addEventListener('click', function () {
            var v = parseFloat(UI.$('#oAmt', m.el).value);
            if (!(v >= 0)) { UI.toast('Enter the opening cash (0 if none)', 'error'); return; }
            Store.openShift(v, App.user); m.close();
            UI.toast('Drawer opened with ' + UI.money(v), 'success');
            if (after) after();
        });
    }

    function moveModal(type) {
        var m = UI.modal({
            title: type === 'in' ? 'Cash in' : 'Cash out', size: 'sm',
            body: '<label>Amount (₱)<input id="mAmt" type="number" min="0" step="any" inputmode="decimal" autofocus></label>' +
                '<label>Reason<input id="mNote" maxlength="80" placeholder="' + (type === 'in' ? 'e.g. Added change fund' : 'e.g. Bought ice, paid supplier') + '"></label>' +
                (type === 'out' ? '<label class="check"><input type="checkbox" id="mExp" checked> Also record as an expense</label><select id="mCat">' + Store.EXPENSE_CATS.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select>' : ''),
            footer: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="mOk">Save</button>'
        });
        UI.$('#mOk', m.el).addEventListener('click', function () {
            var v = parseFloat(UI.$('#mAmt', m.el).value), note = UI.$('#mNote', m.el).value.trim();
            if (!(v > 0)) { UI.toast('Enter the amount', 'error'); return; }
            if (type === 'out' && !note) { UI.toast('Write the reason for the cash out', 'error'); return; }
            if (type === 'out' && UI.$('#mExp', m.el).checked) Store.addExpense({ category: UI.$('#mCat', m.el).value, amount: v, note: note, drawer: true }, App.user);
            else Store.cashMove(type, v, note, App.user);
            m.close(); App.refresh();
        });
    }

    function closeModal() {
        var sh = Store.currentShift(), s = Store.shiftSummary(sh);
        var m = UI.modal({
            title: 'End of day — count the drawer', size: 'md',
            body: '<p class="muted">Count every bill and coin in the drawer. Enter how many of each, or type the total below.</p>' +
                '<div class="denoms">' + DENOMS.map(function (d) {
                    return '<label class="denom"><span>' + (d < 1 ? '25¢' : '₱' + d) + '</span><input type="number" min="0" step="1" inputmode="numeric" data-d="' + d + '" placeholder="0"></label>';
                }).join('') + '</div>' +
                '<div class="grid2"><label>Counted cash (₱)<input id="cCount" type="number" min="0" step="any" inputmode="decimal"></label>' +
                '<label>Change fund to leave for tomorrow (₱)<input id="cNext" type="number" min="0" step="any" value="' + sh.opening + '"></label></div>' +
                '<div class="recon"><div><span>Expected</span><b>' + UI.money(s.expected) + '</b></div><div><span>Counted</span><b id="rCount">' + UI.money(0) + '</b></div><div id="rDiffBox"><span>Difference</span><b id="rDiff">—</b></div></div>' +
                '<label>Note (optional)<input id="cNote" maxlength="100" placeholder="e.g. short ₱20 — gave extra change"></label>',
            footer: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="cOk">Close drawer</button>'
        });
        var count = UI.$('#cCount', m.el);
        function sumDenoms() {
            var t = 0;
            UI.$$('[data-d]', m.el).forEach(function (i) { t += (parseFloat(i.value) || 0) * parseFloat(i.getAttribute('data-d')); });
            count.value = t ? Store.r2(t) : ''; upd();
        }
        function upd() {
            var c = parseFloat(count.value) || 0, d = Store.r2(c - s.expected);
            UI.$('#rCount', m.el).textContent = UI.money(c);
            UI.$('#rDiff', m.el).textContent = count.value === '' ? '—' : (d === 0 ? 'Balanced' : (d > 0 ? 'Over ' : 'Short ') + UI.money(Math.abs(d)));
            UI.$('#rDiffBox', m.el).className = count.value === '' ? '' : (d === 0 ? 'ok' : (d > 0 ? 'over' : 'short'));
        }
        UI.$$('[data-d]', m.el).forEach(function (i) { i.addEventListener('input', sumDenoms); });
        count.addEventListener('input', upd);
        UI.$('#cOk', m.el).addEventListener('click', function () {
            if (count.value === '') { UI.toast('Enter the counted cash', 'error'); return; }
            var closed = Store.closeShift(parseFloat(count.value) || 0, UI.$('#cNote', m.el).value.trim(), App.user);
            closed.nextFund = Store.r2(UI.$('#cNext', m.el).value);
            Store.save(); m.close();
            UI.toast(closed.diff === 0 ? 'Drawer closed — balanced' : 'Drawer closed — ' + (closed.diff > 0 ? 'over ' : 'short ') + UI.money(Math.abs(closed.diff)), closed.diff === 0 ? 'success' : 'error');
            App.refresh();
            UI.confirm('Print the end-of-day cash report?', 'Print').then(function (ok) { if (ok) Print.shift(closed); });
        });
    }
})();
