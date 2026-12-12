"""Narration for the animated story: one clip per line with word timings, joined into narration.wav + timeline.json.
   <venv with edge-tts>/python scripts/story/make_voice.py"""
import asyncio, json, os, subprocess, pathlib
import edge_tts
HERE = pathlib.Path(__file__).resolve().parent
A = HERE / 'audio'; A.mkdir(exist_ok=True)
cfg = json.loads((HERE / 'story.json').read_text(encoding='utf-8'))

async def one(i, ln):
    text = ln if isinstance(ln, str) else ln['t']
    c = edge_tts.Communicate(text, cfg['voice'], rate=(ln.get('rate') if isinstance(ln, dict) else None) or cfg['rate'], pitch=(ln.get('pitch') if isinstance(ln, dict) else None) or '+0Hz', boundary='WordBoundary')
    audio, words = b'', []
    async for ch in c.stream():
        if ch['type'] == 'audio': audio += ch['data']
        elif ch['type'] == 'WordBoundary': words.append({'t': ch['offset'] / 1e7, 'd': ch['duration'] / 1e7, 'w': ch['text']})
    p = A / ('l%02d.mp3' % i); p.write_bytes(audio)
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)], capture_output=True, text=True).stdout)
    return p, dur, words

async def main():
    t, lines, parts = 0.6, [], []
    for i, ln in enumerate(cfg['lines']):
        text = ln if isinstance(ln, str) else ln['t']
        p, dur, words = await one(i, ln)
        # speech ends at the last word; the mp3 carries trailing silence
        speech = (words[-1]['t'] + words[-1]['d']) if words else dur
        lines.append({'i': i, 'text': text, 'start': round(t, 3), 'dur': round(speech, 3), 'words': [{'t': round(t + w['t'], 3), 'w': w['w']} for w in words]})
        parts.append((p, t))
        t += speech + cfg['gap'] + (0.5 if i in (1, 6, 12, 13, 21) else 0)
    total = t + 2.5
    args = ['ffmpeg', '-y', '-loglevel', 'error']
    for p, _ in parts: args += ['-i', str(p)]
    fc = ';'.join(f'[{k}:a]aresample=44100,aformat=channel_layouts=stereo,adelay={int(s*1000)}|{int(s*1000)}[a{k}]' for k, (_, s) in enumerate(parts))
    fc += ';' + ''.join(f'[a{k}]' for k in range(len(parts))) + f'amix=inputs={len(parts)}:normalize=0,apad,atrim=0:{total:.2f}[o]'
    subprocess.run(args + ['-filter_complex', fc, '-map', '[o]', str(HERE / 'narration.wav')], check=True)
    (HERE / 'timeline.json').write_text(json.dumps({'total': round(total, 2), 'lines': lines}, indent=1), encoding='utf-8')
    print('total', round(total, 1), 's,', len(lines), 'lines')
asyncio.run(main())
