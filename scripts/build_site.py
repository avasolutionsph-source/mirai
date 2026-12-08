"""Build the deployable website into dist/site/:
     /                           landing pages (site/, generated from site/src by make_pages.py)
     /app/                       the MIRAI app (app/) — also what tablets, phones and Mac install
     /downloads/MIRAI-Setup.exe  the Windows app (build it in desktop/: npm run dist, copy to site/downloads/)
Deploy dist/site/ to any static host (Netlify builds it with this script via netlify.toml)."""
import os, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'dist', 'site')

subprocess.run([sys.executable, os.path.join(HERE, 'make_pages.py')], check=True, stdout=subprocess.DEVNULL)
shutil.rmtree(OUT, ignore_errors=True)
shutil.copytree(os.path.join(ROOT, 'site'), OUT, ignore=shutil.ignore_patterns('src'))
shutil.copytree(os.path.join(ROOT, 'app'), os.path.join(OUT, 'app'))

# Netlify: never cache the license-sensitive config / service worker for long
open(os.path.join(OUT, '_headers'), 'w').write('/app/sw.js\n  Cache-Control: no-cache\n/app/js/config.js\n  Cache-Control: no-cache\n/js/config.js\n  Cache-Control: no-cache\n')
exe = os.path.join(OUT, 'downloads', 'MIRAI-Setup.exe')
n = sum(len(f) for _, _, f in os.walk(OUT))
print('built', OUT, n, 'files; Windows app', os.path.getsize(exe) if os.path.exists(exe) else 'MISSING', 'bytes')
