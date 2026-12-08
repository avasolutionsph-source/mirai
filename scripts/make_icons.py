"""Render images/icon.svg to icon-192.png and icon-512.png with headless Chrome, and smoke-test file:// use."""
import os, sys, time, base64, shutil, subprocess, tempfile, pathlib
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(os.path.dirname(HERE), 'app')
sys.path.insert(0, HERE)
from cdp import CDP, http_json
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
prof = tempfile.mkdtemp(prefix='mirai-icon-')
p = subprocess.Popen([CHROME, '--headless=new', '--disable-gpu', '--user-data-dir=' + prof, '--remote-debugging-port=9281', 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(60):
        try: http_json(9281, '/json/version'); break
        except Exception: time.sleep(0.25)
    c = CDP(http_json(9281, '/json/new?about:blank', method='PUT')['webSocketDebuggerUrl']); c.send('Page.enable'); c.send('Runtime.enable')
    svg = open(os.path.join(ROOT, 'images', 'icon.svg'), encoding='utf-8').read()
    for size in (192, 512):
        c.send('Emulation.setDeviceMetricsOverride', {'width': size, 'height': size, 'deviceScaleFactor': 1, 'mobile': False})
        c.send('Page.navigate', {'url': 'data:text/html,' + '<html><body style="margin:0;background:transparent">' + svg.replace('<svg ', '<svg width="%d" height="%d" ' % (size, size)).replace('#', '%23') + '</body></html>'})
        time.sleep(0.6)
        c.send('Emulation.setDefaultBackgroundColorOverride', {'color': {'r': 0, 'g': 0, 'b': 0, 'a': 0}})
        r = c.send('Page.captureScreenshot', {'format': 'png', 'clip': {'x': 0, 'y': 0, 'width': size, 'height': size, 'scale': 1}})
        open(os.path.join(ROOT, 'images', 'icon-%d.png' % size), 'wb').write(base64.b64decode(r['data'])); print('icon', size)
    # file:// smoke test
    c.send('Emulation.setDeviceMetricsOverride', {'width': 1200, 'height': 800, 'deviceScaleFactor': 1, 'mobile': False})
    c.send('Page.addScriptToEvaluateOnNewDocument', {'source': "window.__errs=[];addEventListener('error',function(e){__errs.push(String(e.message||e))});"})
    c.send('Page.navigate', {'url': pathlib.Path(os.path.join(ROOT, 'index.html')).as_uri()})
    c.wait_for("document.readyState==='complete' && !!document.getElementById('setupForm')", 15)
    print('file:// setup screen OK, errors:', c.eval('window.__errs'))
finally:
    p.terminate(); shutil.rmtree(prof, ignore_errors=True)
