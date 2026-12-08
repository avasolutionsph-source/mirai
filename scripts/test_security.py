"""MIRAI security checks in headless Chrome against the dev server (fake payments, real license core).

  python scripts/build_site.py && python scripts/test_security.py

Checks: security headers + no Content-Security-Policy violations on every site page and the app,
the weekly license check during the refund period (online, offline, after the period, forged note),
and the PIN lockout.
"""
import os, sys, time, json, base64, glob, subprocess, tempfile, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from cdp import CDP, http_json  # noqa: E402
try: sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception: pass

PORT, CDP_PORT = 8160, 9290
BASE = 'http://127.0.0.1:%d' % PORT
CHROME = next(p for p in [r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'] if os.path.exists(p))
passed = failed = 0
def ok(name, cond, info=''):
    global passed, failed
    if cond: passed += 1; print('  PASS', name)
    else: failed += 1; print('  FAIL', name, '--', info)

profile = tempfile.mkdtemp(prefix='mirai-sec-')
procs = [subprocess.Popen(['node', os.path.join(ROOT, 'server', 'dev-server.mjs'), str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
         subprocess.Popen([CHROME, '--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + profile, '--remote-debugging-port=%d' % CDP_PORT, '--window-size=1280,860', 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
try:
    for _ in range(80):
        try: urllib.request.urlopen(BASE + '/', timeout=2).read(10); http_json(CDP_PORT, '/json/version'); break
        except Exception: time.sleep(0.25)
    def api(path, body):
        req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'}, method='POST')
        return json.loads(urllib.request.urlopen(req, timeout=10).read())

    print('1. security headers')
    for path in ['/', '/app/index.html', '/terms']:
        h = urllib.request.urlopen(BASE + path, timeout=5).headers
        csp = h.get('Content-Security-Policy') or ''
        ok(path + ': CSP (no inline scripts, no framing) + nosniff + DENY + referrer + permissions',
           "script-src 'self'" in csp and "'unsafe-inline'" not in csp.split('script-src')[1].split(';')[0] and "frame-ancestors 'none'" in csp and "object-src 'none'" in csp
           and h.get('X-Content-Type-Options') == 'nosniff' and h.get('X-Frame-Options') == 'DENY' and h.get('Referrer-Policy') and 'camera=()' in (h.get('Permissions-Policy') or ''), dict(h))
    hdr = open(os.path.join(ROOT, 'dist', 'site', '_headers')).read()
    ok('live site also sends HSTS', 'Strict-Transport-Security: max-age=31536000' in hdr)
    big = urllib.request.Request(BASE + '/api/mirai-license?action=price', data=b'{"x":"' + b'a' * 20000 + b'"}', headers={'Content-Type': 'application/json'}, method='POST')
    ok('license service answers normally (dev server); live one refuses bodies over 8 KB', json.loads(urllib.request.urlopen(big, timeout=5).read()).get('amountCentavos') == 49900)
    fn = open(os.path.join(ROOT, 'server', 'supabase', 'functions', 'mirai-license', 'index.ts'), encoding='utf-8').read()
    ok('edge function: 8 KB body cap + caller IP passed to the limiter', 'raw.length > 8192' in fn and 'handle(action, body, { ip })' in fn)

    t = http_json(CDP_PORT, '/json/new?about:blank', method='PUT')
    c = CDP(t['webSocketDebuggerUrl']); c.sock.settimeout(60)
    c.send('Runtime.enable'); c.send('Page.enable'); c.send('Network.enable'); c.send('Network.setCacheDisabled', {'cacheDisabled': True})
    WATCH = "window.__noAnim=1;window.__csp=[];window.__errs=[];addEventListener('securitypolicyviolation',function(e){__csp.push(e.violatedDirective+' '+e.blockedURI)});addEventListener('error',function(e){__errs.push(String(e.message||e))});"
    c.send('Page.addScriptToEvaluateOnNewDocument', {'source': WATCH})
    def js(expr): return c.eval('{' + expr + ' }')
    def go(url, ready, timeout=20):
        c.send('Page.navigate', {'url': url}); c.wait_for("document.readyState==='complete' && (" + ready + ")", timeout)

    print('2. every website page runs under the CSP with no violations')
    pages = sorted(os.path.basename(p)[:-5] for p in glob.glob(os.path.join(ROOT, 'site', '*.html')))
    for p in pages:
        go(BASE + '/' + ('' if p == 'index' else p), "!!document.querySelector('#logoMark .lk')")
        r = js("({csp:__csp, errs:__errs, cls:document.documentElement.className})")
        ok('/%s: no CSP violations, no errors, motion script ran, logo drawn' % p, not r['csp'] and not r['errs'] and 'still' in r['cls'], r)
    go(BASE + '/terms', "!!document.getElementById('refunds')")
    tx = js("document.querySelector('.legal').innerText")
    ok('Terms: refund = paid minus ₱150 for gateway, transfer and processing fees; ₱349 back; 30 days; license cancelled',
       '₱150 cancellation fee' in tx and 'payment gateway fees' in tx and 'transfer (payout) fees' in tx and '₱349' in tx and '30 days' in tx and 'license is cancelled' in tx)
    ok('Terms: privacy (RA 10173), backups, not official receipts', '10173' in tx and 'Settings → Backup' in tx and 'not official receipts' in tx)
    go(BASE + '/', "!!document.querySelector('.foot')")
    ok('footer and checkout link to the Terms', js("!!document.querySelector('.foot a[href=\"/terms\"]') && !!document.querySelector('#buyForm a[href=\"/terms\"]')"))
    go(BASE + '/download', "!!document.querySelector('.sha code')")
    sha = js("document.querySelector('.sha code').textContent")
    ok('download page shows the installer SHA-256', len(sha) == 64, sha)

    print('3. license: weekly online check during the refund period')
    order = api('/api/mirai-license?action=start', {'email': 'sec@example.com'})['orderId']
    api('/api/dev/pay', {'orderId': order})
    key = api('/api/mirai-license?action=poll', {'orderId': order})['key']
    DEV = 'dev-security000000000'
    tok = api('/api/mirai-license?action=activate', {'email': 'sec@example.com', 'key': key, 'deviceId': DEV})['token']
    b = tok.split('.')[0]; LIC = json.loads(base64.urlsafe_b64decode(b + '=' * (-len(b) % 4)))['lic']
    def old(days): return api('/api/dev/oldtoken', {'lic': LIC, 'dev': DEV, 'daysAgo': days})['token']
    APP = BASE + '/app/index.html'
    def boot(token, proof=None, block=False):
        c.send('Network.setBlockedURLs', {'urls': ['*action=status*'] if block else []})
        go(BASE + '/app/manifest.json', 'true')   # same origin, no app running: set storage first
        js("localStorage.setItem('mirai_device'," + json.dumps(DEV) + ");localStorage.setItem('mirai_license'," + json.dumps(token) + ");" +
           ("localStorage.setItem('mirai_lic_proof'," + json.dumps(proof) + ");" if proof else "localStorage.removeItem('mirai_lic_proof');") + "localStorage.setItem('mirai_lic_checked',String(Date.now()));1")
        go(APP, "!!document.getElementById('setupForm') || !!document.getElementById('gateRetry') && !document.getElementById('gateRetry').hidden || document.body.classList.contains('app')")
        return js("({setup:!!document.getElementById('setupForm'), gate:!!document.getElementById('licGate'), msg:(document.getElementById('gateMsg')||{}).textContent, proof:localStorage.getItem('mirai_lic_proof'), csp:__csp})")
    r = boot(tok, block=True)
    ok('fresh activation: opens offline (no check needed yet)', r['setup'] and not r['gate'], r)
    r = boot(old(10))
    ok('10 days since the last check, online: checks quietly and opens, saves a signed note', r['setup'] and r['proof'], r)
    note = r['proof']
    r = boot(old(10), proof=note, block=True)
    ok('with that fresh note it opens offline again', r['setup'] and not r['gate'], r)
    r = boot(old(10), block=True)
    ok('10 days and offline: asks to connect once, with Try again (data untouched)', r['gate'] and 'internet' in (r['msg'] or ''), r)
    c.send('Network.setBlockedURLs', {'urls': []})
    js("document.getElementById('gateRetry').click(); 1")
    c.wait_for("!!document.getElementById('setupForm')", 15)
    ok('back online + Try again: opens', True)
    r = boot(old(10), proof='forged.note', block=True)
    ok('a forged note is ignored (still asks to connect)', r['gate'], r)
    r = boot(old(40))
    ok('after the refund period: one online check …', r['setup'] and r['proof'], r)
    r = boot(old(40), proof=r['proof'], block=True)
    ok('… then fully offline for good', r['setup'] and not r['gate'], r)
    ok('no CSP violations in the app', not r['csp'], r['csp'])

    print('4. PIN lockout')
    r = boot(tok)
    js("""(()=>{const f=document.getElementById('setupForm'); f.biz.value='Sec Cafe'; f.owner.value='Ana'; f.contact.value='0917'; f.pin.value='4321'; f.pin2.value='4321'; f.requestSubmit(); return 1})()""")
    c.wait_for("document.body.classList.contains('app')", 15)
    def pad():
        js("App.lock(); 1"); time.sleep(0.2)
        js("document.querySelector('[data-uid]').click(); 1"); time.sleep(0.25)
    def typ(p): js("'" + p + "'.split('').forEach(d=>document.querySelector('[data-k=\"'+d+'\"]').click()); 1"); time.sleep(0.1)
    pad()
    for _ in range(4): typ('1111')
    ok('4 wrong PINs: still allowed to try', js("document.querySelector('[data-err]').textContent") == 'Wrong PIN')
    typ('1111')
    e = js("({t:document.querySelector('[data-err]').textContent, dis:[...document.querySelectorAll('[data-k]')].every(b=>b.disabled)})")
    ok('5th wrong PIN: pad locked for 30 s, keys disabled', e['t'].startswith('Too many wrong PINs. Try again in 0:') and e['dis'], e)
    typ('4321')
    ok('the right PIN does nothing while locked', not js("document.body.classList.contains('app') && !document.querySelector('.pin-pad')"))
    c.send('Page.reload', {}); c.wait_for("document.readyState==='complete' && !!document.querySelector('[data-uid]')", 15)
    js("document.querySelector('[data-uid]').click(); 1"); time.sleep(0.3)
    ok('reloading does not reset the lock', js("document.querySelector('[data-err]').textContent").startswith('Too many'))
    js("(()=>{const s=JSON.parse(localStorage.getItem('mirai_pin_lock')); s.until=Date.now()-1; localStorage.setItem('mirai_pin_lock',JSON.stringify(s)); return 1})()"); time.sleep(0.7)
    typ('1111')
    s = js("JSON.parse(localStorage.getItem('mirai_pin_lock'))")
    ok('after the wait, one more miss locks again for longer (60 s)', s['n'] == 6 and s['secs'] == 60, s)
    js("(()=>{const s=JSON.parse(localStorage.getItem('mirai_pin_lock')); s.until=Date.now()-1; localStorage.setItem('mirai_pin_lock',JSON.stringify(s)); return 1})()"); time.sleep(0.7)
    typ('4321'); time.sleep(0.3)
    ok('right PIN after the wait: signed in, counter cleared', js("document.body.classList.contains('app') && !localStorage.getItem('mirai_pin_lock')"))
    ok('no CSP violations or errors in the whole run', not js("__csp.length + __errs.length"), js("[__csp, __errs]"))
finally:
    for p in procs:
        try: subprocess.run(['taskkill', '/F', '/T', '/PID', str(p.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception: pass

print('\n%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
