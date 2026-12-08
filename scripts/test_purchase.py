"""MIRAI purchase → email → activation, end to end, against server/dev-server.mjs (real license core,
in-memory db, fake NextPay, outbox instead of email) in headless Chrome.

  python scripts/test_purchase.py
"""
import os, re, sys, time, json, base64, shutil, subprocess, tempfile, urllib.request, pathlib, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from cdp import CDP, http_json  # noqa: E402
try: sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception: pass
PORT, CDP_PORT = 8141, 9282
BASE = 'http://127.0.0.1:%d' % PORT
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
SHOTS = os.path.join(HERE, 'shots'); os.makedirs(SHOTS, exist_ok=True)
passed = failed = 0
def ok(name, cond, info=''):
    global passed, failed
    if cond: passed += 1; print('  PASS', name)
    else: failed += 1; print('  FAIL', name, '--', info)
def get(path):
    return json.loads(urllib.request.urlopen(BASE + path, timeout=5).read())
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'}, method='POST')
    return json.loads(urllib.request.urlopen(req, timeout=5).read())

subprocess.run([sys.executable, os.path.join(HERE, 'build_site.py')], check=True, stdout=subprocess.DEVNULL)
profile = tempfile.mkdtemp(prefix='mirai-buy-')
procs = [subprocess.Popen(['node', os.path.join(ROOT, 'server', 'dev-server.mjs'), str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
         subprocess.Popen([CHROME, '--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + profile, '--remote-debugging-port=%d' % CDP_PORT, 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
try:
    for _ in range(80):
        try: urllib.request.urlopen(BASE + '/', timeout=2).read(10); http_json(CDP_PORT, '/json/version'); break
        except Exception: time.sleep(0.25)
    c = CDP(http_json(CDP_PORT, '/json/new?about:blank', method='PUT')['webSocketDebuggerUrl']); c.sock.settimeout(60)
    c.send('Runtime.enable'); c.send('Page.enable'); c.send('Network.enable'); c.send('Network.setCacheDisabled', {'cacheDisabled': True})
    c.send('Page.addScriptToEvaluateOnNewDocument', {'source': "window.__errs=[];addEventListener('error',function(e){__errs.push(String(e.message||e))});addEventListener('unhandledrejection',function(e){__errs.push('rej '+String(e.reason&&e.reason.message||e.reason))});"})
    def js(e): return c.eval('{' + e + ' }')
    def size(w, h, mobile=False): c.send('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2 if mobile else 1, 'mobile': mobile})
    def shot(name, full=False):
        time.sleep(0.4)
        p = {'format': 'png'}
        if full:
            m = c.send('Page.getLayoutMetrics'); h = int(m['cssContentSize']['height'])
            p['clip'] = {'x': 0, 'y': 0, 'width': int(m['cssContentSize']['width']), 'height': h, 'scale': 1}; p['captureBeyondViewport'] = True
        r = c.send('Page.captureScreenshot', p); open(os.path.join(SHOTS, name), 'wb').write(base64.b64decode(r['data']))
    def go(url, ready):
        c.send('Page.navigate', {'url': url}); c.wait_for("document.readyState==='complete' && (" + ready + ")", 20); time.sleep(0.3)

    print('1. landing page')
    size(1366, 900)
    go(BASE + '/', "!!document.querySelector('.hero')")
    ok('home: logo, ₱499 offer, buy button, nav links to separate pages', js("!!document.querySelector('#logoMark svg') && document.querySelector('.offer-r .price').textContent==='₱499' && [...document.querySelectorAll('#navLinks a')].map(a=>a.getAttribute('href')).join()==='/,/features,/pricing,/how-it-works,/download,/faq' && document.querySelector('#navLinks a.on').textContent==='Home'"))
    shot('20_landing.png', full=True)
    PAGES = [('features', 'Features', "document.querySelectorAll('.all-list li').length===14 && document.querySelectorAll('.frow img').length===4"),
             ('pricing', 'Pricing', "!!document.querySelector('.price-card [data-buy]')"),
             ('how-it-works', 'How it works', "document.querySelectorAll('.steps li').length===3"),
             ('download', 'Download', "document.getElementById('dlWin').getAttribute('href').endsWith('/downloads/MIRAI-Setup.exe')"),
             ('faq', 'FAQ', "document.querySelectorAll('.faq details').length>=7")]
    for url, label, cond in PAGES:
        go(BASE + '/' + url, "!!document.querySelector('.page-hero')")
        ok('%s: own page, its nav item marked, content present, no errors' % label, js("(document.querySelector('#navLinks a.on')||{}).textContent===%s && (%s) && !window.__errs.length" % (json.dumps(label), cond)), js("[(document.querySelector('#navLinks a.on')||{}).textContent, window.__errs]"))
        shot('20_%s.png' % url, full=True)
    go(BASE + '/', "!!document.querySelector('.hero')")
    exe = urllib.request.urlopen(BASE + '/downloads/MIRAI-Setup.exe').read()
    ok('Windows installer downloads (a real .exe)', exe[:2] == b'MZ' and len(exe) > 50_000_000, len(exe))

    print('2. buy: email → QR → pay → key on screen + email')
    js("document.querySelector('.hero [data-buy]').click(); 1"); time.sleep(0.2)
    js("const f=document.getElementById('buyForm'); f.name.value='Ana Reyes'; f.email.value='Ana@Example.com'; f.email2.value='ana@example.com'; f.requestSubmit(); 1")
    c.wait_for("!document.querySelector('[data-step=pay]').hidden && !!document.getElementById('qrImg').src", 10)
    ok('QR shown, timer running, order saved for resume', js("document.getElementById('payTimer').textContent.indexOf(':')>0 && !!JSON.parse(localStorage.getItem('mirai_site_order')).orderId"))
    shot('21_pay_qr.png')
    time.sleep(3.5)
    ok('still waiting before payment', js("!document.querySelector('[data-step=pay]').hidden"))
    ok('mismatched emails were not the case (no error)', js("document.getElementById('buyErr').textContent") == '')
    js("document.getElementById('devPay').click(); 1")
    c.wait_for("!document.querySelector('[data-step=done]').hidden", 15)
    key = js("document.getElementById('keyBox').textContent")
    ok('license key shown: MIRAI-XXXX-XXXX-XXXX-XXXX', len(key) == 25 and key.startswith('MIRAI-'), key)
    ok('says it was emailed', 'sent it to' in js("document.getElementById('emailNote').textContent"))
    shot('22_done_key.png')
    out = get('/api/dev/outbox')
    ok('exactly one email, to the lowercased address, containing the key', len(out) == 1 and out[0]['to'] == 'ana@example.com' and key in out[0]['text'], out)
    db = get('/api/dev/db')
    ok('order paid, license linked', db['mirai_orders'][0]['status'] == 'paid' and db['mirai_licenses'][0]['key'] == key)
    js("document.querySelector('#buyDlg [data-close]').click(); 1")
    ok('pending order cleared', js("localStorage.getItem('mirai_site_order')") is None)

    print('3. resend my key')
    js("document.querySelector('[data-resend]').click(); document.querySelector('#resendForm input').value='ana@example.com'; document.getElementById('resendForm').requestSubmit(); 1"); time.sleep(0.6)
    ok('resend: email sent again, neutral message', len(get('/api/dev/outbox')) == 2 and 'If that email' in js("document.getElementById('resendOut').textContent"))

    print('4. app is locked without a license')
    go(BASE + '/app/', "!!document.getElementById('licForm')")
    ok('activation screen instead of the app', js("!document.querySelector('.side') && !!document.getElementById('licForm')"))
    shot('23_app_locked.png')
    js("const f=document.getElementById('licForm'); f.email.value='ana@example.com'; f.key.value='MIRAI-AAAA-BBBB-CCCC-DDDD'; f.key.dispatchEvent(new Event('input')); f.requestSubmit(); 1"); time.sleep(0.6)
    ok('wrong key refused with a clear message', 'do not match' in js("document.getElementById('licErr').textContent"), js("document.getElementById('licErr').textContent"))
    js("const f=document.getElementById('licForm'); f.email.value='ANA@example.com'; f.key.value='%s'; f.key.dispatchEvent(new Event('input')); f.requestSubmit(); 1" % key.lower().replace('-', ''))
    c.wait_for("!!document.getElementById('setupForm')", 10)
    ok('key typed in lowercase without dashes still activates → setup screen', js("document.getElementById('setupForm')!==null"))
    js("const f=document.getElementById('setupForm'); f.biz.value='Kape ni Ana'; f.owner.value='Ana'; f.pin.value='1357'; f.pin2.value='1357'; f.requestSubmit(); 1")
    c.wait_for("document.body.classList.contains('app')", 15)
    js("App.go('settings'); 1"); time.sleep(0.3)
    ok('Settings shows the license (email + last 4)', 'ana@example.com' in js("document.querySelector('.lic-card').textContent") and key[-4:] in js("document.querySelector('.lic-card').textContent"))
    shot('24_settings_license.png')

    print('5. works offline after activation; a forged token does not')
    c.send('Network.setBlockedURLs', {'urls': ['*api/mirai-license*']})
    c.send('Network.emulateNetworkConditions', {'offline': True, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1})
    c.send('Page.reload'); time.sleep(1.5)
    c.wait_for("document.readyState==='complete'", 10); time.sleep(0.6)
    ok('offline reload: app opens (sign-in), no activation screen', js("!document.getElementById('licForm') && (!!document.querySelector('.user-tiles') || !!document.querySelector('.side'))"))
    c.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1})
    c.send('Network.setBlockedURLs', {'urls': []})
    tok = js("localStorage.getItem('mirai_license')")
    body, sig = tok.split('.')
    pay = json.loads(base64.urlsafe_b64decode(body + '=' * (-len(body) % 4)))
    pay['email'] = 'thief@x.com'
    forged = base64.urlsafe_b64encode(json.dumps(pay, separators=(',', ':')).encode()).decode().rstrip('=') + '.' + sig
    js("localStorage.setItem('mirai_license', %s); 1" % json.dumps(forged))
    go(BASE + '/app/', "!!document.getElementById('licForm') || !!document.querySelector('.user-tiles')")
    ok('edited token rejected → locked', js("!!document.getElementById('licForm')"))
    js("localStorage.setItem('mirai_license', %s); localStorage.setItem('mirai_device','dev-0000000000000000'); 1" % json.dumps(tok))
    go(BASE + '/app/', "!!document.getElementById('licForm') || !!document.querySelector('.user-tiles')")
    ok('genuine token copied to another device → locked', js("!!document.getElementById('licForm')"))

    print('6. one computer only: another device is refused; support frees the key when a customer changes computers')
    js("const f=document.getElementById('licForm'); f.email.value='ana@example.com'; f.key.value='%s'; f.key.dispatchEvent(new Event('input')); f.requestSubmit(); 1" % key)
    c.wait_for("(document.getElementById('licErr')||{}).textContent.length > 0", 10)
    msg = js("document.getElementById('licErr').textContent")
    ok('another device is refused with a clear message, no move offered', 'one computer only' in msg and not js("!!document.querySelector('.modal [data-ok]')"), msg)
    db = get('/api/dev/db')
    ok('server: still only the original device active', [a['device_id'] for a in db['mirai_activations'] if a['active']] == [pay['dev']], db['mirai_activations'])
    ok('support frees the key', post('/api/dev/free', {'key': key})['freed'] == 1)
    js("document.getElementById('licForm').requestSubmit(); 1")
    c.wait_for("!document.getElementById('licForm')", 10)
    db = get('/api/dev/db')
    ok('after support: the new computer activates, one active device', sum(1 for a in db['mirai_activations'] if a['active']) == 1 and [a['device_id'] for a in db['mirai_activations'] if a['active']] == ['dev-0000000000000000'])
    js("localStorage.setItem('mirai_license', %s); localStorage.setItem('mirai_device', %s); localStorage.removeItem('mirai_lic_checked'); 1" % (json.dumps(tok), json.dumps(pay['dev'])))
    go(BASE + '/app/', "!!document.getElementById('licForm') || !!document.querySelector('.user-tiles') || !!document.querySelector('.side')")
    time.sleep(1.0)
    ok('old device: valid offline token, but the online check locks it', js("!!document.getElementById('licForm')"))

    print('6b. 30-day refund: request -> email link -> confirm -> ₱349 payout, license cancelled')
    go(BASE + '/refund', "document.querySelectorAll('#refundForm select option').length > 2")
    ok('refund page: banks loaded, GCash preselected, shows ₱349 back and the ₱150 fee', js("document.querySelector('#refundForm').bank.selectedOptions[0].textContent") == 'GCash (G-Xchange)' and '₱349' in js("document.getElementById('rfSum').textContent") and '₱150' in js("document.getElementById('rfSum').textContent"))
    shot('26_refund.png')
    js("const f=document.getElementById('refundForm'); f.email.value='ana@example.com'; f.key.value='%s'; f.name.value='Ana Reyes'; f.number.value='0917 555 1234'; f.requestSubmit(); 1" % key)
    c.wait_for("!document.getElementById('rfSent').hidden || document.getElementById('rfErr').textContent.length > 0", 10)
    ok('request accepted: check your email', not js("document.getElementById('rfSent').hidden"), js("document.getElementById('rfErr').textContent"))
    mail = [m for m in get('/api/dev/outbox') if m['subject'] == 'Confirm your MIRAI refund'][-1]
    link = re.search(r'(http\S+refund\?t=[A-Za-z0-9_-]+)', mail['text']).group(1)
    go(link, "!document.getElementById('rfConfirm').hidden")
    ok('opening the email link does NOT send money by itself', get('/api/dev/payouts') == [])
    js("document.getElementById('rfCGo').click(); 1")
    c.wait_for("!document.getElementById('rfDone').hidden || document.getElementById('rfCErr').textContent.length > 0", 15)
    ok('confirm: refund sent screen', js("document.getElementById('rfDoneH').textContent") == 'Refund sent', js("document.getElementById('rfCErr').textContent"))
    shot('27_refund_sent.png')
    po = get('/api/dev/payouts'); db = get('/api/dev/db')
    ok('exactly one payout of ₱349 to the GCash number given', len(po) == 1 and po[0]['amountCentavos'] == 34900 and po[0]['accountNumber'] == '09175551234' and po[0]['bankCode'] == 'GXCHPHM2XXX', po)
    ok('license cancelled, order refunded', db['mirai_licenses'][0]['revoked'] is True and db['mirai_orders'][0]['status'] == 'refunded')
    js("localStorage.removeItem('mirai_lic_checked'); 1")
    go(BASE + '/app/', "!!document.getElementById('licForm') || !!document.querySelector('.user-tiles') || !!document.querySelector('.side')"); time.sleep(1.0)
    go(BASE + '/app/', "!!document.getElementById('licForm') || !!document.querySelector('.user-tiles') || !!document.querySelector('.side')")
    ok('the refunded app locks itself at its next online start', js("!!document.getElementById('licForm')"))

    print('7. demo needs no license and keeps nothing')
    js("localStorage.clear(); 1")
    go(BASE + '/app/?demo=1', "!!document.querySelector('.demo-bar')")
    ok('demo opens straight into the app with sample data', js("!!document.querySelector('.kpis') && Store.data().orders.length>100"))
    ok('demo writes nothing into the real data slot', js("localStorage.getItem('mirai_data_v1')===null && !localStorage.getItem('mirai_license')"))
    shot('25_demo.png')

    print('9. phone layout')
    size(390, 844, True)
    for url in ['', 'features', 'pricing', 'how-it-works', 'download', 'faq']:
        go(BASE + '/' + url + '#nobuy', "!!document.querySelector('.nav')")
        ok('phone, no horizontal scroll: /' + url, js("document.documentElement.scrollWidth <= innerWidth + 1"))
    go(BASE + '/#nobuy', "!!document.querySelector('.hero')")
    shot('26_landing_phone.png')
    errs = js("window.__errs")
    ok('zero JS errors on the last page', not errs, errs)
finally:
    for p in procs:
        try: p.terminate(); p.wait(5)
        except Exception: pass
    shutil.rmtree(profile, ignore_errors=True)
print('\n%d pass, %d fail' % (passed, failed))
sys.exit(1 if failed else 0)
