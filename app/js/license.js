/* MIRAI — license gate.
 * Activation happens ONCE online: email + key + this device's id → the license service returns a token
 * signed with MIRAI's private key. From then on the app checks that signature with the public key in
 * config.js at every start — offline, no server needed. No valid token for THIS device = the app stays locked.
 * `?demo=1` opens a throwaway demo (separate storage, nothing kept) without a license.
 */
window.License = (function () {
    'use strict';
    var TOKEN_KEY = 'mirai_license', DEVICE_KEY = 'mirai_device', PROOF_KEY = 'mirai_lic_proof', CHECKED_KEY = 'mirai_lic_checked';
    // Refund period: a refunded copy must not keep running offline. Until the app has a signed check
    // dated after the refund window, it needs a successful online check at least every 7 days.
    var REFUND_PERIOD = 31 * 86400, CHECK_EVERY = 7 * 86400000;
    var info = null;
    var cfg = function () { return window.MIRAI_CONFIG || {}; };

    function isDemo() { return /[?&]demo=1\b/.test(location.search); }

    function deviceId() {
        var d = null;
        d = KV.get(DEVICE_KEY);
        if (!d || !/^[a-z0-9-]{16,64}$/i.test(d)) {
            var b = new Uint8Array(16); crypto.getRandomValues(b);
            d = 'dev-' + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
            KV.set(DEVICE_KEY, d);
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
    function verify(token) { return signed(token).then(function (p) { return p && p.v === 1 && p.dev === deviceId() ? p : null; }); }
    // A signed "license checked OK at <server time>" note for this license on this device.
    function verifyProof(token, lic) { return signed(token).then(function (p) { return p && p.v === 2 && p.t === 'chk' && p.lic === lic && p.dev === deviceId() && p.at > 0 ? p : null; }); }
    function signed(token) {
        if (!token || typeof token !== 'string' || token.indexOf('.') < 1) return Promise.resolve(null);
        if (!window.crypto || !crypto.subtle) return Promise.reject(new Error('insecure'));
        var parts = token.split('.');
        return crypto.subtle.importKey('jwk', cfg().PUBLIC_JWK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
            .then(function (key) { return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64(parts[1]), new TextEncoder().encode(parts[0])); })
            .then(function (ok) {
                if (!ok) return null;
                return JSON.parse(new TextDecoder().decode(b64(parts[0]))) || null;
            })
            .catch(function () { return null; });
    }

    function check() {
        if (isDemo()) { info = { demo: true }; return Promise.resolve(info); }
        var t = null;
        t = KV.get(TOKEN_KEY);
        return verify(t).then(function (p) {
            info = p;
            if (!p) return p;
            return verifyProof(KV.get(PROOF_KEY), p.lic).then(function (pr) { info.checkedAt = pr ? pr.at : 0; return info; });
        });
    }

    // True while the refund period is not over and the last good check (or the activation) is over 7 days old.
    function mustCheck() {
        if (!info || info.demo || !info.lic || !info.iat) return false;
        var at = info.checkedAt || 0;
        if (at > info.iat + REFUND_PERIOD) return false;
        return Date.now() - Math.max(at, info.iat) * 1000 > CHECK_EVERY;
    }
    function ask() {
        return api('status', { lic: info.lic, dev: deviceId() }).then(function (r) {
            KV.set(CHECKED_KEY, String(Date.now()));
            if (r && r.active === false) return r;
            return verifyProof(r && r.proof, info.lic).then(function (pr) {
                if (pr) { KV.set(PROOF_KEY, r.proof); info.checkedAt = pr.at; }
                return r;
            });
        });
    }
    // The "connect once" screen. ok() when the license checks out; lost(reason) when it was refunded/moved.
    function gate(root, ok, lost) {
        document.body.className = 'auth';
        root.innerHTML = '<div class="auth-wrap"><div class="auth-card" id="licGate">' +
            '<div class="auth-brand">' + BRAND.lockup(false) + '</div>' +
            '<h2>Quick license check</h2><p class="muted" id="gateMsg">Checking your license…</p>' +
            '<button class="btn btn-primary btn-lg block" id="gateRetry" hidden>Try again</button>' +
            '<div class="lic-help"><p>During the first 35 days (the refund period) MIRAI checks its license online at least once a week. ' +
            'After that it runs fully offline. Your data is safe and stays on this device.</p></div></div></div>';
        var msg = UI.$('#gateMsg'), retry = UI.$('#gateRetry');
        function run() {
            retry.hidden = true; msg.textContent = 'Checking your license…';
            ask().then(function (r) {
                if (r && r.active === false) { deactivateHere(); lost(r.reason); return; }
                ok();
            }).catch(function (e) {
                msg.textContent = e && e.code === 'offline'
                    ? 'Connect this device to the internet (Wi-Fi or a phone hotspot) for a moment, then press Try again.'
                    : (e && e.message) || 'Could not reach the license server. Try again in a moment.';
                retry.hidden = false;
            });
        }
        retry.addEventListener('click', run);
        run();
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
                KV.set(TOKEN_KEY, r.token);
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
        var last = +KV.get(CHECKED_KEY) || 0;
        if (Math.abs(Date.now() - last) < 20 * 3600000 || navigator.onLine === false) return;
        ask().then(function (r) {
            if (r && r.active === false) { deactivateHere(); onLost(r.reason); }
        }).catch(function () {});
    }

    function deactivateHere() { KV.remove(TOKEN_KEY); KV.remove(PROOF_KEY); info = null; }

    return { check: check, screen: screen, recheck: recheck, mustCheck: mustCheck, gate: gate, info: function () { return info; }, isDemo: isDemo, deviceId: deviceId, deviceLabel: deviceLabel, verify: verify, deactivateHere: deactivateHere };
})();
