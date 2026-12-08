"""Build the deployable website into dist/site/:
     /                       landing pages (site/, generated from site/src by make_pages.py)
     /app/                   the MIRAI app (app/)
     /downloads/MIRAI.html   the whole app in ONE file — double-click it and it opens
Deploy dist/site/ to any static host (Netlify builds it with this script via netlify.toml)."""
import os, re, shutil, subprocess, sys
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'dist', 'site')
APP = os.path.join(ROOT, 'app')

subprocess.run([sys.executable, os.path.join(HERE, 'make_pages.py')], check=True, stdout=subprocess.DEVNULL)
shutil.rmtree(OUT, ignore_errors=True)
shutil.copytree(os.path.join(ROOT, 'site'), OUT, ignore=shutil.ignore_patterns('src'))
shutil.copytree(APP, os.path.join(OUT, 'app'))
os.makedirs(os.path.join(OUT, 'downloads'), exist_ok=True)


def read(rel):
    return open(os.path.join(APP, rel), encoding='utf-8').read()


def single_file():
    """index.html with every stylesheet, script and the icon written inline."""
    html = read('index.html')
    html = re.sub(r'<link rel="stylesheet" href="([^"?]+)(?:\?[^"]*)?">',
                  lambda m: '<style>\n' + read(m.group(1)) + '\n</style>', html)
    html = re.sub(r'<script src="([^"?]+)(?:\?[^"]*)?"></script>',
                  lambda m: '<script>\n' + read(m.group(1)).replace('</script', '<\\/script') + '\n</script>', html)
    html = re.sub(r'\s*<link rel="(?:manifest|apple-touch-icon)"[^>]*>', '', html)
    icon = 'data:image/svg+xml,' + quote(read('images/icon.svg').strip())
    html = re.sub(r'<link rel="icon"[^>]*>', '<link rel="icon" href="' + icon + '">', html)
    assert 'src="js/' not in html and 'href="css/' not in html, 'something was not inlined'
    return html


out_file = os.path.join(OUT, 'downloads', 'MIRAI.html')
open(out_file, 'w', encoding='utf-8', newline='\n').write(single_file())

# Netlify: never cache the license-sensitive config / service worker for long; the download saves as a file
open(os.path.join(OUT, '_headers'), 'w').write('/app/sw.js\n  Cache-Control: no-cache\n/app/js/config.js\n  Cache-Control: no-cache\n/js/config.js\n  Cache-Control: no-cache\n/downloads/*\n  Content-Disposition: attachment; filename="MIRAI.html"\n')
n = sum(len(f) for _, _, f in os.walk(OUT))
print('built', OUT, n, 'files; MIRAI.html', os.path.getsize(out_file), 'bytes')
