"""Build the deployable website into dist/site/:
     /            landing page (site/)
     /app/        the MIRAI app (app/)
     /downloads/MIRAI.zip   the app as a ZIP (same files as /app/)
Deploy dist/site/ to any static host (Netlify, Cloudflare Pages, GitHub Pages).
Before deploying, put the real API URL in site/js/config.js and app/js/config.js."""
import os, shutil, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'dist', 'site')
import subprocess, sys
subprocess.run([sys.executable, os.path.join(HERE, 'make_pages.py')], check=True)
shutil.rmtree(OUT, ignore_errors=True)
shutil.copytree(os.path.join(ROOT, 'site'), OUT, ignore=shutil.ignore_patterns('src'))
shutil.copytree(os.path.join(ROOT, 'app'), os.path.join(OUT, 'app'))
os.makedirs(os.path.join(OUT, 'downloads'), exist_ok=True)
zp = os.path.join(OUT, 'downloads', 'MIRAI.zip')
with zipfile.ZipFile(zp, 'w', zipfile.ZIP_DEFLATED) as z:
    for base, _, files in os.walk(os.path.join(ROOT, 'app')):
        for f in files:
            full = os.path.join(base, f)
            z.write(full, os.path.join('MIRAI', os.path.relpath(full, os.path.join(ROOT, 'app'))))
    z.writestr('MIRAI/README.txt', 'MIRAI Business Systems\r\n\r\n1. Double-click index.html (opens in Chrome or Edge).\r\n2. Enter the email you paid with and your license key.\r\n3. Activate once while online. After that MIRAI works offline.\r\n\r\nBack up your data every week: Settings > Download backup.\r\n')
# Netlify: never cache the license-sensitive config/sw too long
open(os.path.join(OUT, '_headers'), 'w').write('/app/sw.js\n  Cache-Control: no-cache\n/app/js/config.js\n  Cache-Control: no-cache\n/js/config.js\n  Cache-Control: no-cache\n')
n = sum(len(f) for _, _, f in os.walk(OUT))
print('built', OUT, n, 'files; zip', os.path.getsize(zp), 'bytes')
