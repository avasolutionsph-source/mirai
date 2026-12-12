// "How to get MIRAI" guide, in two parts: the website (buy → key → email → download) and the app (activate → set up).
// Runs on the dev server (fake payment). Uses the helpers scene.js puts on window.__H.
(function () {
    var H = window.__H, card = H.card;
    var css = document.createElement('style');
    css.textContent =
        '#devPay{display:none!important}' +
        'body:has(#vcard.on) #vcur{opacity:0}#vcur{transition:opacity 300ms}' +
        '#vmail{position:fixed;inset:0;z-index:2147483630;background:rgba(10,10,12,.55);display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;transition:opacity 500ms}' +
        '#vmail.on{opacity:1}#vmail .win{width:760px;height:700px;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.45);display:flex;flex-direction:column;transform:translateY(24px);transition:transform 500ms}' +
        '#vmail.on .win{transform:none}#vmail .hd{padding:16px 22px;border-bottom:1px solid #e8e8ec;font:14px/1.45 system-ui,Segoe UI,sans-serif;color:#555}#vmail .hd b{color:#111;font-size:18px;display:block;margin-bottom:4px}' +
        '#vmail iframe{flex:1;border:0;width:100%}' +
        '.vsteps{display:flex;gap:22px;margin-top:14px}.vsteps div{width:270px;background:#17171b;border:1px solid #2b2b31;border-radius:16px;padding:22px 22px 24px;text-align:left;opacity:0;transform:translateY(16px);transition:opacity 500ms,transform 500ms}' +
        '.vsteps div.on{opacity:1;transform:none}.vsteps i{font-style:normal;display:inline-flex;width:38px;height:38px;border-radius:50%;background:#e11d2a;color:#fff;font-weight:700;font-size:20px;align-items:center;justify-content:center;margin-bottom:12px}' +
        '.vsteps b{display:block;font-size:22px;color:#fff;margin-bottom:6px}.vsteps span{font-size:17px;color:#bdbdc4;line-height:1.4}.vsteps em{font-style:normal;color:#fff;background:#2c2c33;padding:1px 7px;border-radius:5px}';
    document.head.appendChild(css);
    // show the real-looking QR (opens miraipos.net) instead of the dev server's placeholder, without a flash
    var qi = document.getElementById('qrImg');
    if (qi && window.__QR) new MutationObserver(function () { if (qi.src !== window.__QR) qi.src = window.__QR; }).observe(qi, { attributes: true, attributeFilter: ['src'] });
    var lock = (window.BRAND && BRAND.lockup) ? BRAND.lockup(true) : '<b style="font-size:54px;letter-spacing:.12em">MIRAI <span style="background:#d32030;padding:0 8px;letter-spacing:0">未来</span></b>';

    window.__parts = {
        site: async function (mailHtml) {
            card.style.transition = 'none'; card.classList.add('on');
            card.innerHTML = '<div class="lk">' + lock + '</div><h1>How to get <span class="red">MIRAI POS</span></h1><p>Buy · Download · Activate — in a few minutes</p>';
            void card.offsetWidth; card.style.transition = '';
            await H.wait(600); await H.vo('intro'); await H.voDone(300);
            await H.hideCard();

            await H.vo('site');
            await H.say('1 · Go to miraipos.net', 'Click “Get MIRAI”');
            await H.wait(1200);
            await H.scrollPage(500, 1300); await H.wait(500); await H.scrollPage(0, 900);
            var hb = document.querySelector('a.btn-lg[data-buy]') || document.querySelector('[data-buy]'); hb.id = 'vbuy';
            await H.click('#vbuy', null, 900);

            await H.voDone();
            await H.vo('form');
            await H.say('2 · Enter your name and email', 'Your license key is sent to this email');
            await H.type('#buyForm [name="name"]', 'Juan Dela Cruz');
            await H.type('#buyForm [name="email"]', 'juan@email.com');
            await H.type('#buyForm [name="email2"]', 'juan@email.com');
            await H.voDone(200);
            await H.click('#buyGo', null, 1200);

            await H.vo('qr');
            await H.say('3 · Scan the QR Ph code', 'GCash · Maya · any bank app — pay exactly ₱499');
            await H.to('#qrImg');
            await H.voDone(600);
            window.__pay = true;                                   // the recorder simulates the payment now
            await H.need('#buyDlg [data-step="done"]:not([hidden]) #keyBox');
            await H.wait(500);

            await H.vo('key');
            await H.say('4 · Your license key', 'Shown right away — copy it and keep it safe');
            await H.to('#keyBox'); await H.wait(600);
            await H.click('#copyKey', null, 900);
            await H.voDone(300);

            // the email
            var m = document.createElement('div'); m.id = 'vmail';
            m.innerHTML = '<div class="win"><div class="hd"><b>Your MIRAI license key</b>From: MIRAI Business Systems · To: juan@email.com</div><iframe></iframe></div>';
            document.body.appendChild(m);
            m.querySelector('iframe').srcdoc = window.__MAIL || mailHtml || '<p style="font:16px sans-serif;padding:30px">Your MIRAI license key</p>';
            await H.wait(300);
            await H.vo('email');
            await H.say('5 · Check your email', 'Your key + simple steps to get started');
            m.classList.add('on');
            await H.wait(1500);
            var fr = m.querySelector('iframe');
            try { var se = fr.contentDocument.scrollingElement, t0 = performance.now(); await new Promise(function (r) { (function st(now) { var t = Math.min(1, (now - t0) / (1800 * window.__SLOW)); se.scrollTop = 220 * t; if (t < 1) requestAnimationFrame(st); else r(); })(t0); }); } catch (e) {}
            await H.voDone(400);
            m.classList.remove('on'); await H.wait(600);

            await H.vo('download');
            await H.say('6 · Download for Windows', 'Get the MIRAI installer');
            await H.click('#doneDl', null, 900);
            await H.voDone(300);
            await H.unsay();

            card.innerHTML = '<h1>Install <span class="red">MIRAI</span></h1>' +
                '<div class="vsteps"><div><i>1</i><b>Open the file</b><span>Double-click <em>MIRAI-Setup.exe</em> in your Downloads</span></div>' +
                '<div><i>2</i><b>Blue warning?</b><span>Click <em>More info</em>, then <em>Run anyway</em></span></div>' +
                '<div><i>3</i><b>Done</b><span>MIRAI installs and opens by itself</span></div></div>';
            card.classList.add('on');
            await H.wait(500);
            await H.vo('install');
            var cards = card.querySelectorAll('.vsteps div');
            for (var i = 0; i < cards.length; i++) { cards[i].classList.add('on'); await H.wait(1500); }
            await H.voDone(500);
            return 'site ok';
        },
        app: async function (email, key) {
            var lk = (window.BRAND && BRAND.lockup) ? BRAND.lockup(true) : lock;
            card.style.transition = 'none'; card.classList.add('on');
            card.innerHTML = '<div class="lk">' + lk + '</div><p>Opening MIRAI…</p>';
            void card.offsetWidth; card.style.transition = '';
            await H.wait(500);
            await H.hideCard();

            await H.vo('activate');
            await H.say('7 · Activate MIRAI', 'Enter your email and license key — internet needed only once');
            await H.type('#licForm [name="email"]', email);
            var kf = await H.click('#licForm [name="key"]', null, 400);   // paste the copied key
            kf.focus(); kf.value = key; kf.dispatchEvent(new Event('input', { bubbles: true })); await H.wait(700);
            await H.voDone(200);
            await H.click('#licGo', null, 1500);

            await H.vo('setup');
            await H.say('8 · Set up your business', 'Business name, owner and PIN');
            await H.type('#setupForm [name="biz"]', 'Kape ni Juan');
            await H.type('#setupForm [name="owner"]', 'Juan');
            await H.type('#setupForm [name="contact"]', '0917 123 4567');
            await H.type('#setupForm [name="pin"]', '1234');
            await H.type('#setupForm [name="pin2"]', '1234');
            await H.voDone(200);
            await H.click('#setupForm button[type="submit"]', null, 1200);

            await H.vo('ready');
            await H.say('You’re ready to sell!', 'Works offline · data stays on your computer');
            await H.wait(1200);
            await H.click('.side-nav [data-route="pos"]', null, 1000);
            await H.voDone(500);
            await H.unsay();

            card.innerHTML = '<div class="lk">' + lk + '</div><h1>Get <span class="red">MIRAI POS</span> — ₱499</h1><p>One-time payment · 30-day money-back guarantee · miraipos.net</p>';
            card.classList.add('on'); await H.wait(500);
            await H.vo('outro'); await H.voDone(1500);
            return 'app ok';
        }
    };
})();
