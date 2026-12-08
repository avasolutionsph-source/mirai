/* MIRAI — ui.js: formatting, icons, toasts, modals, PIN pad, files. */
window.UI = (function () {
    'use strict';
    var UI = {};

    UI.$ = function (sel, root) { return (root || document).querySelector(sel); };
    UI.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
    UI.esc = function (s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    };
    UI.money = function (n) {
        var v = Number(n) || 0;
        return (v < 0 ? '−₱' : '₱') + Math.abs(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };
    UI.num = function (n) {
        var v = Math.round((Number(n) || 0) * 1000) / 1000;
        return v.toLocaleString('en-PH', { maximumFractionDigits: 3 });
    };
    UI.date = function (d) { return new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }); };
    UI.time = function (d) { return new Date(d).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }); };
    UI.dt = function (d) { return UI.date(d) + ' · ' + UI.time(d); };
    UI.pct = function (now, before) {
        if (!before) return now > 0 ? null : 0;
        return Math.round((now - before) / before * 100);
    };

    var ICONS = {
        dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
        pos: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 20h10M12 16v4"/>',
        transactions: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
        products: '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
        inventory: '<path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/>',
        expenses: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
        cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/>',
        reports: '<path d="M3 3v18h18"/><path d="M8 17v-7M13 17V6M18 17v-4"/>',
        users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
        settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
        plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>',
        trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
        edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
        print: '<path d="M6 9V2h12v7"/><rect x="6" y="14" width="12" height="8"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
        alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
        download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>',
        upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/>',
        lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
        image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
        check: '<path d="M20 6L9 17l-5-5"/>', menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
        left: '<path d="M15 18l-6-6 6-6"/>', right: '<path d="M9 18l6-6-6-6"/>',
        arrowIn: '<path d="M12 3v14M5 10l7 7 7-7"/><path d="M5 21h14"/>', arrowOut: '<path d="M12 21V7M5 14l7-7 7 7"/><path d="M5 3h14"/>',
        history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
        tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><path d="M7.5 7.5h.01"/>',
        file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>'
    };
    UI.icon = function (name, size) {
        var s = size || 18;
        return '<svg class="ic" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
    };

    // ----------------------------------------------------------------- toast
    UI.toast = function (msg, type) {
        var root = document.getElementById('toastRoot');
        if (!root) return;
        var el = document.createElement('div');
        el.className = 'toast ' + (type || 'info');
        el.textContent = msg;
        root.appendChild(el);
        setTimeout(function () { el.classList.add('out'); }, type === 'error' ? 5200 : 2600);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, type === 'error' ? 5600 : 3000);
    };

    // ----------------------------------------------------------------- modal
    var stack = [];
    UI.modal = function (o) {
        var root = document.getElementById('modalRoot');
        var wrap = document.createElement('div');
        wrap.className = 'modal-wrap';
        wrap.innerHTML = '<div class="modal ' + (o.size || '') + '" role="dialog" aria-modal="true">' +
            '<div class="modal-head"><h3>' + (o.title || '') + '</h3><button type="button" class="icon-btn" data-close aria-label="Close">' + UI.icon('x') + '</button></div>' +
            '<div class="modal-body">' + (o.body || '') + '</div>' +
            (o.footer ? '<div class="modal-foot">' + o.footer + '</div>' : '') + '</div>';
        root.appendChild(wrap);
        var api = {
            el: wrap.querySelector('.modal'),
            close: function (val) {
                if (!wrap.parentNode) return;
                wrap.parentNode.removeChild(wrap);
                stack = stack.filter(function (x) { return x !== api; });
                if (o.onClose) o.onClose(val);
            }
        };
        stack.push(api);
        wrap.addEventListener('mousedown', function (e) { if (e.target === wrap && !o.sticky) api.close(); });
        UI.$$('[data-close]', wrap).forEach(function (b) { b.addEventListener('click', function () { api.close(); }); });
        if (o.onOpen) o.onOpen(api.el, api);
        setTimeout(function () { var f = api.el.querySelector('[autofocus]') || api.el.querySelector('input:not([type=hidden]),select,textarea'); if (f && !o.noFocus) f.focus(); }, 30);
        return api;
    };
    UI.closeAll = function () { stack.slice().forEach(function (m) { m.close(); }); };
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close();
    });

    UI.confirm = function (msg, okLabel, danger) {
        return new Promise(function (resolve) {
            var done = false;
            var m = UI.modal({
                title: 'Please confirm', size: 'sm',
                body: '<p class="confirm-msg">' + msg + '</p>',
                footer: '<button class="btn" data-close>Cancel</button><button class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" data-ok>' + (okLabel || 'OK') + '</button>',
                onClose: function () { if (!done) resolve(false); }
            });
            m.el.querySelector('[data-ok]').addEventListener('click', function () { done = true; m.close(); resolve(true); });
        });
    };

    // PIN pad. roles: which roles may answer (e.g. ['owner'] for an override).
    // Wrong PINs: after 5 in a row the pad locks for 30 s, then 60 s, 2 min… (max 15 min) per further miss.
    // Kept in the app's storage, so closing the app or reloading does not reset it. A right PIN clears it.
    var PIN_LOCK = 'mirai_pin_lock';
    function pinLock() { try { return JSON.parse(KV.get(PIN_LOCK) || '{}') || {}; } catch (e) { return {}; } }
    function pinLockLeft() { var s = pinLock(); return Math.max(0, Math.min((s.until || 0) - Date.now(), (s.secs || 0) * 1000)); }
    function pinMiss() {
        var s = pinLock(); s.n = (s.n || 0) + 1;
        if (s.n >= 5) { s.secs = Math.min(900, 30 * Math.pow(2, s.n - 5)); s.until = Date.now() + s.secs * 1000; }
        KV.set(PIN_LOCK, JSON.stringify(s));
    }
    function pinGood() { if (KV.get(PIN_LOCK)) KV.remove(PIN_LOCK); }
    UI.pinLockLeft = pinLockLeft;

    UI.pinPad = function (title, hint, roles, user) {
        return new Promise(function (resolve) {
            var pin = '', done = false, tick = null;
            var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'ok'];
            var m = UI.modal({
                title: title, size: 'sm', noFocus: true,
                body: (hint ? '<p class="muted center">' + hint + '</p>' : '') +
                    '<div class="pin-dots" data-dots></div><div class="pin-err" data-err></div>' +
                    '<div class="pin-pad">' + keys.map(function (k) {
                        return '<button type="button" class="pin-key' + (k.length > 1 ? ' pin-fn' : '') + (k === 'ok' ? ' pin-ok' : '') + '" data-k="' + k + '">' + (k === 'back' ? '⌫' : (k === 'ok' ? 'OK' : k)) + '</button>';
                    }).join('') + '</div>',
                onClose: function () { clearInterval(tick); if (!done) resolve(null); }
            });
            var dots = m.el.querySelector('[data-dots]'), err = m.el.querySelector('[data-err]');
            function showLock() {
                var left = pinLockLeft(), keys = UI.$$('[data-k]', m.el);
                keys.forEach(function (b) { b.disabled = left > 0; });
                if (!left) { clearInterval(tick); tick = null; if (err.hasAttribute('data-lock')) { err.removeAttribute('data-lock'); err.textContent = ''; } return; }
                var sec = Math.ceil(left / 1000);
                err.setAttribute('data-lock', '1');
                err.textContent = 'Too many wrong PINs. Try again in ' + Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2) + '.';
                if (!tick) tick = setInterval(showLock, 500);
            }
            var want = user && user.pinLen ? user.pinLen : 0;   // known length = check automatically
            function draw() {
                var n = Math.max(want || 4, pin.length), h = '';
                for (var i = 0; i < n; i++) h += '<i class="' + (i < pin.length ? 'on' : '') + '"></i>';
                dots.innerHTML = h;
            }
            function wrong() {
                pinMiss();
                err.textContent = 'Wrong PIN';
                dots.classList.add('shake'); setTimeout(function () { dots.classList.remove('shake'); }, 400);
                pin = ''; draw();
                if (pinLockLeft()) showLock();
            }
            function tryPin(final) {
                var u = user ? (Store.checkPin(user, pin) ? user : null) : Store.userByPin(pin, roles);
                if (u) { pinGood(); done = true; m.close(); resolve(u); return; }
                if (final || pin.length >= 6 || (want && pin.length >= want)) wrong();
            }
            function press(k) {
                if (pinLockLeft()) { showLock(); return; }
                err.textContent = '';
                if (k === 'back') { pin = pin.slice(0, -1); draw(); return; }
                if (k === 'ok') { if (pin.length) tryPin(true); return; }
                if (pin.length < 6) pin += k;
                draw();
                if (pin.length >= 4) tryPin(false);
            }
            UI.$$('[data-k]', m.el).forEach(function (b) { b.addEventListener('click', function () { press(b.getAttribute('data-k')); }); });
            m.el.addEventListener('keydown', function (e) {
                if (/^\d$/.test(e.key)) press(e.key);
                else if (e.key === 'Backspace') press('back');
                else if (e.key === 'Enter') press('ok');
            });
            m.el.setAttribute('tabindex', '-1');
            m.el.focus();
            draw();
            showLock();
        });
    };

    // ---------------------------------------------------------------- files
    UI.readImage = function (file, max) {
        max = max || 360;
        return new Promise(function (resolve, reject) {
            if (!file || !/^image\//.test(file.type)) { reject(new Error('Not an image')); return; }
            var fr = new FileReader();
            fr.onload = function () {
                var img = new Image();
                img.onload = function () {
                    var k = Math.min(1, max / Math.max(img.width, img.height));
                    var c = document.createElement('canvas');
                    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
                    var g = c.getContext('2d');
                    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
                    g.drawImage(img, 0, 0, c.width, c.height);
                    resolve(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.82));
                };
                img.onerror = reject;
                img.src = fr.result;
            };
            fr.onerror = reject;
            fr.readAsDataURL(file);
        });
    };
    UI.download = function (name, text, mime) {
        var blob = new Blob([text], { type: mime || 'text/plain' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 500);
    };
    UI.csv = function (rows) {
        return '﻿' + rows.map(function (r) {
            return r.map(function (c) {
                var s = c == null ? '' : String(c);
                return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
            }).join(',');
        }).join('\r\n');
    };
    UI.pickFile = function (accept) {
        return new Promise(function (resolve) {
            var i = document.createElement('input');
            i.type = 'file'; i.accept = accept || '';
            i.onchange = function () { resolve(i.files && i.files[0] ? i.files[0] : null); };
            i.click();
        });
    };

    // Bar chart from Store.series(): plain DOM, no library.
    UI.bars = function (series, opts) {
        opts = opts || {};
        var max = Math.max.apply(null, series.map(function (b) { return b.value; }).concat([1]));
        var every = series.length > 16 ? Math.ceil(series.length / 12) : 1;
        return '<div class="bars' + (series.length > 16 ? ' dense' : '') + '">' + series.map(function (b, i) {
            var h = Math.max(2, Math.round(b.value / max * 100));
            var hot = opts.highlight === 'max' ? b.value === max && b.value > 0 : b.current;
            return '<div class="bar-col" title="' + UI.esc(b.label + ': ' + UI.money(b.value) + ' · ' + b.count + ' orders') + '">' +
                '<div class="bar-track"><div class="bar' + (hot ? ' hot' : '') + '" style="height:' + h + '%"></div></div>' +
                '<div class="bar-label">' + (i % every === 0 ? UI.esc(b.label) : '') + '</div></div>';
        }).join('') + '</div>';
    };

    UI.empty = function (title, text, icon) {
        return '<div class="empty">' + UI.icon(icon || 'file', 28) + '<b>' + UI.esc(title) + '</b>' + (text ? '<span>' + text + '</span>' : '') + '</div>';
    };
    UI.chip = function (text, kind) { return '<span class="chip ' + (kind || '') + '">' + UI.esc(text) + '</span>'; };
    UI.methodLabel = function (id) { var m = Store.METHODS.find(function (x) { return x.id === id; }); return m ? m.label : id; };
    UI.typeLabel = function (id) { var t = Store.TYPES.find(function (x) { return x.id === id; }); return t ? t.label : id; };

    return UI;
})();
