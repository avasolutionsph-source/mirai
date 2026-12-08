"""MIRAI mobile audit: every website page and every app screen at phone, tablet and landscape sizes.

  python scripts/mobile_audit.py            # prints problems, writes screenshots to scripts/shots/mobile/
  python scripts/mobile_audit.py --quiet    # problems only

Checks per screen: sideways scrolling, anything sticking out past the screen edge, text too small to read,
buttons too small to tap (< 40 px), form fields under 16 px (iPhone zooms in on those), and dialogs that do
not fit the screen without scrolling inside them.
"""
import os, sys, time, json, base64, shutil, subprocess, tempfile, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from cdp import CDP, http_json  # noqa: E402
try: sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception: pass

PORT, CDP_PORT = 8150, 9300
BASE = 'http://127.0.0.1:%d' % PORT
CHROME = next(p for p in [r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'] if os.path.exists(p))
SHOTS = os.path.join(HERE, 'shots', 'mobile'); shutil.rmtree(SHOTS, ignore_errors=True); os.makedirs(SHOTS)
QUIET = '--quiet' in sys.argv
UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
DEVICES = [
    ('se1', 320, 568, 2, True, UA_IPHONE),      # smallest phone still around
    ('android', 360, 780, 3, True, None),
    ('se3', 375, 667, 2, True, UA_IPHONE),
    ('ip15', 393, 852, 3, True, UA_IPHONE),
    ('promax', 430, 932, 3, True, UA_IPHONE),
    ('landscape', 852, 393, 3, True, UA_IPHONE),
    ('ipadmini', 768, 1024, 2, True, UA_IPAD),
    ('ipadair', 820, 1180, 2, True, UA_IPAD),
    ('ipadland', 1180, 820, 2, True, UA_IPAD),
]

PROBE = r"""(() => {
  const W = innerWidth, H = innerHeight, out = {overflow: 0, wide: [], tiny: [], small: [], zoom: [], dialog: null};
  out.overflow = Math.max(0, document.documentElement.scrollWidth - W);
  const vis = (el) => { const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const clipped = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return true; if (s.position === 'fixed' && p.getBoundingClientRect().right <= W + 1) return false; } return false; };
  const name = (el) => (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (el.innerText || el.value || el.placeholder || el.getAttribute('aria-label') || '').trim().slice(0, 24) + '"');
  for (const el of document.body.querySelectorAll('*')) {
    if (!vis(el)) continue;
    const side = el.closest('.side'); if (side && side.getBoundingClientRect().right <= 1) continue;   // the closed off-canvas menu
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if ((r.right > W + 1 || r.left < -1) && s.position !== 'fixed' && !clipped(el) && out.wide.length < 6 && !el.closest('[hidden]')) out.wide.push(name(el) + ' x=' + Math.round(r.left) + '..' + Math.round(r.right));
    const direct = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (direct && parseFloat(s.fontSize) < 11 && out.tiny.length < 6) out.tiny.push(name(el) + ' ' + s.fontSize);
    const tap = el.matches('a[href], button, select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, [role=button], summary, .nav-item');
    if (tap && r.top < H * 3 && (r.height < 40 || r.width < 40) && !el.closest('p, li > p, td, .tiny, .muted, .foot nav, .ticks') && out.small.length < 8) {
      // a link inside running text is fine; a bare control is not
      out.small.push(name(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
    if (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea') && parseFloat(s.fontSize) < 16 && out.zoom.length < 6) out.zoom.push(name(el) + ' ' + s.fontSize);
  }
  const d = [...document.querySelectorAll('.modal, .dlg')].filter(vis).pop();
  if (d) { const r = d.getBoundingClientRect(); out.dialog = {h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), fits: r.top >= -1 && r.bottom <= H + 1, scrolls: d.scrollHeight > d.clientHeight + 2 || (d.parentElement && d.parentElement.scrollHeight > d.parentElement.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(d.parentElement).overflowY)) || [...d.querySelectorAll('*')].some((x) => x.scrollHeight > x.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(x).overflowY))}; }
  return out;
})()"""

problems = []
def report(dev, view, r):
    bad = []
    if r['overflow'] > 0: bad.append('SIDEWAYS SCROLL %dpx' % r['overflow'])
    if r['wide']: bad.append('past edge: ' + '; '.join(r['wide']))
    if r['tiny']: bad.append('tiny text: ' + '; '.join(r['tiny']))
    if r['small']: bad.append('small tap: ' + '; '.join(r['small']))
    if r['zoom']: bad.append('iOS zoom (<16px field): ' + '; '.join(r['zoom']))
    if r['dialog'] and not r['dialog']['fits'] and not r['dialog']['scrolls']: bad.append('dialog does not fit and cannot scroll %s' % r['dialog'])
    if bad: problems.append((dev, view, bad))
    if bad or not QUIET: print('  %-10s %-24s %s' % (dev, view, 'OK' if not bad else '\n      - ' + '\n      - '.join(bad)))

profile = tempfile.mkdtemp(prefix='mirai-mobile-')
procs = [subprocess.Popen(['node', os.path.join(ROOT, 'server', 'dev-server.mjs'), str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
         subprocess.Popen([CHROME, '--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + profile, '--remote-debugging-port=%d' % CDP_PORT, 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
try:
    subprocess.run([sys.executable, os.path.join(HERE, 'build_site.py')], check=True, stdout=subprocess.DEVNULL)
    for _ in range(80):
        try: urllib.request.urlopen(BASE + '/', timeout=2).read(10); http_json(CDP_PORT, '/json/version'); break
        except Exception: time.sleep(0.25)
    def api(path, body):
        req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'}, method='POST')
        return json.loads(urllib.request.urlopen(req, timeout=10).read())
    order = api('/api/mirai-license?action=start', {'email': 'm@example.com'})['orderId']
    api('/api/dev/pay', {'orderId': order})
    key = api('/api/mirai-license?action=poll', {'orderId': order})['key']
    DEV = 'dev-mobile0000000000000'
    TOKEN = api('/api/mirai-license?action=activate', {'email': 'm@example.com', 'key': key, 'deviceId': DEV})['token']

    t = http_json(CDP_PORT, '/json/new?about:blank', method='PUT')
    c = CDP(t['webSocketDebuggerUrl']); c.sock.settimeout(60)
    c.send('Runtime.enable'); c.send('Page.enable')
    c.send('Page.addScriptToEvaluateOnNewDocument', {'source': "localStorage.setItem('mirai_device'," + json.dumps(DEV) + ");localStorage.setItem('mirai_license'," + json.dumps(TOKEN) + ");localStorage.setItem('mirai_lic_checked',String(Date.now()));window.__noAnim=1;"})
    def js(e): return c.eval('{' + e + ' }')
    def shot(dev, view):
        r = c.send('Page.captureScreenshot', {'format': 'jpeg', 'quality': 60})
        open(os.path.join(SHOTS, '%s__%s.jpg' % (dev, view)), 'wb').write(base64.b64decode(r['data']))
    def check(dev, view):
        time.sleep(0.45); report(dev, view, js(PROBE)); shot(dev, view)
    def nav(url, cond, timeout=20):
        c.send('Page.navigate', {'url': url}); c.wait_for("document.readyState==='complete' && (" + cond + ")", timeout); time.sleep(0.4)

    # one business with sample data for the app screens
    c.send('Emulation.setDeviceMetricsOverride', {'width': 1280, 'height': 800, 'deviceScaleFactor': 1, 'mobile': False})
    nav(BASE + '/app/', "!!document.getElementById('setupForm')")
    js("(()=>{const f=document.getElementById('setupForm'); f.biz.value='Kape ni Juan Dela Cruz Restobar'; f.owner.value='Juan'; f.pin.value='4321'; f.pin2.value='4321'; f.requestSubmit(); return 1})()")
    c.wait_for("document.body.classList.contains('app')", 20)
    js("(()=>{Store.seedSample(Store.data().users[0]); Store.save(); return 1})()")

    SITE = ['/', '/features', '/pricing', '/how-it-works', '/download', '/faq', '/refund']
    ROUTES = ['dashboard', 'pos', 'transactions', 'products', 'inventory', 'expenses', 'cash', 'reports', 'users', 'settings']
    for dev, w, h, dpr, mobile, ua in DEVICES:
        print(dev, '%dx%d' % (w, h))
        c.send('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': dpr, 'mobile': mobile})
        c.send('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
        if ua: c.send('Emulation.setUserAgentOverride', {'userAgent': ua})
        else: c.send('Emulation.setUserAgentOverride', {'userAgent': ''})
        for p in SITE:
            nav(BASE + p, "!!document.querySelector('footer')")
            check(dev, 'site' + (p.replace('/', '_') or '_home'))
        nav(BASE + '/pricing', "!!document.querySelector('[data-buy]')")
        js("document.querySelector('[data-buy]').click(); 1"); time.sleep(0.4); check(dev, 'site_buy_dialog')
        # app
        nav(BASE + '/app/', "document.body.classList.contains('app') || !!document.querySelector('.user-tiles')")
        if js("!!document.querySelector('.user-tiles')"):
            check(dev, 'app_login')
            js("(()=>{App.user=Store.data().users[0]; sessionStorage.setItem('mirai_user', App.user.id); return 1})()")
            nav(BASE + '/app/', "document.body.classList.contains('app') || !!document.querySelector('.user-tiles')")
            if js("!!document.querySelector('.user-tiles')"):
                js("(()=>{const u=Store.data().users[0]; App.user=u; App.shell ? App.shell() : null; return 1})()")
        for r in ROUTES:
            js("App.go('%s'); 1" % r); time.sleep(0.3); check(dev, 'app_' + r)
        js("App.go('pos'); 1"); time.sleep(0.3)
        js("(()=>{const t=[...document.querySelectorAll('.pgrid > *')].slice(0,3); t.forEach(x=>x.click()); return t.length})()"); time.sleep(0.3)
        if js("!!document.querySelector('.modal')"): check(dev, 'app_pos_variant'); js("(()=>{const b=document.querySelector('.modal [data-close], .modal .modal-x'); b&&b.click(); return 1})()")
        if js("!!document.getElementById('cartToggle') && getComputedStyle(document.getElementById('cartToggle')).display!=='none'"):
            js("document.getElementById('cartToggle').click(); 1"); time.sleep(0.3); check(dev, 'app_pos_cart')
        js("(()=>{const b=document.getElementById('payBtn'); if(b&&!b.disabled) b.click(); return 1})()"); time.sleep(0.4)
        if js("!!document.querySelector('.modal')"): check(dev, 'app_pos_payment')
        nav(BASE + '/app/', "document.body.classList.contains('app')")
        js("App.go('products'); 1"); time.sleep(0.3); js("document.getElementById('addProd').click(); 1"); time.sleep(0.4); check(dev, 'app_product_form')
        js("App.go('expenses'); 1"); time.sleep(0.3); js("document.getElementById('exAdd').click(); 1"); time.sleep(0.4); check(dev, 'app_expense_form')
        nav(BASE + '/app/', "document.body.classList.contains('app')")
        if js("!!document.querySelector('.menu-btn, #menuBtn, .only-mobile')"):
            js("(()=>{const b=document.querySelector('#navBtn, .menu-btn, button.only-mobile'); if(b) b.click(); return 1})()"); time.sleep(0.3); check(dev, 'app_nav_open')
finally:
    for p in procs:
        try: p.terminate(); p.wait(5)
        except Exception: pass
    shutil.rmtree(profile, ignore_errors=True)
print('\n%d screens with problems' % len(problems))
json.dump(problems, open(os.path.join(SHOTS, 'problems.json'), 'w'), indent=1)
