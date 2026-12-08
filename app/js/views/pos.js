/* MIRAI — Point of Sale: menu grid, cart, order type, discounts, payment and change. */
(function () {
    'use strict';
    var CART_KEY = 'mirai_cart';
    var cat = 'All', query = '';
    var cart = loadCart();

    function emptyCart() { return { items: [], type: 'dine-in', table: '', customer: '', phone: '', address: '', note: '', discount: null }; }
    function loadCart() { try { var c = JSON.parse(localStorage.getItem(CART_KEY) || 'null'); if (c && Array.isArray(c.items)) return c; } catch (e) {} return emptyCart(); }
    function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) {} }

    function lineInfo(l) {
        var p = Store.findProduct(l.pid);
        var v = p && l.vid ? (p.variants || []).find(function (x) { return x.id === l.vid; }) : null;
        return { p: p, v: v, name: p ? p.name : '(removed)', variant: v ? v.name : '', price: Store.r2(v ? v.price : (p ? p.price : 0)) };
    }
    function cartLines() { return cart.items.filter(function (l) { return !!Store.findProduct(l.pid); }); }
    function cartTotals() {
        return Store.totals(cartLines().map(function (l) { var i = lineInfo(l); return { price: i.price, qty: l.qty }; }), cart.discount);
    }
    function priceLabel(p) {
        var vs = (p.variants || []).filter(function (v) { return v.name; });
        if (!vs.length) return UI.money(p.price);
        var min = Math.min.apply(null, vs.map(function (v) { return Number(v.price) || 0; }));
        return (vs.some(function (v) { return Number(v.price) !== min; }) ? 'from ' : '') + UI.money(min);
    }

    Views.pos = {
        nav: 'Point of Sale', title: 'Point of Sale', icon: 'pos',
        sub: function () { var sh = Store.currentShift(); return sh ? 'Drawer open since ' + UI.time(sh.openedAt) : 'Cash drawer is closed'; },
        render: function (root) {
            root.innerHTML = '<div class="pos-wrap">' +
                '<div class="pos-menu"><div class="pos-tools">' +
                '<div class="search">' + UI.icon('search') + '<input id="posSearch" type="search" placeholder="Search products…" value="' + UI.esc(query) + '"></div></div>' +
                '<div class="cats" id="posCats"></div><div class="pgrid" id="posGrid"></div></div>' +
                '<aside class="pos-cart" id="posCart"></aside>' +
                '<button class="pos-cart-toggle only-mobile" id="cartToggle"></button></div>';
            UI.$('#posSearch').addEventListener('input', function (e) { query = e.target.value; drawGrid(); });
            UI.$('#cartToggle').addEventListener('click', function () { document.body.classList.toggle('cart-open'); });
            drawCats(); drawGrid(); drawCart();
        }
    };

    function drawCats() {
        var d = Store.data(), cats = ['All'].concat(d.categories.filter(function (c) {
            return d.products.some(function (p) { return p.active !== false && p.category === c; });
        }));
        if (cats.indexOf(cat) === -1) cat = 'All';
        UI.$('#posCats').innerHTML = cats.map(function (c) { return '<button class="cat' + (c === cat ? ' on' : '') + '" data-c="' + UI.esc(c) + '">' + UI.esc(c) + '</button>'; }).join('');
        UI.$$('#posCats .cat').forEach(function (b) { b.addEventListener('click', function () { cat = b.getAttribute('data-c'); drawCats(); drawGrid(); }); });
    }

    function drawGrid() {
        var q = query.toLowerCase().trim();
        var list = Store.data().products.filter(function (p) {
            return p.active !== false && (cat === 'All' || p.category === cat) && (!q || p.name.toLowerCase().indexOf(q) !== -1);
        });
        var g = UI.$('#posGrid');
        if (!Store.data().products.length) {
            g.innerHTML = UI.empty('No products yet', App.isOwner() ? '<a href="#/products">Add your first product</a>' : 'Ask the owner to add products.', 'products');
            return;
        }
        g.innerHTML = list.length ? list.map(function (p) {
            var left = Store.canMake(p);
            var badge = left === 0 ? '<span class="pbadge out">Out of stock</span>' : (left <= 5 ? '<span class="pbadge low">' + left + ' left</span>' : '');
            return '<button class="pcard' + (left === 0 ? ' is-out' : '') + '" data-pid="' + p.id + '">' +
                '<div class="pthumb">' + (p.photo ? '<img src="' + p.photo + '" alt="">' : '<span>' + UI.esc(p.name.slice(0, 2).toUpperCase()) + '</span>') + badge + '</div>' +
                '<div class="pname">' + UI.esc(p.name) + '</div><div class="pprice">' + priceLabel(p) + '</div></button>';
        }).join('') : UI.empty('Nothing matches', 'Try another word or category.', 'search');
        UI.$$('#posGrid .pcard').forEach(function (b) { b.addEventListener('click', function () { pick(b.getAttribute('data-pid')); }); });
    }

    function pick(pid) {
        var p = Store.findProduct(pid);
        if (!p) return;
        var vs = (p.variants || []).filter(function (v) { return v.name; });
        if (!vs.length) return add(p, null);
        var m = UI.modal({
            title: UI.esc(p.name), size: 'sm',
            body: '<div class="variant-list">' + vs.map(function (v) {
                return '<button class="variant" data-vid="' + v.id + '"><span>' + UI.esc(v.name) + '</span><b>' + UI.money(v.price) + '</b></button>';
            }).join('') + '</div>'
        });
        UI.$$('[data-vid]', m.el).forEach(function (b) { b.addEventListener('click', function () { m.close(); add(p, b.getAttribute('data-vid')); }); });
    }

    function add(p, vid) {
        var proposed = cartLines().map(function (l) { return { pid: l.pid, qty: l.qty }; }).concat([{ pid: p.id, qty: 1 }]);
        var short = Store.shortages(proposed);
        var go = function () {
            var hit = cart.items.find(function (l) { return l.pid === p.id && (l.vid || null) === (vid || null) && !l.note; });
            if (hit) hit.qty++;
            else cart.items.push({ key: Store.uid('l_'), pid: p.id, vid: vid || null, qty: 1, note: '' });
            saveCart(); drawCart(); drawGrid();
        };
        if (!short.length) return go();
        UI.confirm('Not enough stock for this: ' + short.map(function (s) {
            return '<b>' + UI.esc(s.name) + '</b> (have ' + UI.num(s.have) + ' ' + UI.esc(s.unit) + ', need ' + UI.num(s.need) + ')';
        }).join(', ') + '.<br><br>Sell it anyway? The stock count will go below zero.', 'Sell anyway').then(function (ok) { if (ok) go(); });
    }

    function drawCart() {
        var el = UI.$('#posCart');
        if (!el) return;
        var t = cartTotals(), lines = cartLines(), sh = Store.currentShift();
        var count = lines.reduce(function (s, l) { return s + l.qty; }, 0);
        el.innerHTML =
            '<div class="cart-head"><h3>Current order</h3>' + (lines.length ? '<button class="link danger" id="clearCart">Clear</button>' : '') + '</div>' +
            '<div class="seg full" id="typeSeg">' + Store.TYPES.map(function (ty) { return '<button data-t="' + ty.id + '" class="' + (cart.type === ty.id ? 'on' : '') + '">' + ty.label + '</button>'; }).join('') + '</div>' +
            '<div class="cart-meta">' +
            (cart.type === 'dine-in' ? '<input id="cTable" placeholder="Table no." value="' + UI.esc(cart.table) + '" maxlength="10">' : '') +
            '<input id="cCustomer" placeholder="Customer name (optional)" value="' + UI.esc(cart.customer) + '" maxlength="40">' +
            (cart.type === 'delivery' ? '<input id="cPhone" placeholder="Contact no." value="' + UI.esc(cart.phone) + '" maxlength="20"><textarea id="cAddress" rows="2" placeholder="Delivery address">' + UI.esc(cart.address) + '</textarea>' : '') +
            '</div>' +
            '<div class="cart-lines">' + (lines.length ? lines.map(function (l) {
                var i = lineInfo(l);
                return '<div class="cline"><div class="cl-main"><div class="cl-name">' + UI.esc(i.name) + (i.variant ? ' <span class="muted">· ' + UI.esc(i.variant) + '</span>' : '') + '</div>' +
                    '<div class="cl-sub">' + UI.money(i.price) + (l.note ? ' · <i>' + UI.esc(l.note) + '</i>' : '') + '</div>' +
                    '<div class="cl-acts"><button class="link sm" data-note="' + l.key + '">' + (l.note ? 'Edit note' : 'Add note') + '</button><button class="link sm danger" data-del="' + l.key + '">Remove</button></div></div>' +
                    '<div class="qty"><button data-dec="' + l.key + '" aria-label="Less">' + UI.icon('minus', 14) + '</button><b>' + l.qty + '</b><button data-inc="' + l.key + '" aria-label="More">' + UI.icon('plus', 14) + '</button></div>' +
                    '<div class="cl-amt">' + UI.money(i.price * l.qty) + '</div></div>';
            }).join('') : '<div class="cart-empty">' + UI.icon('pos', 26) + '<span>Tap a product to add it.</span></div>') + '</div>' +
            '<div class="cart-foot">' +
            '<div class="tot-row"><span>Subtotal</span><span>' + UI.money(t.subtotal) + '</span></div>' +
            '<div class="tot-row"><button class="link" id="discBtn">' + UI.icon('tag', 14) + ' ' + (t.discount ? 'Discount: ' + UI.esc(t.discount.label || (t.discount.kind === 'pct' ? t.discount.value + '%' : 'Fixed')) : 'Add discount') + '</button>' +
            '<span>' + (t.discount ? '−' + UI.money(t.discount.amount) : '') + '</span></div>' +
            '<div class="tot-row total"><span>Total</span><span>' + UI.money(t.total) + '</span></div>' +
            (sh ? '<button class="btn btn-primary btn-lg block" id="payBtn"' + (lines.length ? '' : ' disabled') + '>Charge ' + UI.money(t.total) + '</button>'
                : '<div class="drawer-closed">' + UI.icon('cash') + '<span>Open the cash drawer to start selling.</span><button class="btn btn-primary" id="openDrawer">Open drawer</button></div>') +
            '</div>';
        var tg = UI.$('#cartToggle');
        if (tg) tg.innerHTML = '<span>' + count + ' item' + (count === 1 ? '' : 's') + '</span><b>' + UI.money(t.total) + '</b>';

        UI.$$('#typeSeg button', el).forEach(function (b) { b.addEventListener('click', function () { cart.type = b.getAttribute('data-t'); saveCart(); drawCart(); }); });
        bindInput('cTable', 'table'); bindInput('cCustomer', 'customer'); bindInput('cPhone', 'phone'); bindInput('cAddress', 'address');
        UI.$$('[data-inc]', el).forEach(function (b) { b.addEventListener('click', function () { bump(b.getAttribute('data-inc'), 1); }); });
        UI.$$('[data-dec]', el).forEach(function (b) { b.addEventListener('click', function () { bump(b.getAttribute('data-dec'), -1); }); });
        UI.$$('[data-del]', el).forEach(function (b) { b.addEventListener('click', function () { cart.items = cart.items.filter(function (l) { return l.key !== b.getAttribute('data-del'); }); saveCart(); drawCart(); drawGrid(); }); });
        UI.$$('[data-note]', el).forEach(function (b) { b.addEventListener('click', function () { editNote(b.getAttribute('data-note')); }); });
        var cb = UI.$('#clearCart', el); if (cb) cb.addEventListener('click', function () { cart = emptyCart(); saveCart(); drawCart(); drawGrid(); });
        UI.$('#discBtn', el).addEventListener('click', discountModal);
        var pb = UI.$('#payBtn', el); if (pb) pb.addEventListener('click', payModal);
        var od = UI.$('#openDrawer', el); if (od) od.addEventListener('click', function () { Views.cash.openModal(function () { drawCart(); App.drawNav(); UI.$('#pageSub').textContent = Views.pos.sub(); }); });
    }
    function bindInput(id, field) {
        var i = document.getElementById(id);
        if (i) i.addEventListener('input', function () { cart[field] = i.value; saveCart(); });
    }
    function bump(key, d) {
        var l = cart.items.find(function (x) { return x.key === key; });
        if (!l) return;
        l.qty += d;
        if (l.qty <= 0) cart.items = cart.items.filter(function (x) { return x !== l; });
        saveCart(); drawCart(); drawGrid();
    }
    function editNote(key) {
        var l = cart.items.find(function (x) { return x.key === key; });
        if (!l) return;
        var m = UI.modal({
            title: 'Note for the kitchen', size: 'sm',
            body: '<input id="noteIn" maxlength="80" placeholder="e.g. less ice, no onions" value="' + UI.esc(l.note) + '">' +
                '<div class="quick">' + ['Less ice', 'No ice', 'Less sugar', 'Extra hot', 'No onions', 'Spicy'].map(function (q) { return '<button class="chip-btn" data-q="' + q + '">' + q + '</button>'; }).join('') + '</div>',
            footer: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="noteOk">Save</button>'
        });
        UI.$$('[data-q]', m.el).forEach(function (b) { b.addEventListener('click', function () { var i = UI.$('#noteIn', m.el); i.value = (i.value ? i.value + ', ' : '') + b.getAttribute('data-q'); }); });
        UI.$('#noteOk', m.el).addEventListener('click', function () { l.note = UI.$('#noteIn', m.el).value.trim(); saveCart(); m.close(); drawCart(); });
    }

    function discountModal() {
        var presets = [
            { label: 'Senior Citizen', kind: 'pct', value: 20, id: true }, { label: 'PWD', kind: 'pct', value: 20, id: true },
            { label: 'Promo 10%', kind: 'pct', value: 10 }, { label: 'Promo 5%', kind: 'pct', value: 5 }
        ];
        var d = cart.discount || {};
        var m = UI.modal({
            title: 'Discount', size: 'sm',
            body: '<div class="preset-list">' + presets.map(function (p, i) {
                return '<button class="variant" data-pre="' + i + '"><span>' + p.label + '</span><b>' + p.value + '%</b></button>';
            }).join('') + '</div>' +
                '<div class="divider">or custom</div>' +
                '<div class="grid2"><label>Type<select id="dKind"><option value="pct"' + (d.kind !== 'amt' ? ' selected' : '') + '>Percent (%)</option><option value="amt"' + (d.kind === 'amt' ? ' selected' : '') + '>Amount (₱)</option></select></label>' +
                '<label>Value<input id="dVal" type="number" min="0" step="any" inputmode="decimal" value="' + (d.value || '') + '"></label></div>' +
                '<label>Label<input id="dLabel" maxlength="30" placeholder="e.g. Loyalty" value="' + UI.esc(d.label || '') + '"></label>' +
                '<label>ID no. (Senior / PWD)<input id="dId" maxlength="30" value="' + UI.esc(d.idNo || '') + '"></label>',
            footer: (cart.discount ? '<button class="btn btn-danger-ghost" id="dRemove">Remove discount</button>' : '') +
                '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="dOk">Apply</button>'
        });
        UI.$$('[data-pre]', m.el).forEach(function (b) {
            b.addEventListener('click', function () {
                var p = presets[+b.getAttribute('data-pre')];
                UI.$('#dKind', m.el).value = p.kind; UI.$('#dVal', m.el).value = p.value; UI.$('#dLabel', m.el).value = p.label;
                if (p.id) UI.$('#dId', m.el).focus(); else UI.$('#dOk', m.el).click();
            });
        });
        UI.$('#dOk', m.el).addEventListener('click', function () {
            var v = parseFloat(UI.$('#dVal', m.el).value), kind = UI.$('#dKind', m.el).value;
            if (!(v > 0)) { UI.toast('Enter a discount value', 'error'); return; }
            if (kind === 'pct' && v > 100) { UI.toast('A percent discount cannot be more than 100%', 'error'); return; }
            cart.discount = { kind: kind, value: v, label: UI.$('#dLabel', m.el).value.trim(), idNo: UI.$('#dId', m.el).value.trim() };
            saveCart(); m.close(); drawCart();
        });
        var rm = UI.$('#dRemove', m.el);
        if (rm) rm.addEventListener('click', function () { cart.discount = null; saveCart(); m.close(); drawCart(); });
    }

    function payModal() {
        var lines = cartLines();
        if (!lines.length) return;
        if (cart.type === 'delivery' && !String(cart.address).trim()) { UI.toast('Add the delivery address first', 'error'); UI.$('#cAddress') && UI.$('#cAddress').focus(); return; }
        var t = cartTotals(), method = 'cash';
        var quick = [t.total];
        [20, 50, 100, 200, 500, 1000].forEach(function (b) { var v = Math.ceil(t.total / b) * b; if (v > t.total && quick.indexOf(v) === -1) quick.push(v); });
        quick = quick.sort(function (a, b) { return a - b; }).slice(0, 5);
        var m = UI.modal({
            title: 'Payment', size: 'md',
            body: '<div class="pay-total"><span>Amount due</span><b>' + UI.money(t.total) + '</b></div>' +
                '<div class="methods" id="methods">' + Store.METHODS.map(function (x) { return '<button data-m="' + x.id + '" class="' + (x.id === method ? 'on' : '') + '">' + x.label + '</button>'; }).join('') + '</div>' +
                '<div id="payCash"><label>Cash received<input id="tendered" type="number" min="0" step="any" inputmode="decimal" autofocus></label>' +
                '<div class="quick">' + quick.map(function (q) { return '<button class="chip-btn" data-cash="' + q + '">' + (q === t.total ? 'Exact' : UI.money(q)) + '</button>'; }).join('') + '</div>' +
                '<div class="change"><span>Change</span><b id="changeOut">' + UI.money(0) + '</b></div></div>' +
                '<div id="payRef" hidden><label>Reference no.<input id="refNo" maxlength="40" placeholder="From the GCash / Maya / bank receipt"></label>' +
                '<p class="muted xs">Check that the money has arrived before confirming.</p></div>',
            footer: '<button class="btn" data-close>Back</button><button class="btn btn-primary btn-lg" id="payOk" disabled>Complete sale</button>'
        });
        var el = m.el, ten = UI.$('#tendered', el), ok = UI.$('#payOk', el);
        function update() {
            if (method === 'cash') {
                var v = parseFloat(ten.value) || 0, ch = Store.r2(v - t.total);
                UI.$('#changeOut', el).textContent = UI.money(Math.max(0, ch));
                UI.$('#changeOut', el).parentNode.classList.toggle('short', v > 0 && ch < 0);
                ok.disabled = v + 1e-9 < t.total;
            } else ok.disabled = false;
        }
        UI.$$('[data-m]', el).forEach(function (b) {
            b.addEventListener('click', function () {
                method = b.getAttribute('data-m');
                UI.$$('[data-m]', el).forEach(function (x) { x.classList.toggle('on', x === b); });
                UI.$('#payCash', el).hidden = method !== 'cash';
                UI.$('#payRef', el).hidden = method === 'cash';
                (method === 'cash' ? ten : UI.$('#refNo', el)).focus();
                update();
            });
        });
        UI.$$('[data-cash]', el).forEach(function (b) { b.addEventListener('click', function () { ten.value = b.getAttribute('data-cash'); update(); }); });
        ten.addEventListener('input', update);
        ten.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !ok.disabled) ok.click(); });
        ok.addEventListener('click', function () {
            if (ok.disabled) return;
            ok.disabled = true;
            var o = Store.placeOrder({
                items: lines.map(function (l) { return { pid: l.pid, vid: l.vid, qty: l.qty, note: l.note }; }),
                type: cart.type, table: cart.table, customer: cart.customer, phone: cart.phone, address: cart.address, note: cart.note,
                discount: cart.discount, by: App.user,
                payment: { method: method, tendered: parseFloat(ten.value) || 0, ref: (UI.$('#refNo', el).value || '').trim() }
            });
            m.close();
            cart = emptyCart(); saveCart();
            document.body.classList.remove('cart-open');
            drawCart(); drawGrid(); App.drawNav();
            done(o);
        });
        update();
    }

    function done(o) {
        if (Store.data().settings.autoKitchenSlip) Print.kitchen(o);
        var m = UI.modal({
            title: 'Sale complete', size: 'sm',
            body: '<div class="done-big">' + UI.icon('check', 34) + '<div>' + Store.orderNo(o) + '</div></div>' +
                (o.payment.method === 'cash' ? '<div class="change big"><span>Change</span><b>' + UI.money(o.payment.change) + '</b></div>' :
                    '<div class="change big"><span>' + UI.methodLabel(o.payment.method) + '</span><b>' + UI.money(o.total) + '</b></div>'),
            footer: '<button class="btn" id="prK">' + UI.icon('print', 16) + ' Kitchen slip</button><button class="btn" id="prR">' + UI.icon('print', 16) + ' Receipt</button><button class="btn btn-primary" data-close autofocus>New order</button>'
        });
        UI.$('#prK', m.el).addEventListener('click', function () { Print.kitchen(o); });
        UI.$('#prR', m.el).addEventListener('click', function () { Print.receipt(o); });
    }
})();
