"""Original arena-style music bed for Election Madness videos. Everything is synthesized here, nothing sampled.

    python3 social/sound.py out.wav 13.5 [buzzer_at_seconds ...]

Stomp-stomp-clap at 100 bpm, a hi-hat, an organ stab every bar, and a scoreboard buzzer at each time given.
"""
import sys, wave
import numpy as np

SR = 44100
out, dur = sys.argv[1], float(sys.argv[2])
buzz_at = [float(x) for x in sys.argv[3:]]
n = int(SR * dur)
mix = np.zeros(n)
rng = np.random.default_rng(28)

def add(sig, at, gain=1.0):
    i = int(at * SR)
    if i >= n: return
    j = min(n, i + len(sig))
    mix[i:j] += sig[: j - i] * gain

def env(length, attack=0.002, decay=0.15):
    t = np.arange(int(SR * length)) / SR
    return np.minimum(1, t / attack) * np.exp(-t / decay)

def stomp():
    t = np.arange(int(SR * 0.35)) / SR
    f = 110 * np.exp(-t * 9) + 45
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(0.35, 0.001, 0.12)

def clap():
    s = rng.standard_normal(int(SR * 0.25)) * env(0.25, 0.001, 0.06)
    # a little bandpass by differencing
    return np.diff(np.concatenate([[0], s])) * 1.6

def hat():
    s = rng.standard_normal(int(SR * 0.06))
    return np.diff(np.concatenate([[0], s])) * env(0.06, 0.0005, 0.012)

def organ(freq, length=0.5):
    t = np.arange(int(SR * length)) / SR
    tone = sum(np.sin(2 * np.pi * freq * h * t) / h for h in (1, 2, 3, 4, 6))
    return tone * env(length, 0.01, 0.25) * 0.25

def buzzer():
    t = np.arange(int(SR * 1.1)) / SR
    sq = np.sign(np.sin(2 * np.pi * 220 * t)) * 0.5 + np.sign(np.sin(2 * np.pi * 277 * t)) * 0.3
    return sq * np.minimum(1, t / 0.01) * np.where(t < 0.95, 1, np.exp(-(t - 0.95) * 40)) * 0.35

beat = 60 / 100
b = 0
chords = [(220.0, 261.6), (196.0, 246.9), (174.6, 220.0), (196.0, 246.9)]
while b * beat < dur:
    at = b * beat
    pos = b % 4
    if pos in (0, 1): add(stomp(), at, 0.9)
    if pos == 2: add(clap(), at, 0.55)
    add(hat(), at + beat / 2, 0.18)
    if pos == 0:
        f1, f2 = chords[(b // 4) % 4]
        add(organ(f1), at, 1.0); add(organ(f2), at, 0.8)
    b += 1

for at in buzz_at:
    add(buzzer(), at, 1.0)

# fade in and out, normalize to about -16 LUFS-ish peak headroom
fade = int(SR * 0.4)
mix[:fade] *= np.linspace(0, 1, fade)
mix[-fade:] *= np.linspace(1, 0, fade)
mix = mix / (np.max(np.abs(mix)) + 1e-9) * 0.7
pcm = (mix * 32767).astype(np.int16)
with wave.open(out, 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
