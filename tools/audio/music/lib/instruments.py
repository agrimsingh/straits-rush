"""Playable instruments: sampled, synthesised, layered, and drum kits.

An instrument spec is a name from INSTRUMENTS or synth.PATCHES, a Sampled/Synth/Layer/Kit object,
or (name, {overrides}) for a synth.
Events passed to render(): dicts with at (sample), dur (s), beats, midi, vel (0..1), ex (dict).
"""
import numpy as np

from . import dsp, samples, synth
from .core import SR, aud, db, rng


def add(buf, x, at):
    if at < 0:
        x, at = x[-at:], 0
    k = min(len(x), len(buf) - at)
    if k > 0:
        buf[at:at + k] += x[:k]


def _extend(x, need):
    """Lengthen a sustained sample by crossfading its middle back in."""
    a, b = int(len(x) * 0.3), int(len(x) * 0.85)
    xf = int(0.3 * SR)
    if b - a < 3 * xf:
        return x
    w = np.sin(np.linspace(0, np.pi / 2, xf))[:, None]
    out = x[:b]
    seg = x[a:b]
    while len(out) < need:
        out = np.concatenate([out[:-xf], out[-xf:] * w[::-1] + seg[:xf] * w, seg[xf:]])
    return dsp.f32(out)


def loudness_db(x):
    """K-weighted level in dB of the louder half of a stereo signal."""
    p = (aud._kweight(x) ** 2).sum(1)
    h = int(0.2 * SR)
    k = len(p) // h
    b = p[:k * h].reshape(k, h).mean(1) if k else np.array([p.mean() + 1e-12])
    b = np.sort(b[b > b.max() * 0.02])
    return float(10 * np.log10(b[len(b) // 2:].mean() + 1e-12)) if len(b) else -120.0


def swell(n, gate, depth):
    """Breath shape (linear gain) for a held note: it grows toward two thirds and eases off."""
    u = np.linspace(0, 1, gate)
    shape = 10 ** (depth * (np.sin(np.pi * 0.85 * u) ** 1.5 - 0.55) / 20)
    env = np.full(n, shape[-1], np.float32)
    env[:gate] = shape
    return env


class Instrument:
    gm = 0
    lead_in = 0.0   # seconds this instrument is played early to land its attack on the beat
    mono = False
    legato = 0.0
    strum = 0.0     # default seconds between neighbouring strings of a chord
    range = None    # comfortable range, used by the checker and calibration
    swell = 0.0     # dB of shaping on long notes
    cal = None
    acoustic = False  # skips the guitar role's amp cabinet

    def sets(self):
        return set()

    def calibration(self):
        """Gain that brings this instrument to a common loudness, so layer balances mean the same everywhere."""
        if self.cal is None:
            lo, hi = self.range or (58, 78)
            base = (lo + hi) // 2 - 4
            evs = [{'at': int(i * 0.4 * SR), 'dur': 0.36, 'beats': 0.8, 'midi': base + d, 'vel': 0.8, 'ex': {}}
                   for i, d in enumerate((0, 4, 7, 5))]
            x = self.render(evs, int(2.2 * SR), rng('cal'))
            self.cal = float(db(np.clip(-20 - loudness_db(x), -24, 24)))
            self.reset()
        return self.cal

    def reset(self):
        pass


class Sampled(Instrument):
    """Multisampled instrument with an optional short articulation.

    The short set plays for notes marked staccato, and for detached notes shorter than `split` beats
    (or any note shorter than `split` when `ring` or `split_all` is set).
    legato: seconds of attack skipped when a note joins the one before.
    mute: unpitched set used for muted scratches (ex['mute']).
    """

    def __init__(self, long, short=None, split=0.0, rel=0.12, ring=False, legato=0.0, gm=0, pre=0.0, tone=True,
                 dyn=18.0, vib=0.0, scoop=0.0, skip=0.0, att=0.0, mono=False, vrate=5.3, hold=True, range=None,
                 swell=0.0, strum=0.0, mute=None, split_all=False):
        self.long, self.short, self.split, self.rel, self.ring = long, short, split, rel, ring
        self.legato, self.gm, self.lead_in, self.tone, self.dyn = legato, gm, pre, tone, dyn
        self.p = dict(vib=vib, scoop=scoop, vrate=vrate)
        self.skip, self.att, self.mono, self.hold = skip, att, mono, hold
        self.range, self.swell, self.strum, self.mute = range, swell, strum, mute
        self.split_all = split_all or ring
        self.table, self.rr = {}, {}

    def reset(self):
        self.rr = {}

    def sets(self):
        return {s for s in (self.long, self.short, self.mute) if s}

    def pick(self, name, midi, vel, alt=0):
        if name not in self.table:
            t = {}
            for root, layer, cents, x in samples.load_set(name):
                t.setdefault(root, {}).setdefault(layer, []).append((cents, x))
            self.table[name] = (sorted(t), t)
        roots, t = self.table[name]
        order = sorted(roots, key=lambda q: abs(q - midi) + (0.5 if q < midi else 0))
        root = order[1] if alt and len(order) > 1 and abs(order[1] - midi) <= 5 else order[0]
        layers = t[root]
        li = min(len(layers) - 1, int(np.clip((vel - 0.3) / 0.6, 0, 1) * len(layers)))
        group = layers[sorted(layers)[li]]
        i = self.rr.get((name, root, li), 0)
        self.rr[(name, root, li)] = i + 1
        cents, x = group[i % len(group)]
        return root + cents / 100, x

    def is_short(self, ev):
        if not self.short:
            return False
        ex = ev['ex']
        beats = ev.get('beats', ev['dur'] / 0.45)
        if self.split_all:
            return beats < self.split or bool(ex.get('stac'))
        return bool(ex.get('stac')) or (beats < self.split and '_prev' not in ex and not ex.get('_next'))

    def voice(self, ev, r):
        midi, vel, dur, ex = ev['midi'], ev['vel'], ev['dur'], ev['ex']
        g = np.float32(db(-self.dyn * (1 - vel) * 0.9))
        if ex.get('mute') and self.mute:
            _, x = self.pick(self.mute, 0, 1.0)
            ratio = 2 ** ((midi - 60) / 24)
            return dsp.st(dsp.varispeed(x, ratio, int(len(x) / ratio) - 8)[:, 0] * g * 0.6)
        short = self.is_short(ev)
        joined = bool(self.legato) and '_prev' in ex and not short and abs(ex['_prev'] - midi) > 0
        root, x = self.pick(self.short if short else self.long, midi, vel, ex.get('_alt', 0))
        start, att = (0, 0) if short else (self.skip, self.att)
        if joined:
            start, att = max(start, self.legato), 0.035
        rel = ex.get('rel', self.rel) + (0.12 if ex.get('fall') else 0)
        gate = max(200, int(dur * SR))
        free = short or self.ring
        base = 2 ** ((midi - root) / 12)
        s0 = int(start * SR)
        n = int((len(x) - s0) / base) - 8 if free else gate + int(rel * SR)
        if not free and self.hold and len(x) > 2.8 * SR and (n * base + s0) > len(x) - 8:
            x = _extend(x, int(n * base * 1.05 + s0 + 100))
        moves = any(k in ex for k in ('vib', 'scoop', 'fall', 'bend', '_det'))
        if moves or ((self.p['vib'] or self.p['scoop']) and not short):
            p = dict(self.p)
            if joined or short:
                p['scoop'] = 0
            if short:
                p['vib'] = 0
            semis = synth.pitch_curve(n, 0, vel, p, {**ex, '_dur': dur}, r)
            y = dsp.varispeed(x, base * 2 ** (semis / 12), n, s0)
        else:
            y = dsp.varispeed(x, base, n, s0)
        if self.tone and vel < 0.8:
            y = dsp.lp(y, 1800 * 2 ** (vel * 5) + synth.hz(midi) * 4, 1)
        if att:
            k = min(len(y), int(att * SR))
            y[:k] *= np.linspace(0, 1, k)[:, None] ** 0.7
        if not free and len(y) > gate:
            if self.swell and dur > 0.55:
                y = y * swell(len(y), gate, self.swell * ex.get('swell', 1.0))[:, None]
            y = dsp.fade_out(y, gate, int(rel * SR))
        elif short and not self.ring:
            lim = max(gate + int(0.25 * SR), int(0.3 * SR))
            y = dsp.fade_out(y, lim - 4800, 4800)
        y = y * g
        return y if y.shape[1] == 2 else dsp.st(y[:, 0])

    def render(self, evs, n, r):
        buf = np.zeros((n, 2), np.float32)
        pre = int(self.lead_in * SR)
        for ev in evs:
            add(buf, self.voice(ev, r), ev['at'] - pre)
        return buf


class Gong(Sampled):
    """Recorded gong tuned to the requested pitch class near its natural pitch, over a tuned low body."""
    def __init__(self):
        super().__init__('gong_tuned', ring=True, gm=14, tone=False, dyn=14, range=(28, 60))
        self.soft = []

    def voice(self, ev, r):
        if not self.soft:  # soften the recorded major third so the gong sits in any mode
            third = synth.hz(64.85)
            self.soft = [dsp.eq(x, ('peak', third, -10, 4), ('peak', synth.hz(68.1), -4, 4), ('hp', 70))
                         for *_, x in samples.load_set(self.long)]
        x = self.soft[-1 if ev['vel'] > 0.7 else 0]
        target = 49.5 + ((ev['midi'] - 49.5 + 6) % 12) - 6
        ratio = 2 ** ((target - 49.5) / 12)
        y = dsp.varispeed(x, ratio, int(len(x) / ratio) - 8) * np.float32(db(-12 * (1 - ev['vel'])))
        body = synth.gong(33 + (ev['midi'] - 33) % 12,
                          ev['vel'], ev['dur'], {}, {}, r)
        out = np.zeros((max(len(y), len(body)), 2), np.float32)
        add(out, y, 0)
        add(out, body * 0.35, 0)
        return out

    def render(self, evs, n, r):
        buf = np.zeros((n, 2), np.float32)
        for ev in evs:
            add(buf, self.voice(ev, r), ev['at'])
        return buf


class Synth(Instrument):
    def __init__(self, patch, gm=81, mono=False, **over):
        self.engine, base = synth.PATCHES[patch]
        self.fn = synth.VOICES[self.engine]
        self.params = {**base, **over}
        self.gm, self.mono = gm, mono
        self.swell = 3.0 if self.engine == 'wind' or mono else 0.0
        if 'bass' in patch or self.engine == 'gong':
            self.range = (28, 55) if 'bass' in patch else (30, 45)

    def render(self, evs, n, r):
        buf = np.zeros((n, 2), np.float32)
        for ev in evs:
            y = self.fn(ev['midi'], ev['vel'], ev['dur'], ev['ex'], self.params, r)
            gate = int(ev['dur'] * SR)
            if self.swell and ev['dur'] > 0.55 and gate <= len(y):
                y = y * swell(len(y), gate, self.swell)[:, None]
            add(buf, y, ev['at'])
        return buf


class Layer(Instrument):
    """Stack instruments: Layer((spec, dB, semitones, pan, range), ...). Layers are loudness-matched
    before `dB` applies. Notes outside range fold by octaves."""

    def __init__(self, *layers, gm=61, loose=0.006, mono=False, range=None):
        self.layers = []
        for spec in layers:
            ins, g, tr, pn, rg = (tuple(spec) + (0, 0, 0, None)[len(spec) - 1:])[:5]
            self.layers.append((get(ins), float(db(g)), tr, pn, rg))
        self.gm, self.loose, self.mono = gm, loose, mono
        self.range = range or self.layers[0][0].range
        self.strum = max(l[0].strum for l in self.layers)

    def sets(self):
        return set().union(*[l[0].sets() for l in self.layers])

    def render(self, evs, n, r):
        buf = np.zeros((n, 2), np.float32)
        for i, (ins, g, tr, pn, rg) in enumerate(self.layers):
            twin = any(isinstance(o, Sampled) and isinstance(ins, Sampled) and o.long == ins.long
                       for o, *_ in self.layers[:i])
            cal = ins.calibration()
            sub = []
            for ev in evs:
                m = ev['midi'] + tr
                if rg:
                    while m < rg[0]:
                        m += 12
                    while m > rg[1]:
                        m -= 12
                ex = dict(ev['ex'])
                if '_prev' in ex:
                    ex['_prev'] += m - ev['midi']
                if i:
                    ex['_alt'] = 1 if twin else 0
                    if twin:
                        ex['_det'] = 0.05 * (1 if i % 2 else -1)
                jit = int(abs(r.normal(0.5 * self.loose, self.loose)) * SR) if i else 0
                sub.append({**ev, 'midi': m, 'at': ev['at'] + jit, 'ex': ex})
            y = ins.render(sub, n, r)
            buf += (dsp.pan(y, pn) if pn else y) * np.float32(g * cal)
        return buf


class Struck(Sampled):
    """Recorded metal bars struck as a detuned pair, the way paired gamelan bars beat against each other.
    A note rings for at least `hold` seconds and is then damped on the player's next stroke, so the
    beating has time to be heard. Only notes marked staccato are cut short. `body` adds a faint
    inharmonic shimmer under the recording."""

    def __init__(self, long, hold=0.7, beat=5.0, body=0.12, ratio=2.76, **kw):
        super().__init__(long, rel=0.25, hold=False, **kw)
        self.keep, self.beat, self.body, self.ratio = hold, beat, body, ratio

    def voice(self, ev, r):
        f = synth.hz(ev['midi'])
        off = min(0.15, 6 * np.log2(1 + self.beat / f))
        a = super().voice({**ev, 'ex': {**ev['ex'], '_det': -off}}, r)[:, 0]
        b = super().voice({**ev, 'ex': {**ev['ex'], '_det': off}}, r)[:, 0]
        k = min(len(a), len(b))
        a, b = a[:k], b[:k]
        y = np.stack([a + 0.55 * b, 0.55 * a + b], 1) * 0.7
        n = min(len(y), int(0.8 * SR))
        z = dsp.modes(n, [(f * self.ratio, 1.0, 0.6, 0), (f * self.ratio + 3, 0.7, 0.5, 0), (f * 5.1, 0.35, 0.25, 0)])
        y[:n] += dsp.fade_out(z, n // 2, n - n // 2)[:, None] * (np.abs(a[:4800]).max() * self.body)
        return dsp.f32(y)

    def render(self, evs, n, r):
        buf = np.zeros((n, 2), np.float32)
        ons = np.array(sorted({e['at'] for e in evs}))
        for ev in evs:
            j = np.searchsorted(ons, ev['at'] + max(ev['dur'], self.keep) * SR)
            dur = min((ons[j] - ev['at']) / SR, 2.0) if j < len(ons) else max(ev['dur'], 1.2)
            add(buf, self.voice({**ev, 'dur': 0.25 if ev['ex'].get('stac') else dur}, r), ev['at'])
        return buf


# ---- drums ----------------------------------------------------------------

DRUMS = {  # name: GM note
    'kick': 36, 'stick': 37, 'snare': 38, 'clap': 39, 'snare2': 40, 'tom_lo': 41, 'hat': 42, 'tom_mid': 45,
    'ohat': 46, 'tom_hi': 48, 'crash': 49, 'ride': 51, 'china': 52, 'bell': 53, 'tamb': 54, 'revcym': 55,
    'cowbell': 56, 'crash2': 57, 'bongo_hi': 60, 'bongo_lo': 61, 'dum': 64, 'tak': 62, 'pak': 63,
    'timp': 47, 'gong': 59, 'shaker': 70, 'wood': 76, 'log_hi': 77, 'log_lo': 75, 'impact': 35, 'riser': 58,
    'snap': 31, 'boom': 43,     'clave': 33, 'tri': 81, 'conga': 63, 'tumba': 64, 'slap': 62, 'cajon': 35, 'cajon_slap': 38, 'taiko': 41,
    'gran': 35, 'cabasa': 69,
}


def _one(x):
    return dsp.f32(x[:, 0] if x.ndim == 2 else x)


def _mix(*xs):
    n = max(len(x) for x, _ in xs)
    out = np.zeros(n, np.float32)
    for x, g in xs:
        out[:len(x)] += x * g
    return out


def _norm(x):
    return dsp.f32(x / (np.abs(x).max() + 1e-9) * 0.8)


def _kick_body(f=56, dec=0.17, length=0.36):
    t = np.arange(int(length * SR)) / SR
    fr = f + 130 * np.exp(-t / 0.025) + 400 * np.exp(-t / 0.003)
    y = np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t / dec * 2.2)
    return dsp.fade_out(dsp.f32(np.tanh(1.8 * y)), int(len(y) * 0.7), len(y) - int(len(y) * 0.7))


def _drive(x, d=2.0):
    return dsp.f32(np.tanh(x * d))


class Kit(Instrument):
    """Drum kit. style 'hybrid' (tight sampled kit reinforced with synth weight), 'acoustic', 'electro'."""
    gm = -1

    # name: (set, gain dB, pan, pitch semitones, max length)
    MAP = {
        'kick': ('kick', -2, 0, 0, 0.4), 'snare': ('snare', 0, 0, 0, 0.45), 'snare2': ('rimshot', 0, 0, 0, 0.45),
        'stick': ('stick', -6, -0.1, 0, 0.3), 'clap': ('clap', -4, 0, 0, 0.45), 'hat': ('hat', -8, 0.35, 0, 0.2),
        'ohat': ('ohat', -10, 0.35, 0, 0.6), 'ride': ('ride', -10, -0.45, 0, 1.5), 'bell': ('bell', -10, -0.45, 0, 1.2),
        'china': ('crash2', -10, -0.5, 3, 1.5), 'crash': ('crash', -9, 0.25, 0, 3.2), 'crash2': ('crash2', -9, -0.25, 0, 3.2),
        'tom_hi': ('tom_hi', -3, 0.4, 2, 0.6), 'tom_mid': ('tom_mid', -3, -0.1, 1, 0.7), 'tom_lo': ('tom_lo', -3, -0.45, 0, 0.8),
        'tamb': ('tamb', -14, -0.55, 0, 0.4), 'shaker': ('shaker', -13, 0.65, 0, 0.2), 'cowbell': ('cowbell', -14, 0.4, 0, 0.4),
        'bongo_hi': ('bongo_hi', -9, 0.45, 0, 0.35), 'bongo_lo': ('bongo_lo', -9, 0.3, 0, 0.4),
        'wood': ('wood', -12, -0.35, 0, 0.25), 'log_hi': ('log_hi', -10, 0.4, 0, 0.4), 'log_lo': ('log_lo', -10, -0.4, 0, 0.5),
        'dum': ('frame_lo', -6, -0.45, 1.5, 0.4), 'tak': ('frame_hi', -4, 0.5, 2, 0.3), 'pak': ('frame_mute', -5, -0.15, 1, 0.25),
        'clave': ('clave', -13, 0.5, 0, 0.25), 'tri': ('tri', -15, -0.55, 0, 0.3),
        'conga': ('conga', -7, 0.35, 0, 0.5), 'tumba': ('tumba', -6, 0.5, 0, 0.55), 'slap': ('slap', -8, 0.2, 0, 0.3),
        'cajon': ('cajon', -5, 0, 0, 0.4), 'cajon_slap': ('cajon_slap', -7, -0.15, 0, 0.3),
        'taiko': ('taiko', -4, 0, 0, 1.4), 'gran': ('gran', -4, 0, 0, 1.8), 'cabasa': ('cabasa', -14, -0.5, 0, 0.25),
        'timp': ('timp', -5, 0, 0, 2.5), 'gong': ('gong_hit', -9, 0, 0, 6.5),
    }

    def __init__(self, style='hybrid', levels=None, key=62):
        """key: MIDI tonic; the frame drums' modelled bodies are tuned to it."""
        self.style, self.levels, self.key = style, levels or {}, key
        self.cache, self.rr, self.used = {}, {}, set()

    def sets(self):
        return set(self.used)

    def variants(self, name, vel):
        if name in ('revcym', 'impact', 'boom', 'snap'):
            return 0, 1
        setn = self.MAP[name][0]
        self.used.add(setn)
        ss = samples.load_set(setn)
        nl = max(s[1] for s in ss) + 1
        li = int(np.clip(vel * nl * 1.05, 0, nl - 1)) if nl > 2 else (nl - 1 if vel > 0.6 else 0)
        grp = [s[3] for s in ss if s[1] == li]
        return li, grp

    def build(self, name, key, src):
        r = rng('kit', self.style, name, key)
        if name == 'revcym':
            self.used.add('crash')
            x = dsp.hp(samples.load_set('crash')[0][3][:int(1.6 * SR)][::-1], 300)
            return _norm(x * (np.linspace(0, 1, len(x)) ** 1.5)[:, None]) * np.float32(db(-9))
        if name == 'impact':
            t = np.arange(int(1.8 * SR)) / SR
            b = np.sin(2 * np.pi * np.cumsum(38 + 70 * np.exp(-t / 0.08)) / SR) * np.exp(-t / 0.5)
            nz = dsp.filt(r.standard_normal((len(t), 2)) * 0.5, 6000 * np.exp(-t / 0.25) + 200, 0.2)
            y = dsp.st(np.tanh(1.5 * b)) + nz * np.exp(-t / 0.35)[:, None]
            return _norm(dsp.fade_out(y, int(1.3 * SR), len(y) - int(1.3 * SR))) * np.float32(db(-6))
        if name == 'boom':
            return dsp.pan(_norm(_drive(synth.membrane(78, 0.9, 0.8, r, 0.2, 0.35, 0.05))), 0) * np.float32(db(-5))
        if name == 'snap':
            t = np.arange(int(0.3 * SR)) / SR
            body = np.sin(2 * np.pi * np.cumsum(190 + 120 * np.exp(-t / 0.01)) / SR) * np.exp(-t / 0.05)
            nz = dsp.bp(r.standard_normal(len(t)), 1200, 10000) * np.exp(-t / 0.07)
            return dsp.st(_norm(_drive(body * 0.8 + nz))) * np.float32(db(-4))
        setn, g, pn, tr, ln = self.MAP[name]
        x = src
        stt = self.style
        if tr:
            ratio = 2 ** (tr / 12)
            x = dsp.varispeed(x, ratio, int(len(x) / ratio) - 8)
        n = min(len(x), int(ln * SR))
        x = dsp.fade_out(x, int(n * 0.55), n - int(n * 0.55))
        if x.shape[1] == 2:
            if name in ('crash', 'crash2', 'china'):
                x = _norm(dsp.pan(dsp.eq(x, ('hp', 400), ('peak', 700, -4)), pn))
            return dsp.f32(x * db(g + self.levels.get(name, 0)))
        x = _one(x)
        if name == 'kick':
            x = _norm(_drive(_norm(dsp.eq(x, ('hp', 35), ('peak', 300, -7), ('peak', 3500, 12, 0.7))), 2.5))
            if stt == 'hybrid':
                x = _norm(_drive(_mix((x, 0.8), (_kick_body(), 0.7)), 1.6))
            elif stt == 'electro':
                x = _norm(_drive(_mix((dsp.hp(x, 1500), 0.6), (_kick_body(50, 0.35, 0.5), 1.0)), 1.4))
        elif name in ('snare', 'snare2'):
            x = _norm(dsp.eq(x, ('hp24', 150), ('peak', 380, -5, 1.0), ('peak', 220, -1), ('peak', 700, -2), ('hs', 5500, 6), ('hs', 10000, 3)))
            if name == 'snare2':
                self.used.add('snare')
                alt = _one(samples.load_set('snare')[-1 - key[1]][3])[:len(x)]
                x = _norm(_mix((x, 0.8), (dsp.eq(alt, ('hs', 5500, 6)), 0.8)))
            if stt != 'acoustic':
                t = np.arange(len(x)) / SR
                body = np.sin(2 * np.pi * np.cumsum(200 + 80 * np.exp(-t / 0.012)) / SR) * np.exp(-t / 0.045)
                x = _mix((_norm(x), 1.0), (dsp.f32(body), 0.3))
                if stt == 'electro':
                    x = _mix((x, 0.8), (dsp.f32(dsp.bp(r.standard_normal(len(x)), 1500, 11000) * np.exp(-t / 0.08)), 0.4))
                x = _drive(_norm(x), 2.2)
            x = _norm(x)
        elif name in ('dum', 'tak', 'pak'):  # frame drum with a hand-drum character layer
            pc = self.key % 12
            low = 43 + (pc - 43) % 12            # tonic between G2 and F#3
            f, t60, br, slap, amt = {'dum': (synth.hz(low), 0.3, 0.6, 0.2, 0.35),
                                     'tak': (synth.hz(low + 19), 0.12, 1.6, 1.0, 0.3),
                                     'pak': (synth.hz(low + 24), 0.07, 1.4, 0.9, 0.25)}[name]
            m = synth.membrane(f * r.uniform(0.985, 1.015), t60, br, r, 0.08, slap)
            body = dsp.hp(x, 95 if name == 'dum' else 300)
            if name != 'dum':
                body = dsp.eq(body, ('peak', 700, -4, 0.9), ('hs', 5000, 4))
            x = _norm(_mix((_norm(body), 1.0), (_norm(m), amt * 2)))
        elif name.startswith('tom'):
            x = _norm(_drive(dsp.eq(x, ('hp', 60), ('peak', 450, -4), ('hs', 3500, 3)), 1.8))
        elif name in ('hat', 'ohat', 'ride', 'crash', 'crash2', 'bell', 'china', 'tamb', 'shaker', 'tri'):
            x = _norm(dsp.eq(x, ('hp', 700 if name != 'ride' else 450), ('peak', 3200, -1.5)))
        elif name == 'clap':
            others = samples.load_set('clap')
            acc = np.zeros((len(x) + 1200, 2), np.float32)
            j = key[1]
            for q, (d, pp) in enumerate(((0, 0), (380, -0.6), (650, 0.6))):
                o = dsp.hp(_one(others[(j + q * 2) % len(others)][3]), 500)
                add(acc, dsp.pan(o, pp), d)
            return dsp.f32(_norm(_drive(acc, 2)) * db(g + self.levels.get(name, 0)))
        y = dsp.pan(x, pn)
        return dsp.f32(y * db(g + self.levels.get(name, 0)))

    def riser(self, dur, r):
        n = int(dur * SR)
        u = np.linspace(0, 1, n)
        nz = r.standard_normal((n, 2)).astype(np.float32) * 0.4
        y = dsp.filt(nz, 300 * 2 ** (u * 5), 0.5, 'bp', 1) + dsp.filt(nz, 500 * 2 ** (u * 4.5), 0.1, 'hp', 1) * 0.3
        return dsp.f32(y * (u ** 2.2)[:, None] * np.float32(db(-6)))

    def render(self, evs, n, r):
        buf = np.zeros((n, 2), np.float32)
        # open hats are choked by the next closed hat
        hats = sorted(e['at'] for e in evs if e['midi'] in ('hat', 'ohat'))
        hats = np.array(hats)
        for ev in sorted(evs, key=lambda e: e['at']):
            name, vel = ev['midi'], ev['vel']
            if name == 'riser':
                add(buf, self.riser(ev['dur'], r) * vel, ev['at'])
                continue
            li, grp = self.variants(name, vel)
            cnt = grp if isinstance(grp, int) else len(grp)
            cnt = 3 if name == 'snap' else cnt
            i = self.rr.get((name, li), 0) % cnt
            self.rr[(name, li)] = i + 1
            key = (name, li, i)
            if key not in self.cache:
                self.cache[key] = self.build(name, (li, i), None if isinstance(grp, int) else grp[i])
            x = self.cache[key]
            if name == 'ohat':
                j = np.searchsorted(hats, ev['at'] + 100)
                if j < len(hats) and hats[j] - ev['at'] < len(x) - 1500:
                    x = dsp.fade_out(x, int(hats[j] - ev['at']), 1500)
            g = np.float32(vel ** 1.5)
            at = ev['at'] - (len(x) - 480 if name == 'revcym' else 0)
            if name == 'shaker':
                at -= 900
            add(buf, x * g, at)
        return buf


def S(*a, **k):
    return lambda: Sampled(*a, **k)


def _acguitar():
    g = Sampled('agtr', rel=0.25, gm=25, range=(40, 80), strum=0.016, mute='mute')
    g.acoustic = True
    return g


INSTRUMENTS = {
    'trumpet': S('tpt_sus', 'tpt_stac', 0.3, rel=0.12, gm=56, pre=0.015, vib=0.06, legato=0.06, range=(57, 84), swell=4),
    'trombone': S('tbn_sus', 'tbn_stac', 0.6, rel=0.14, gm=57, pre=0.03, range=(40, 67), swell=3),
    'horn': S('hrn_sus', 'hrn_stac', 0.6, rel=0.2, gm=60, pre=0.03, range=(43, 77), swell=4),
    'altosax': S('asx_sus', rel=0.07, gm=65, pre=0.015, vib=0.14, scoop=0.35, legato=0.12, mono=True, vrate=5.6,
                 range=(50, 80), swell=4),
    'tenorsax': S('tsx_sus', 'tsx_stac', 0.3, rel=0.09, gm=66, pre=0.02, legato=0.07, scoop=0.25, mono=True,
                  range=(45, 76), swell=4),
    'saxstab': S('tsx_nv', 'tsx_stac', 0.6, rel=0.08, gm=66, pre=0.015, range=(45, 76), swell=3),
    'violins': S('vln_sus', 'vln_spic', 0.6, rel=0.35, gm=48, pre=0.06, skip=0.12, att=0.08, range=(55, 91),
                 swell=4, split_all=True),
    'cellos': S('vc_sus', 'vc_spic', 0.6, rel=0.35, gm=42, pre=0.04, skip=0.06, att=0.05, range=(36, 74),
                swell=4, split_all=True),
    'flute': S('flt_sus', 'flt_stac', 0.3, rel=0.12, gm=73, pre=0.02, legato=0.1, mono=True, range=(67, 93), swell=4),
    'bass': S('bass', rel=0.06, gm=33, mono=True, dyn=12, range=(28, 57)),
    'guitar': S('gtr', rel=0.12, gm=27, hold=False, range=(40, 84), strum=0.014, mute='mute'),
    'funkguitar': S('gtr', rel=0.05, gm=28, dyn=12, range=(45, 80), strum=0.018, mute='mute'),
    'acguitar': _acguitar,
    'zither': S('zither_vib', 'zither', 1.0, ring=True, gm=107, tone=False, range=(48, 84)),
    'marimba': S('marimba', ring=True, gm=12, dyn=16, range=(45, 93)),
    'vibes': S('vibes', rel=0.35, gm=11, hold=False, range=(53, 89)),
    'xylo': S('xylo', ring=True, gm=13, range=(65, 105)),
    'glock': S('glock', ring=True, gm=9, range=(79, 108)),
    'piano': S('piano', rel=0.25, gm=0, hold=False, range=(33, 100)),
    'fmpiano': S('fmpiano', rel=0.2, gm=5, hold=False, range=(36, 96)),
    'gong': Gong,
    'clarinet': S('cl_sus', 'cl_stac', 0.3, rel=0.1, gm=71, pre=0.02, legato=0.08, vib=0.06, mono=True, range=(52, 88), swell=4),
    'harmonica': S('harmonica', 'harmonica_acc', 0.6, rel=0.08, gm=22, pre=0.02, legato=0.06, scoop=0.4, mono=True, range=(60, 88), swell=4, split_all=True),
    'soloviolin': S('solo_vln', rel=0.2, gm=40, pre=0.04, legato=0.12, mono=True, range=(57, 93), swell=5),
    'leadhorn': S('hrn_sus', 'hrn_stac', 0.3, rel=0.2, gm=60, pre=0.03, legato=0.08, mono=True, range=(43, 77), swell=4),
    'pizz': S('vln_pizz', ring=True, gm=45, range=(55, 88)),
    'cellopizz': S('vc_pizz', ring=True, gm=45, range=(36, 77)),
    'upright': S('upright', rel=0.1, gm=32, mono=True, dyn=12, hold=False, range=(28, 55)),
    'harp': S('harp', ring=True, gm=46, dyn=16, range=(40, 96)),
    'balafon': S('balafon', ring=True, gm=13, dyn=14, range=(60, 91)),
    'recorder': S('recorder', 'recorder_stac', 0.3, rel=0.08, gm=74, pre=0.015, legato=0.06, mono=True, range=(60, 86),
                  swell=3),
    # Paired recorded bars left to ring, for newer songs.
    'ringbronze': lambda: Layer((Struck('vibes', 0.6, 5.0, 0.15), 0), ('marimba', -7),
                                (Struck('chimes', 0.5, 4.0, 0.1), -11, 12, 0, (62, 100)), gm=11, loose=0.001, range=(53, 91)),
    'ringkettle': lambda: Layer((Struck('vibes', 0.45, 3.5, 0.25, 2.9), 0), ('balafon', -5, 0, 0, (58, 92)),
                                gm=12, loose=0.001, range=(55, 90)),
    'zithertrem': S('zither_trem', 'zither', 1.0, rel=0.2, gm=107, tone=False, range=(54, 84), split_all=True),
    'brass': lambda: Layer(('trumpet', 0, 0, -0.25, (55, 86)), ('trumpet', -4, 0, 0.35, (55, 86)),
                           ('saxstab', -5, 0, 0.1, (48, 80)), ('trombone', -5, -12, -0.5, (40, 67)), range=(50, 84)),
    'saxes': lambda: Layer(('saxstab', 0, 0, 0.25, (48, 82)), ('saxstab', -3, -12, -0.3, (46, 72)), gm=66),
    'strings': lambda: Layer(('violins', 0, 0, -0.2, (55, 90)), ('cellos', -3, -12, 0.2, (36, 78)), gm=48),
    # Colour instruments: modelled bronze leads, a recorded mallet lends transient and body.
    'metallophone': lambda: Layer(('bronze', 0, 0), (Sampled('vibes', rel=0.1, hold=False), -9, 0),
                                  ('marimba', -10, 0), gm=11, loose=0.0005, range=(53, 93)),
    'bonang': lambda: Layer(('kettle', 0, 0), ('marimba', -9, 0), gm=12, loose=0.0005, range=(52, 91)),
    'bambooflute': lambda: Layer(('flute', 0, 0), (('suling', dict(breath=0.35)), -10, 0), gm=77, mono=True, loose=0.002),
    'kit': lambda: Kit('hybrid'),
    'livekit': lambda: Kit('acoustic'),
    'electrokit': lambda: Kit('electro'),
}


def get(spec):
    if isinstance(spec, Instrument):
        return spec
    if isinstance(spec, tuple):
        name, over = spec
        return Synth(name, gm=_gm(name), mono=bool({**synth.PATCHES[name][1], **over}.get('glide')), **over)
    if spec in INSTRUMENTS:
        return INSTRUMENTS[spec]()
    if spec in synth.PATCHES:
        return get((spec, {}))
    raise KeyError(f'unknown instrument {spec!r}; see lib/instruments.py and lib/synth.py')


def _gm(name):
    e = synth.PATCHES[name][0]
    if e == 'va':
        return 38 if 'bass' in name else 89 if 'pad' in name else 81
    return {'fm': 4, 'modal': 11, 'gong': 14, 'pluck': 25, 'wind': 77}[e]
