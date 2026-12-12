"""Vertical (1080x1920) UGC-style spokesperson ad: talking head (SadTalker) + big captions + MIRAI B-roll + end card.
   python scripts/spokes/build.py <talking_head.mp4>
Captions/overlays are rendered as transparent PNGs with headless Chrome, then composited with ffmpeg."""
import os, re, sys, subprocess, tempfile, pathlib, shutil
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
HEAD = sys.argv[1]
OUT = HERE / 'MIRAI-spokesperson.mp4'
CAP = HERE / 'caps'; shutil.rmtree(CAP, ignore_errors=True); CAP.mkdir()
CHROME = next(p for p in [r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'] if os.path.exists(p))
DEMO = ROOT / 'MIRAI-demo.mp4'
MUSIC = ROOT / 'scripts' / 'demo_video' / 'music.wav'
SPLIT = (15.22, 26.56)     # app footage on top, face below
# B-roll from the demo video: (start, length)
BROLL = [(21.0, 1.9), (31.0, 3.2), (60.0, 1.7), (125.0, 1.6), (133.0, SPLIT[1] - SPLIT[0] - 8.4)]

def t(s):
    h, m, rest = s.split(':'); sec, ms = rest.split(',')
    return int(h) * 3600 + int(m) * 60 + int(sec) + int(ms) / 1000
cues = []
for block in (HERE / 'voice.vtt').read_text(encoding='utf-8').strip().split('\n\n'):
    lines = block.strip().split('\n')
    a, b = [x.strip() for x in lines[1].split('-->')]
    txt = ' '.join(lines[2:])
    txt = txt.replace('four hundred ninety-nine pesos', '₱499').replace('miraipos dot net', 'miraipos.net')
    cues.append((t(a), t(b), txt))
for i in range(len(cues) - 1):                     # no overlaps, no gaps
    cues[i] = (cues[i][0], cues[i + 1][0], cues[i][2])
HI = ['for you', 'midnight', 'still short', 'a system', 'MIRAI', 'right change', 'real profit', 'own PIN', '₱499', 'One time', 'No monthly fees', 'miraipos.net', 'free demo']
def hl(s):
    for w in HI: s = s.replace(w, '<y>' + w + '</y>')
    return s

BASE = '''<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0}html,body{width:1080px;height:1920px;background:transparent;overflow:hidden;position:relative;font-family:"Segoe UI Black","Segoe UI",Arial,sans-serif}
.cap{position:absolute;left:70px;right:70px;bottom:%dpx;text-align:center;color:#fff;font-size:74px;font-weight:900;line-height:1.12;letter-spacing:-.5px;
-webkit-text-stroke:3px #000;paint-order:stroke fill;text-shadow:0 6px 0 #000,0 10px 30px rgba(0,0,0,.6)}
y{color:#ffe14a}
.ai{position:absolute;left:36px;top:40px;background:rgba(0,0,0,.55);color:#fff;font:600 26px "Segoe UI",sans-serif;padding:8px 18px;border-radius:999px}
.end{position:absolute;left:60px;right:60px;top:150px;background:rgba(10,10,12,.86);border-radius:36px;padding:44px 40px;text-align:center;color:#fff;border:3px solid #e11d2a}
.end img{height:92px}.end b{display:block;font-size:120px;color:#ff2a3a;line-height:1.05;margin-top:16px}.end span{display:block;font:700 40px "Segoe UI";color:#ddd;margin-top:8px}
.end i{display:inline-block;font-style:normal;margin-top:24px;background:#e11d2a;color:#fff;font:900 58px "Segoe UI Black","Segoe UI";padding:10px 34px;border-radius:18px}
</style></head><body>%s</body></html>'''
def png(name, body, bottom=430):
    f = CAP / (name + '.html'); f.write_text(BASE % (bottom, body), encoding='utf-8')
    p = CAP / (name + '.png')
    prof = tempfile.mkdtemp(prefix='mirai-cap-')
    subprocess.run([CHROME, '--headless=new', '--user-data-dir=' + prof, '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
                    '--default-background-color=00000000', '--allow-file-access-from-files', '--window-size=1200,2100', '--screenshot=' + str(p), f.as_uri()], check=True, capture_output=True)
    from PIL import Image
    Image.open(p).crop((0, 0, 1080, 1920)).save(p)
    return p

overlays = []   # (png, start, end)
for i, (a, b, txt) in enumerate(cues):
    in_split = SPLIT[0] - 0.05 <= a < SPLIT[1]
    overlays.append((png('c%02d' % i, '<div class="cap">' + hl(txt) + '</div>', 300 if in_split else 520), a, b))
end_at = next(a for a, b, x in cues if '₱499' in x)
overlays.append((png('end', '<div class="end"><img src="' + (ROOT / 'brand' / 'mirai-logo-white.png').as_uri() + '"><b>₱499</b><span>One time · No monthly fees</span><i>miraipos.net</i></div>'), end_at, 999))
overlays.append((png('ai', '<div class="ai">AI-generated presenter · Ad</div>'), 0, 999))

dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', HEAD], capture_output=True, text=True).stdout)
args = ['ffmpeg', '-y', '-loglevel', 'error', '-i', HEAD]
for s, l in BROLL: args += ['-ss', str(s), '-t', str(l), '-i', str(DEMO)]
args += ['-i', str(MUSIC)]
for p, a, b in overlays: args += ['-loop', '1', '-t', str(dur), '-i', str(p)]
nb = len(BROLL); mi = 1 + nb; oi = mi + 1
fc = ['[0:v]split=2[f1][f2]',
      '[f1]scale=1920:1920,crop=1080:1920:420:0,setsar=1[full]',
      '[f2]scale=1080:1080,crop=1080:960:0:60,setsar=1[half]']
for k in range(nb):
    fc.append(f'[{k+1}:v]crop=1920:950:0:0,scale=1080:534,setsar=1,fps=30[b{k}]')
fc.append(''.join(f'[b{k}]' for k in range(nb)) + f'concat=n={nb}:v=1:a=0,setpts=PTS-STARTPTS+{SPLIT[0]}/TB[broll]')
fc.append(f'color=c=0x0d0d10:s=1080x960:d={dur}[panel]')
fc.append('[panel][broll]overlay=0:300:eof_action=pass[top]')
fc.append('[top][half]vstack[split]')
fc.append(f"[full][split]overlay=0:0:enable='between(t,{SPLIT[0]},{SPLIT[1]})'[v0]")
cur = 'v0'
for j, (p, a, b) in enumerate(overlays):
    fc.append(f"[{cur}][{oi + j}:v]overlay=0:0:enable='between(t,{a:.3f},{b:.3f})'[v{j+1}]"); cur = f'v{j+1}'
fc.append(f'[{cur}]fps=30,format=yuv420p[vout]')
fc.append(f'[{mi}:a]volume=0.13,atrim=0:{dur},afade=t=out:st={dur-2.5}:d=2.5[bg];[0:a]volume=1.5[vo];[vo][bg]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[aout]')
args += ['-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(OUT)]
subprocess.run(args, check=True)
print('wrote', OUT)
