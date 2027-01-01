"""Performance (humanisation), stem rendering and mixing.

Loops are rendered with their tails and preroll folded around the loop point, and all processing
runs on a circularly padded copy, so the result wraps without a seam.
"""
import os
from multiprocessing import get_context

import numpy as np
from scipy import signal
from scipy.ndimage import uniform_filter1d

from . import dsp, instruments, samples
from .core import SR, aud, db, rng

# role: level (LU relative to the mix reference), processing, sends, ducking under the kick.
ROLES = {
    'drums': dict(lu=-4.5, bus='drums', crest=10.5, eq=[('hp', 34), ('peak', 65, -1, 1.4), ('peak', 350, -3.5, 1.0), ('hs', 7000, 2.5)],
                  comp=(3, 4, 0.015, 0.1), sat=1.4, room=0.12, human=0.004, width=1.2),
    'perc': dict(lu=-12.5, crest=12, bus='drums', eq=[('hp24', 120), ('peak', 450, -4, 0.9), ('peak', 3000, -1.5)],
                 comp=(2, 3, 0.01, 0.1), room=0.15, hall=0.08, human=0.007, width=1.2),
    'bass': dict(lu=-5.5, bus='bass', eq=[('hp24', 36), ('ls', 85, 2), ('peak', 300, -4, 0.9), ('hs', 800, -9)],
                 comp=(5, 4, 0.012, 0.12), sat=1.5, duck=5, human=0.004, width=0.0),
    'keys': dict(lu=-10, bus='music', eq=[('hp24', 200), ('peak', 400, -3, 1.0), ('peak', 3000, -1.5)],
                 comp=(3, 2.5, 0.015, 0.15), hall=0.22, duck=4, human=0.007, width=1.2, chorus=0.25),
    'pad': dict(lu=-12.5, bus='music', eq=[('hp24', 250), ('peak', 450, -3), ('peak', 3000, -2, 0.8), ('hs', 6000, 3)],
                hall=0.3, duck=7, human=0.0, width=0.9),
    'pluck': dict(lu=-11, bus='music', eq=[('hp24', 280), ('peak', 500, -3), ('peak', 3200, -1.5), ('hs', 6000, 3)],
                  comp=(2, 2.5, 0.01, 0.12), hall=0.2, delay=0.2, duck=3, human=0.005),
    'guitar': dict(lu=-11, bus='music', eq=[('hp', 150)],
                   cab=1.8, comp=(4, 3.5, 0.01, 0.1), room=0.12, hall=0.14, duck=2, human=0.006),
    'horns': dict(lu=-7.5, bus='music', eq=[('hp24', 180), ('peak', 400, -3.5, 1.0), ('peak', 1300, -1.5), ('hs', 7000, 3)],
                  comp=(4, 3, 0.012, 0.12), sat=1.3, room=0.14, hall=0.22, duck=1.5, human=0.008, spread=0.3),
    'strings': dict(lu=-10, bus='music', eq=[('hp24', 200), ('peak', 400, -3), ('peak', 3000, -2, 0.9), ('hs', 7000, 3)],
                    comp=(2, 2.5, 0.03, 0.2), hall=0.35, duck=2.5, human=0.008),
    'lead': dict(lu=-6, bus='lead', eq=[('hp24', 150), ('peak', 350, -3), ('peak', 1100, -1, 0.7), ('hs', 8000, 2.5)],
                 comp=(2.5, 2.5, 0.015, 0.15), sat=1.2, hall=0.24, delay=0.16, duck=0.8, human=0.006, spread=0.3),
    'counter': dict(lu=-11.5, bus='counter', eq=[('hp24', 200), ('peak', 400, -3), ('peak', 3200, -1.5), ('hs', 7000, 2.5)],
                    comp=(3, 3, 0.012, 0.12), hall=0.28, delay=0.12, duck=1.5, human=0.008, spread=0.25),
    'fx': dict(lu=-14, crest=15, bus='music', eq=[('hp', 45)], hall=0.25, human=0.0),
    'gong': dict(lu=-13, bus='music', eq=[('hp', 50), ('peak', 350, -3), ('peak', 3000, -3)], hall=0.2, duck=3, human=0.0),
}
ACOUSTIC_EQ = [('hp24', 140), ('peak', 300, -3), ('hs', 6000, 3)]
REF = -14.0  # internal mix reference, LUFS
PRE = 2.5    # preroll seconds (anticipations, reverse cymbals)
OCTAVES = [250, 500, 1000, 2000, 4000]


def perform(song, part):
    """Notes -> timed events with micro-timing, velocity variation and legato joins."""
    r = rng('perf', song.id, part.name)
    h = ROLES[part.role].get('human', 0.005) if part.human is None else part.human
    notes = sorted(part.notes, key=lambda n: (n[0], str(n[2])))
    evs, shared, drift = [], {}, 0.0
    for beat, dur, m, vel, ex in notes:
        ex = dict(ex)
        group = (round(beat, 3), m if part.is_kit else 0)
        if group not in shared:
            drift = 0.9 * drift + r.normal(0, h * 0.4)
            fixed = not h or (part.is_kit and m in ('revcym', 'riser', 'impact'))
            shared[group] = 0.0 if fixed else float(np.clip(drift + r.normal(0, h), -2.5 * h, 2.5 * h))
        off = shared[group] + part.push + (r.normal(0, h * 0.3) if h else 0)
        if h:
            pos = beat % 1.0
            accent = 0.04 if pos < 1e-3 and abs(beat % 2) < 1e-3 else (-0.05 if abs(pos * 2 - round(pos * 2)) > 0.1 else 0)
            vel = vel + (0 if ex.get('acc') else accent) + r.normal(0, 0.04)
        t = song.seconds(beat) + off
        d = max(0.03, song.seconds(beat + dur) - song.seconds(beat))
        if not song.loop:
            t = max(t, 0.0)
        evs.append({'at': int(t * SR), 'dur': d, 'beats': ex.pop('_b', dur), 'midi': m,
                    'vel': float(np.clip(vel, 0.05, 1.0)), 'ex': ex})
    evs.sort(key=lambda e: e['at'])
    ins = part.instrument
    if not part.is_kit and (ins.mono or ins.legato):
        reach = max(0.06, 0.15 * song.spb)
        for a, b in zip(evs, evs[1:]):
            gap = (b['at'] - a['at']) / SR
            if gap < 0.02:
                continue
            if gap - a['dur'] < reach and not a['ex'].get('stac') and not b['ex'].get('stac'):
                if a['midi'] != b['midi']:
                    b['ex']['_prev'] = a['midi']
                    a['ex']['_next'] = True
                if ins.mono:
                    a['dur'] = gap + (0.03 if a['midi'] != b['midi'] else -0.015)
            elif ins.mono and a['dur'] > gap:
                a['dur'] = max(0.02, gap - 0.005)
    return evs


def _ramps(song, spans, n, offset, fill, scale=lambda v: v):
    c = np.full(n, scale(fill), np.float64)
    for a, b, v0, v1 in spans:
        i0, i1 = int((a * song.spb + offset) * SR), int((b * song.spb + offset) * SR)
        seg = np.linspace(scale(v0), scale(v1), max(1, i1 - i0))
        j0, j1 = max(i0, 0), min(i1, n)
        if j1 > j0:
            c[j0:j1] = seg[j0 - i0:j1 - i0]
    return uniform_filter1d(c[::240], 7, mode='nearest').repeat(240)[:n]


def level_of(x):
    """Loudness of the busier parts of a stem."""
    if len(x) < 0.8 * SR:
        return aud.lufs_max(x)
    b = aud._blocks(x, 0.4, 0.2)
    b = b[b > b.max() * 0.01]
    return float(aud._db(np.sort(b)[len(b) // 2:].mean())) if len(b) else -120.0


_JOB = {}


def _stem(name):
    song, n, total = _JOB['song'], _JOB['n'], _JOB['total']
    part = song.parts[name]
    base = {'cab': 0, 'eq': ACOUSTIC_EQ} if part.role == 'guitar' and part.instrument.acoustic else {}
    cfg = {**ROLES[part.role], **base, **part.mix}
    evs = perform(song, part)
    pre = int(PRE * SR) if song.loop else 0
    for e in evs:
        e['at'] += pre
    x = part.instrument.render(evs, total + pre, rng('inst', song.id, name))
    if song.loop:
        y = aud.wrap_tail(x[pre:], n)
        y[-pre:] += x[:pre]
        x = y
    if part.sweep:
        fc = np.exp(_ramps(song, part.sweep, len(x), 0, 20000, np.log))
        x = dsp.filt(x, fc, 0.2)
    if np.abs(x).max() <= 0:
        return name, None, set()
    pad = min(n, 2 * SR) if song.loop else 0
    x = np.concatenate([x[len(x) - pad:], x]) if pad else x
    # Bring the raw stem to a working level so every processor sees the same thing.
    x = dsp.f32(x * db(-20 - max(level_of(x[pad:]), -60)))
    bands = [*cfg.get('eq', ()), *cfg.get('eqx', ())]
    if bands:
        x = dsp.eq(x, *bands)
    if cfg.get('cab'):
        x = dsp.cab(x, cfg['cab'])
    if cfg.get('amp'):
        x = dsp.amp(x, cfg['amp'])
    if cfg.get('comp'):
        x = dsp.comp(x, *cfg['comp'])
    if cfg.get('sat'):
        x = dsp.sat(x, cfg['sat'], 0.6)
    if cfg.get('crest', 13):
        x = dsp.tame(x, cfg.get('crest', 13))
    if cfg.get('spread'):
        x = dsp.spread(x, cfg['spread'])
    if cfg.get('chorus'):
        x = dsp.chorus(x, mix=cfg['chorus'])
    if cfg.get('fx'):
        x = cfg['fx'](x)
    if 'width' in cfg:
        x = dsp.width(x, cfg['width'])
    if cfg.get('pan'):
        x = dsp.pan(x, cfg['pan'])
    x = x[pad:]
    target = REF + cfg['lu'] + cfg.get('gain', 0.0) + (3 if cfg['bus'] == 'lead' and not song.loop else 0)
    x = dsp.f32(x * db(target - level_of(x)))
    if part.auto:
        x = x * db(_ramps(song, part.auto, len(x), 0, 0)).astype(np.float32)[:, None]
    return name, dsp.f32(x), part.instrument.sets()


def circular(fn, x, loop, pad=SR):
    if not loop or not pad:
        return fn(x)[:len(x)]
    pad = min(pad, len(x))
    return fn(np.concatenate([x[-pad:], x, x[:pad]]))[pad:pad + len(x)]


def _send(x, fn, loop):
    y = fn(x)
    return aud.wrap_tail(y, len(x)) if loop else y[:len(x)]


def _octaves(x, hop=2400):
    """Power per octave band (250 Hz-4 kHz plus 4-8 kHz) in 50 ms frames."""
    f, _, z = signal.stft(x.mean(1), SR, nperseg=hop, noverlap=0, boundary=None, padded=False)
    p = np.abs(z) ** 2
    return np.stack([p[(f >= lo) & (f < lo * 2)].sum(0) for lo in OCTAVES], 1)


def _windows(song, L):
    """Two-bar to four-bar analysis windows that respect section edges: [(label, i0, i1)]."""
    out = []
    for c in song.sections:
        k = max(1, int(round(c.bars / 4)))
        for j in range(k):
            a = c.start + c.length * j / k
            b = c.start + c.length * (j + 1) / k
            out.append((c.label, int(a * song.spb * SR), min(L, int(b * song.spb * SR))))
    return out


def _smooth(values, wins, L):
    """Per-window values -> per-sample curve with short transitions."""
    xs, ys = [], []
    for (_, a, b), v in zip(wins, values):
        e = min(SR // 10, (b - a) // 4)
        xs += [a + e, b - e]
        ys += [v, v]
    idx = np.arange(0, L + 480, 480)
    return np.interp(idx, xs, ys).repeat(480)[:L].astype(np.float32)[:, None]


def balance(song, buses, L, margin, depth=5.0, limit=6.0):
    """Keep the lead about `margin` dB above the pitched backing in the octaves the lead occupies.
    Where the backing crowds it, the band between 300 Hz and 5 kHz dips while the lead sounds
    (up to `depth` dB), and the rest comes from lowering the backing for that passage."""
    names = [k for k in ('music', 'counter') if k in buses]
    if not names:
        return []
    lead = buses['lead']
    band = {k: circular(lambda z: dsp.split_band(z, 300, 5000), buses[k], song.loop, SR // 4) for k in names}
    hop = 2400
    lo, bo = _octaves(lead), _octaves(sum(buses[k] for k in names))
    power = lo.sum(1)
    floor = np.percentile(power[power > power.max() * 1e-3], 50) * 0.1 if power.max() > 0 else 1
    wins = _windows(song, L)

    def measure(other):
        res = []
        for _, a, b in wins:
            l, o = lo[a // hop:b // hop], other[a // hop:b // hop]
            on = l.sum(1) > floor
            if on.sum() < 6 or o.sum() <= 1e-12:
                res.append(None)
                continue
            l, o = l[on].sum(0), o[on].sum(0)
            w = l / l.max()
            sel = w > 0.1
            ratio = np.clip(10 * np.log10(l[sel] / (o[sel] + 1e-12)), -20, 20)
            res.append(float(np.average(ratio, weights=w[sel])))
        return res

    before = measure(bo)
    need = [0.0 if m is None else 0.85 * float(np.clip(margin - m, 0, depth + limit)) for m in before]
    dip = _smooth([min(d * 1.3, depth) for d in need], wins, L)
    stat = _smooth([-max(0.0, d - depth * 0.7) * 1.2 for d in need], wins, L)
    on = (power > floor).astype(np.float64)
    key = np.clip(uniform_filter1d(on, 5, mode='wrap' if song.loop else 'nearest'), 0, 1).astype(np.float32)
    key = np.pad(key.repeat(hop), (0, L), mode='edge')[:L, None]
    for k, share in (('music', 1.0), ('counter', 0.6)):
        if k in buses:
            g = db(-dip * key * share).astype(np.float32)
            w = db(stat * share).astype(np.float32)
            buses[k] = dsp.f32((buses[k] + band[k] * (g - 1)) * w)
    after = measure(_octaves(sum(buses[k] for k in names)))
    rep = {}
    for (label, _, _), b0, a0 in zip(wins, before, after):
        if b0 is not None:
            rep.setdefault(label, []).append((b0, a0))
    return [dict(section=s, before=round(float(np.mean([v[0] for v in vs])), 1),
                 after=round(float(np.mean([v[1] for v in vs])), 1)) for s, vs in rep.items()]


def render(song, workers=6, log=print, keep_stems=None, report_extra=None, excerpts=None):
    """Render and mix a Song. Returns (stereo float32 at final loudness, stem report, used sample sets)."""
    song.finalize()
    n = int(round(song.length * song.spb * SR))
    total = n + int(song.tail * SR)
    names = [k for k, p in song.parts.items() if p.notes]
    for k in names:  # fetch before forking
        inst = song.parts[k].instrument
        need = set(inst.sets())
        if isinstance(inst, instruments.Kit):
            for v in {nt[2] for nt in song.parts[k].notes}:
                s = 'crash' if v == 'revcym' else 'snare' if v == 'snare2' else None
                need |= {q for q in (s, instruments.Kit.MAP.get(v, (None,))[0]) if q}
        for s in need:
            samples.prepare(s)
    _JOB.update(song=song, n=n, total=total)
    if workers > 1 and len(names) > 2:
        with get_context('fork').Pool(min(workers, len(names))) as pool:
            res = pool.map(_stem, names)
    else:
        res = [_stem(k) for k in names]
    _JOB.clear()
    L = n if song.loop else total
    m = {'glue': 2.0, 'carve': 1.5, 'air': 2.0, 'low': 0.5, 'lufs': -16.0, 'margin': 5.0, 'pocket': 5.0, **song.master}
    rv = {'t60': 1.9, 'predelay': 0.025, 'damp': 0.55, **song.reverb}

    kicks = sorted(e['at'] for k in names if song.parts[k].is_kit
                   for e in perform(song, song.parts[k]) if e['midi'] == 'kick' and e['vel'] > 0.4)
    hits = kicks + ([h - n for h in kicks[-4:]] if song.loop else [])
    buses, stems, report, used, cache = {}, [], [], set(), {}
    for name, x, sets in res:
        used |= sets
        if x is None:
            continue
        p = song.parts[name]
        cfg = {**ROLES[p.role], **p.mix, 'role': p.role}
        d = cfg.get('duck', 0)
        if d and kicks:
            if d not in cache:
                cache[d] = dsp.duck_env(L, hits, d, min(0.6 * song.spb, 0.3))[:, None]
            x = x * cache[d]
        buses.setdefault(cfg['bus'], np.zeros((L, 2), np.float32))
        buses[cfg['bus']] += x
        stems.append((name, x, cfg))
        inst = p.inst if isinstance(p.inst, str) else (p.inst[0] if isinstance(p.inst, tuple) else
                                                         f"{type(p.inst).__name__}({', '.join(sorted(sets)) or 'synth'})")
        secs = list(dict.fromkeys(s.label for s in song.sections if any(s.start <= nt[0] < s.end for nt in p.notes)))
        report.append(dict(stem=name, instrument=inst, role=p.role, bus=cfg['bus'], notes=len(p.notes),
                           level=round(cfg['lu'] + cfg.get('gain', 0), 1), pan=cfg.get('pan', 0), sections=secs,
                           samples=sorted(sets)))
        if keep_stems:
            aud.save_wav(os.path.join(keep_stems, f'{name}.wav'), x)
    if excerpts is not None:
        excerpts.update(solo_excerpts(stems))

    dry = {k: v.copy() for k, v in buses.items() if k in ('music', 'counter')}
    if 'lead' in buses and m['margin'] is not None:
        bal = balance(song, buses, L, m['margin'], m['pocket'])
        if report_extra is not None:
            report_extra['leadMargin'] = bal
        if bal:
            log('  lead margin dB: ' + ', '.join(f"{b['section']} {b['before']}->{b['after']}" for b in bal))
    sends = {}
    scale = {k: float(np.sqrt((buses[k] ** 2).mean() / ((v ** 2).mean() + 1e-12))) for k, v in dry.items()}
    for _, x, cfg in stems:
        for s in ('room', 'hall', 'delay'):
            if cfg.get(s):
                sends.setdefault(s, np.zeros((L, 2), np.float32))
                sends[s] += x * np.float32(cfg[s] * scale.get(cfg['bus'], 1.0))
    del stems

    bus = lambda fn, x: circular(fn, x, song.loop)
    if 'drums' in buses:
        b = bus(lambda z: dsp.comp(z, 3, 3, 0.02, 0.1), buses['drums'])
        crush = bus(lambda z: dsp.sat(dsp.comp(z, 10, 8, 0.003, 0.08), 2.5), b)
        buses['drums'] = b + 0.2 * crush
    mix = sum(buses.values())
    wet = np.zeros_like(mix)
    if 'room' in sends:
        ir = dsp.impulse(0.6, 0.005, 0.5, 1.0, 3, 8000)
        wet += _send(dsp.eq(sends['room'], ('hp', 250)), lambda z: dsp.convolve(z, ir), song.loop) * 0.8
    if 'delay' in sends:
        dl = _send(sends['delay'], lambda z: dsp.pingpong(z, m.get('delay', 0.75) * song.spb), song.loop)
        wet += dl * 0.8
        sends.setdefault('hall', np.zeros((L, 2), np.float32))
        sends['hall'] += dl * 0.3
    if 'hall' in sends:
        ir = dsp.impulse(rv['t60'], rv['predelay'], rv['damp'], 0.4, 7, 10000)
        h = _send(dsp.eq(sends['hall'], ('hp24', 300), ('lp', 9000)), lambda z: dsp.convolve(z, ir), song.loop) * 0.7
        wet += h * dsp.duck_env(L, hits, 2.5, 0.3)[:, None] if kicks else h
    if song.stops:  # keep written breaks dry so they read clearly
        gate = _ramps(song, [(a + 0.25, b, 0.15, 0.15) for a, b in song.stops], L, 0, 1.0)
        wet *= gate.astype(np.float32)[:, None]
    mix = mix + wet

    def master(z):
        z = dsp.eq(z, ('hp', 28), ('ls', 85, m['low']), ('peak', 380, -m['carve'], 0.7),
                   ('peak', 2900, -m['carve'], 0.9), ('hs', 10000, m['air']))
        z = dsp.width(z, m.get('width', 1.1), mono_below=130)
        return dsp.tame(dsp.comp(z, m['glue'], 2.0, 0.03, 0.2), 10.5)

    mix = bus(master, mix)
    # Arrangement dynamics last, so neither the balancer nor the bus compressor undoes them.
    span = m.get('dynamics', 6.0 if song.loop else 0.0)
    if span and len(song.sections) > 1:
        fade = [(c.start, c.end, (c.energy - 1) * span, (c.energy - 1) * span) for c in song.sections]
        mix = mix * db(_ramps(song, fade, L, 0, 0)).astype(np.float32)[:, None]
    if not song.loop:  # let the tail die away instead of ending abruptly
        k = min(len(mix) // 3, int(1.2 * SR))
        mix = mix.copy()
        mix[-k:] *= (np.linspace(1, 0, k) ** 2)[:, None]
    mix = mix * np.float32(db(m['lufs'] - (aud.lufs(mix) if song.loop else aud.lufs_max(mix))))
    out = aud.norm(mix, m['lufs'], ceiling_db=-2.0, loop=song.loop, short=not song.loop)
    log(f'  mixed {len(report)} stems, {n / SR:.1f}s')
    return dsp.f32(out), report, used


SOLO = {'lead': ('lead',), 'groove': ('drums', 'bass'), 'colour': ('pluck', 'perc')}


def solo_excerpts(stems, sec=10):
    """The busiest ten seconds of a few stem groups, for review."""
    out = {}
    home = {r: label for label, rs in SOLO.items() for r in rs}
    for label in SOLO:
        grp = [x for _, x, c in stems if c.get('solo', home.get(c['role'])) == label]
        if not grp:
            continue
        x = sum(grp)
        e = np.array([(x[i:i + SR] ** 2).mean() for i in range(0, max(1, len(x) - SR), SR)])
        i = int(np.convolve(e, np.ones(sec), 'valid').argmax()) * SR if len(e) > sec else 0
        out[label] = x[i:i + sec * SR]
    return out
