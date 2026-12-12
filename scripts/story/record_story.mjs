// Renders the animated story frame by frame on a virtual clock: every timer, rAF and CSS animation in the page
// is driven by __step(), and each frame is a screenshot, so the video has no dropped or uneven frames.
//   node scripts/story/record_story.mjs [FPS=60] [out.mp4]
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { existsSync, mkdtempSync, renameSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FPS = Number(process.argv[2] || 60);
const OUT = process.argv[3] || join(HERE, 'MIRAI-story.mp4');
const W = 540, H = 960, DPR = 2;               // 1080×1920 pixels
const TAIL = 1.8;                              // hold the end card after the narration
const PORT = 8166, CDP_PORT = 9366;
const PY = process.env.PY || 'C:/Users/opet_/AppData/Local/Temp/claude/s/495288609693/scratchpad/ttsenv/Scripts/python.exe';
const TL = JSON.parse(await readFile(join(HERE, 'timeline.json'), 'utf8'));
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(existsSync);
const FFMPEG = process.env.FFMPEG || 'ffmpeg';

// virtual clock injected before the page's own scripts
const CLOCK = `(function(){
  var V=0,q=[],seq=0,rafs=[],starts=new WeakMap(),D0=Date.now();
  performance.now=function(){return V};Date.now=function(){return D0+V};
  window.setTimeout=function(f,ms){var a=[].slice.call(arguments,2),id=++seq;q.push({id:id,t:V+Math.max(0,+ms||0),f:f,a:a});return id};
  window.setInterval=function(f,ms){var a=[].slice.call(arguments,2),id=++seq,r=Math.max(1,+ms||0);q.push({id:id,t:V+r,rep:r,f:f,a:a});return id};
  window.clearTimeout=window.clearInterval=function(id){q=q.filter(function(x){return x.id!==id})};
  window.requestAnimationFrame=function(f){var id=++seq;rafs.push({id:id,f:f});return id};
  window.cancelAnimationFrame=function(id){rafs=rafs.filter(function(x){return x.id!==id})};
  // a CSS animation paused from script outlives its class in Chrome: cancel it once its name leaves the computed style
  function live(a){var t=a.effect&&a.effect.target;if(!a.animationName||!t)return true;var cs=t.isConnected?getComputedStyle(t).animationName.split(/,\s*/):[];return cs.indexOf(a.animationName)>=0}
  function sync(){document.getAnimations().forEach(function(a){if(!live(a)){a.cancel();return}if(!starts.has(a))starts.set(a,V);a.pause();a.currentTime=V-starts.get(a)})}
  window.__step=function(dt){
    V+=dt;
    for(;;){q.sort(function(a,b){return a.t-b.t||a.id-b.id});if(!q.length||q[0].t>V)break;var x=q.shift();if(x.rep){x.t+=x.rep;q.push(x)}
      try{typeof x.f==='function'?x.f.apply(window,x.a):eval(x.f)}catch(e){console.log('timer: '+e)}}
    var r=rafs;rafs=[];r.forEach(function(x){try{x.f(V)}catch(e){console.log('raf: '+e)}});
    sync();return V;
  };
})();`;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer(async (req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(HERE, p));
    if (!f.startsWith(normalize(HERE))) { res.writeHead(403); return res.end(); }
    try { const b = await readFile(f); res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(b); }
    catch { res.writeHead(404); res.end(); }
}).listen(PORT, '127.0.0.1');

const profile = mkdtempSync(join(tmpdir(), 'mirai-vid-'));
const chrome = spawn(CHROME, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb',
    '--user-data-dir=' + profile, '--remote-debugging-port=' + CDP_PORT, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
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
        const r = await send('Runtime.evaluate', { expression, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
    const logo = (await readFile(join(HERE, '..', '..', 'brand', 'mirai-logo-white.png'))).toString('base64');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__SLOW=1;window.__TL=${JSON.stringify(TL)};window.__LOGO='data:image/png;base64,${logo}';` + CLOCK });
    handlers['Runtime.consoleAPICalled'] = p => console.log('[page]', p.args.map(a => a.value ?? a.description).join(' '));
    handlers['Runtime.exceptionThrown'] = p => console.log('[page exc]', p.exceptionDetails.exception?.description || p.exceptionDetails.text);

    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/story.html` });
    for (let i = 0; i < 100; i++) { await sleep(150); if (await evaluate("typeof window.__play === 'function' && document.readyState === 'complete'").catch(() => false)) break; }
    await evaluate('document.fonts.ready.then(function(){})'); await sleep(500);
    await evaluate("window.__done=null;window.__play().then(function(r){window.__done=r});");

    const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
        '-vf', 'scale=1080:1920:flags=lanczos,format=yuv420p', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-movflags', '+faststart', OUT],
        { stdio: ['pipe', 'inherit', 'inherit'] });
    const dt = 1000 / FPS, t0 = Date.now();
    let n = 0, doneAt = null;
    for (;;) {
        await evaluate(`__step(${dt})`);
        const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 93 });
        if (!ff.stdin.write(Buffer.from(shot.data, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
        n++;
        if (process.env.PROBE_AT && n === Math.round(+process.env.PROBE_AT * FPS)) { console.log('PROBE', JSON.stringify(await evaluate(process.env.PROBE))); process.exit(0); }
        if (doneAt === null && await evaluate('window.__done')) doneAt = n;
        if (doneAt !== null && n >= doneAt + Math.round(TAIL * FPS)) break;
        if (n % (FPS * 5) === 0) console.log(`  ${(n / FPS).toFixed(0)}s of video, ${((Date.now() - t0) / 1000).toFixed(0)}s real`);
    }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
    const total = n / FPS;
    console.log(`scene: ${await evaluate('window.__done')}, ${n} frames @ ${FPS} fps = ${total.toFixed(2)}s, rendered in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    ws.close();

    // audio: narration + the two-part score (sad until the nephew, lifts at MIRAI)
    const music = join(HERE, 'music.wav');
    const pm = spawnSync(PY, [join(HERE, '..', 'demo_video', 'make_promo_music.py'), String(TL.lines[13].start - 0.6), String(TL.lines[14].start), total.toFixed(3), music], { stdio: 'inherit' });
    if (pm.status !== 0) throw new Error('music failed ' + pm.status + ' ' + pm.error + ' ' + PY);
    const silent = OUT.replace(/\.mp4$/, '.silent.mp4');
    await rm(silent, { force: true }); renameSync(OUT, silent);
    const fc = `[1:a]volume=1.5,apad,asplit=2[vo][sc];[2:a]atrim=0:${total.toFixed(2)},volume=0.5,afade=t=out:st=${(total - 2.5).toFixed(2)}:d=2.5[bg];[bg][sc]sidechaincompress=threshold=0.025:ratio=8:attack=40:release=500[duck];[duck][vo]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[a]`;
    const fa = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', silent, '-i', join(HERE, 'narration.wav'), '-i', music, '-filter_complex', fc,
        '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', total.toFixed(3), '-movflags', '+faststart', OUT], { stdio: 'inherit' });
    if (fa.status !== 0) throw new Error('audio mix failed');
    await rm(silent, { force: true });
} finally {
    chrome.kill(); server.close();
}
