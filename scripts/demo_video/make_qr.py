"""A real, scannable QR for the how-to video. It opens https://miraipos.net (no payment target), MIRAI icon in the middle."""
import os, segno
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
qr = segno.make('https://miraipos.net/?from=how-to-video&ref=sample-qr-scan-to-visit-the-mirai-pos-website-for-cafes-and-restaurants', error='h')
p = os.path.join(HERE, 'qr.png')
qr.save(p, scale=10, border=2, dark='#111111')
img = Image.open(p).convert('RGBA')
icon = Image.open(os.path.join(HERE, '..', '..', 'app', 'images', 'icon-512.png')).convert('RGBA')
s = img.width // 4
icon = icon.resize((s, s), Image.LANCZOS)
pad = Image.new('RGBA', (s + 24, s + 24), 'white')
pad.paste(icon, (12, 12), icon)
img.paste(pad, ((img.width - pad.width) // 2, (img.height - pad.height) // 2))
img.convert('RGB').save(p)
print(p, img.size)
