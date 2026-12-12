"""Original two-part score for the promo: sad piano until `turn`, a riser to `drop`, then an upbeat groove to the end.
  python make_promo_music.py <turn_s> <drop_s> <total_s> <out.wav>
"""
import sys, wave
import numpy as np

TURN, DROP, TOTAL, OUT = float(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
SR = 44100
n = int(SR * (TOTAL + 1)); mix = np.zeros((n, 2)); rng = np.random.default_rng(11)
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def add(sig, t0, pan=0.0, gain=1.0, until=None):
    i = int(t0 * SR)
    if i >= n or i < 0: return
    j = min(n, i + len(sig))
    if until is not None: j = min(j, int(until * SR))
    if j <= i: return
    s = sig[:j - i] * gain
    if until is not None and j < i + len(sig):          # short release instead of a click
        r = min(len(s), 2000); s[-r:] *= np.linspace(1, 0, r)
    mix[i:j, 0] += s * (1 - pan); mix[i:j, 1] += s * (1 + pan)
def piano(m, L, vel=1.0, dec=1.4):
    t = np.arange(int(L * SR)) / SR; f = hz(m)
    env = np.exp(-t * dec) * np.minimum(1, t / 0.004)
    return (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) * np.exp(-t * 3) + 0.12 * np.sin(6 * np.pi * f * t) * np.exp(-t * 5)) * env * vel
def pad(ms, L, att=1.0):
    t = np.arange(int(L * SR)) / SR
    env = np.minimum(1, t / att) * np.minimum(1, (L - t) / 0.6).clip(0)
    s = sum(np.sin(2 * np.pi * hz(m) * t * (1 + d)) + 0.3 * np.sin(4 * np.pi * hz(m) * t * (1 + d)) for m in ms for d in (-0.002, 0.002))
    return s * env / (len(ms) * 2.6)
def kick(g=1.0):
    t = np.arange(int(0.4 * SR)) / SR
    return np.sin(2 * np.pi * (45 + 90 * np.exp(-t * 30)) * t) * np.exp(-t * 8) * g
def noise_hit(L, dec, hp=True):
    t = np.arange(int(L * SR)) / SR; x = rng.standard_normal(len(t))
    if hp: x = np.diff(np.concatenate([[0], x]))
    return x * np.exp(-t * dec)
def bass(m, L):
    t = np.arange(int(L * SR)) / SR
    return (np.sin(2 * np.pi * hz(m) * t) + 0.3 * np.sign(np.sin(2 * np.pi * hz(m) * t)) * 0.3) * np.exp(-t * 2.5) * np.minimum(1, t / 0.005)

# ---- A: sad piano (A minor), 70 bpm, until TURN
beat = 60 / 70; bar = beat * 4
progA = [(57, [57, 60, 64]), (53, [53, 57, 60]), (48, [48, 52, 55]), (55, [55, 59, 62])]   # Am F C G
t, k = 0.0, 0
mel = [76, 74, 72, 71, 72, 69, 67, 69]
while t < TURN:
    root, ch = progA[k % 4]
    add(pad([c + 12 for c in ch], bar + 0.8, 1.5), t, 0, 0.10, until=TURN + 0.8)
    add(piano(root - 12, bar, 0.9, 0.9), t, 0, 0.22, until=TURN + 0.5)
    arp = [ch[0], ch[1], ch[2], ch[1] + 12, ch[2], ch[1], ch[2] + 12, ch[1]]
    for s, m in enumerate(arp):
        add(piano(m + 12, 2.0, 0.55 + 0.15 * (s % 2 == 0)), t + s * beat / 2, (-0.3, 0.3)[s % 2], 0.17, until=TURN + 0.5)
    if k >= 2:
        add(piano(mel[k % len(mel)], 2.5, 0.8, 0.8), t, 0.1, 0.20, until=TURN + 0.5)
        add(piano(mel[(k + 3) % len(mel)] - 2, 2.0, 0.6, 0.9), t + beat * 2, -0.1, 0.16, until=TURN + 0.5)
    if k >= 1:                                         # soft heartbeat
        add(kick(0.5), t, 0, 0.35, until=TURN); add(kick(0.35), t + beat * 0.45, 0, 0.35, until=TURN)
    t += bar; k += 1

# ---- riser TURN → DROP
L = max(0.5, DROP - TURN)
tt = np.arange(int(L * SR)) / SR
sweep = rng.standard_normal(len(tt)); sweep = np.convolve(sweep, np.ones(6) / 6, mode='same')
sweep *= (tt / L) ** 2.2 * 0.5
tone = np.sin(2 * np.pi * np.cumsum(110 + 660 * (tt / L) ** 2) / SR) * (tt / L) ** 2 * 0.18
add(sweep + tone, TURN, 0, 1.0)
add(piano(45, L + 0.2, 0.7, 0.4), TURN, 0, 0.25)

# ---- B: upbeat (C major), 116 bpm, from DROP
beat = 60 / 116; bar = beat * 4
add(kick(1.3), DROP, 0, 0.6); add(noise_hit(2.0, 1.6), DROP, 0, 0.35)      # impact
progB = [(48, [60, 64, 67, 71]), (43, [59, 62, 67, 69]), (45, [57, 60, 64, 67]), (41, [57, 60, 65, 69])]   # Cmaj7 G Am7 Fmaj7
t, k = DROP, 0
while t < TOTAL:
    root, ch = progB[k % 4]
    add(pad(ch, bar + 0.3, 0.3), t, 0, 0.11)
    for b in range(4):
        tb = t + b * beat
        add(kick(1.0), tb, 0, 0.42)
        add(noise_hit(0.05, 70), tb + beat / 2, 0.3, 0.18)
        if b in (1, 3): add(noise_hit(0.18, 22, False), tb, -0.1, 0.16)
        for e in range(2):
            add(bass(root if e == 0 else root + 12, beat / 2), tb + e * beat / 2, 0, 0.30)
    for s in range(16):
        m = ch[[0, 1, 2, 3, 2, 1, 2, 3][s % 8]] + 12
        add(piano(m, 0.5, 0.7 if s % 4 == 0 else 0.45, 6), t + s * beat / 4, (-0.4, 0.4)[s % 2], 0.12)
    t += bar; k += 1

# fade out, normalise
end = int(TOTAL * SR); fo = int(2.5 * SR)
end = min(end, len(mix)); fo = min(fo, end); mix[end - fo:end] *= np.linspace(1, 0, fo)[:, None]; mix[end:] = 0
mix /= np.max(np.abs(mix)) * 1.1
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
print('wrote', OUT)
