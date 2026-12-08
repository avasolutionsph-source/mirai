"""Build the website pages: site/src/layout.html + site/src/pages/<name>.html (+ shared blocks
site/src/_<block>.html pulled in with {{> block}}) → site/<name>.html. Edit src/, never the outputs."""
import hashlib, io, os, re
ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'site')
SRC = os.path.join(ROOT, 'src')
layout = io.open(os.path.join(SRC, 'layout.html'), encoding='utf-8').read()
EXE = os.path.join(ROOT, 'downloads', 'MIRAI-Setup.exe')
EXE_SHA256 = hashlib.sha256(open(EXE, 'rb').read()).hexdigest().upper() if os.path.exists(EXE) else 'not built yet'
NAV = ['home', 'features', 'pricing', 'how', 'download', 'faq']
def block(m):
    return io.open(os.path.join(SRC, '_%s.html' % m.group(1)), encoding='utf-8').read()
for fn in sorted(os.listdir(os.path.join(SRC, 'pages'))):
    s = io.open(os.path.join(SRC, 'pages', fn), encoding='utf-8').read()
    meta = dict(kv.split(':', 1) for kv in re.match(r'<!--(.*?)-->', s, re.S).group(1).split('|'))
    meta = {k.strip(): v.strip() for k, v in meta.items()}
    body = re.sub(r'\{\{> (\w+)\}\}', block, s[s.index('-->') + 3:])
    out = layout.replace('{{TITLE}}', meta['title']).replace('{{DESC}}', meta['desc']).replace('{{BODY}}', body.strip())
    for n in NAV: out = out.replace('{{A_%s}}' % n, ' class="on" aria-current="page"' if meta['nav'] == n else '')
    out = out.replace('{{EXE_SHA256}}', EXE_SHA256)
    out = '<!-- GENERATED from site/src by scripts/make_pages.py — do not edit -->\n' + out
    io.open(os.path.join(ROOT, fn), 'w', encoding='utf-8', newline='\n').write(out)
    print('page', fn)
