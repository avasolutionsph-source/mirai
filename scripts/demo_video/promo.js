// Emotional promo: the owner's pain (kinetic text) → MIRAI as a ₱499 "team" (real app footage) → offer.
// Runs on the demo app (?demo=1) with the helpers scene.js puts on window.__H.
(function () {
    var H = window.__H, S = window.__SLOW || 1;
    var css = document.createElement('style');
    css.textContent =
        '#vcap{display:none!important}' +
        'body:has(#vstage.on) #vcur{opacity:0}#vcur{transition:opacity 300ms}' +
        '#vstage{position:fixed;inset:0;z-index:2147483600;background:radial-gradient(ellipse at center,#1b1b20 0%,#09090b 75%);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;opacity:0;transition:opacity 700ms;font-family:"Segoe UI",system-ui,sans-serif;text-align:center;pointer-events:none}' +
        '#vstage.on{opacity:1}#vstage.warm{background:radial-gradient(ellipse at center,#2a0d10 0%,#0b0506 75%)}' +
        '.L{font-size:98px;font-weight:800;line-height:1.08;letter-spacing:-.5px;opacity:0;transform:translateY(28px);filter:blur(8px);transition:opacity 600ms,transform 600ms cubic-bezier(.2,.8,.2,1),filter 600ms}' +
        '.L.on{opacity:1;transform:none;filter:none}.L.sm{font-size:58px;font-weight:600;color:#c9c9d0}.L.xs{font-size:40px;font-weight:500;color:#a9a9b2}' +
        '.L .r{color:#ff2a3a}.L .dim{color:#8a8a94}' +
        '.L.punch.on{animation:punch 520ms cubic-bezier(.2,1.4,.3,1)}@keyframes punch{from{transform:scale(1.6);opacity:0}to{transform:scale(1);opacity:1}}' +
        '.L.shake.on{animation:shake 600ms}@keyframes shake{0%,100%{transform:none}20%{transform:translateX(-14px)}40%{transform:translateX(12px)}60%{transform:translateX(-8px)}80%{transform:translateX(5px)}}' +
        '.row{display:flex;gap:26px;justify-content:center}' +
        '.clock{font:700 80px/1 Consolas,monospace;background:#16161a;border:1px solid #2c2c33;border-radius:18px;padding:20px 30px;opacity:0;transform:translateY(20px);transition:all 500ms}.clock.on{opacity:1;transform:none}.clock small{display:block;font:500 20px "Segoe UI";color:#9a9aa3;margin-top:8px}' +
        '.drw{font-size:46px;font-weight:600;display:grid;grid-template-columns:auto auto;gap:10px 60px;text-align:left;background:#141418;border:1px solid #2c2c33;border-radius:20px;padding:30px 44px}.drw b{text-align:right}.drw .short{color:#ff2a3a;font-size:60px;font-weight:900}' +
        '.drw>*{opacity:0;transition:opacity 400ms}.drw .on{opacity:1}' +
        '.mk svg{height:120px;width:auto}.mk{opacity:0;transform:scale(1.8);transition:all 650ms cubic-bezier(.2,1.2,.3,1)}.mk.on{opacity:1;transform:none}' +
        '.flash{position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:2147483601}.flash.go{animation:fl 600ms ease-out}@keyframes fl{0%{opacity:.85}100%{opacity:0}}' +
        '#vrole{position:fixed;left:50%;top:22px;z-index:2147483590;transform:translate(-50%,-30px);opacity:0;transition:all 450ms cubic-bezier(.2,1.2,.3,1);background:#0d0d10;color:#fff;border-radius:18px;padding:16px 34px 16px 22px;display:flex;align-items:center;gap:18px;box-shadow:0 16px 40px rgba(0,0,0,.35);border:2px solid #e11d2a;font-family:"Segoe UI",sans-serif;white-space:nowrap}' +
        '#vrole.on{opacity:1;transform:translate(-50%,0)}#vrole i{font-style:normal;font-size:44px}#vrole b{display:block;font-size:32px;letter-spacing:.5px}#vrole span{display:block;font-size:20px;color:#c9c9d0;margin-top:2px}' +
        '.team{display:grid;grid-template-columns:repeat(4,290px);gap:20px}.team div{background:#16161a;border:1px solid #2c2c33;border-radius:18px;padding:24px 10px;font-size:30px;font-weight:700;opacity:0;transform:translateY(20px);transition:all 450ms}.team div.on{opacity:1;transform:none}.team i{font-style:normal;display:block;font-size:70px;margin-bottom:8px}' +
        '.price{font-size:190px;font-weight:900;color:#ff2a3a;line-height:1}' +
        '.chips{display:flex;gap:14px;flex-wrap:wrap;justify-content:center;max-width:1300px}.chips span{font-size:32px;font-weight:600;background:#17171b;border:1px solid #33333a;border-radius:999px;padding:10px 22px;opacity:0;transform:scale(.8);transition:all 400ms}.chips span.on{opacity:1;transform:none}' +
        '.url{font-size:80px;font-weight:800;background:#e11d2a;border-radius:20px;padding:14px 40px}';
    document.head.appendChild(css);
    var st = document.createElement('div'); st.id = 'vstage'; document.body.appendChild(st);
    var fl = document.createElement('div'); fl.className = 'flash'; document.body.appendChild(fl);
    var role = document.createElement('div'); role.id = 'vrole'; document.body.appendChild(role);
    var lock = BRAND.lockup(true);

    function set(html, warm) { st.innerHTML = html; st.classList.toggle('warm', !!warm); }
    async function on(sel, ms) { var e = st.querySelector(sel); if (e) e.classList.add('on'); await H.wait(ms || 0); return e; }
    async function stageIn(html, warm) { set(html, warm); st.classList.add('on'); await H.wait(700); }
    async function stageOut() { st.classList.remove('on'); await H.wait(700); }
    async function roleIn(ic, t, s) { role.innerHTML = '<i>' + ic + '</i><div><b>' + t + '</b><span>' + s + '</span></div>'; role.classList.add('on'); await H.wait(400); }
    async function roleOut() { role.classList.remove('on'); await H.wait(350); }
    async function count(el, from, to, ms, fmt) {
        var t0 = performance.now(); ms *= S;
        await new Promise(function (r) { (function f(now) { var t = Math.min(1, (now - t0) / ms); el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - t, 3)))); if (t < 1) requestAnimationFrame(f); else r(); })(t0); });
    }
    var peso = function (n) { return '₱' + n.toLocaleString('en-PH'); };
    var hhmm = function (m) { var h = Math.floor(m / 60) % 24, mm = m % 60, ap = h < 12 ? 'AM' : 'PM'; return ((h + 11) % 12 + 1) + ':' + ('0' + mm).slice(-2) + ' ' + ap; };

    window.__promo = async function () {
        // set the stage under the cover: drawer open, two items running low, POS on screen
        Store.openShift(1000, App.user);
        Store.data().stock.forEach(function (s) { if (/Condensed/.test(s.name)) s.qty = 260; if (/Chicken/.test(s.name)) s.qty = 6; });
        Store.save(); App.drawNav();
        set(''); st.style.transition = 'none'; st.classList.add('on'); void st.offsetWidth; st.style.transition = '';
        document.querySelector('[data-route="pos"]').click();
        await H.wait(900);

        // 1 — you work for your café
        set('<div class="L sm" id="a">You own a café.</div><div class="L" id="b">So why does it feel like<br><span class="r">you work for it?</span></div>');
        await H.vo('p1'); await on('#a', 1700); await on('#b'); await H.voDone(500);

        // 2 — open, close, count till midnight
        set('<div class="row"><div class="clock" id="c1">6:00 AM<small>You open</small></div><div class="clock" id="c2">11:00 PM<small>You close</small></div></div>' +
            '<div class="L sm" id="b">And you count the cash…</div><div class="L" id="c">until <span class="r">midnight.</span></div>');
        await H.vo('p2');
        await on('#c1', 900); var c2 = await on('#c2', 0); count(c2.firstChild ? { set textContent(v) { c2.firstChild.nodeValue = v; } } : c2, 6 * 60, 23 * 60, 1300, hhmm);
        await H.wait(1100); await on('#b', 1300); await on('#c');
        var c3 = st.querySelector('#c .r');
        await H.voDone(300);
        // 3 — you care for them, the drawer is short
        set('<div class="L sm" id="a">You take care of your staff…</div>' +
            '<div class="drw" id="d"><span>Should be in the drawer</span><b id="d1">₱8,450</b><span>You counted</span><b id="d2">₱8,450</b><span class="r" style="color:#ff2a3a">Short</span><b class="short" id="d3">₱0</b></div>' +
            '<div class="L" id="b">So why is it <span class="r">always short?</span></div>', true);
        await H.vo('p3'); await on('#a', 1300);
        var d = st.querySelector('#d'); d.querySelectorAll('*').forEach(function (x) { x.classList.add('on'); }); d.style.opacity = 1;
        await count(st.querySelector('#d2'), 8450, 7200, 1300, peso);
        count(st.querySelector('#d3'), 0, 1250, 700, function (n) { return '−' + peso(n); });
        d.classList.add('L', 'shake', 'on'); await H.wait(500);
        await on('#b'); await H.voDone(300);

        // 4 — late, absent
        set('<div class="L" id="a">Late <span class="r">again.</span></div><div class="L" id="b">Absent <span class="r">again.</span></div><div class="L sm" id="c">And you\'re behind the counter… again.</div>');
        await H.vo('p4'); await on('#a', 1500); await on('#b', 1700); await on('#c'); await H.voDone(300);

        // 5 — are you making money?
        set('<div class="L sm" id="a">The café was full all day…</div><div class="L" id="b">But are you <span class="r">really</span> making money?</div><div class="L xs" id="c">You\'re not even sure.</div>');
        await H.vo('p5'); await on('#a', 1900); await on('#b', 2600); await on('#c'); await H.voDone(700);

        // turn
        set('<div class="L sm" id="a">You don\'t need more people.</div><div class="L punch" id="b">You need a <span class="r">SYSTEM.</span></div>');
        await H.vo('turn'); await on('#a', 2000); await on('#b'); await H.voDone(400);

        // drop: MIRAI
        window.__marks.push({ key: '__drop', at: performance.timeOrigin + performance.now() });
        set('<div class="mk" id="m">' + lock + '</div><div class="L sm" id="a">Just <span class="r">₱499</span> — but it\'s like hiring a <b style="color:#fff">whole team</b>:</div>' +
            '<div class="team"><div id="t1"><i>🧾</i>Cashier</div><div id="t2"><i>🛡️</i>Manager</div><div id="t3"><i>📦</i>Stock clerk</div><div id="t4"><i>📊</i>Financial assistant</div></div>');
        fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
        await on('#m', 600); await H.vo('intro'); await on('#a', 1400);
        for (var i = 1; i <= 4; i++) await on('#t' + i, 450);
        await H.voDone(300);
        await stageOut();

        // r1 — cashier
        await H.vo('r1'); await roleIn('🧾', 'CASHIER', 'Never gets the change wrong');
        await H.click('.pcard', 'Spanish Latte', 300); await H.click('.modal [data-vid]', '16 oz', 300);
        await H.click('.pcard', 'Clubhouse', 300);
        await H.click('#payBtn', null, 400);
        await H.click('.modal [data-cash="500"]', null, 500);
        await H.click('#payOk', null, 1300);
        await H.voDone(200);
        await H.click('.modal .btn-primary', 'New order', 300);
        await roleOut();

        // r2 — manager
        await H.click('.side-nav [data-route="cash"]', null, 300);
        await H.vo('r2'); await roleIn('🛡️', 'MANAGER', 'Watches every peso'); await H.wait(500);
        await H.to('.kpi.accent, .kpi:last-child'); await H.wait(1200);
        await H.click('.side-nav [data-route="users"]', null, 1200);
        await H.voDone(200); await roleOut();

        // r3 — stock clerk
        await H.click('.side-nav [data-route="inventory"]', null, 300);
        await H.vo('r3'); await roleIn('📦', 'STOCK CLERK', 'Warns you before you run out'); await H.wait(500);
        await H.click('#invLow', null, 1200);
        await H.voDone(200); await roleOut();

        // r4 — financial assistant
        await H.click('.side-nav [data-route="reports"]', null, 300);
        await H.vo('r4'); await roleIn('📊', 'FINANCIAL ASSISTANT', 'Your real profit, every day'); await H.wait(500);
        await H.scrollPage(420, 1300);
        await H.voDone(200); await H.scrollPage(0, 500); await roleOut();

        // r5 — anyone can cover
        await H.vo('r5'); await roleIn('🙋', 'CASHIER ABSENT?', 'Anyone on your team can learn it in minutes');
        await H.click('#lockBtn', null, 700);
        await H.click('.user-tile', 'Cashier', 600);
        for (var k of ['1', '1', '1', '1']) await H.click('.modal [data-k="' + k + '"]', null, 160);
        await H.wait(900);
        await H.voDone(300); await roleOut();

        // boss
        await stageIn('<div class="L sm" id="a">Stop working for your café.</div><div class="L punch" id="b">Be the <span class="r">BOSS</span> again. 👑</div>');
        await H.vo('boss'); await on('#a', 1700); await on('#b'); await H.voDone(500);

        // offer + CTA
        set('<div class="mk" id="m">' + lock + '</div><div class="price L punch" id="p">₱499</div><div class="L xs" id="o">Pay once · Yours for life</div>' +
            '<div class="chips"><span id="c1">✅ No monthly fees</span><span id="c2">📴 Works without internet</span><span id="c3">💳 GCash · Maya · Cash</span><span id="c4">↩️ 30-day money-back</span></div>');
        await H.vo('offer'); await on('#m', 500); await on('#p', 900); await on('#o', 1200);
        for (var j = 1; j <= 4; j++) await on('#c' + j, 900);
        await H.voDone(200);
        set('<div class="mk on">' + lock + '</div><div class="L" id="a">Try the <span class="r">FREE demo</span> today</div><div class="url L punch" id="u">miraipos.net</div>');
        await H.vo('cta'); await on('#a', 600); await on('#u'); await H.voDone(2200);
        return 'promo ok';
    };
})();
