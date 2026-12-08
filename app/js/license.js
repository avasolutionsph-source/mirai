/* MIRAI — license gate.
 * Activation happens ONCE online: email + key + this device's id → the license service returns a token
 * signed with MIRAI's private key. From then on the app checks that signature with the public key in
 * config.js at every start — offline, no server needed. No valid token for THIS device = the app stays locked.
 * `?demo=1` opens a throwaway demo (separate storage, nothing kept) without a license.
 */
window.License = (function () {
    'use strict';
    var TOKEN_KEY = 'mirai_license', DEVICE_KEY = 'mirai_device';
    var info = null;
    var cfg = function () { return window.MIRAI_CONFIG || {}; };

    function isDemo() { return /[?&]demo=1\b/.test(location.search); }

    function deviceId() {
        var d = null;
        try { d = localStorage.getItem(DEVICE_KEY); } catch (e) {}
        if (!d || !/^[a-z0-9-]{16,64}$/i.test(d)) {
            var b = new Uint8Array(16); crypto.getRandomValues(b);
            d = 'dev-' + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
            try { localStorage.setItem(DEVICE_KEY, d); } catch (e) {}
        }
        return d;
    }
    function deviceLabel() {
        var ua = navigator.userAgent || '';
        var os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Device';
        var br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
        return os + ' · ' + br;
    }
    function b64(s) {
        s = s.replace(/-/g, '+').replace(/_/g, '/');
        while (s.length % 4) s += '=';
        var bin = atob(s), out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    // Resolves with the token's payload when it is genuine AND for this device; else null.
    function verify(token) {
        if (!token || typeof token !== 'string' || token.indexOf('.') < 1) return Promise.resolve(null);
        if (!window.crypto || !crypto.subtle) return Promise.reject(new Error('insecure'));
        var parts = token.split('.');
        return crypto.subtle.importKey('jwk', cfg().PUBLIC_JWK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
            .then(function (key) { return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64(parts[1]), new TextEncoder().encode(parts[0])); })
            .then(function (ok) {
                if (!ok) return null;
                var p = JSON.parse(new TextDecoder().decode(b64(parts[0])));
                return p && p.v === 1 && p.dev === deviceId() ? p : null;
            })
            .catch(function () { return null; });
    }

    function check() {
        if (isDemo()) { info = { demo: true }; return Promise.resolve(info); }
        var t = null;
        try { t = localStorage.getItem(TOKEN_KEY); } catch (e) {}
        return verify(t).then(function (p) { info = p; return p; });
    }

    function api(action, body) {
        return fetch(cfg().API + '?action=' + action, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
                if (!r.ok) { var e = new Error(j.message || 'Could not reach the license server.'); e.code = j.error; throw e; }
                return j;
            });
        }, function () { var e = new Error('No internet connection. Activation needs internet once; after that MIRAI works offline.'); e.code = 'offline'; throw e; });
    }

    function activate(email, key, move) {
        return api('activate', { email: email, key: key, deviceId: deviceId(), label: deviceLabel(), move: !!move }).then(function (r) {
            return verify(r.token).then(function (p) {
                if (!p) throw new Error('The license server answered with a token this app cannot verify. Update MIRAI or contact support.');
                try { localStorage.setItem(TOKEN_KEY, r.token); } catch (e) {}
                info = p;
                return { payload: p, moved: r.moved, movesLeft: r.movesLeft };
            });
        });
    }

    // Full-screen lock. `done` is called once a valid license is stored.
    function screen(root, done) {
        document.body.className = 'auth';
        var site = cfg().SITE || '#';
        root.innerHTML = '<div class="auth-wrap"><div class="auth-card">' +
            '<div class="auth-brand">' + BRAND.lockup(false) + '</div>' +
            '<h2>Activate MIRAI</h2><p class="muted">Enter the email you paid with and the license key we sent there.</p>' +
            '<form id="licForm" autocomplete="off">' +
            '<label>Email<input name="email" type="email" required maxlength="120" autocomplete="email"></label>' +
            '<label>License key<input name="key" required maxlength="40" placeholder="MIRAI-XXXX-XXXX-XXXX-XXXX" class="key-input" autocapitalize="characters" spellcheck="false"></label>' +
            '<div class="lic-err" id="licErr"></div>' +
            '<button class="btn btn-primary btn-lg block" type="submit" id="licGo">Activate</button></form>' +
            '<div class="lic-help"><p>Activation needs internet <b>once</b>. After that MIRAI works offline.</p>' +
            '<p>No key yet? <a href="' + UI.esc(site) + '#buy" target="_blank" rel="noopener">Buy MIRAI for ₱499</a> · <a href="?demo=1">Try the demo</a></p>' +
            '<p class="muted xs">Device: ' + UI.esc(deviceLabel()) + '</p></div></div></div>';
        var f = UI.$('#licForm'), err = UI.$('#licErr'), go = UI.$('#licGo');
        f.key.addEventListener('input', function () {
            var raw = f.key.value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^MIRAI/, '').slice(0, 16);
            f.key.value = raw ? 'MIRAI-' + raw.match(/.{1,4}/g).join('-') : '';
        });
        function submit(move) {
            err.textContent = ''; go.disabled = true; go.textContent = 'Checking…';
            activate(f.email.value.trim(), f.key.value.trim(), move).then(function (r) {
                UI.toast(r.moved ? 'MIRAI moved to this device. ' + r.movesLeft + ' moves left.' : 'MIRAI is activated on this device.', 'success');
                done(r.payload);
            }).catch(function (e) {
                go.disabled = false; go.textContent = 'Activate';
                if (e.code === 'in_use') {
                    UI.confirm(UI.esc(e.message) + '<br><br>The other device locks itself the next time it opens while online.', 'Move to this device').then(function (yes) { if (yes) submit(true); });
                    return;
                }
                err.textContent = e.message;
            });
        }
        f.addEventListener('submit', function (e) { e.preventDefault(); submit(false); });
    }

    // Once a day while online: if this device's license moved elsewhere or was refunded, lock it.
    // Offline or server trouble = keep working (the app must never stop a sale because of Wi-Fi).
    function recheck(onLost) {
        if (!info || info.demo || !info.lic) return;
        var last = 0;
        try { last = +localStorage.getItem('mirai_lic_checked') || 0; } catch (e) {}
        if (Date.now() - last < 20 * 3600000 || navigator.onLine === false) return;
        api('status', { lic: info.lic, dev: deviceId() }).then(function (r) {
            try { localStorage.setItem('mirai_lic_checked', String(Date.now())); } catch (e) {}
            if (r && r.active === false) { deactivateHere(); onLost(r.reason); }
        }).catch(function () {});
    }

    function deactivateHere() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} info = null; }

    return { check: check, screen: screen, recheck: recheck, info: function () { return info; }, isDemo: isDemo, deviceId: deviceId, deviceLabel: deviceLabel, verify: verify, deactivateHere: deactivateHere };
})();
