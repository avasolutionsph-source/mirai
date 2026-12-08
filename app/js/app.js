/* MIRAI — app.js: first-run setup, PIN login, layout, router, role gate. */
window.Views = window.Views || {};
window.App = (function () {
    'use strict';
    var NAV = ['dashboard', 'pos', 'transactions', 'products', 'inventory', 'expenses', 'cash', 'reports', 'users', 'settings'];
    var CASHIER = ['pos', 'transactions', 'cash'];
    var App = { user: null, route: null };
    var screen;

    function can(view) {
        if (!App.user) return false;
        return App.user.role === 'owner' || CASHIER.indexOf(view) !== -1;
    }
    App.can = can;
    App.isOwner = function () { return !!App.user && App.user.role === 'owner'; };

    // Owner-only action from any account: the owner types their PIN on the spot.
    App.ownerOk = function (why) {
        if (App.isOwner()) return Promise.resolve(App.user);
        return UI.pinPad('Owner approval', why || 'Ask the owner to enter their PIN.', ['owner']);
    };

    // --------------------------------------------------------------- boot
    // The splash (red sun) fades away; on a cold start it stays long enough to be seen, never longer.
    var bootAt = Date.now();
    function hideBoot() {
        var b = document.getElementById('boot');
        if (!b) return;
        var still = window.__noAnim || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
        var wait = still ? 0 : Math.max(0, 650 - (Date.now() - bootAt));
        setTimeout(function () {
            b.classList.add('out');
            setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, still ? 0 : 380);
        }, wait);
    }
    function boot() {
        screen = document.getElementById('screen');
        Store.load();
        if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
            navigator.serviceWorker.register('sw.js').catch(function () {});
        }
        License.check().then(function (lic) {
            hideBoot();
            if (lic && lic.demo) return demo();
            if (!lic) return License.screen(screen, function () { start(); });
            start();
        }, function () {
            hideBoot();
            screen.innerHTML = '<div class="auth-wrap"><div class="auth-card"><h2>Open MIRAI from its own address</h2><p class="muted">This browser blocks the security check MIRAI needs here. Open the app from its website, from the installed app, or by double-clicking index.html.</p></div></div>';
        });
    }

    // The licensed start: setup on first run, else sign in. The license is re-checked online once a day.
    function licenseLost(why) {
        UI.closeAll();
        UI.toast(why === 'revoked' ? 'This MIRAI license is no longer active.' : 'This license is now active on another device.', 'error');
        App.user = null; forget();
        License.screen(screen, function () { start(); });
    }
    function start() {
        if (License.mustCheck()) return License.gate(screen, start, licenseLost);
        Store.load();
        License.recheck(licenseLost);
        if (!Store.data() || !Store.data().users.length) return setup();
        var sid = null;
        try { sid = sessionStorage.getItem('mirai_user'); } catch (e) {}
        var u = sid ? Store.findUser(sid) : null;
        if (u && u.active !== false) { App.user = u; shell(); return; }
        login();
    }

    // A fresh sample store every time, in its own storage slot. Nothing is kept.
    function demo() {
        Store.useDemo();
        Store.init();
        var d = Store.data();
        d.settings.bizName = 'MIRAI Demo Café'; d.settings.address = 'Sample address'; d.settings.contact = '0917 000 0000';
        var owner = Store.addUser('Demo Owner', 'owner', '1234');
        Store.seedSample(owner);
        App.user = owner;
        shell();
        UI.toast('Demo mode: sample data, nothing is saved. Owner PIN 1234 · Cashier PIN 1111.', 'info');
    }

    // ------------------------------------------------------------- setup
    function setup() {
        document.body.className = 'auth';
        screen.innerHTML = '<div class="auth-wrap"><div class="auth-card wide">' +
            '<div class="auth-brand">' + BRAND.lockup(false) + '</div>' +
            '<h2>Set up your business</h2><p class="muted">Everything is saved on this device. No internet needed.</p>' +
            '<form id="setupForm" autocomplete="off">' +
            '<label>Business name<input name="biz" required maxlength="60" placeholder="e.g. Kape ni Juan"></label>' +
            '<div class="grid2"><label>Owner name<input name="owner" required maxlength="40" placeholder="Your name"></label>' +
            '<label>Contact number<input name="contact" maxlength="40" placeholder="0917 000 0000"></label></div>' +
            '<div class="grid2"><label>Owner PIN (4–6 digits)<input name="pin" required inputmode="numeric" pattern="\\d{4,6}" maxlength="6" type="password"></label>' +
            '<label>Repeat PIN<input name="pin2" required inputmode="numeric" pattern="\\d{4,6}" maxlength="6" type="password"></label></div>' +
            '<button class="btn btn-primary btn-lg block" type="submit">Create my business</button>' +
            '</form><div class="auth-foot">Or <a href="#" id="restoreLink">restore from a backup file</a></div></div></div>';
        UI.$('#setupForm').addEventListener('submit', function (e) {
            e.preventDefault();
            var f = e.target;
            if (f.pin.value !== f.pin2.value) { UI.toast('The two PINs do not match', 'error'); return; }
            Store.init();
            var d = Store.data();
            d.settings.bizName = f.biz.value.trim();
            d.settings.contact = f.contact.value.trim();
            var owner = Store.addUser(f.owner.value, 'owner', f.pin.value);
            Store.save();
            App.user = owner;
            remember();
            shell();
            UI.toast('Ready. Add your products to start selling.', 'success');
        });
        UI.$('#restoreLink').addEventListener('click', function (e) { e.preventDefault(); restoreFromFile(); });
    }

    function restoreFromFile() {
        return UI.pickFile('application/json,.json').then(function (file) {
            if (!file) return;
            var fr = new FileReader();
            fr.onload = function () {
                var ok = false;
                try { ok = Store.importData(JSON.parse(fr.result)); } catch (e) { ok = false; }
                if (!ok) { UI.toast('That file is not a MIRAI backup.', 'error'); return; }
                UI.toast('Backup restored', 'success');
                App.user = null; forget(); login();
            };
            fr.readAsText(file);
        });
    }
    App.restoreFromFile = restoreFromFile;

    // ------------------------------------------------------------- login
    function remember() { try { sessionStorage.setItem('mirai_user', App.user.id); } catch (e) {} }
    function forget() { try { sessionStorage.removeItem('mirai_user'); } catch (e) {} }

    function login() {
        document.body.className = 'auth';
        var s = Store.data().settings;
        var people = Store.users().filter(function (u) { return u.active !== false; });
        screen.innerHTML = '<div class="auth-wrap"><div class="auth-card">' +
            '<div class="auth-brand">' + BRAND.lockup(false) + '</div>' +
            '<h2>' + UI.esc(s.bizName || 'Welcome') + '</h2><p class="muted">Who is signing in?</p>' +
            '<div class="user-tiles">' + people.map(function (u) {
                return '<button class="user-tile" data-uid="' + u.id + '"><span class="avatar">' + UI.esc(u.name.charAt(0).toUpperCase()) + '</span>' +
                    '<b>' + UI.esc(u.name) + '</b><small>' + (u.role === 'owner' ? 'Owner' : 'Cashier') + '</small></button>';
            }).join('') + '</div>' +
            '<div class="auth-foot"><span class="dot-online"></span> Offline mode · data stays on this device</div></div></div>';
        UI.$$('[data-uid]').forEach(function (b) {
            b.addEventListener('click', function () {
                var u = Store.findUser(b.getAttribute('data-uid'));
                UI.pinPad('Hi, ' + UI.esc(u.name), 'Enter your PIN', null, u).then(function (ok) {
                    if (!ok) return;
                    App.user = ok; remember(); shell();
                });
            });
        });
    }
    App.lock = function () { UI.closeAll(); App.user = null; forget(); login(); };

    // ------------------------------------------------------------- shell
    function shell() {
        document.body.className = 'app';
        screen.innerHTML =
            '<aside class="side" id="side">' +
            '<div class="side-brand">' + BRAND.lockup(true) + '</div>' +
            '<nav class="side-nav" id="sideNav"></nav>' +
            '<div class="side-foot"><span class="dot-online"></span> Offline mode</div></aside>' +
            '<div class="side-scrim" id="sideScrim"></div>' +
            '<main class="main"><header class="top">' +
            '<button class="icon-btn only-mobile" id="menuBtn" aria-label="Menu">' + UI.icon('menu') + '</button>' +
            '<div class="top-title"><h1 id="pageTitle"></h1><div class="muted" id="pageSub"></div></div>' +
            '<div class="top-right" id="topRight"></div>' +
            '<div class="user-chip"><span class="avatar sm">' + UI.esc(App.user.name.charAt(0).toUpperCase()) + '</span>' +
            '<span class="hide-sm"><b>' + UI.esc(App.user.name) + '</b><small>' + (App.isOwner() ? 'Owner' : 'Cashier') + '</small></span>' +
            '<button class="icon-btn" id="lockBtn" title="Lock / switch user">' + UI.icon('lock') + '</button></div>' +
            '</header><section class="page" id="page"></section></main>';
        if (Store.isDemo()) {
            var site = (window.MIRAI_CONFIG || {}).SITE || '#';
            var bar = document.createElement('div');
            bar.className = 'demo-bar';
            bar.innerHTML = '<b>DEMO</b> Sample data — nothing you do here is saved. <a href="' + UI.esc(site) + '#buy" target="_blank" rel="noopener">Get MIRAI for ₱499</a>';
            UI.$('.main').insertBefore(bar, UI.$('.main').firstChild);
        }
        UI.$('#lockBtn').addEventListener('click', App.lock);
        UI.$('#menuBtn').addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
        UI.$('#sideScrim').addEventListener('click', function () { document.body.classList.remove('nav-open'); });
        drawNav();
        var want = (location.hash || '').replace('#/', '');
        go(can(want) ? want : (App.isOwner() ? 'dashboard' : 'pos'), true);
    }

    function drawNav() {
        var nav = UI.$('#sideNav');
        if (!nav) return;
        var low = Store.lowStock().length;
        nav.innerHTML = NAV.filter(can).map(function (id) {
            var v = Views[id];
            return '<a href="#/' + id + '" class="nav-item' + (App.route === id ? ' active' : '') + '" data-route="' + id + '">' +
                UI.icon(v.icon) + '<span>' + v.nav + '</span>' +
                (id === 'inventory' && low ? '<em class="nav-badge">' + low + '</em>' : '') +
                (id === 'cash' && !Store.currentShift() ? '<em class="nav-badge muted-badge">closed</em>' : '') + '</a>';
        }).join('');
    }
    App.drawNav = drawNav;

    function go(id, replace) {
        if (!Views[id] || !can(id)) id = App.isOwner() ? 'dashboard' : 'pos';
        App.route = id;
        var h = '#/' + id;
        if (location.hash !== h) { if (replace) history.replaceState(null, '', h); else location.hash = h; }
        document.body.classList.remove('nav-open');
        var v = Views[id];
        UI.$('#pageTitle').textContent = v.title;
        UI.$('#pageSub').textContent = typeof v.sub === 'function' ? v.sub() : (v.sub || '');
        UI.$('#topRight').innerHTML = '';
        var page = UI.$('#page');
        page.className = 'page page-' + id;
        page.style.animation = 'none'; void page.offsetWidth; page.style.animation = '';   // replay the page-in motion
        page.innerHTML = '';
        v.render(page, UI.$('#topRight'));
        drawNav();
        page.scrollTop = 0;
    }
    App.go = go;
    App.refresh = function () { if (App.route) go(App.route, true); };

    window.addEventListener('hashchange', function () {
        if (!App.user) return;
        var id = (location.hash || '').replace('#/', '');
        if (id && id !== App.route) go(id, true);
    });
    document.addEventListener('DOMContentLoaded', boot);
    return App;
})();
