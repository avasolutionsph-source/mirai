"""Voice-over clips (edge-tts, online) + an original soft background track (synthesized, no licensing).

  <venv with edge-tts + numpy>/python scripts/demo_video/make_audio.py
writes scripts/demo_video/audio/{key}.mp3, vo.json (durations ms) and music.wav
"""
import json, os, subprocess, sys, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = sys.argv[1] if len(sys.argv) > 1 else ''          # '' = the demo; 'howto' = the download guide
SUF = '_' + NAME if NAME else ''
OUT = os.path.join(HERE, 'audio' + SUF); os.makedirs(OUT, exist_ok=True)
cfg = json.load(open(os.path.join(HERE, 'narration' + SUF + '.json'), encoding='utf-8'))
TTS = os.path.join(os.path.dirname(sys.executable), 'edge-tts')

def dur_ms(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True)
    return int(float(r.stdout.strip()) * 1000)

vo = {}
for key, text in cfg['lines'].items():
    p = os.path.join(OUT, key + '.mp3')
    subprocess.run([TTS, '--voice', cfg['voice'], '--rate', cfg['rate'], '--text', text, '--write-media', p], check=True, capture_output=True)
    vo[key] = dur_ms(p)
    print(key, vo[key], 'ms')
json.dump(vo, open(os.path.join(HERE, 'vo' + SUF + '.json'), 'w'), indent=1)
if NAME and os.path.exists(os.path.join(HERE, 'music.wav')): sys.exit(0)

# ---- music: mellow lo-fi café loop, 84 bpm, Cmaj9 – Am9 – Fmaj9 – G6/9 ----
SR, BPM, SECS = 44100, 84, 210
beat = 60 / BPM; bar = beat * 4
n = int(SR * SECS); mix = np.zeros((n, 2))
rng = np.random.default_rng(3)
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def add(sig, t0, pan=0.0, gain=1.0):
    i = int(t0 * SR); j = min(n, i + len(sig))
    if i >= n: return
    s = sig[:j - i] * gain
    mix[i:j, 0] += s * (1 - pan) * 0.5 * 2 ** .5; mix[i:j, 1] += s * (1 + pan) * 0.5 * 2 ** .5
def epiano(m, length, vel=1.0):
    t = np.arange(int(length * SR)) / SR; f = hz(m)
    env = np.exp(-t * 2.2) * np.minimum(1, t / 0.006)
    tone = np.sin(2 * np.pi * f * t + 0.6 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 5)) + 0.18 * np.sin(2 * np.pi * f * 3 * t) * np.exp(-t * 4)
    return tone * env * vel
def pad(ms, length):
    t = np.arange(int(length * SR)) / SR
    env = np.minimum(1, t / 0.8) * np.minimum(1, (length - t) / 0.8)
    s = sum(np.sin(2 * np.pi * hz(m) * t * (1 + d)) for m in ms for d in (-0.0015, 0.0015))
    return s * env / (len(ms) * 2)
def kick():
    t = np.arange(int(0.35 * SR)) / SR
    return np.sin(2 * np.pi * (48 + 70 * np.exp(-t * 28)) * t) * np.exp(-t * 9)
def hat(open_=False):
    t = np.arange(int((0.12 if open_ else 0.04) * SR)) / SR
    x = rng.standard_normal(len(t)); x = np.diff(np.concatenate([[0], x]))
    return x * np.exp(-t * (25 if open_ else 80)) * 0.25
def bassnote(m, length):
    t = np.arange(int(length * SR)) / SR
    return (np.sin(2 * np.pi * hz(m) * t) + 0.25 * np.sin(4 * np.pi * hz(m) * t)) * np.exp(-t * 1.6) * np.minimum(1, t / 0.01)

prog = [([48, 52, 55, 59, 62], 36), ([45, 48, 52, 55, 59], 33), ([41, 45, 48, 52, 55], 29), ([43, 47, 50, 52, 57], 31)]
t, k = 0.0, 0
while t < SECS:
    ch, root = prog[k % 4]
    add(pad([c + 12 for c in ch[1:4]], bar + 0.8), t, 0, 0.16)
    for s, (st, idx) in enumerate([(0, 0), (1.5, 2), (2, 1), (3, 3), (3.5, 4)]):
        add(epiano(ch[idx] + 12, 1.6, 0.8 if s == 0 else 0.55), t + st * beat + rng.uniform(0, 0.015), (-0.35, 0.3)[s % 2], 0.20)
    add(bassnote(root, beat * 2.5), t, 0, 0.30); add(bassnote(root, beat * 1.2), t + beat * 2.5, 0, 0.22)
    if k >= 1:
        for b in range(4):
            if b in (0, 2): add(kick(), t + b * beat, 0, 0.35)
            add(hat(), t + b * beat + beat / 2 + 0.012, 0.25, 0.5)
            add(hat(b == 3), t + b * beat, -0.2, 0.25)
    t += bar; k += 1
# soft vinyl-ish noise bed + gentle lowpass
noise = np.convolve(rng.standard_normal(n), np.ones(30) / 30, mode='same') * 0.004
mix += noise[:, None]
kern = np.ones(4) / 4
mix = np.stack([np.convolve(mix[:, c], kern, mode='same') for c in (0, 1)], 1)
mix /= np.max(np.abs(mix)) * 1.12
pcm = (mix * 32767).astype('<i2')
with wave.open(os.path.join(HERE, 'music.wav'), 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('music.wav', SECS, 's')
