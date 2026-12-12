// Records the MIRAI demo video: headless Chrome + CDP screencast, time-stretched by SLOW and sped back up,
// so the output is smooth 30 fps even when capture can't keep up in real time.
//   node scripts/demo_video/record.mjs [SLOW=3] [out.mp4]
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync, mkdtempSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const APP = join(HERE, '..', '..', 'app');
const SLOW = Number(process.argv[2] || 3);
const OUT = process.argv[3] || join(HERE, 'MIRAI-how-to-get.mp4');
const W = 1600, H = 900, DPR = 1.2;          // 1920×1080 pixels
const PORT = 8188, CDP_PORT = 9388;
const FRAMES = join(HERE, 'frames');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(existsSync);
const FFMPEG = process.env.FFMPEG || 'ffmpeg';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
// the dev server: real website + license core, fake payment (no real order is ever made)
const ROOT = join(HERE, '..', '..');
const server = spawn('node', [join(ROOT, 'server', 'dev-server.mjs'), String(PORT)], { cwd: ROOT, stdio: 'ignore' });
server.close = () => server.kill();
const BASE = `http://127.0.0.1:${PORT}`;

const profile = mkdtempSync(join(tmpdir(), 'mirai-vid-'));
const chrome = spawn(CHROME, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb',
    '--user-data-dir=' + profile, '--remote-debugging-port=' + CDP_PORT, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const T0 = Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function json(path, method = 'GET') {
    for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}${path}`, { method }); return await r.json(); } catch { await sleep(250); } }
    throw new Error('chrome did not start');
}
try {
    await json('/json/version');
    const target = await json('/json/new?about:blank', 'PUT');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const pending = new Map(), handlers = {};
    ws.onmessage = ev => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.j(new Error(JSON.stringify(m.error))) : p.r(m.result); }
        else if (m.method && handlers[m.method]) handlers[m.method](m.params);
    };
    const send = (method, params = {}) => new Promise((r, j) => { const i = ++id; pending.set(i, { r, j }); ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
    };

    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.print=function(){};window.__SLOW=${SLOW};window.__VO=${existsSync(join(HERE, 'vo_howto.json')) ? await readFile(join(HERE, 'vo_howto.json'), 'utf8') : '{}'};(function(S){if(S===1)return;var st=setTimeout,si=setInterval;window.setTimeout=function(f,ms){var a=[].slice.call(arguments,2);return st.apply(window,[f,(+ms||0)*S].concat(a))};window.setInterval=function(f,ms){var a=[].slice.call(arguments,2);return si.apply(window,[f,(+ms||0)*S].concat(a))};function adj(){if(document.getAnimations)document.getAnimations().forEach(function(x){if(!x.__s){x.__s=1;x.playbackRate=x.playbackRate/S}});requestAnimationFrame(adj)}requestAnimationFrame(adj)})(${SLOW});` });
    handlers['Runtime.consoleAPICalled'] = p => { if (p.type === 'error' || p.type === 'log') console.log('[page]', ((Date.now()-T0)/1000).toFixed(1), p.args.map(a => a.value ?? a.description).join(' ')); };
    handlers['Runtime.exceptionThrown'] = p => console.log('[page exc]', p.exceptionDetails.exception?.description || p.exceptionDetails.text);

    await send('Page.setBypassCSP', { enabled: true });
    await send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
    const inject = async (...files) => { for (const f of files) await evaluate(await readFile(join(HERE, f), 'utf8')); };
    for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/'); break; } catch { await sleep(250); } }
    await send('Page.navigate', { url: BASE + '/' });
    for (let i = 0; i < 100; i++) { await sleep(150); if (await evaluate("document.readyState === 'complete' && !!document.querySelector('[data-buy]')").catch(() => false)) break; }
    await sleep(1500);
    await evaluate("try{sessionStorage.setItem('mirai_intro','1')}catch(e){};window.scrollTo(0,0)");
    await evaluate('window.__QR = ' + JSON.stringify('data:image/png;base64,' + (await readFile(join(HERE, 'qr.png'))).toString('base64')));
    await inject('scene.js', 'howto.js');
    await rm(FRAMES, { recursive: true, force: true }); await mkdir(FRAMES, { recursive: true });
    const frames = []; const writes = [];
    handlers['Page.screencastFrame'] = p => {
        send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
        const name = 'f' + String(frames.length).padStart(6, '0') + '.jpg';
        frames.push({ name, t: p.metadata.timestamp });
        writes.push(writeFile(join(FRAMES, name), Buffer.from(p.data, 'base64')));
    };
    await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W * DPR, maxHeight: H * DPR, everyNthFrame: 1 });
    const t0 = Date.now();
    const { readdirSync } = await import('node:fs');
    const outboxDir = join(ROOT, '.dev', 'outbox');
    const mailsBefore = existsSync(outboxDir) ? readdirSync(outboxDir).length : 0;
    // pay when the page asks (the QR step), then hand it the email the dev server "sent"
    let paid = false;
    const watcher = setInterval(async () => {
        if (paid) return;
        const orderId = await evaluate("window.__pay ? JSON.parse(localStorage.getItem('mirai_site_order') || 'null')?.orderId || null : null").catch(() => null);
        if (orderId) { paid = true; await fetch(BASE + '/api/dev/pay', { method: 'POST', body: JSON.stringify({ orderId }) }); }
    }, 300);
    const p1 = evaluate('window.__parts.site(window.__MAIL)');
    // the email arrives once paid: give it to the page before the email step
    (async () => { for (let i = 0; i < 600; i++) { await sleep(200); const fl = existsSync(outboxDir) ? readdirSync(outboxDir).sort() : []; if (fl.length > mailsBefore) {
        const html = (await readFile(join(outboxDir, fl[fl.length - 1]), 'utf8')).replace(/http:\/\/127\.0\.0\.1:\d+\//g, 'https://miraipos.net/');
        await evaluate('window.__MAIL = ' + JSON.stringify(html)); return; } } })();
    const r1 = await p1; clearInterval(watcher);
    const marks = (await evaluate('window.__marks')).slice();
    const key = await evaluate("document.getElementById('keyBox').textContent.trim()");
    console.log('site:', r1, 'paid:', paid, 'key:', key);
    await send('Page.navigate', { url: BASE + '/app/' });
    for (let i = 0; i < 100; i++) { await sleep(150); if (await evaluate("!!document.getElementById('licForm')").catch(() => false)) break; }
    await sleep(400);
    await inject('scene.js', 'howto.js');
    await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W * DPR, maxHeight: H * DPR, everyNthFrame: 1 }).catch(() => {});
    const result = r1 + ' / ' + await evaluate(`window.__parts.app('juan@email.com', ${JSON.stringify(key)})`);
    marks.push(...await evaluate('window.__marks'));
    await sleep(300 * SLOW);
    const stopAt = Date.now() / 1000;
    await send('Page.stopScreencast');
    await Promise.all(writes);
    const secs = (Date.now() - t0) / 1000;
    console.log(`scene: ${result}, ${frames.length} frames in ${secs.toFixed(1)}s real = ${(frames.length / secs * SLOW).toFixed(1)} fps after speed-up, video ≈ ${(secs / SLOW).toFixed(1)}s`);
    ws.close();

    // concat list with real per-frame durations, sped up by SLOW
    let list = '';
    for (let i = 0; i < frames.length; i++) {
        const d = i + 1 < frames.length ? (frames[i + 1].t - frames[i].t) : Math.max(0.5, stopAt - frames[i].t);
        list += `file '${frames[i].name}'\nduration ${(d / SLOW).toFixed(6)}\n`;
    }
    list += `file '${frames[frames.length - 1].name}'\n`;
    await writeFile(join(FRAMES, 'list.txt'), list);
    const ff = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'list.txt',
        '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-movflags', '+faststart', OUT], { cwd: FRAMES, stdio: 'inherit' });
    if (ff.status !== 0) throw new Error('ffmpeg failed');

    // audio: voice clips at their marks + quiet music bed (ducked under the voice), faded in/out
    const total = (Math.max(stopAt, frames[frames.length - 1].t + 0.5) - frames[0].t) / SLOW;
    const AUD = join(HERE, 'audio_howto'), music = join(HERE, 'music.wav');
    if (marks.length && existsSync(music)) {
        const silent = OUT.replace(/\.mp4$/, '.silent.mp4');
        await rm(silent, { force: true });
        const { renameSync } = await import('node:fs'); renameSync(OUT, silent);
        const args = ['-y', '-loglevel', 'error', '-i', silent, '-i', music];
        const parts = [];
        marks.forEach((m, i) => {
            const at = Math.max(0, (m.at / 1000 - frames[0].t) / SLOW);
            args.push('-i', join(AUD, m.key + '.mp3'));
            parts.push(`[${i + 2}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)}[v${i}]`);
            console.log('vo', m.key, at.toFixed(2) + 's');
        });
        const fc = parts.join(';') + ';' + marks.map((m, i) => `[v${i}]`).join('') + `amix=inputs=${marks.length}:normalize=0,volume=1.6,asplit=2[vo][sc];` +
            `[1:a]atrim=0:${total.toFixed(2)},volume=0.24,afade=t=in:d=1.5,afade=t=out:st=${(total - 3).toFixed(2)}:d=3[bg];` +
            `[bg][sc]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=500[duck];[duck][vo]amix=inputs=2:normalize=0,alimiter=limit=0.95[a]`;
        const fa = spawnSync(FFMPEG, [...args, '-filter_complex', fc, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
        if (fa.status !== 0) throw new Error('ffmpeg audio mix failed');
        await rm(silent, { force: true });
    }
    console.log('wrote', OUT);
} finally {
    chrome.kill(); server.close();
}
