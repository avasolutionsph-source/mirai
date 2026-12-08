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

# Netlify headers: security for every page (the dev server reads the same file, so tests run under it),
# and never cache the license-sensitive config / service worker for long.
CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://wclxeglgxblfxfykhzrg.supabase.co; worker-src 'self'; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests"
SECURITY = {
    'Content-Security-Policy': CSP,
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), browsing-topics=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
}
h = '/*\n' + ''.join('  %s: %s\n' % kv for kv in SECURITY.items())
h += '/app/sw.js\n  Cache-Control: no-cache\n/app/js/config.js\n  Cache-Control: no-cache\n/js/config.js\n  Cache-Control: no-cache\n'
open(os.path.join(OUT, '_headers'), 'w').write(h)
exe = os.path.join(OUT, 'downloads', 'MIRAI-Setup.exe')
n = sum(len(f) for _, _, f in os.walk(OUT))
print('built', OUT, n, 'files; Windows app', os.path.getsize(exe) if os.path.exists(exe) else 'MISSING', 'bytes')
