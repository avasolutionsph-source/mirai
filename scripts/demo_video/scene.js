// In-page demo scenario: fake cursor + captions, drives the real MIRAI demo (?demo=1).
// SLOW = time stretch; the recorder speeds the video back up by the same factor so motion stays smooth.
(function () {
    var SLOW = window.__SLOW || 1;
    var css = document.createElement('style');
    css.textContent =
        '.demo-bar{display:none!important}' +
        '#vcur{position:fixed;left:0;top:0;width:30px;height:30px;z-index:2147483647;pointer-events:none;will-change:transform;filter:drop-shadow(0 3px 6px rgba(0,0,0,.35))}' +
        '.vrip{position:fixed;z-index:2147483646;pointer-events:none;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid #e11d2a;background:rgba(225,29,42,.18);animation:vrip 550ms ease-out forwards}' +
        '@keyframes vrip{from{transform:scale(.3);opacity:1}to{transform:scale(1.5);opacity:0}}' +
        '#vcap{position:fixed;left:50%;bottom:34px;z-index:2147483645;pointer-events:none;transform:translate(-50%,20px);opacity:0;transition:opacity 350ms,transform 350ms;' +
        'background:rgba(12,12,14,.92);color:#fff;font:600 24px/1.3 system-ui,Segoe UI,sans-serif;padding:14px 26px;border-radius:14px;border-left:6px solid #e11d2a;box-shadow:0 10px 30px rgba(0,0,0,.35);white-space:nowrap}' +
        '#vcap.on{opacity:1;transform:translate(-50%,0)}#vcap small{display:block;font-weight:400;font-size:17px;color:#cfcfd4;margin-top:2px}' +
        '#vcard{position:fixed;inset:0;z-index:2147483640;background:#0b0b0d;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;opacity:0;pointer-events:none;transition:opacity 600ms;font-family:system-ui,Segoe UI,sans-serif}' +
        '#vcard.on{opacity:1}#vcard .lk svg{height:84px;width:auto}#vcard h1{margin:0;font-size:46px;letter-spacing:.5px}#vcard p{margin:0;font-size:24px;color:#bdbdc4}#vcard .red{color:#e11d2a}' +
        '.toasts,.toast-wrap,#toasts{display:none!important}';
    document.head.appendChild(css);

    var cur = document.createElement('div');
    cur.id = 'vcur';
    cur.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2l15 11.5-6.6.9 3.9 7.3-2.9 1.5-3.9-7.4L4 20z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.body.appendChild(cur);
    var cap = document.createElement('div'); cap.id = 'vcap'; document.body.appendChild(cap);
    var card = document.createElement('div'); card.id = 'vcard'; document.body.appendChild(card);

    var pos = { x: innerWidth * 0.55, y: innerHeight * 0.6 };
    function place() { cur.style.transform = 'translate(' + (pos.x - 4) + 'px,' + (pos.y - 2) + 'px)'; }
    place();

    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function glide(x, y, ms) {
        var sx = pos.x, sy = pos.y, d = Math.hypot(x - sx, y - sy);
        ms = (ms || Math.min(900, 320 + d * 0.55)) * SLOW;
        var cx = (sx + x) / 2 + (y - sy) * 0.12, cy = (sy + y) / 2 - (x - sx) * 0.12;   // slight arc
        return new Promise(function (res) {
            var t0 = performance.now();
            (function step(now) {
                var t = Math.min(1, (now - t0) / ms), e = ease(t), u = 1 - e;
                pos.x = u * u * sx + 2 * u * e * cx + e * e * x;
                pos.y = u * u * sy + 2 * u * e * cy + e * e * y;
                place();
                if (t < 1) requestAnimationFrame(step); else res();
            })(performance.now());
        });
    }
    function find(sel, text) {
        var all = Array.prototype.slice.call(document.querySelectorAll(sel)).filter(function (e) { return e.offsetParent !== null || e.getClientRects().length; });
        if (text != null) all = all.filter(function (e) { return e.textContent.replace(/\s+/g, ' ').trim().indexOf(text) !== -1; });
        // last match = topmost modal when several are open
        return all[all.length - 1] || null;
    }
    function need(sel, text) {
        return new Promise(function (res, rej) {
            var t0 = Date.now();
            (function poll() {
                var e = find(sel, text);
                if (e) return res(e);
                if (Date.now() - t0 > 7000 * SLOW) return rej(new Error('not found: ' + sel + ' ' + (text || '')));
                setTimeout(poll, 40);
            })();
        });
    }
    function ripple() {
        var r = document.createElement('div'); r.className = 'vrip';
        r.style.left = pos.x + 'px'; r.style.top = pos.y + 'px';
        document.body.appendChild(r); setTimeout(function () { r.remove(); }, 700);
    }
    async function to(sel, text) {
        var e = await need(sel, text);
        e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        var b = e.getBoundingClientRect();
        await glide(b.left + Math.min(b.width / 2, 60 + b.width * 0.2), b.top + b.height / 2);
        return e;
    }
    async function click(sel, text, after) {
        console.log('click', sel, text || '');
        var e = await to(sel, text);
        await wait(110); ripple(); e.click();
        await wait(after == null ? 420 : after);
        return e;
    }
    async function type(sel, text, opts) {
        var e = await click(sel, null, 150);
        e.focus();
        if (!(opts && opts.keep)) e.value = '';
        for (var i = 0; i < text.length; i++) {
            e.value += text[i];
            e.dispatchEvent(new Event('input', { bubbles: true }));
            await wait(70);
        }
        e.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(300);
        return e;
    }
    // Voice-over: each line starts when the previous one has finished; marks give the recorder its start times.
    var VO = window.__VO || {}, voEnd = 0, KEYS = { 'Dashboard': 'dash', 'POS · Point of Sale': 'drawer', 'Take orders': 'order',
        'Kitchen notes': 'note', 'Dine-in · Table no.': 'dine', 'Senior / PWD discount': 'disc', 'Cash payment': 'cash',
        'GCash / Maya / Bank': 'gcash', 'Transactions': 'tx', 'Inventory': 'inv', 'Products & Menu': 'prod', 'Expenses': 'exp',
        'Cash Drawer': 'cashdr', 'Reports · Profit': 'rep', 'Users': 'users', 'Settings · Backup': 'set' };
    window.__marks = [];
    async function voDone(gap) { var left = voEnd + (gap == null ? 250 : gap) * SLOW - performance.now(); if (left > 0) await wait(left / SLOW); }
    async function vo(key) {
        if (!VO[key]) return;
        await voDone();
        window.__marks.push({ key: key, at: performance.timeOrigin + performance.now() });
        voEnd = performance.now() + VO[key] * SLOW;
    }
    async function say(title, sub) {
        console.log('say', title);
        if (KEYS[title]) await vo(KEYS[title]);
        cap.classList.remove('on'); await wait(200);
        cap.innerHTML = title + (sub ? '<small>' + sub + '</small>' : '');
        cap.classList.add('on'); await wait(350);
    }
    async function unsay() { cap.classList.remove('on'); await wait(300); }
    async function scrollPage(y, ms) {
        console.log('scroll', y);
        var el = document.querySelector('.page') && document.querySelector('.page').scrollHeight > document.querySelector('.page').clientHeight ? document.querySelector('.page') : document.scrollingElement;
        var s = el.scrollTop, t0 = performance.now(); ms = (ms || 900) * SLOW;
        return new Promise(function (res) {
            (function step(now) {
                var t = Math.min(1, (now - t0) / ms);
                el.scrollTop = s + (y - s) * ease(t);
                if (t < 1) requestAnimationFrame(step); else res();
            })(performance.now());
        });
    }
    async function nav(route) { await voDone(400); cap.classList.remove('on'); await click('.side-nav [data-route="' + route + '"]', null, 700); await scrollPage(0, 200); }
    async function showCard(html, ms) {
        card.innerHTML = html; card.classList.add('on'); await wait(ms || 2500);
    }
    async function hideCard() { card.classList.remove('on'); await wait(700); }

    window.__H = { wait: wait, glide: glide, find: find, need: need, click: click, type: type, say: say, unsay: unsay, vo: vo, voDone: voDone,
        scrollPage: scrollPage, showCard: showCard, hideCard: hideCard, card: card, cap: cap, ripple: ripple, to: to };
    window.__runDemo = async function () {
        var lock = (window.BRAND && BRAND.lockup) ? BRAND.lockup(true) : '<h1>MIRAI</h1>';
        card.style.transition = 'none'; card.classList.add('on');
        card.innerHTML = '<div class="lk">' + lock + '</div><h1>MIRAI <span class="red">POS</span></h1><p>Simple offline POS for cafés &amp; restaurants · ₱499</p>';
        void card.offsetWidth; card.style.transition = '';
        await wait(700); await vo('intro'); await voDone(300);
        await hideCard();

        // 1. Dashboard
        await say('Dashboard', 'Sales, expenses and profit at a glance');
        await wait(1600);
        await click('#dashSeg [data-p="week"]', null, 1100);
        await click('#dashSeg [data-p="month"]', null, 1300);
        await scrollPage(420, 1200); await wait(900); await scrollPage(0, 800);
        await click('#dashSeg [data-p="day"]', null, 500);

        // 2. POS — open drawer
        await nav('pos');
        await say('POS · Point of Sale', 'Open the cash drawer with your change fund');
        await click('#openDrawer', null, 600);
        await click('.modal [data-v="1000"]', null, 400);
        await click('#oOk', null, 700);

        // 3. Order 1 — dine-in with variants, note, qty, senior discount, cash
        await say('Take orders', 'Tap a product, pick a size');
        await click('.pcard', 'Spanish Latte', 450);
        await click('.modal [data-vid]', '16 oz', 500);
        await click('.pcard', 'Americano', 450);
        await click('.modal [data-vid]', 'Iced', 500);
        await click('#posCats .cat', 'Rice Meals', 500);
        await click('.pcard', 'Chicken Rice Meal', 500);
        await click('#posCart [data-inc]', null, 500);
        await click('#posCats .cat', 'Snacks', 500);
        await click('.pcard', 'French Fries', 450);
        await click('.modal [data-vid]', 'Large', 600);

        await say('Kitchen notes', 'e.g. “Less sugar”, “No ice”');
        await click('#posCart [data-note]', null, 500);
        await click('.modal [data-q]', 'Less sugar', 400);
        await click('#noteOk', null, 600);

        await say('Dine-in · Table no.', 'Dine-in, takeout or delivery');
        await click('#typeSeg button', 'Dine', 400);
        await type('#cTable', '5');

        await say('Senior / PWD discount', 'One tap — 20% off');
        await click('#discBtn', null, 500);
        await click('.modal [data-pre]', 'Senior', 400);
        var dId = find('#dId'); if (dId) await type('#dId', 'SC-04512');
        await click('#dOk', null, 800);

        await say('Cash payment', 'Change is computed automatically');
        await click('#payBtn', null, 600);
        var chips = Array.prototype.slice.call(document.querySelectorAll('.modal [data-cash]'));
        await click('.modal [data-cash="' + chips[Math.min(2, chips.length - 1)].getAttribute('data-cash') + '"]', null, 900);
        await click('#payOk', null, 1700);
        await click('.modal .btn-primary', 'New order', 600);

        // 4. Order 2 — takeout, GCash
        await say('GCash / Maya / Bank', 'Reference no. saved for easy checking');
        await click('#posCats .cat', 'All', 400);
        await click('#typeSeg button', 'Take', 400);
        await click('.pcard', 'Iced Matcha', 450);
        await click('.pcard', 'Caramel Macchiato', 450);
        await click('.pcard', 'Clubhouse', 600);
        await click('#payBtn', null, 600);
        await click('.modal [data-m="gcash"]', null, 500);
        await type('#refNo', '7012 4458 931');
        await click('#payOk', null, 1500);
        await click('.modal .btn-primary', 'New order', 500);
        await unsay();

        // 5. Transactions
        await nav('transactions');
        await say('Transactions', 'Every sale — search, reprint, or void (owner PIN required)');
        await wait(1200);
        await click('[data-oid]', null, 1600);
        await scrollPage(0, 10);
        await click('.modal [data-close]', null, 500);
        await wait(300);

        // 6. Inventory
        await nav('inventory');
        await say('Inventory', 'Auto-deducted by recipe · low-stock alerts');
        await wait(1500);
        await scrollPage(380, 1200); await wait(800); await scrollPage(0, 700);

        // 7. Products
        await nav('products');
        await say('Products & Menu', 'Prices, sizes, costs and recipes');
        await wait(1800);

        // 8. Expenses
        await nav('expenses');
        await say('Expenses', 'Track spending — even cash paid from the drawer');
        await click('#exAdd', null, 500);
        await type('#eAmt', '350');
        await click('#eCats [data-c]', 'Ingredients', 300);
        await type('#eNote', 'Ice and milk');
        var dr = find('#eDrawer'); if (dr && !dr.disabled) await click('#eDrawer', null, 300);
        await click('#eOk', null, 1200);

        // 9. Cash drawer
        await nav('cash');
        await say('Cash Drawer', 'Expected cash = opening + cash sales + in − out');
        await wait(2200);
        await scrollPage(300, 900); await wait(700); await scrollPage(0, 600);

        // 10. Reports
        await nav('reports');
        await say('Reports · Profit', 'Sales, costs and profit — print or export CSV');
        await wait(1500);
        await scrollPage(500, 1400); await wait(900); await scrollPage(0, 800);

        // 11. Users + Settings
        await nav('users');
        await say('Users', 'Owner and cashiers — each with their own PIN');
        await wait(1600);
        await nav('settings');
        await say('Settings · Backup', 'Business info, receipts, backup / restore and CSV');
        await wait(1500);
        await scrollPage(450, 1300); await wait(900);
        await voDone(300);
        await unsay();

        card.innerHTML = '<div class="lk">' + lock + '</div><h1>MIRAI <span class="red">POS</span> — ₱499</h1><p>Works offline · No monthly fees · miraipos.net</p>';
        card.classList.add('on'); await wait(500); await vo('outro'); await voDone(1500);
        if (0) await showCard('<div class="lk">' + lock + '</div><h1>MIRAI <span class="red">POS</span> — ₱499</h1><p>Works offline · No monthly fees · miraipos.net</p>', 3600);
        return 'ok';
    };
})();
