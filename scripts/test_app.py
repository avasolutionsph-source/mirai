"""MIRAI end-to-end test in headless Chrome (own static server + own Chrome profile).

  python scripts/test_app.py            # runs every check, writes screenshots to scripts/shots/
  set MIRAI_EXE=desktop\release\win-unpacked\MIRAI.exe & python scripts/test_app.py
                                        # the same checks inside the real Windows app, plus close/reopen
"""
import os, sys, time, json, base64, shutil, subprocess, tempfile, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(os.path.dirname(HERE), "app")
sys.path.insert(0, HERE)
from cdp import CDP, http_json  # noqa: E402
try: sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception: pass

PORT, CDP_PORT = 8130, 9280
BASE = 'http://127.0.0.1:%d/app' % PORT
APP_URL = BASE + '/index.html'
EXE = os.environ.get('MIRAI_EXE')   # the packaged Windows app instead of Chrome
CHROME = next(p for p in [r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'] if os.path.exists(p))
SHOTS = os.path.join(HERE, 'shots'); os.makedirs(SHOTS, exist_ok=True)

passed = failed = 0
def ok(name, cond, info=''):
    global passed, failed
    if cond: passed += 1; print('  PASS', name)
    else: failed += 1; print('  FAIL', name, '--', info)

profile = tempfile.mkdtemp(prefix='mirai-chrome-')
EXE_ENV = dict(os.environ, MIRAI_USER_DATA=os.path.join(profile, 'userdata'))   # a brand-new computer: the app's storage lives here
def launch_exe():
    return subprocess.Popen([EXE, '--remote-debugging-port=%d' % CDP_PORT], env=EXE_ENV, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
def page_target(timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        try:
            for t in http_json(CDP_PORT, '/json/list'):
                if t.get('type') == 'page' and t.get('url', '').startswith('file:'): return t
        except Exception: pass
        time.sleep(0.3)
    raise RuntimeError('the app window never appeared')
# The app is licensed: run it from the dev server (real license core, fake payment) and activate first.
procs = [subprocess.Popen(['node', os.path.join(os.path.dirname(ROOT), 'server', 'dev-server.mjs'), str(PORT)], cwd=os.path.dirname(ROOT), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
         launch_exe() if EXE else subprocess.Popen([CHROME, '--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + profile, '--remote-debugging-port=%d' % CDP_PORT, '--window-size=1366,860', 'about:blank'],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
try:
    for _ in range(80):
        try: urllib.request.urlopen(BASE + '/index.html', timeout=2).read(10); http_json(CDP_PORT, '/json/version'); break
        except Exception: time.sleep(0.25)
    def api(path, body):
        req = urllib.request.Request(BASE.replace('/app', '') + path, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'}, method='POST')
        return json.loads(urllib.request.urlopen(req, timeout=10).read())
    order = api('/api/mirai-license?action=start', {'email': 'juan@example.com'})['orderId']
    api('/api/dev/pay', {'orderId': order})
    key = api('/api/mirai-license?action=poll', {'orderId': order})['key']
    DEV = 'dev-test00000000000000'
    LIC_TOKEN = api('/api/mirai-license?action=activate', {'email': 'juan@example.com', 'key': key, 'deviceId': DEV})['token']
    if EXE:
        t = page_target(); APP_URL = t['url'].split('?')[0].split('#')[0]
    else:
        t = http_json(CDP_PORT, '/json/new?about:blank', method='PUT')
    c = CDP(t['webSocketDebuggerUrl']); c.sock.settimeout(60)
    if EXE:
        print('0. Fresh install of the real app')
        c.send('Runtime.enable'); time.sleep(1.5)
        first = c.eval("({lic:!!document.getElementById('licForm'), setup:!!document.getElementById('setupForm'), app:document.body.classList.contains('app'), keys:Object.keys(localStorage)})")
        ok('a fresh install asks for a license key first (nothing else opens)', first['lic'] and not first['setup'] and not first['app'], first)
        ok('a fresh install has no saved data at all', not [k for k in first['keys'] if k != 'mirai_device'], first['keys'])
        if not first['lic'] or [k for k in first['keys'] if k != 'mirai_device']:
            raise SystemExit('STOP: this window is not a clean test copy (it may be a real install). Nothing was changed.')
    c.send('Runtime.enable'); c.send('Page.enable'); c.send('Network.enable'); c.send('Network.setCacheDisabled', {'cacheDisabled': True})
    c.send('Emulation.setDeviceMetricsOverride', {'width': 1366, 'height': 860, 'deviceScaleFactor': 1, 'mobile': False})
    c.send('Page.addScriptToEvaluateOnNewDocument', {'source': "window.__errs=[];addEventListener('error',function(e){__errs.push(String(e.message||e))});addEventListener('unhandledrejection',function(e){__errs.push('rej '+String(e.reason))});window.print=function(){window.__printed=(window.__printed||0)+1;};window.prompt=function(){return 'Pastries';};" + "localStorage.setItem('mirai_device'," + json.dumps(DEV) + ");localStorage.setItem('mirai_license'," + json.dumps(LIC_TOKEN) + ");localStorage.setItem('mirai_lic_checked',String(Date.now()));"})

    def shot(name, h=None):
        if h: c.send('Emulation.setDeviceMetricsOverride', {'width': 1366, 'height': h, 'deviceScaleFactor': 1, 'mobile': False})
        time.sleep(0.35)
        r = c.send('Page.captureScreenshot', {'format': 'png'})
        open(os.path.join(SHOTS, name), 'wb').write(base64.b64decode(r['data']))
        if h: c.send('Emulation.setDeviceMetricsOverride', {'width': 1366, 'height': 860, 'deviceScaleFactor': 1, 'mobile': False})
    def js(expr): return c.eval('{' + expr + ' }')   # block scope: repeated `const` names never clash

    print('1. first run: setup starts empty, then sample data for the rest')
    c.send('Page.navigate', {'url': APP_URL})
    c.wait_for("document.readyState==='complete' && !!document.getElementById('setupForm')", 20)
    shot('01_setup.png')
    js("""(()=>{const f=document.getElementById('setupForm'); f.biz.value='Kape ni Juan'; f.owner.value='Juan'; f.contact.value='0917 123 4567'; f.pin.value='4321'; f.pin2.value='4321'; f.requestSubmit(); return 1})()""")
    c.wait_for("document.body.classList.contains('app') && !!document.querySelector('.kpis')", 20)
    e = js("(()=>{const D=Store.data(); return {box:!!document.querySelector('#setupForm [name=sample]'), users:D.users.length, prods:D.products.length, orders:D.orders.length, exp:D.expenses.length}})()")
    ok('paid setup starts EMPTY (no sample option, no sample data)', not e['box'] and e['users'] == 1 and e['prods'] == 0 and e['orders'] == 0 and e['exp'] == 0, e)
    js("(()=>{Store.seedSample(Store.data().users[0]); Store.save(); App.go && App.go('dashboard'); return 1})()")
    c.send('Page.reload', {}); c.wait_for("document.readyState==='complete' && document.body.classList.contains('app') && !!document.querySelector('.kpis')", 20)
    d = js("(()=>{const D=Store.data(); return {users:D.users.length, prods:D.products.length, orders:D.orders.length, stock:D.stock.length, exp:D.expenses.length, biz:D.settings.bizName, nav:[...document.querySelectorAll('.nav-item')].map(a=>a.dataset.route)}})()")
    ok('setup created owner + sample cashier, products, stock, 30 days of orders', d['users'] == 2 and d['prods'] >= 8 and d['orders'] > 300 and d['stock'] >= 8 and d['exp'] > 5 and d['biz'] == 'Kape ni Juan', d)
    ok('owner sees all 10 modules in the sidebar', d['nav'] == ['dashboard', 'pos', 'transactions', 'products', 'inventory', 'expenses', 'cash', 'reports', 'users', 'settings'], d['nav'])
    js("document.querySelector('#dashSeg [data-p=month]').click(); 1"); time.sleep(0.3)
    k = js("[...document.querySelectorAll('.kpi-value')].map(e=>e.textContent)")
    ok('dashboard month KPIs show sales', k and k[0].startswith('₱') and k[0] != '₱0.00', k)
    shot('02_dashboard.png', 1000)
    js("document.querySelector('#dashSeg [data-p=day]').click(); 1")

    print('2. POS: open drawer, variants, discount, cash payment, stock deduction')
    js("App.go('pos'); 1"); time.sleep(0.3)
    ok('POS asks to open the drawer first', js("!!document.getElementById('openDrawer') && !document.getElementById('payBtn')"))
    js("document.getElementById('openDrawer').click(); 1"); time.sleep(0.2)
    js("document.getElementById('oAmt').value='1000'; document.getElementById('oOk').click(); 1"); time.sleep(0.2)
    ok('drawer open, Charge button shown', js("!!Store.currentShift() && !!document.getElementById('payBtn')"))
    before = js("(()=>{const s=Store.data().stock; const g=n=>s.find(x=>x.name===n).qty; return {beans:g('Coffee beans'), milk:g('Fresh milk'), cups:g('16oz cups')}})()")
    js("""(()=>{const p=Store.data().products.find(x=>x.name==='Spanish Latte'); document.querySelector('[data-pid="'+p.id+'"]').click(); return 1})()"""); time.sleep(0.2)
    js("document.querySelectorAll('.variant')[1].click(); 1"); time.sleep(0.15)
    js("""(()=>{const p=Store.data().products.find(x=>x.name==='Chicken Rice Meal'); const b=document.querySelector('[data-pid="'+p.id+'"]'); b.click(); b.click(); return 1})()"""); time.sleep(0.2)
    cart = js("JSON.parse(localStorage.getItem('mirai_cart'))")
    ok('cart: latte 16 oz ×1 + chicken meal ×2 (merged)', len(cart['items']) == 2 and cart['items'][1]['qty'] == 2, cart['items'])
    js("document.querySelector('#typeSeg [data-t=takeout]').click(); 1")
    js("document.getElementById('cCustomer').value='Maria'; document.getElementById('cCustomer').dispatchEvent(new Event('input')); 1")
    js("document.getElementById('discBtn').click(); 1"); time.sleep(0.15)
    js("document.querySelector('[data-pre=\"0\"]').click(); document.getElementById('dId').value='SC-123'; document.getElementById('dOk').click(); 1"); time.sleep(0.15)
    tot = js("document.querySelector('.tot-row.total span:last-child').textContent")
    ok('senior 20% on (160 + 2×189) = 538 → 430.40', tot == '₱430.40', tot)
    shot('03_pos.png')
    js("document.getElementById('payBtn').click(); 1"); time.sleep(0.2)
    ok('Complete sale disabled until enough cash', js("document.getElementById('payOk').disabled"))
    js("document.getElementById('tendered').value='500'; document.getElementById('tendered').dispatchEvent(new Event('input')); 1")
    ch = js("document.getElementById('changeOut').textContent")
    ok('change shown: 69.60', ch == '₱69.60', ch)
    shot('04_payment.png')
    js("document.getElementById('payOk').click(); 1"); time.sleep(0.3)
    o = js("(()=>{const o=Store.data().orders.slice(-1)[0]; return {no:Store.orderNo(o), total:o.total, change:o.payment.change, type:o.type, customer:o.customer, disc:o.discount&&o.discount.amount, idNo:o.discount&&o.discount.idNo, items:o.items.map(i=>[i.name,i.variant,i.qty,i.price]), shift:!!o.shiftId}})()")
    ok('order saved with type, customer, discount, change, shift', o['total'] == 430.4 and o['change'] == 69.6 and o['type'] == 'takeout' and o['customer'] == 'Maria' and o['disc'] == 107.6 and o['idNo'] == 'SC-123' and o['shift'], o)
    after = js("(()=>{const s=Store.data().stock; const g=n=>s.find(x=>x.name===n).qty; return {beans:g('Coffee beans'), milk:g('Fresh milk'), cups:g('16oz cups')}})()")
    ok('stock deducted automatically (beans −18 g, milk −180 ml, cups −1)', round(before['beans'] - after['beans'], 3) == 18 and round(before['milk'] - after['milk'], 3) == 180 and round(before['cups'] - after['cups'], 3) == 1, (before, after))
    ok('cart cleared after the sale', js("JSON.parse(localStorage.getItem('mirai_cart')).items.length") == 0)
    js("document.getElementById('prR').click(); 1"); time.sleep(0.3)
    ok('receipt printed (non-fiscal order summary)', js("window.__printed>=1"))
    js("document.getElementById('prK').click(); 1"); time.sleep(0.3)
    js("UI.closeAll(); 1")

    print('3. Delivery tagging + e-wallet with reference')
    js("""(()=>{const p=Store.data().products.find(x=>x.name==='Chocolate'); document.querySelector('[data-pid="'+p.id+'"]').click(); return 1})()"""); time.sleep(0.15)
    js("document.querySelector('#typeSeg [data-t=delivery]').click(); 1"); time.sleep(0.1)
    js("document.getElementById('payBtn').click(); 1"); time.sleep(0.15)
    ok('delivery without address is blocked', js("!document.getElementById('payOk')"))
    js("const a=document.getElementById('cAddress'); a.value='Blk 2 Lot 5, Naga City'; a.dispatchEvent(new Event('input')); 1")
    js("document.getElementById('payBtn').click(); 1"); time.sleep(0.15)
    js("document.querySelector('[data-m=gcash]').click(); document.getElementById('refNo').value='GC123456'; document.getElementById('payOk').click(); 1"); time.sleep(0.3)
    o2 = js("(()=>{const o=Store.data().orders.slice(-1)[0]; return [o.type,o.address,o.payment.method,o.payment.ref,o.total]})()")
    ok('delivery + GCash ref recorded', o2 == ['delivery', 'Blk 2 Lot 5, Naga City', 'gcash', 'GC123456', 120], o2)
    js("UI.closeAll(); 1")

    print('4. Transactions: search, void restores stock')
    js("App.go('transactions'); 1"); time.sleep(0.3)
    rows = js("document.querySelectorAll('#txOut tr.click').length")
    ok('today list shows the 2 new sales', rows == 2, rows)
    js("const q=document.getElementById('txQ'); q.value='Maria'; q.dispatchEvent(new Event('input')); 1"); time.sleep(0.1)
    ok('search by customer finds 1', js("document.querySelectorAll('#txOut tr.click').length") == 1)
    shot('05_transactions.png')
    js("document.querySelector('#txOut tr.click').click(); 1"); time.sleep(0.2)
    ok('detail shows receipt preview', js("!!document.querySelector('.receipt-preview .pr-total')"))
    js("document.getElementById('oVoid').click(); 1"); time.sleep(0.15)
    js("document.getElementById('vOk').click(); 1"); time.sleep(0.3)
    v = js("(()=>{const o=Store.data().orders.find(x=>x.customer==='Maria'); const s=Store.data().stock; return {st:o.status, reason:o.voidReason, beans:s.find(x=>x.name==='Coffee beans').qty, cups:s.find(x=>x.name==='16oz cups').qty}})()")
    ok('voided by owner, stock returned', v['st'] == 'voided' and v['beans'] == before['beans'] and v['cups'] == before['cups'] - 1 and v['reason'], (v, before))
    js("const q=document.getElementById('txQ'); q.value=''; q.dispatchEvent(new Event('input')); 1")

    print('5. Expenses + cash drawer reconciliation')
    js("App.go('expenses'); 1"); time.sleep(0.2)
    js("document.getElementById('exAdd').click(); 1"); time.sleep(0.15)
    js("document.getElementById('eAmt').value='150'; document.querySelector('[data-c=Transportation]').click(); document.getElementById('eNote').value='Tricycle'; document.getElementById('eDrawer').checked=true; document.getElementById('eOk').click(); 1"); time.sleep(0.2)
    e = js("(()=>{const e=Store.data().expenses.slice(-1)[0]; const sh=Store.currentShift(); return [e.category,e.amount,e.drawer, sh.moves.length, sh.moves[0]&&sh.moves[0].amount]})()")
    ok('expense saved and taken from the drawer', e == ['Transportation', 150, True, 1, 150], e)
    shot('06_expenses.png')
    js("App.go('cash'); 1"); time.sleep(0.2)
    js("document.getElementById('cIn').click(); 1"); time.sleep(0.1)
    js("document.getElementById('mAmt').value='200'; document.getElementById('mNote').value='Added coins'; document.getElementById('mOk').click(); 1"); time.sleep(0.2)
    s = js("(()=>{const s=Store.shiftSummary(Store.currentShift()); return {cash:s.byMethod.cash, gcash:s.byMethod.gcash, inn:s.cashIn, out:s.cashOut, exp:s.expected}})()")
    ok('expected = 1000 + 0 cash (sale voided) + 200 − 150 = 1050; GCash 120 kept apart', s['exp'] == 1050 and s['cash'] == 0 and s['gcash'] == 120, s)
    shot('07_cash.png')
    js("document.getElementById('cClose').click(); 1"); time.sleep(0.15)
    js("document.querySelector('[data-d=\"1000\"]').value='1'; document.querySelector('[data-d=\"1000\"]').dispatchEvent(new Event('input')); document.querySelector('[data-d=\"20\"]').value='2'; document.querySelector('[data-d=\"20\"]').dispatchEvent(new Event('input')); 1")
    rec = js("[document.getElementById('cCount').value, document.getElementById('rDiff').textContent]")
    ok('denomination count sums to 1040 and shows short 10', rec == ['1040', 'Short ₱10.00'], rec)
    shot('08_close.png')
    js("document.getElementById('cOk').click(); 1"); time.sleep(0.3)
    js("UI.closeAll(); 1")
    sh = js("(()=>{const sh=Store.data().shifts.slice(-1)[0]; return [sh.counted, sh.expected, sh.diff, !!sh.closedAt]})()")
    ok('shift closed: counted 1040, expected 1050, short 10', sh == [1040, 1050, -10, True], sh)

    print('6. Inventory: stock in with cost, stock out, low alert')
    js("App.go('inventory'); 1"); time.sleep(0.2)
    cid = js("Store.data().stock.find(x=>x.name==='16oz cups').id")
    js("document.querySelector('[data-in=\"%s\"]').click(); 1" % cid); time.sleep(0.1)
    js("document.getElementById('mQty').value='100'; document.getElementById('mCost').value='5.5'; document.getElementById('mNote').value='Supplier'; document.getElementById('mOk').click(); 1"); time.sleep(0.2)
    cup = js("(()=>{const s=Store.findStock('%s'); return [s.qty, s.cost]})()" % cid)
    ok('stock in raised qty and averaged the cost', cup[0] == before['cups'] - 1 + 100 and 4.5 < cup[1] < 5.5, cup)
    js("document.querySelector('[data-out=\"%s\"]').click(); 1" % cid); time.sleep(0.1)
    js("document.getElementById('mQty').value='2'; document.getElementById('mOk').click(); 1"); time.sleep(0.2)
    ok('stock out with reason', js("Store.data().stockMoves.slice(-1)[0].note.indexOf('Spoiled')===0 && Store.findStock('%s').qty===%s" % (cid, cup[0] - 2)))
    mid = js("Store.data().stock.find(x=>x.name==='Matcha powder').id")
    js("Store.findStock('%s').qty=50; Store.save(); App.refresh(); 1" % mid); time.sleep(0.2)
    ok('low-stock alert banner + nav badge', js("!!document.querySelector('.alert.warn') && !!document.querySelector('[data-route=inventory] .nav-badge')"))
    shot('09_inventory.png')

    print('7. Products: add with variant + recipe')
    js("App.go('products'); 1"); time.sleep(0.2)
    js("document.getElementById('addProd').click(); 1"); time.sleep(0.2)
    js("document.getElementById('fName').value='Ensaymada'; const s=document.getElementById('fCat'); s.value='__new'; s.dispatchEvent(new Event('change')); document.getElementById('fPrice').value='65'; document.getElementById('fCost').value='22'; document.getElementById('addVar').click(); 1"); time.sleep(0.1)
    js("const n=document.querySelector('[data-vn=\"0\"]'); n.value='Ube'; n.dispatchEvent(new Event('input')); const p=document.querySelector('[data-vp=\"0\"]'); p.value='75'; p.dispatchEvent(new Event('input')); 1")
    shot('10_product_form.png')
    js("document.getElementById('fSave').click(); 1"); time.sleep(0.2)
    pr = js("(()=>{const p=Store.data().products.find(x=>x.name==='Ensaymada'); return p&&[p.category,p.price,p.cost,p.variants.map(v=>[v.name,v.price])]})()")
    ok('product saved with new category + variant', pr == ['Pastries', 65, 22, [['Ube', 75]]], pr)
    shot('11_products.png')

    print('8. Reports: daily / weekly / monthly / yearly + profit math')
    js("App.go('reports'); 1"); time.sleep(0.2)
    for k in ['day', 'week', 'month', 'year']:
        js("document.querySelector('#rpBar [data-k=%s]').click(); 1" % k); time.sleep(0.2)
        r = js("(()=>{const r=Store.range('%s'); const s=Store.summary(r.from,r.to); return {bars:document.querySelectorAll('.bar-col').length, net:s.net, op:s.operating, calc:Math.round((s.net-s.cogs-s.expenses)*100)/100, pl:document.querySelector('.pl-row.total span:last-child').textContent}})()" % k)
        ok('%s report renders; operating income = net − COGS − expenses' % k, r['bars'] > 0 and r['op'] == r['calc'], r)
    js("document.querySelector('#rpBar [data-k=month]').click(); 1"); time.sleep(0.2)
    shot('12_reports.png', 1500)
    js("document.querySelector('#rpBar [data-dir=\"-1\"]').click(); 1"); time.sleep(0.2)
    ok('previous month navigation', js("!!document.querySelector('#rpBar [data-now]')"))

    print('9. Users + cashier role')
    js("App.go('users'); 1"); time.sleep(0.2)
    js("document.getElementById('uAdd').click(); 1"); time.sleep(0.1)
    js("document.getElementById('uName').value='Ana'; document.getElementById('uPin').value='2468'; document.getElementById('uPin2').value='2468'; document.getElementById('uOk').click(); 1"); time.sleep(0.2)
    ok('cashier Ana added', js("Store.data().users.some(u=>u.name==='Ana'&&u.role==='cashier'&&u.pinLen===4)"))
    js("document.getElementById('uAdd').click(); 1"); time.sleep(0.1)
    js("document.getElementById('uName').value='Dup'; document.getElementById('uPin').value='2468'; document.getElementById('uPin2').value='2468'; document.getElementById('uOk').click(); 1"); time.sleep(0.2)
    ok('duplicate PIN refused', js("!Store.data().users.some(u=>u.name==='Dup')"))
    js("UI.closeAll(); 1")
    shot('13_users.png')
    js("App.lock(); 1"); time.sleep(0.2)
    shot('14_login.png')
    js("[...document.querySelectorAll('[data-uid]')].find(b=>b.textContent.indexOf('Ana')>=0).click(); 1"); time.sleep(0.2)
    for d_ in '2468': js("document.querySelector('[data-k=\"%s\"]').click(); 1" % d_)
    time.sleep(0.3)
    nav = js("[...document.querySelectorAll('.nav-item')].map(a=>a.dataset.route)")
    ok('cashier sees only POS, Transactions, Cash Drawer', nav == ['pos', 'transactions', 'cash'], nav)
    js("location.hash='#/reports'; 1"); time.sleep(0.3)
    ok('cashier cannot open Reports by URL', js("App.route") != 'reports', js("App.route"))
    js("App.go('transactions'); 1"); time.sleep(0.2)
    js("document.getElementById('txWhen').value='all'; document.getElementById('txWhen').dispatchEvent(new Event('change')); 1"); time.sleep(0.2)
    js("[...document.querySelectorAll('#txOut tr.click')].find(r=>!r.classList.contains('voided')).click(); 1"); time.sleep(0.2)
    js("document.getElementById('oVoid').click(); 1"); time.sleep(0.1)
    js("document.getElementById('vOk').click(); 1"); time.sleep(0.2)
    ok('cashier void asks for the owner PIN', js("!!document.querySelector('.pin-pad') && document.querySelector('.modal-head h3').textContent==='Owner approval'"))
    for d_ in '1111': js("document.querySelector('[data-k=\"%s\"]').click(); 1" % d_)
    js("document.querySelector('[data-k=ok]').click(); 1"); time.sleep(0.2)
    ok('a cashier PIN cannot approve', js("document.querySelector('[data-err]').textContent") == 'Wrong PIN')
    js("UI.closeAll(); App.lock(); 1"); time.sleep(0.2)
    js("[...document.querySelectorAll('[data-uid]')].find(b=>b.textContent.indexOf('Juan')>=0).click(); 1"); time.sleep(0.2)
    for d_ in '4321': js("document.querySelector('[data-k=\"%s\"]').click(); 1" % d_)
    time.sleep(0.3)
    ok('owner back in', js("App.user && App.user.role==='owner'"))

    print('10. Settings: business, backup/restore round trip, CSV')
    js("App.go('settings'); 1"); time.sleep(0.2)
    js("document.getElementById('sAddr').value='123 Rizal St, Naga City'; document.getElementById('sSave').click(); 1"); time.sleep(0.1)
    ok('business address saved', js("Store.data().settings.address") == '123 Rizal St, Naga City')
    shot('15_settings.png', 1100)
    rt = js("(()=>{const json=Store.exportData(); const n=Store.data().orders.length; Store.data().orders.pop(); Store.save(); const ok=Store.importData(JSON.parse(json)); return [ok, Store.data().orders.length===n]})()")
    ok('backup → restore round trip', rt == [True, True], rt)
    ok('bad file is refused', js("Store.importData({hello:1})") is False)
    csv = js("UI.csv([['a','b,c'],['x\"y',1]])")
    ok('CSV quoting', csv == '\ufeffa,"b,c"\r\n"x""y",1', csv)
    ok('daily automatic copy exists', js("Store.snapshots().length") >= 1)

    print('11. Mobile layout')
    c.send('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True})
    js("App.go('pos'); 1"); time.sleep(0.4)
    r = c.send('Page.captureScreenshot', {'format': 'png'}); open(os.path.join(SHOTS, '16_mobile_pos.png'), 'wb').write(base64.b64decode(r['data']))
    ok('no horizontal scroll on phone', js("document.documentElement.scrollWidth <= window.innerWidth + 1"))

    errs = js("window.__errs")
    ok('zero JS errors', not errs, errs)

    if EXE:
        print('12. Close the app and open it again (real Windows app)')
        c.send('Emulation.clearDeviceMetricsOverride')
        before = js("(()=>{const D=Store.data(); return {orders:D.orders.length, prods:D.products.length, exp:D.expenses.length, users:D.users.length, stock:D.stock.length, biz:D.settings.bizName, addr:D.settings.address}})()")
        try: c.sock.close()
        except Exception: pass
        app = procs.pop(); subprocess.run(['taskkill', '/F', '/T', '/PID', str(app.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(2)
        procs.append(launch_exe())
        t = page_target(); c = CDP(t['webSocketDebuggerUrl']); c.sock.settimeout(60); c.send('Runtime.enable')
        c.wait_for("document.readyState==='complete' && typeof Store!=='undefined' && !!Store.data()", 30); time.sleep(1)
        after = c.eval("(()=>{const D=Store.data(); return {orders:D.orders.length, prods:D.products.length, exp:D.expenses.length, users:D.users.length, stock:D.stock.length, biz:D.settings.bizName, addr:D.settings.address}})()")
        ok('everything is still there after closing and reopening the app', after == before, {'before': before, 'after': after})
        scr = c.eval("({lic:!!document.getElementById('licForm'), setup:!!document.getElementById('setupForm')})")
        ok('license is remembered: no key asked again, no setup again', not scr['lic'] and not scr['setup'], scr)
        shot_r = c.send('Page.captureScreenshot', {'format': 'png'}); open(os.path.join(SHOTS, '17_reopened.png'), 'wb').write(base64.b64decode(shot_r['data']))
finally:
    for p in procs:
        try:
            if EXE: subprocess.run(['taskkill', '/F', '/T', '/PID', str(p.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            p.terminate(); p.wait(5)
        except Exception: pass
    time.sleep(1)
    shutil.rmtree(profile, ignore_errors=True)
print('\n%d pass, %d fail' % (passed, failed))
sys.exit(1 if failed else 0)
