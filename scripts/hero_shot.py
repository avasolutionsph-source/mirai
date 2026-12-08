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
    open(os.path.join(ROOT, 'site', 'img', 'app-dashboard.png'), 'wb').write(base64.b64decode(r['data'])); print('ok')
finally:
    for p in ps: p.terminate()
    shutil.rmtree(prof, ignore_errors=True)
