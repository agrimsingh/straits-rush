"""Synthesisers, modal percussion and a modelled wind. Each voice returns stereo float32 for one note."""
import numpy as np

from . import dsp
from .core import SR, rng


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def pitch_curve(n, midi, vel, p, ex, r, prev=None):
    """Frequency per sample with glide, scoop, delayed vibrato, slow drift and fall."""
    t = np.arange(n) / SR
    semis = np.full(n, midi + r.normal(0, p.get('jitter', 0.0)) + ex.get('_det', 0.0))
    if prev is not None and p.get('glide'):
        semis += (prev - midi) * np.exp(-t / p['glide'])
    scoop = ex.get('scoop', p.get('scoop', 0.0))
    if scoop:
        semis -= scoop * np.exp(-t / ex.get('slide', 0.035))
    vib = ex.get('vib', p.get('vib', 0.0))
    if vib:
        rate = p.get('vrate', 5.4) * r.uniform(0.95, 1.05)
        ramp = np.clip((t - p.get('vdelay', 0.22)) / 0.3, 0, 1)
        semis += vib * ramp * np.sin(2 * np.pi * rate * t + r.uniform(0, 6))
    if p.get('drift'):
        semis += p['drift'] * np.sin(2 * np.pi * r.uniform(0.3, 1.2) * t + r.uniform(0, 6))
    if ex.get('fall'):
        g = ex['_dur']
        semis -= ex['fall'] * np.clip((t - (g - 0.12)) / 0.3, 0, 1) ** 1.5
    if ex.get('bend'):
        semis += ex['bend'] * np.clip((t - 0.06) / 0.12, 0, 1)
    return semis


SYNTH = dict(voices=5, detune=14.0, shape='saw', pw=0.5, pwm=0.0, sub=0.0, octv=0.0, noise=0.0,
             cut=2500.0, res=0.2, env=2.0, fa=0.005, fd=0.3, fs=0.3, key=0.5, vtrack=1.2,
             a=0.005, d=0.3, s=0.8, r=0.15, spread=0.7, drive=0.0, stages=2, vib=0.0, drift=0.02)


def va(midi, vel, dur, ex, params, r):
    """Polyphonic virtual-analogue voice: detuned unison into a 24 dB low-pass with envelope."""
    p = {**SYNTH, **params}
    gate = max(64, int(dur * SR))
    n = gate + int(p['r'] * SR)
    ex = {**ex, '_dur': dur}
    semis = pitch_curve(n, midi, vel, p, ex, r, ex.get('_prev'))
    f = hz(semis)
    L, R = np.zeros(n, np.float32), np.zeros(n, np.float32)
    v = p['voices']
    for i in range(v):
        pos = 0.0 if v == 1 else i / (v - 1) * 2 - 1
        det = 2 ** ((pos * abs(pos) ** 0.5 * p['detune'] + r.normal(0, 1.5)) / 1200)
        g = (1.0 if abs(pos) < 0.3 else 0.65) / np.sqrt(v)
        pan = 0.5 + 0.5 * p['spread'] * (pos if i % 2 else -pos)
        o = dsp.osc(f * det, p['shape'], p['pw'], p['pwm'], g, r.random())
        L += o * np.sqrt(1 - pan) * 1.41
        R += o * np.sqrt(pan) * 1.41
    c = np.zeros(n, np.float32)
    if p['sub']:
        dsp.osc(f / 2, 'pulse', 0.5, 0, p['sub'], r.random(), c)
    if p['octv']:
        dsp.osc(f * 2.003, 'saw', 0.5, 0, p['octv'], r.random(), c)
    if p['noise']:
        c += (r.standard_normal(n) * p['noise']).astype(np.float32)
    x = np.stack([L + c, R + c], 1)
    if p['drive']:
        x = np.tanh(x * p['drive']) / p['drive']
    fe = dsp.adsr(n, gate, p['fa'], p['fd'], p['fs'], p['r'] * 1.5)
    base = p['cut'] * (f[0] / 261.6) ** p['key'] * 2 ** ((vel - 0.75) * p['vtrack'] + ex.get('bright', 0))
    x = dsp.filt(x, base * 2 ** (p['env'] * fe * (0.6 + 0.5 * vel)), p['res'], 'lp', p['stages'])
    e = dsp.adsr(n, gate, ex.get('att', p['a']), p['d'], p['s'], p['r']) * (0.25 + 0.75 * vel) * 0.3
    return dsp.f32(x * e[:, None])


def fm(midi, vel, dur, ex, params, r):
    """Two-operator FM electric piano with tine and stereo detune."""
    p = dict(ratio=1.0, index=1.6, idec=0.5, tine=0.25, dec=2.5, r=0.18, det=5.0)
    p.update(params)
    gate = int(dur * SR)
    n = gate + int(p['r'] * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    idx = p['index'] * (0.3 + 1.3 * vel ** 1.5) * (0.25 + 0.75 * np.exp(-t / p['idec']))
    for c, d in enumerate((-p['det'], p['det'])):
        f = hz(midi + d / 100)
        ph = 2 * np.pi * f * t
        y = np.sin(ph + idx * np.sin(ph * p['ratio']))
        y += p['tine'] * vel ** 2 * np.sin(ph * 14 + 0.5 * np.sin(ph)) * np.exp(-t / 0.06)
        out[:, c] = y
    e = np.exp(-t / (p['dec'] * (300 / hz(midi)) ** 0.3)) * np.minimum(1, t / 0.002)
    k = n - gate
    e[gate:] *= np.exp(-np.arange(k) / SR * 5 / p['r'])
    return dsp.f32(out * (e * (0.2 + 0.8 * vel) * 0.3)[:, None])


# Struck bronze bars, bossed kettles and wood: (ratio, amp, decay scale, attack s)
BARS = {
    'bronze': [(1, 1, 1, 0), (2.0, 0.22, 0.7, 0.01), (2.74, 0.5, 0.55, 0), (3.02, 0.18, 0.35, 0.004),
               (4.18, 0.16, 0.25, 0), (5.16, 0.24, 0.2, 0), (6.9, 0.1, 0.12, 0), (8.3, 0.08, 0.08, 0)],
    'kettle': [(1, 1, 1, 0.004), (1.52, 0.3, 0.5, 0), (1.98, 0.55, 0.75, 0.012), (2.9, 0.42, 0.5, 0),
               (3.04, 0.25, 0.45, 0.01), (3.96, 0.2, 0.35, 0), (5.1, 0.14, 0.2, 0), (6.7, 0.07, 0.1, 0)],
    'wood': [(1, 1, 1, 0), (3.93, 0.45, 0.3, 0), (9.5, 0.2, 0.12, 0), (2.7, 0.12, 0.2, 0), (6.1, 0.1, 0.1, 0)],
    'glass': [(1, 1, 1, 0), (2.32, 0.3, 0.6, 0), (4.25, 0.2, 0.4, 0), (6.63, 0.1, 0.25, 0)],
}


def modal(midi, vel, dur, ex, params, r):
    """Struck bar or small bossed gong. `beat` pairs the low modes a few Hz apart so they shimmer.
    `damp` is how long the player's hand takes to stop the sound after the note ends."""
    p = dict(bar='bronze', t60=1.6, beat=0.0, damp=None, hard=0.8, knock=0.3, sag=0.0, ring=0.0)
    p.update(params)
    f = hz(midi)
    t60 = p['t60'] * (440 / f) ** 0.35
    stop = None if p['damp'] is None or ex.get('open') else int((dur + p['ring']) * SR)
    n = int(min(t60, 4.0) * SR) if stop is None else min(int(t60 * SR), stop + int(p['damp'] * SR))
    n = max(n, 4000)
    hard = p['hard'] * (0.45 + 0.8 * vel)
    g = rng('bar', p['bar'], midi)  # each bar of the instrument keeps its own imperfections
    out = np.zeros((n, 2), np.float32)
    chans = [[], []]
    for i, (ratio, a, dsc, att) in enumerate(BARS[p['bar']]):
        amp = a * (1 if i == 0 else hard) * r.uniform(0.8, 1.2) * g.uniform(0.8, 1.2)
        fr = f * ratio * (1 if i == 0 else g.uniform(0.99, 1.01))
        b = p['beat'] * g.uniform(0.85, 1.15) * (1 + 0.25 * i)
        for c, w in enumerate((0.62, 0.42)):  # the paired bars sit either side of the player
            if b and i < 5:
                k = 1 if i == 0 else 0.6
                chans[c] += [(fr - b / 2, amp * w, t60 * dsc, att),
                             (fr + b / 2, amp * (1.04 - w) * k, t60 * dsc * 0.85, att)]
            else:
                chans[c].append((fr, amp * (0.5 if i == 0 else 0.5 * (0.8 if (i + c) % 2 else 1.2)), t60 * dsc, att))
    k = min(n, int(0.05 * SR))
    tk = np.arange(k) / SR
    knock = dsp.bp(r.standard_normal(k), min(f * 1.5, 4000), min(f * 10 + 2500, 13000)) * np.exp(-tk / 0.005)
    knock += dsp.bp(r.standard_normal(k), 180, 700) * np.exp(-tk / 0.012) * 0.6  # frame thock
    for c in range(2):
        y = dsp.modes(n, chans[c], glide=p['sag'], gtime=0.03, seed=100 + int(g.integers(1000)))
        out[:, c] = y
    out[:k] += (knock * p['knock'] * hard)[:, None]
    out *= np.minimum(1, np.arange(n) / 40)[:, None]
    out = np.tanh(out * 1.2)
    if stop is not None and stop < n - 100:
        y = dsp.fade_out(out, stop, n - stop)
        m = min(len(y) - stop, int(0.02 * SR))
        touch = dsp.bp(r.standard_normal(m), 500, 3000) * np.exp(-np.arange(m) / 200) * 0.02
        y[stop:stop + m] += touch[:, None]
        out = y
    else:
        out = dsp.fade_out(out, n - 2400, 2400)
    return dsp.f32(out * (0.15 + 0.85 * vel ** 1.4) * 0.3)


def gong(midi, vel, dur, ex, params, r):
    """Low bossed-gong body: beating tuned modes with a slight sag. Meant to sit under a recorded gong."""
    f = hz(midi)
    t60 = params.get('t60', 4.5)
    n = int(t60 * SR)
    core = [(f - 1.3, 0.8, t60, 0.02), (f + 1.5, 0.7, t60, 0.02), (f * 2.0, 0.6, t60 * 0.6, 0.03),
            (f * 2.01 + 2, 0.4, t60 * 0.5, 0.06), (f * 2.9, 0.25, t60 * 0.35, 0.05), (f * 3.9, 0.15, t60 * 0.25, 0.08)]
    c = np.tanh(dsp.modes(n, core, glide=0.01, gtime=0.3, seed=3))
    c = dsp.fade_out(c, int(n * 0.6), n - int(n * 0.6))
    return dsp.st(c * 0.25 * (0.3 + 0.7 * vel))


def pluck(midi, vel, dur, ex, params, r):
    """Waveguide plucked string with a small body resonance. `course` > 0 doubles it slightly detuned."""
    p = dict(t60=1.8, damp=0.25, stiff=-0.15, pick=0.14, bright=6000, course=0.0, rel=0.12, body=280)
    p.update(params)
    gate = int(dur * SR)
    n = gate + int(p['rel'] * SR)
    f = hz(midi)
    L = max(8, int(SR / f))
    exc = dsp.lp(r.uniform(-1, 1, L), min(18000, p['bright'] * (0.4 + vel)))
    exc = exc * np.hanning(L)
    y = dsp.string(exc, n, f, p['t60'], p['damp'], p['stiff'], p['pick'])
    if p['course']:
        z = dsp.string(exc[::-1].copy(), n, f * 2 ** (p['course'] / 1200), p['t60'], p['damp'], p['stiff'], p['pick'] * 1.3)
        x = np.stack([y + 0.6 * z, 0.6 * y + z], 1)
    else:
        x = dsp.st(y)
    x = dsp.eq(x, ('peak', p['body'], 4, 1.5), ('hp', 70))
    return dsp.f32(dsp.fade_out(x, gate, n - gate) * (0.3 + 0.7 * vel) * 0.8)


def wind(midi, vel, dur, ex, params, r):
    """Additive breathy end-blown flute with jet noise, pitch instability and a chiff."""
    p = dict(vib=0.16, vrate=5.0, vdelay=0.18, scoop=0.25, drift=0.04, breath=0.2, glide=0.03)
    p.update(params)
    gate = int(dur * SR)
    rel = 0.09
    n = gate + int(rel * SR)
    t = np.arange(n) / SR
    exc = {**ex, '_dur': dur}
    if '_prev' in ex:
        exc.setdefault('scoop', 0)
    f = hz(pitch_curve(n, midi, vel, p, exc, r, ex.get('_prev')))
    ph = 2 * np.pi * np.cumsum(f) / SR
    wob = dsp.lp(r.standard_normal(n), 12) * 60
    y = np.zeros(n)
    for k, a in enumerate([1, 0.38, 0.16, 0.07, 0.04, 0.02], 1):
        y += a * (1 if k == 1 else 0.5 + vel) * np.sin(k * ph + k)
    nz = r.standard_normal(n)
    f0 = float(f[0])
    air = dsp.bp(nz, f0 * 0.8, min(f0 * 3, 15000)) * p['breath'] + dsp.bp(nz, 3000, 9000) * p['breath'] * 0.25
    chiff = dsp.bp(nz, min(f0 * 2, 8000), min(f0 * 5, 16000)) * np.exp(-t / 0.02) * (0.1 if '_prev' in ex else 0.6)
    e = dsp.adsr(n, gate, 0.035, 0.25, 0.85, rel) * (1 + 0.06 * np.clip(wob, -1, 1))
    return dsp.st((y * e + air * e + chiff) * (0.35 + 0.65 * vel) * 0.22)


def membrane(f, t60, bright, r, bend=0.25, slap=0.3, gtime=0.02):
    """Circular-membrane drum hit."""
    n = int(t60 * SR)
    ratios = [(1, 1, 1), (1.59, 0.55, 0.6), (2.14, 0.4, 0.45), (2.30, 0.3, 0.4), (2.65, 0.25, 0.3),
              (2.92, 0.2, 0.25), (3.16, 0.15, 0.2), (3.5, 0.12, 0.18), (4.06, 0.1, 0.12), (4.6, 0.08, 0.1)]
    md = [(f * q * r.uniform(0.99, 1.01), a * (1 if q == 1 else bright), t60 * d, 0) for q, a, d in ratios]
    y = dsp.modes(n, md, glide=bend, gtime=gtime, seed=int(r.integers(1 << 30)))
    k = min(n, int(0.06 * SR))
    s = dsp.bp(r.standard_normal(k), 700, 6000) * np.exp(-np.arange(k) / (0.008 * SR))
    y[:k] += s * slap
    return dsp.f32(np.tanh(y * 0.9))


VOICES = dict(va=va, fm=fm, modal=modal, gong=gong, pluck=pluck, wind=wind)

# Named presets: (engine, params, extras)
PATCHES = {
    'supersaw': ('va', dict(voices=7, detune=28, cut=3500, env=1.5, fd=0.4, a=0.01, s=0.85, r=0.25, spread=1.0, key=0.6)),
    'anthem': ('va', dict(voices=5, detune=16, cut=2200, env=1.8, fd=0.35, fs=0.5, a=0.008, s=0.85, r=0.18, spread=0.5,
                          octv=0.15, vib=0.1, glide=0.02, drive=1.5, scoop=0.3)),
    'synthbrass': ('va', dict(voices=4, detune=12, cut=700, env=2.8, fa=0.05, fd=0.4, fs=0.45, a=0.025, s=0.8, r=0.15,
                              key=0.7, spread=0.8, drive=1.3)),
    'lead': ('va', dict(voices=3, detune=9, shape='pulse', pw=0.35, pwm=0.12, cut=2600, env=1.5, res=0.35, s=0.8, r=0.12,
                        spread=0.3, vib=0.14, glide=0.025, sub=0.15)),
    'pad': ('va', dict(voices=5, detune=18, cut=1400, env=0.8, fa=0.5, fd=1.5, fs=0.6, a=0.35, d=1, s=0.9, r=0.7, spread=1.0, key=0.4)),
    'warmpad': ('va', dict(voices=3, detune=14, shape='pulse', pwm=0.15, cut=2200, env=0.5, a=0.25, r=0.6, s=0.9, spread=1.0)),
    'arp': ('va', dict(voices=3, detune=16, cut=1300, env=3.0, fd=0.25, fs=0.0, a=0.002, d=0.25, s=0.0, r=0.12, res=0.3, spread=0.9)),
    'stab': ('va', dict(voices=5, detune=18, cut=900, env=3.0, fd=0.25, fs=0.15, a=0.003, d=0.35, s=0.3, r=0.12, spread=0.9)),
    'synthbass': ('va', dict(voices=2, detune=8, sub=0.5, cut=260, env=3.2, fd=0.18, fs=0.2, key=0.6, res=0.3, a=0.003,
                             d=0.3, s=0.7, r=0.06, spread=0.0, drive=2.0, stages=2)),
    'subbass': ('va', dict(voices=1, shape='sine', cut=400, env=0.5, a=0.005, s=0.9, r=0.08, drive=2.0, spread=0, drift=0, stages=1)),
    'epiano': ('fm', dict()),
    'fmbell': ('fm', dict(ratio=3.5, index=1.2, tine=0.0, dec=1.8, r=0.5)),
    'bronze': ('modal', dict(bar='bronze', t60=1.8, beat=6.5, damp=0.07, ring=0.12, knock=0.35)),
    'kettle': ('modal', dict(bar='kettle', t60=1.5, beat=4.5, damp=0.12, ring=0.15, knock=0.25, sag=0.006)),
    'woodbar': ('modal', dict(bar='wood', t60=0.6, knock=0.4)),
    'glassbar': ('modal', dict(bar='glass', t60=2.0, beat=2.0, knock=0.05)),
    'gongbody': ('gong', dict()),
    'lute': ('pluck', dict(course=7.0, bright=7000, t60=1.6, pick=0.1)),
    'nylon': ('pluck', dict(bright=3500, damp=0.4, stiff=-0.02, t60=2.2)),
    'suling': ('wind', dict()),
}
