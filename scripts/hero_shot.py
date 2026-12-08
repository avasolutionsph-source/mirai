"""Re-take site/img/app-dashboard.png from the demo (clean, no toast)."""
import os, sys, time, base64, shutil, subprocess, tempfile, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, HERE)
from cdp import CDP, http_json
prof = tempfile.mkdtemp()
ps = [subprocess.Popen(['node', os.path.join(ROOT, 'server', 'dev-server.mjs'), '8143'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
      subprocess.Popen([r'C:\Program Files\Google\Chrome\Application\chrome.exe', '--headless=new', '--user-data-dir=' + prof, '--remote-debugging-port=9284', 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
try:
    for _ in range(60):
        try: urllib.request.urlopen('http://127.0.0.1:8143/', timeout=2); http_json(9284, '/json/version'); break
        except Exception: time.sleep(0.25)
    c = CDP(http_json(9284, '/json/new?about:blank', method='PUT')['webSocketDebuggerUrl']); c.send('Page.enable'); c.send('Runtime.enable')
    c.send('Emulation.setDeviceMetricsOverride', {'width': 1366, 'height': 860, 'deviceScaleFactor': 1, 'mobile': False})
    c.send('Page.navigate', {'url': 'http://127.0.0.1:8143/app/?demo=1'})
    c.wait_for("!!document.querySelector('.kpis')", 20)
    c.eval("document.querySelector('#dashSeg [data-p=month]').click(); document.querySelectorAll('.toast,.demo-bar').forEach(e=>e.remove()); 1"); time.sleep(0.8)
    c.eval("document.querySelectorAll('.toast').forEach(e=>e.remove()); 1")
    r = c.send('Page.captureScreenshot', {'format': 'png'})
    open(os.path.join(ROOT, 'site', 'img', 'app-dashboard.png'), 'wb').write(base64.b64decode(r['data'])); print('dashboard')
    def snap(js, name):
        c.eval(js); time.sleep(0.9); c.eval("document.querySelectorAll('.toast').forEach(e=>e.remove()); 1")
        r = c.send('Page.captureScreenshot', {'format': 'png'}); open(os.path.join(ROOT, 'site', 'img', name), 'wb').write(base64.b64decode(r['data'])); print(name)
    snap("App.go('cash'); Store.openShift(1500, App.user); Store.cashMove('in', 200, 'Added coins', App.user); Store.addExpense({category:'Supplies', amount: 85, note:'Ice', drawer:true}, App.user); App.refresh(); 1", 'shot-cash.png')
    snap("App.go('pos'); (function(){var p=Store.data().products; [0,0,5,7].forEach(function(i){ document.querySelector('[data-pid=\"'+p[i].id+'\"]').click(); var v=document.querySelector('.variant'); if (v) v.click(); }); })(); 1", 'shot-pos.png')
    snap("UI.closeAll(); Store.findStock(Store.data().stock[3].id).qty = 60; App.go('inventory'); 1", 'shot-inventory.png')
    snap("App.go('reports'); document.querySelector('#rpBar [data-k=month]').click(); 1", 'shot-reports.png')
finally:
    for p in ps: p.terminate()
    shutil.rmtree(prof, ignore_errors=True)
