/* MIRAI — Expense tracker: ingredients, utilities, transportation and other expenses. */
(function () {
    'use strict';
    var kind = 'month', ref = new Date(), cat = '';

    Views.expenses = {
        nav: 'Expenses', title: 'Expenses', icon: 'expenses', sub: 'What the business spends',
        render: function (root, top) {
            top.innerHTML = '<button class="btn" id="exCsv">' + UI.icon('download', 16) + ' CSV</button><button class="btn btn-primary" id="exAdd">' + UI.icon('plus', 16) + ' Add expense</button>';
            UI.$('#exAdd').addEventListener('click', add);
            var r = Store.range(kind, ref);
            var list = Store.data().expenses.filter(function (e) { var d = Store.parseDay(e.date); return d >= r.from && d < r.to && (!cat || e.category === cat); })
                .sort(function (a, b) { return a.date < b.date ? 1 : (a.date > b.date ? -1 : (a.at < b.at ? 1 : -1)); });
            var total = list.reduce(function (s, e) { return s + e.amount; }, 0), byCat = {};
            list.forEach(function (e) { byCat[e.category] = (byCat[e.category] || 0) + e.amount; });
            var cats = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; });
            UI.$('#exCsv').addEventListener('click', function () {
                var rows = [['Date', 'Category', 'Amount', 'Note', 'Paid from drawer', 'Recorded by']];
                list.slice().reverse().forEach(function (e) { rows.push([e.date, e.category, e.amount, e.note, e.drawer ? 'Yes' : 'No', e.by]); });
                UI.download('mirai-expenses-' + Store.dayKey(r.from) + '.csv', UI.csv(rows), 'text/csv');
            });
            root.innerHTML = Views.reports.periodBar(kind, ref, 'ex') +
                '<div class="ex-grid"><div class="card"><div class="card-head"><h3>Total</h3><b class="big-num">' + UI.money(total) + '</b></div>' +
                (cats.length ? '<div class="best">' + cats.map(function (c) {
                    return '<div class="best-row"><div class="best-top"><span>' + UI.esc(c) + '</span><b>' + UI.money(byCat[c]) + '</b></div><div class="meter"><i style="width:' + Math.max(3, Math.round(byCat[c] / total * 100)) + '%"></i></div></div>';
                }).join('') + '</div>' : '<p class="muted">No expenses in this period.</p>') + '</div>' +
                '<div class="card flush"><div class="card-head pad"><h3>Expenses</h3><select id="exCat"><option value="">All categories</option>' +
                Store.EXPENSE_CATS.map(function (c) { return '<option' + (c === cat ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>' +
                (list.length ? '<div class="table-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Category</th><th>Note</th><th class="r">Amount</th><th>By</th><th></th></tr></thead><tbody>' +
                    list.map(function (e) {
                        return '<tr><td class="nowrap">' + UI.esc(UI.date(Store.parseDay(e.date))) + '</td><td>' + UI.esc(e.category) + (e.drawer ? ' ' + UI.chip('from drawer', '') : '') + '</td><td>' + UI.esc(e.note) + '</td>' +
                            '<td class="r"><b>' + UI.money(e.amount) + '</b></td><td>' + UI.esc(e.by) + '</td><td class="r"><button class="icon-btn" data-del="' + e.id + '" title="Delete">' + UI.icon('trash', 16) + '</button></td></tr>';
                    }).join('') + '</tbody></table></div>' : UI.empty('No expenses', 'Record purchases, bills and fares here.', 'expenses')) + '</div></div>';
            Views.reports.bindPeriod('ex', function (k, d) { kind = k; ref = d; App.refresh(); });
            UI.$('#exCat').addEventListener('change', function (e) { cat = e.target.value; App.refresh(); });
            UI.$$('[data-del]', root).forEach(function (b) {
                b.addEventListener('click', function () {
                    UI.confirm('Delete this expense?', 'Delete', true).then(function (ok) { if (ok) { Store.deleteExpense(b.getAttribute('data-del')); App.refresh(); } });
                });
            });
        }
    };

    function add() {
        var sh = Store.currentShift();
        var m = UI.modal({
            title: 'Add expense', size: 'sm',
            body: '<div class="grid2"><label>Date<input id="eDate" type="date" value="' + Store.dayKey() + '"></label>' +
                '<label>Amount (₱)<input id="eAmt" type="number" min="0" step="any" inputmode="decimal" autofocus></label></div>' +
                '<label>Category</label><div class="pick-row" id="eCats">' + Store.EXPENSE_CATS.map(function (c, i) { return '<button class="chip-btn' + (i === 0 ? ' on' : '') + '" data-c="' + c + '">' + c + '</button>'; }).join('') + '</div>' +
                '<label>Note<input id="eNote" maxlength="80" placeholder="e.g. Meralco bill, market run, tricycle"></label>' +
                '<label class="check"><input type="checkbox" id="eDrawer"' + (sh ? '' : ' disabled') + '> Paid with cash from the drawer' + (sh ? '' : ' <span class="muted xs">(drawer is closed)</span>') + '</label>',
            footer: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="eOk">Save expense</button>'
        });
        var picked = Store.EXPENSE_CATS[0];
        UI.$$('[data-c]', m.el).forEach(function (b) {
            b.addEventListener('click', function () { picked = b.getAttribute('data-c'); UI.$$('[data-c]', m.el).forEach(function (x) { x.classList.toggle('on', x === b); }); });
        });
        UI.$('#eOk', m.el).addEventListener('click', function () {
            var amt = parseFloat(UI.$('#eAmt', m.el).value);
            if (!(amt > 0)) { UI.toast('Enter the amount', 'error'); return; }
            Store.addExpense({ date: UI.$('#eDate', m.el).value || Store.dayKey(), category: picked, amount: amt, note: UI.$('#eNote', m.el).value.trim(), drawer: UI.$('#eDrawer', m.el).checked }, App.user);
            m.close(); UI.toast('Expense saved', 'success'); App.refresh();
        });
    }
    Views.expenses.add = add;
})();
