/* MIRAI website: buy (QR Ph via the license service), show + email the key, download, resend. */
(function () {
    'use strict';
    var C = window.MIRAI_CONFIG || {};
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
    var PENDING = 'mirai_site_order';

    // brand marks + small things
    if (window.BRAND) ['#logoMark', '#logoMark2', '#logoMark3'].forEach(function (id) { var el = $(id); if (el) el.innerHTML = lock(false); });
    function lock() { return '<span class="lk">' + BRAND.wordmark('#111214', '#d32030') + '<span class="lk-bar"></span><span class="lk-kanji">未来</span></span><span class="lk-tag">Business Software Solutions</span>'; }
    $('#yr').textContent = new Date().getFullYear();
    $$('img.why-photo').forEach(function (img) {   // a missing photo disappears instead of showing a broken icon
        if (img.complete && !img.naturalWidth) img.remove(); else img.addEventListener('error', function () { img.remove(); });
    });
    if (C.APP_URL) { $$('a[href="app/"]').forEach(function (a) { a.href = C.APP_URL; }); $$('a[href="app/?demo=1"]').forEach(function (a) { a.href = C.APP_URL + '?demo=1'; }); }
    if (C.DOWNLOAD_URL) $$('a[href="downloads/MIRAI-Setup.exe"]').forEach(function (a) { a.href = C.DOWNLOAD_URL; });
    var support = C.SUPPORT_EMAIL || '';
    $$('#contactLink, #faqContact').forEach(function (a) { a.href = support ? 'mailto:' + support : 'faq.html'; });
    $('#menuBtn').addEventListener('click', function () { document.body.classList.toggle('menu-open'); });
    $$('#navLinks a').forEach(function (a) { a.addEventListener('click', function () { document.body.classList.remove('menu-open'); }); });

    function toast(msg) {
        var t = $('#toast'); t.textContent = msg; t.hidden = false;
        clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 2600);
    }

    // ------------------------------------------------------------------ api
    function api(action, body) {
        return fetch(C.API + '?action=' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
            .then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (j) {
                    if (!r.ok) { var e = new Error(j.message || 'Something went wrong. Please try again.'); e.code = j.error; throw e; }
                    return j;
                });
            }, function () { throw new Error('Cannot reach the payment server. Check your internet and try again.'); });
    }

    // --------------------------------------------------------------- dialogs
    function open(id) { var d = $(id); d.hidden = false; document.body.classList.add('dlg-open'); setTimeout(function () { var i = $('input', d); if (i) i.focus(); }, 30); }
    function close(id) { $(id).hidden = true; document.body.classList.remove('dlg-open'); if (id === '#buyDlg') stopPoll(); }
    $$('.dlg-wrap').forEach(function (w) {
        w.addEventListener('mousedown', function (e) { if (e.target === w) close('#' + w.id); });
        $$('[data-close]', w).forEach(function (b) { b.addEventListener('click', function () { close('#' + w.id); }); });
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (!$('#buyDlg').hidden) close('#buyDlg'); if (!$('#resendDlg').hidden) close('#resendDlg'); } });
    function step(name) { $$('#buyDlg .dlg-step').forEach(function (s) { s.hidden = s.getAttribute('data-step') !== name; }); }

    $$('[data-buy]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); startBuy(); }); });
    $$('[data-resend]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); $('#resendOut').textContent = ''; open('#resendDlg'); }); });

    function startBuy() {
        var pend = null;
        try { pend = JSON.parse(localStorage.getItem(PENDING) || 'null'); } catch (e) {}
        if (pend && pend.orderId && pend.expiresAt && Date.parse(pend.expiresAt) > Date.now()) { showPay(pend); open('#buyDlg'); return; }
        step('form'); $('#buyErr').textContent = ''; open('#buyDlg');
    }

    // ------------------------------------------------------------------ buy
    $('#buyForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target, err = $('#buyErr'), go = $('#buyGo');
        var email = f.email.value.trim();
        if (email.toLowerCase() !== f.email2.value.trim().toLowerCase()) { err.textContent = 'The two emails do not match.'; return; }
        err.textContent = ''; go.disabled = true; go.textContent = 'Making your QR code…';
        api('start', { email: email, name: f.name.value.trim() }).then(function (r) {
            var pend = { orderId: r.orderId, qrImage: r.qrImage, expiresAt: r.expiresAt, email: email };
            try { localStorage.setItem(PENDING, JSON.stringify(pend)); } catch (x) {}
            showPay(pend);
        }).catch(function (x) { err.textContent = x.message; })
            .then(function () { go.disabled = false; go.textContent = 'Pay ₱499 with QR Ph'; });
    });

    var pollT = null, tickT = null, cur = null;
    var IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var PHONE = IOS || /Android/i.test(navigator.userAgent);
    function stopPoll() { clearTimeout(pollT); clearInterval(tickT); pollT = tickT = null; }
    function showPay(p) {
        cur = p; step('pay');
        $('#qrImg').src = p.qrImage || '';
        $('#buyDlg').classList.toggle('on-phone', PHONE);
        $('#buyDlg').classList.remove('qr-saved');
        $('.pay-phone').hidden = !PHONE;
        $$('.pay-desk').forEach(function (n) { n.hidden = PHONE; });
        $('#payTitle').textContent = PHONE ? 'Pay ₱499 with GCash or Maya' : 'Scan to pay ₱499';
        $('#payStatus').textContent = 'Waiting for your payment…';
        $('#devPay').hidden = !C.DEV;
        stopPoll();
        tickT = setInterval(tick, 1000); tick();
        poll();
    }
    function tick() {
        var left = Math.max(0, Math.floor((Date.parse(cur.expiresAt) - Date.now()) / 1000));
        $('#payTimer').textContent = Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2);
    }
    function poll() {
        api('poll', { orderId: cur.orderId }).then(function (r) {
            if (r.status === 'paid') return done(r);
            if (r.status === 'expired' || r.status === 'canceled' || r.status === 'failed') {
                stopPoll(); try { localStorage.removeItem(PENDING); } catch (x) {}
                step('expired'); return;
            }
            pollT = setTimeout(poll, 3000);
        }).catch(function () {
            $('#payStatus').textContent = 'Checking… (connection is slow)';
            pollT = setTimeout(poll, 5000);
        });
    }
    function done(r) {
        stopPoll();
        try { localStorage.removeItem(PENDING); } catch (x) {}
        step('done');
        $('#keyBox').textContent = r.key;
        $('#emailNote').innerHTML = r.emailed ? 'We also sent it to <b>' + esc(r.email) + '</b>.' : 'Write it down now — the email to <b>' + esc(r.email) + '</b> is still on its way.';
        if (!$('#buyDlg').hidden) return;
        open('#buyDlg');
    }
    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    $('#retryBuy').addEventListener('click', function () { step('form'); });
    $('#copyKey').addEventListener('click', function () {
        var k = $('#keyBox').textContent;
        (navigator.clipboard ? navigator.clipboard.writeText(k) : Promise.reject()).then(function () { toast('Key copied'); }, function () {
            var r = document.createRange(); r.selectNodeContents($('#keyBox')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Key selected — copy it');
        });
    });
    // Saving the QR on a phone: iPhone puts a download in Files (not Photos, where GCash/Maya look), so there the
    // share sheet's "Save Image" is used; Android saves downloads where the gallery picker sees them.
    function qrFile() {
        var m = /^data:([^;,]+);base64,(.*)$/.exec($('#qrImg').src || '');
        if (!m || typeof File === 'undefined') return null;
        var b = atob(m[2]), u = new Uint8Array(b.length);
        for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
        return new File([u], 'MIRAI-payment-QR.png', { type: m[1] });
    }
    function saved() { $('#buyDlg').classList.add('qr-saved'); }
    function saveQr(e) {
        if (e) e.preventDefault();
        var f = null; try { f = qrFile(); } catch (x) {}
        if (IOS && f && navigator.canShare && navigator.canShare({ files: [f] })) {
            navigator.share({ files: [f] }).then(saved, function () {});
            return;
        }
        var a = document.createElement('a'); a.href = $('#qrImg').src; a.download = 'MIRAI-payment-QR.png';
        document.body.appendChild(a); a.click(); a.remove();
        saved(); toast(IOS ? 'QR saved to Files: open it and tap Share → Save Image' : PHONE ? 'QR saved to your gallery' : 'QR saved');
    }
    $('#saveQr').addEventListener('click', saveQr);
    $('#saveQrBig').addEventListener('click', saveQr);
    // Back from GCash/Maya: check right away instead of waiting for the next poll.
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && cur && pollT && !$('#buyDlg').hidden) { clearTimeout(pollT); poll(); }
    });
    $('#devPay').addEventListener('click', function () {
        fetch(C.API.replace(/\/mirai-license$/, '/dev/pay'), { method: 'POST', body: JSON.stringify({ orderId: cur.orderId }) }).then(function () { toast('Payment simulated'); });
    });

    // A buyer who closed the tab mid-payment comes back to the same QR.
    try {
        var p0 = JSON.parse(localStorage.getItem(PENDING) || 'null');
        if (p0 && p0.orderId && Date.parse(p0.expiresAt) > Date.now() - 60000 && location.hash !== '#nobuy') { showPay(p0); open('#buyDlg'); }
    } catch (x) {}
    if (location.hash === '#buy') startBuy();

    // ---------------------------------------------------------------- resend
    $('#resendForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var out = $('#resendOut'); out.textContent = 'Sending…';
        api('resend', { email: e.target.email.value.trim() }).then(function () {
            out.textContent = 'If that email has a MIRAI license, the key is on its way. Check your spam folder too.';
        }).catch(function (x) { out.textContent = x.message; });
    });

    // ---------------------------------------------------------------- refund page
    if ($('#refundForm')) (function () {
        var peso = function (c) { return '₱' + (c / 100).toLocaleString('en-PH', { maximumFractionDigits: 2 }); };
        function show(id) { ['#rfAsk', '#rfSent', '#rfConfirm', '#rfDone'].forEach(function (x) { $(x).hidden = x !== id; }); }
        function done(r) {
            show('#rfDone');
            if (r.status === 'sent') { $('#rfDoneH').textContent = 'Refund sent'; $('#rfDoneP').textContent = 'We sent ' + peso(r.amountCentavos) + ' to your account. It usually arrives within minutes. A receipt is in your email. Your MIRAI license is now cancelled.'; }
            else if (r.status === 'failed') { $('#rfDoneH').textContent = 'Refund will be sent by hand'; $('#rfDoneP').textContent = r.message || 'We could not send the refund automatically. We will send it within 3 business days.'; }
            else { $('#rfDoneH').textContent = 'Refund in progress'; $('#rfDoneP').textContent = 'Your refund is being processed. You will get an email when it is sent.'; }
        }
        var token = (location.search.match(/[?&]t=([A-Za-z0-9_-]+)/) || [])[1];
        if (token) {
            show('#rfConfirm');
            // A button, not an automatic confirm: email scanners open links, people press buttons.
            $('#rfCGo').addEventListener('click', function () {
                var b = this; b.disabled = true; b.textContent = 'Sending your refund…'; $('#rfCErr').textContent = '';
                api('refund_confirm', { token: token }).then(done).catch(function (x) { $('#rfCErr').textContent = x.message; b.disabled = false; b.textContent = 'Confirm refund'; });
            });
            return;
        }
        var f = $('#refundForm');
        api('refund_info', {}).then(function (r) {
            f.bank.innerHTML = '<option value="">Choose GCash, Maya or your bank</option>' +
                r.banks.map(function (b) { return '<option value="' + b.code.replace(/"/g, '') + '">' + b.name.replace(/[<&]/g, '') + '</option>'; }).join('');
            var g = r.banks.filter(function (b) { return /gcash/i.test(b.name); })[0]; if (g) f.bank.value = g.code;
            $('#rfSum').innerHTML = '<span>You get back</span><b>' + peso(r.refundCentavos) + '</b><small>' + peso(r.refundCentavos + r.feeCentavos) + ' − ' + peso(r.feeCentavos) + ' cancellation fee</small>';
        }).catch(function (x) { f.bank.innerHTML = '<option value="">Could not load the list</option>'; $('#rfErr').textContent = x.message; });
        f.key.addEventListener('input', function () {
            var raw = f.key.value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^MIRAI/, '').slice(0, 16);
            f.key.value = raw ? 'MIRAI-' + raw.match(/.{1,4}/g).join('-') : '';
        });
        f.addEventListener('submit', function (e) {
            e.preventDefault();
            var go = $('#rfGo'); go.disabled = true; go.textContent = 'Sending…'; $('#rfErr').textContent = '';
            var email = f.email.value.trim();
            api('refund_request', { email: email, key: f.key.value.trim(), bankCode: f.bank.value, accountName: f.name.value.trim(), accountNumber: f.number.value.trim() })
                .then(function () { $('#rfSentTo').textContent = email; show('#rfSent'); })
                .catch(function (x) { $('#rfErr').textContent = x.message; })
                .then(function () { go.disabled = false; go.textContent = 'Email me the confirmation link'; });
        });
    })();

    // ---------------------------------------------------------------- motion
    (function () {
        var root = document.documentElement;
        if (root.classList.contains('intro')) {
            try { sessionStorage.setItem('mirai_intro', '1'); } catch (e) {}
            setTimeout(function () { var h = $('#hm'); if (h && h.parentNode) h.parentNode.removeChild(h); root.classList.remove('intro'); }, 2100);
        }
        var nav = $('.nav');
        var onScroll = function () { if (nav) nav.classList.toggle('scrolled', window.scrollY > 8); };
        window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
        if (!root.classList.contains('anim') || !('IntersectionObserver' in window)) return;
        // Cards and blocks rise into view as you scroll; siblings follow each other a beat apart.
        var SEL = ['.offer', '.sec-head', '.feat', '.frow', '.info', '.price-card', '.faq details', '.steps li', '.why-grid > *', '.all-list li',
            '.dl-grid > *', '.guarantee .g-row', '.cta-band', '.rf', '.price-grid > *', '.checks li'].join(',');
        var els = $$(SEL).filter(function (el) { return !el.closest('.hero') && !el.closest('.page-hero') && !el.closest('.dlg'); });
        var vh = window.innerHeight;
        els.forEach(function (el) {
            if (el.parentElement && el.parentElement.closest('.rv')) return;    // a parent already moves
            if (el.getBoundingClientRect().top < vh * 0.92) return;              // already on screen: leave it be
            var sibs = Array.prototype.filter.call(el.parentElement.children, function (x) { return x.matches(SEL); });
            el.style.setProperty('--rd', Math.min(sibs.indexOf(el), 5) * 0.07 + 's');
            el.classList.add('rv');
        });
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
        $$('.rv').forEach(function (el) { io.observe(el); });
    })();
})();
