/* MIRAI — Inventory: stock-in, stock-out, automatic deduction (from product recipes), low-stock alerts. */
(function () {
    'use strict';
    var tab = 'items', onlyLow = false, q = '';

    Views.inventory = {
        nav: 'Inventory', title: 'Inventory', icon: 'inventory', sub: 'Stock goes down by itself on every sale',
        render: function (root, top) {
            top.innerHTML = '<button class="btn btn-primary" id="addStock">' + UI.icon('plus', 16) + ' Add stock item</button>';
            UI.$('#addStock').addEventListener('click', function () { edit(null); });
            var low = Store.lowStock();
            root.innerHTML =
                (low.length ? '<div class="alert warn">' + UI.icon('alert') + '<span><b>' + low.length + ' low-stock alert' + (low.length > 1 ? 's' : '') + ':</b> ' +
                    UI.esc(low.map(function (s) { return s.name + ' (' + UI.num(s.qty) + ' ' + s.unit + ')'; }).join(', ')) + '</span></div>' : '') +
                '<div class="tabs"><button data-tab="items" class="' + (tab === 'items' ? 'on' : '') + '">Stock items</button><button data-tab="log" class="' + (tab === 'log' ? 'on' : '') + '">Movement log</button></div>' +
                '<div id="invOut"></div>';
            UI.$$('.tabs button', root).forEach(function (b) { b.addEventListener('click', function () { tab = b.getAttribute('data-tab'); App.refresh(); }); });
            if (tab === 'log') log(); else items();
        }
    };

    function statusChip(s) {
        var st = Store.stockStatus(s);
        return st === 'out' ? UI.chip('Out of stock', 'red') : (st === 'low' ? UI.chip('Low', 'amber') : UI.chip('OK', 'green'));
    }

    function items() {
        var d = Store.data(), qq = q.toLowerCase().trim();
        var list = d.stock.filter(function (s) { return !s.archived && (!onlyLow || Store.stockStatus(s) !== 'ok') && (!qq || s.name.toLowerCase().indexOf(qq) !== -1); })
            .sort(function (a, b) { var r = { out: 0, low: 1, ok: 2 }; return r[Store.stockStatus(a)] - r[Store.stockStatus(b)] || a.name.localeCompare(b.name); });
        var value = d.stock.reduce(function (s, x) { return s + Math.max(0, x.qty) * (Number(x.cost) || 0); }, 0);
        var out = UI.$('#invOut');
        out.innerHTML = '<div class="card filters"><div class="search grow">' + UI.icon('search') + '<input id="invQ" type="search" placeholder="Search stock…" value="' + UI.esc(q) + '"></div>' +
            '<label class="check"><input type="checkbox" id="invLow"' + (onlyLow ? ' checked' : '') + '> Low stock only</label>' +
            '<span class="muted">Stock value: <b>' + UI.money(value) + '</b></span></div>' +
            (d.stock.length ? (list.length ? '<div class="card flush"><div class="table-wrap"><table class="tbl"><thead><tr><th>Item</th><th class="r">On hand</th><th class="r">Alert at</th><th class="r">Unit cost</th><th>Status</th><th>Used in</th><th class="r">Actions</th></tr></thead><tbody>' +
                list.map(function (s) {
                    var used = d.products.filter(function (p) { return (p.recipe || []).some(function (r) { return r.stockId === s.id; }); });
                    return '<tr><td><b>' + UI.esc(s.name) + '</b></td><td class="r ' + (s.qty < 0 ? 'neg' : '') + '"><b>' + UI.num(s.qty) + '</b> ' + UI.esc(s.unit) + '</td>' +
                        '<td class="r">' + UI.num(s.low != null && s.low !== '' ? s.low : d.settings.lowDefault) + '</td><td class="r">' + (Number(s.cost) ? UI.money(s.cost) : '—') + '</td>' +
                        '<td>' + statusChip(s) + '</td><td class="muted xs">' + (used.length ? UI.esc(used.map(function (p) { return p.name; }).slice(0, 3).join(', ')) + (used.length > 3 ? ' +' + (used.length - 3) : '') : '—') + '</td>' +
                        '<td class="r nowrap"><button class="btn btn-sm" data-in="' + s.id + '">' + UI.icon('arrowIn', 14) + ' In</button> <button class="btn btn-sm" data-out="' + s.id + '">' + UI.icon('arrowOut', 14) + ' Out</button> ' +
                        '<button class="icon-btn" data-hist="' + s.id + '" title="History">' + UI.icon('history', 16) + '</button><button class="icon-btn" data-edit="' + s.id + '" title="Edit">' + UI.icon('edit', 16) + '</button></td></tr>';
                }).join('') + '</tbody></table></div></div>' : UI.empty('Nothing matches', '', 'search'))
                : UI.empty('No stock items yet', 'Add ingredients or goods you count (beans, cups, rice…). Then link them to products so every sale deducts them.', 'inventory'));
        UI.$('#invQ').addEventListener('input', function (e) { q = e.target.value; items(); var i = UI.$('#invQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
        UI.$('#invLow').addEventListener('change', function (e) { onlyLow = e.target.checked; items(); });
        UI.$$('[data-in]', out).forEach(function (b) { b.addEventListener('click', function () { move(b.getAttribute('data-in'), 'in'); }); });
        UI.$$('[data-out]', out).forEach(function (b) { b.addEventListener('click', function () { move(b.getAttribute('data-out'), 'out'); }); });
        UI.$$('[data-edit]', out).forEach(function (b) { b.addEventListener('click', function () { edit(b.getAttribute('data-edit')); }); });
        UI.$$('[data-hist]', out).forEach(function (b) { b.addEventListener('click', function () { history(b.getAttribute('data-hist')); }); });
    }

    var TYPE = { in: 'Stock in', out: 'Stock out', sale: 'Sold', void: 'Void (returned)', count: 'Count' };
    function moveRows(moves, showItem) {
        return '<div class="table-wrap"><table class="tbl"><thead><tr><th>When</th>' + (showItem ? '<th>Item</th>' : '') + '<th>Type</th><th class="r">Qty</th><th class="r">After</th><th>Note</th><th>By</th></tr></thead><tbody>' +
            moves.map(function (m) {
                var s = Store.findStock(m.stockId);
                return '<tr><td class="nowrap">' + UI.esc(UI.dt(m.at)) + '</td>' + (showItem ? '<td>' + UI.esc(s ? s.name : '(deleted)') + '</td>' : '') +
                    '<td>' + TYPE[m.type] + '</td><td class="r ' + (m.qty < 0 ? 'neg' : 'pos') + '">' + (m.qty > 0 ? '+' : '') + UI.num(m.qty) + ' ' + UI.esc(s ? s.unit : '') + '</td>' +
                    '<td class="r">' + UI.num(m.after) + '</td><td>' + UI.esc(m.note) + '</td><td>' + UI.esc(m.by) + '</td></tr>';
            }).join('') + '</tbody></table></div>';
    }
    function log() {
        var moves = Store.data().stockMoves.slice(-300).reverse();
        UI.$('#invOut').innerHTML = moves.length ? '<div class="card flush">' + moveRows(moves, true) + '</div>' : UI.empty('No stock movements yet', '', 'history');
    }
    function history(id) {
        var s = Store.findStock(id);
        var moves = Store.data().stockMoves.filter(function (m) { return m.stockId === id; }).slice(-200).reverse();
        UI.modal({ title: 'History — ' + UI.esc(s.name), size: 'lg', body: moves.length ? moveRows(moves, false) : UI.empty('No movements yet', '', 'history') });
    }

    function move(id, type) {
        var s = Store.findStock(id);
        var m = UI.modal({
            title: (type === 'in' ? 'Stock in — ' : 'Stock out — ') + UI.esc(s.name), size: 'sm',
            body: '<p class="muted center">On hand: <b>' + UI.num(s.qty) + ' ' + UI.esc(s.unit) + '</b></p>' +
                '<label>Quantity (' + UI.esc(s.unit) + ')<input id="mQty" type="number" min="0" step="any" inputmode="decimal" autofocus></label>' +
                (type === 'in' ? '<label>Cost per ' + UI.esc(s.unit) + ' (₱, optional)<input id="mCost" type="number" min="0" step="any" inputmode="decimal" placeholder="' + (Number(s.cost) ? s.cost : '') + '"></label>' +
                    '<label>Supplier / note<input id="mNote" maxlength="60" placeholder="e.g. Puregold, receipt #123"></label>'
                    : '<label>Reason<select id="mReason">' + Store.OUT_REASONS.map(function (r) { return '<option>' + r + '</option>'; }).join('') + '</select></label><label>Note<input id="mNote" maxlength="60"></label>') +
                '<div class="muted center" id="mAfter"></div>',
            footer: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="mOk">' + (type === 'in' ? 'Add stock' : 'Remove stock') + '</button>'
        });
        var qty = UI.$('#mQty', m.el);
        qty.addEventListener('input', function () {
            var v = parseFloat(qty.value) || 0;
            UI.$('#mAfter', m.el).innerHTML = v ? 'After: <b>' + UI.num(s.qty + (type === 'in' ? v : -v)) + ' ' + UI.esc(s.unit) + '</b>' : '';
        });
        UI.$('#mOk', m.el).addEventListener('click', function () {
            var v = parseFloat(qty.value);
            if (!(v > 0)) { UI.toast('Enter a quantity', 'error'); return; }
            var note = UI.$('#mNote', m.el).value.trim();
            if (type === 'out') note = UI.$('#mReason', m.el).value + (note ? ' — ' + note : '');
            Store.stockMove(s.id, type, v, note, App.user.name, '', type === 'in' ? parseFloat((UI.$('#mCost', m.el) || {}).value) : 0);
            Store.save(); m.close();
            UI.toast(s.name + ': ' + (type === 'in' ? '+' : '−') + UI.num(v) + ' ' + s.unit, 'success');
            App.refresh();
        });
    }

    function edit(id) {
        var d = Store.data(), s = id ? Store.findStock(id) : null;
        var m = UI.modal({
            title: s ? 'Edit stock item' : 'Add stock item', size: 'sm',
            body: '<label>Name<input id="sName" maxlength="50" value="' + UI.esc(s ? s.name : '') + '" placeholder="e.g. Fresh milk"></label>' +
                '<div class="grid2"><label>Unit<select id="sUnit">' + Store.UNITS.map(function (u) { return '<option' + (s && s.unit === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select></label>' +
                '<label>Low-stock alert at<input id="sLow" type="number" min="0" step="any" value="' + UI.esc(s && s.low != null ? s.low : d.settings.lowDefault) + '"></label></div>' +
                '<label>Cost per unit (₱)<input id="sCost" type="number" min="0" step="any" value="' + UI.esc(s ? s.cost : '') + '"></label>' +
                (s ? '<label>Count on hand<input id="sQty" type="number" step="any" value="' + UI.esc(s.qty) + '"><small class="muted">Changing this records a count adjustment.</small></label>'
                    : '<label>Starting quantity<input id="sQty" type="number" min="0" step="any" value="0"></label>'),
            footer: (s ? '<button class="btn btn-danger-ghost" id="sDel">' + UI.icon('trash', 16) + ' Delete</button>' : '') + '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="sOk">Save</button>'
        });
        UI.$('#sOk', m.el).addEventListener('click', function () {
            var name = UI.$('#sName', m.el).value.trim();
            if (!name) { UI.toast('Enter a name', 'error'); return; }
            var qty = Store.r3(UI.$('#sQty', m.el).value), low = UI.$('#sLow', m.el).value;
            var it = s || { id: Store.uid('s_'), qty: 0, createdAt: new Date().toISOString() };
            it.name = name; it.unit = UI.$('#sUnit', m.el).value; it.low = low === '' ? '' : Store.r3(low); it.cost = Store.r2(UI.$('#sCost', m.el).value);
            if (!s) { d.stock.push(it); if (qty > 0) Store.stockMove(it.id, 'in', qty, 'Starting count', App.user.name); }
            else if (qty !== Store.r3(s.qty)) {
                var diff = Store.r3(qty - s.qty);
                s.qty = qty;
                d.stockMoves.push({ id: Store.uid('m_'), at: new Date().toISOString(), stockId: s.id, type: 'count', qty: diff, after: qty, note: 'Count adjustment', by: App.user.name, ref: '' });
            }
            Store.save(); m.close(); App.refresh();
        });
        var del = UI.$('#sDel', m.el);
        if (del) del.addEventListener('click', function () {
            var used = d.products.filter(function (p) { return (p.recipe || []).some(function (r) { return r.stockId === s.id; }); });
            UI.confirm('Delete <b>' + UI.esc(s.name) + '</b>?' + (used.length ? ' It will be removed from the recipe of ' + used.length + ' product(s).' : ''), 'Delete', true).then(function (ok) {
                if (!ok) return;
                d.products.forEach(function (p) { p.recipe = (p.recipe || []).filter(function (r) { return r.stockId !== s.id; }); });
                d.stock = d.stock.filter(function (x) { return x.id !== s.id; });
                Store.save(); m.close(); App.refresh();
            });
        });
    }
})();
