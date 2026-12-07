/* MIRAI — Menu management: products, photos, categories, prices, variants, recipe (for stock deduction). */
(function () {
    'use strict';
    var cat = 'All', q = '';

    Views.products = {
        nav: 'Products', title: 'Products', icon: 'products', sub: 'Your menu: names, photos, categories, prices and variants',
        render: function (root, top) {
            top.innerHTML = '<button class="btn" id="catBtn">' + UI.icon('tag', 16) + ' Categories</button><button class="btn btn-primary" id="addProd">' + UI.icon('plus', 16) + ' Add product</button>';
            UI.$('#catBtn').addEventListener('click', categories);
            UI.$('#addProd').addEventListener('click', function () { edit(null); });
            var d = Store.data();
            var cats = ['All'].concat(d.categories);
            if (cats.indexOf(cat) === -1) cat = 'All';
            root.innerHTML = '<div class="card filters"><div class="search grow">' + UI.icon('search') + '<input id="prQ" type="search" placeholder="Search products…" value="' + UI.esc(q) + '"></div>' +
                '<div class="cats inline">' + cats.map(function (c) { return '<button class="cat' + (c === cat ? ' on' : '') + '" data-c="' + UI.esc(c) + '">' + UI.esc(c) + '</button>'; }).join('') + '</div></div>' +
                '<div id="prList"></div>';
            UI.$('#prQ').addEventListener('input', function (e) { q = e.target.value; list(); });
            UI.$$('.cats .cat', root).forEach(function (b) { b.addEventListener('click', function () { cat = b.getAttribute('data-c'); App.refresh(); }); });
            list();
        }
    };

    function list() {
        var d = Store.data(), qq = q.toLowerCase().trim();
        var items = d.products.filter(function (p) { return (cat === 'All' || p.category === cat) && (!qq || p.name.toLowerCase().indexOf(qq) !== -1); });
        var el = UI.$('#prList');
        if (!d.products.length) { el.innerHTML = UI.empty('No products yet', 'Add what you sell: name, price, photo and sizes.', 'products'); return; }
        el.innerHTML = items.length ? '<div class="prod-grid">' + items.map(function (p) {
            var cost = Store.productCost(p, null), margin = p.price > 0 && cost > 0 ? Math.round((p.price - cost) / p.price * 100) : null;
            var left = Store.canMake(p);
            return '<div class="prod-card' + (p.active === false ? ' off' : '') + '" data-pid="' + p.id + '">' +
                '<div class="pthumb lg">' + (p.photo ? '<img src="' + p.photo + '" alt="">' : '<span>' + UI.esc(p.name.slice(0, 2).toUpperCase()) + '</span>') + '</div>' +
                '<div class="prod-info"><b>' + UI.esc(p.name) + '</b><div class="muted xs">' + UI.esc(p.category || 'No category') + '</div>' +
                '<div class="prod-price">' + UI.money(p.price) + (p.variants && p.variants.length ? ' <span class="muted xs">· ' + p.variants.length + ' variant' + (p.variants.length > 1 ? 's' : '') + '</span>' : '') + '</div>' +
                '<div class="prod-tags">' + (p.active === false ? UI.chip('Hidden', '') : '') +
                (margin != null ? UI.chip(margin + '% margin', margin < 30 ? 'amber' : 'green') : '') +
                ((p.recipe || []).length ? UI.chip(left === Infinity ? 'Uses stock' : (left === 0 ? 'Out of stock' : left + ' can be made'), left === 0 ? 'red' : '') : '') + '</div></div></div>';
        }).join('') + '</div>' : UI.empty('Nothing matches', '', 'search');
        UI.$$('[data-pid]', el).forEach(function (c) { c.addEventListener('click', function () { edit(c.getAttribute('data-pid')); }); });
    }

    function edit(id) {
        var d = Store.data();
        var p = id ? Store.findProduct(id) : null;
        var draft = p ? JSON.parse(JSON.stringify(p)) : { name: '', category: d.categories[0] || '', price: '', cost: '', photo: '', variants: [], recipe: [], active: true };
        var m = UI.modal({
            title: p ? 'Edit product' : 'Add product', size: 'lg',
            body: '<div class="prod-form">' +
                '<div class="photo-box" id="photoBox"></div>' +
                '<div class="prod-fields">' +
                '<label>Product name<input id="fName" maxlength="60" value="' + UI.esc(draft.name) + '" required></label>' +
                '<div class="grid2"><label>Category<select id="fCat">' + d.categories.map(function (c) { return '<option' + (c === draft.category ? ' selected' : '') + '>' + UI.esc(c) + '</option>'; }).join('') +
                '<option value="__new">+ New category…</option></select></label>' +
                '<label class="check inline-check"><input type="checkbox" id="fActive"' + (draft.active !== false ? ' checked' : '') + '> Show on POS</label></div>' +
                '<div class="grid2"><label>Price (₱)<input id="fPrice" type="number" min="0" step="any" inputmode="decimal" value="' + UI.esc(draft.price) + '"></label>' +
                '<label>Cost per item (₱, optional)<input id="fCost" type="number" min="0" step="any" inputmode="decimal" value="' + UI.esc(draft.cost) + '" placeholder="Leave blank to use the recipe cost"></label></div>' +
                '</div></div>' +
                '<div class="sub-head"><h4>Variants</h4><span class="muted xs">Sizes or flavors with their own price, e.g. 12 oz / 16 oz. The cashier picks one, so list every option (including the regular one); the Price above is then not used.</span></div>' +
                '<div id="varRows"></div><button class="btn btn-sm" id="addVar">' + UI.icon('plus', 14) + ' Add variant</button>' +
                '<div class="sub-head"><h4>Stock used per sale</h4><span class="muted xs">Taken from Inventory automatically on every sale (all variants). Optional.</span></div>' +
                '<div id="recRows"></div>' + (d.stock.length ? '<button class="btn btn-sm" id="addRec">' + UI.icon('plus', 14) + ' Add stock item</button>' : '<p class="muted xs">Add stock items in Inventory first to deduct them on each sale.</p>') +
                '<div class="cost-note" id="costNote"></div>',
            footer: (p ? '<button class="btn btn-danger-ghost" id="fDel">' + UI.icon('trash', 16) + ' Delete</button>' : '') +
                '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="fSave">Save product</button>'
        });
        var el = m.el;
        function photo() {
            UI.$('#photoBox', el).innerHTML = (draft.photo ? '<img src="' + draft.photo + '" alt="">' : '<div class="photo-empty">' + UI.icon('image', 26) + '<span>Add photo</span></div>') +
                '<div class="photo-acts"><button class="btn btn-sm" id="phPick">' + (draft.photo ? 'Change' : 'Upload') + '</button>' + (draft.photo ? '<button class="btn btn-sm" id="phDel">Remove</button>' : '') + '</div>';
            UI.$('#phPick', el).addEventListener('click', function (e) {
                e.preventDefault();
                UI.pickFile('image/*').then(function (file) {
                    if (!file) return;
                    UI.readImage(file, 360).then(function (url) { draft.photo = url; photo(); }).catch(function () { UI.toast('Could not read that image', 'error'); });
                });
            });
            var del = UI.$('#phDel', el); if (del) del.addEventListener('click', function (e) { e.preventDefault(); draft.photo = ''; photo(); });
        }
        function vars() {
            var box = UI.$('#varRows', el);
            box.innerHTML = draft.variants.length ? draft.variants.map(function (v, i) {
                return '<div class="row-edit"><input data-vn="' + i + '" placeholder="Name, e.g. 16 oz" value="' + UI.esc(v.name) + '" maxlength="30">' +
                    '<input data-vp="' + i + '" type="number" min="0" step="any" placeholder="Price" value="' + UI.esc(v.price) + '">' +
                    '<input data-vc="' + i + '" type="number" min="0" step="any" placeholder="Cost (optional)" value="' + UI.esc(v.cost) + '">' +
                    '<button class="icon-btn" data-vx="' + i + '" aria-label="Remove">' + UI.icon('trash', 16) + '</button></div>';
            }).join('') : '<p class="muted xs">No variants — one price only.</p>';
            UI.$$('[data-vn]', box).forEach(function (i) { i.addEventListener('input', function () { draft.variants[+i.getAttribute('data-vn')].name = i.value; }); });
            UI.$$('[data-vp]', box).forEach(function (i) { i.addEventListener('input', function () { draft.variants[+i.getAttribute('data-vp')].price = i.value; }); });
            UI.$$('[data-vc]', box).forEach(function (i) { i.addEventListener('input', function () { draft.variants[+i.getAttribute('data-vc')].cost = i.value; }); });
            UI.$$('[data-vx]', box).forEach(function (b) { b.addEventListener('click', function (e) { e.preventDefault(); draft.variants.splice(+b.getAttribute('data-vx'), 1); vars(); }); });
        }
        function recs() {
            var box = UI.$('#recRows', el);
            box.innerHTML = draft.recipe.map(function (r, i) {
                var st = Store.findStock(r.stockId);
                return '<div class="row-edit"><select data-rs="' + i + '">' + d.stock.map(function (s) { return '<option value="' + s.id + '"' + (s.id === r.stockId ? ' selected' : '') + '>' + UI.esc(s.name) + ' (' + UI.esc(s.unit) + ')</option>'; }).join('') + '</select>' +
                    '<input data-rq="' + i + '" type="number" min="0" step="any" placeholder="Qty per sale" value="' + UI.esc(r.qty) + '">' +
                    '<span class="muted xs unit">' + UI.esc(st ? st.unit : '') + '</span>' +
                    '<button class="icon-btn" data-rx="' + i + '" aria-label="Remove">' + UI.icon('trash', 16) + '</button></div>';
            }).join('');
            UI.$$('[data-rs]', box).forEach(function (s) { s.addEventListener('change', function () { draft.recipe[+s.getAttribute('data-rs')].stockId = s.value; recs(); }); });
            UI.$$('[data-rq]', box).forEach(function (i) { i.addEventListener('input', function () { draft.recipe[+i.getAttribute('data-rq')].qty = i.value; costNote(); }); });
            UI.$$('[data-rx]', box).forEach(function (b) { b.addEventListener('click', function (e) { e.preventDefault(); draft.recipe.splice(+b.getAttribute('data-rx'), 1); recs(); }); });
            costNote();
        }
        function costNote() {
            var rc = Store.recipeCost({ recipe: draft.recipe.map(function (r) { return { stockId: r.stockId, qty: parseFloat(r.qty) || 0 }; }) });
            UI.$('#costNote', el).innerHTML = rc > 0 ? 'Recipe cost from current stock prices: <b>' + UI.money(rc) + '</b> per sale' : '';
        }
        photo(); vars(); recs();
        UI.$('#addVar', el).addEventListener('click', function (e) { e.preventDefault(); draft.variants.push({ id: Store.uid('v_'), name: '', price: UI.$('#fPrice', el).value || '', cost: '' }); vars(); });
        var ar = UI.$('#addRec', el);
        if (ar) ar.addEventListener('click', function (e) { e.preventDefault(); draft.recipe.push({ stockId: d.stock[0].id, qty: '' }); recs(); });
        UI.$('#fCat', el).addEventListener('change', function (e) {
            if (e.target.value !== '__new') return;
            var name = (window.prompt('New category name') || '').trim();
            if (name && d.categories.indexOf(name) === -1) d.categories.push(name);
            e.target.innerHTML = d.categories.map(function (c) { return '<option' + (c === name ? ' selected' : '') + '>' + UI.esc(c) + '</option>'; }).join('') + '<option value="__new">+ New category…</option>';
        });
        UI.$('#fSave', el).addEventListener('click', function () {
            var name = UI.$('#fName', el).value.trim(), price = parseFloat(UI.$('#fPrice', el).value);
            var vs = draft.variants.filter(function (v) { return String(v.name).trim(); });
            if (!name) { UI.toast('Enter the product name', 'error'); return; }
            if (!(price >= 0) && !vs.length) { UI.toast('Enter the price', 'error'); return; }
            if (vs.some(function (v) { return !(parseFloat(v.price) >= 0); })) { UI.toast('Every variant needs a price', 'error'); return; }
            if (!(price >= 0)) price = parseFloat(vs[0].price);
            var catVal = UI.$('#fCat', el).value;
            var out = p || { id: Store.uid('p_'), createdAt: new Date().toISOString() };
            out.name = name; out.category = catVal === '__new' ? '' : catVal; out.price = Store.r2(price);
            out.cost = UI.$('#fCost', el).value === '' ? '' : Store.r2(UI.$('#fCost', el).value);
            out.photo = draft.photo; out.active = UI.$('#fActive', el).checked;
            out.variants = vs.map(function (v) { return { id: v.id || Store.uid('v_'), name: String(v.name).trim(), price: Store.r2(v.price), cost: v.cost === '' || v.cost == null ? '' : Store.r2(v.cost) }; });
            out.recipe = draft.recipe.filter(function (r) { return r.stockId && parseFloat(r.qty) > 0; }).map(function (r) { return { stockId: r.stockId, qty: Store.r3(r.qty) }; });
            out.updatedAt = new Date().toISOString();
            if (!p) d.products.push(out);
            if (Store.save()) { m.close(); UI.toast(name + ' saved', 'success'); App.refresh(); }
        });
        var del = UI.$('#fDel', el);
        if (del) del.addEventListener('click', function () {
            UI.confirm('Delete <b>' + UI.esc(p.name) + '</b>? Past sales keep their records.', 'Delete', true).then(function (ok) {
                if (!ok) return;
                d.products = d.products.filter(function (x) { return x.id !== p.id; });
                Store.save(); m.close(); App.refresh();
            });
        });
    }

    function categories() {
        var d = Store.data();
        var m = UI.modal({ title: 'Categories', size: 'sm', body: '<div id="catRows"></div><div class="row-edit"><input id="catNew" placeholder="New category" maxlength="30"><button class="btn btn-primary" id="catAdd">Add</button></div>' });
        function draw() {
            UI.$('#catRows', m.el).innerHTML = d.categories.length ? d.categories.map(function (c, i) {
                var n = d.products.filter(function (p) { return p.category === c; }).length;
                return '<div class="row-edit"><input data-ci="' + i + '" value="' + UI.esc(c) + '" maxlength="30"><span class="muted xs">' + n + ' item' + (n === 1 ? '' : 's') + '</span>' +
                    '<button class="icon-btn" data-up="' + i + '" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button>' +
                    '<button class="icon-btn" data-cx="' + i + '" aria-label="Delete">' + UI.icon('trash', 16) + '</button></div>';
            }).join('') : '<p class="muted">No categories yet.</p>';
            UI.$$('[data-ci]', m.el).forEach(function (i) {
                i.addEventListener('change', function () {
                    var old = d.categories[+i.getAttribute('data-ci')], nw = i.value.trim();
                    if (!nw || d.categories.indexOf(nw) !== -1) { i.value = old; return; }
                    d.categories[+i.getAttribute('data-ci')] = nw;
                    d.products.forEach(function (p) { if (p.category === old) p.category = nw; });
                    Store.save();
                });
            });
            UI.$$('[data-up]', m.el).forEach(function (b) {
                b.addEventListener('click', function () { var i = +b.getAttribute('data-up'); var c = d.categories.splice(i, 1)[0]; d.categories.splice(i - 1, 0, c); Store.save(); draw(); });
            });
            UI.$$('[data-cx]', m.el).forEach(function (b) {
                b.addEventListener('click', function () {
                    var c = d.categories[+b.getAttribute('data-cx')];
                    if (d.products.some(function (p) { return p.category === c; })) { UI.toast('Move its products to another category first', 'error'); return; }
                    d.categories.splice(+b.getAttribute('data-cx'), 1); Store.save(); draw();
                });
            });
        }
        UI.$('#catAdd', m.el).addEventListener('click', function () {
            var v = UI.$('#catNew', m.el).value.trim();
            if (!v || d.categories.indexOf(v) !== -1) return;
            d.categories.push(v); Store.save(); UI.$('#catNew', m.el).value = ''; draw();
        });
        draw();
        m.onCloseRefresh = true;
        var close = m.close; m.close = function () { close(); App.refresh(); };
    }
})();
