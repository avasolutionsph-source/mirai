"""Fortune-style hook posts for MIRAI (1080x1350): photo + grade + bold headline with yellow highlight + logo.
   python scripts/posts/make_posts.py  → scripts/posts/out/*.png"""
import os, subprocess, pathlib
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = HERE / 'out'; OUT.mkdir(exist_ok=True)
CHROME = next(p for p in [r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'] if os.path.exists(p))
logo = (ROOT / 'brand' / 'mirai-logo-white.png').as_uri()
POSTS = [
  dict(name='post1-employee', img='scripts/posts/img/owner-alone.jpg', pos='60% 40%', grade='night',
       head='You opened a café to be your own boss. <y>So why does it feel like you work for it?</y>'),
  dict(name='post2-midnight', img='scripts/posts/img/counter-dark.jpg', pos='50% 35%', grade='night',
       head='For years, café owners counted cash until midnight. <y>Now a ₱499 POS tells them exactly what should be in the drawer</y>'),
  dict(name='post3-team', img='scripts/posts/img/cashiers.jpg', pos='45% 35%', grade='warm',
       head='Meet MIRAI, the ₱499 “employee” that is <y>never late, never absent, and never gets the change wrong</y>'),
]
CSS = '''*{margin:0;box-sizing:border-box}html,body{width:1080px;height:1350px;overflow:hidden;background:#000}body{position:relative}
.bg{position:absolute;inset:0;background-size:cover}
.night{filter:saturate(.55) brightness(.62) contrast(1.15) hue-rotate(-12deg)}
.warm{filter:saturate(.85) brightness(.8) contrast(1.08)}
.tint{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,12,24,.35) 0%,rgba(0,0,0,0) 30%,rgba(0,0,0,.25) 52%,rgba(0,0,0,.88) 78%,rgba(0,0,0,.95) 100%)}
.grain{position:absolute;inset:0;opacity:.07;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/></filter><rect width='200' height='200' filter='url(%23n)'/></svg>")}
h1{position:absolute;left:70px;right:150px;bottom:150px;color:#fff;font:900 68px/1.07 "Segoe UI Black","Segoe UI",Arial,sans-serif;letter-spacing:-1.2px;text-shadow:0 2px 24px rgba(0,0,0,.45)}
y{color:#ffe14a}
.logo{position:absolute;right:60px;bottom:58px;height:64px}
.src{position:absolute;left:70px;bottom:70px;color:rgba(255,255,255,.55);font:600 17px "Segoe UI",sans-serif;letter-spacing:1.5px;text-transform:uppercase}'''
for p in POSTS:
    img = (ROOT / p['img']).as_uri()
    html = f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div class="bg {p['grade']}" style="background-image:url('{img}');background-position:{p['pos']}"></div><div class="tint"></div><div class="grain"></div>
<h1>{p['head']}</h1><div class="src">MIRAI POS · miraipos.net</div><img class="logo" src="{logo}"></body></html>'''
    f = OUT / (p['name'] + '.html'); f.write_text(html, encoding='utf-8')
    png = OUT / (p['name'] + '.png')
    import tempfile
    prof = tempfile.mkdtemp(prefix='mirai-post-')
    subprocess.run([CHROME, '--headless=new', '--user-data-dir=' + prof, '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1',
                    '--window-size=1200,1600', '--screenshot=' + str(png), f.as_uri()], check=True, capture_output=True)
    f.unlink()
    from PIL import Image
    im = Image.open(png); im.crop((0, 0, 1080, 1350)).save(png)
    print(png)
