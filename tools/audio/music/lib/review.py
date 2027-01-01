"""Review material: MIDI export, piano-roll/arrangement sheet, chord chart and stem list."""
import importlib.util
import os
import struct
import sys

import numpy as np
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
from matplotlib.patches import Rectangle

from . import theory
from .core import MUSIC, SR, aud
from .instruments import DRUMS

TINT = {'drums': '#9fb3b5', 'perc': '#c9a36a', 'bass': '#ff6a4d', 'keys': '#0fa3a0', 'pad': '#3f6f8f',
        'pluck': '#7fd1a0', 'guitar': '#d9d36a', 'horns': '#e08a3c', 'strings': '#a48bd6', 'lead': '#ffb21e',
        'counter': '#ff8fc0', 'fx': '#667a80', 'gong': '#8a6a4a'}


def _vlq(n):
    b = [n & 0x7F]
    while n > 127:
        n >>= 7
        b.insert(0, (n & 0x7F) | 0x80)
    return bytes(b)


def _meta(kind, data):
    return bytes([0xFF, kind]) + _vlq(len(data)) + data


def _track(evs):
    out, last = b'', 0
    for t, _, e in sorted(evs, key=lambda q: (q[0], q[1])):
        out += _vlq(t - last) + e
        last = t
    out += b'\x00\xff\x2f\x00'
    return b'MTrk' + struct.pack('>I', len(out)) + out


def write_midi(song, path):
    ppq = 480
    tick = lambda b: max(0, int(round(b * ppq)))
    tempo = int(60e6 / song.bpm).to_bytes(3, 'big')
    head = [(0, 0, _meta(3, song.title.encode())), (0, 0, _meta(0x51, tempo)), (0, 0, _meta(0x58, bytes([song.bpb, 2, 24, 8])))]
    head += [(tick(s.start), 0, _meta(6, s.label.encode())) for s in song.sections]
    tracks, ch = [_track(head)], 0
    for p in song.parts.values():
        if not p.notes:
            continue
        if p.is_kit:
            c = 9
        else:
            c = ch % 16
            ch += 1
            if c == 9:
                c = ch % 16
                ch += 1
        evs = [(0, 0, _meta(3, p.name.encode()))]
        if not p.is_kit:
            evs.append((0, 0, bytes([0xC0 | c, max(0, p.instrument.gm)])))
        for b, d, m, v, _ in p.notes:
            k = DRUMS[m] if p.is_kit else m
            evs += [(tick(b), 2, bytes([0x90 | c, k, max(1, int(v * 127))])), (tick(b + d), 1, bytes([0x80 | c, k, 0]))]
        tracks.append(_track(evs))
    with open(path, 'wb') as f:
        f.write(b'MThd' + struct.pack('>IHHH', 6, 1, len(tracks), ppq) + b''.join(tracks))


def spectrogram():
    """The team's log-axis spectrogram renderer when the checkout has it."""
    path = os.path.join(MUSIC, '..', 'common', 'spectro.py')
    if not os.path.exists(path):
        return aud.spectro
    sys.modules.setdefault('aud', aud)
    spec = importlib.util.spec_from_file_location('spectro', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.render


def _fmt(sec):
    return f'{int(sec // 60)}:{sec % 60:04.1f}'


def _bars(song, sec):
    out = []
    for i in range(sec.bars):
        cs = [c for s, _, c in sec.chart if sec.at(i) - 1e-6 <= s < sec.at(i + 1) - 1e-6]
        out.append(' '.join(theory.Chord(c.sym, song.shift).sym if song.shift else c.sym for c in cs))
    return out


def key_name(song):
    return f'{theory.NAMES[song.key % 12]} {song.scale}'


def write_chart(songs, reports, path, extra=None):
    """songs: {variant: Song}; reports: {variant: stem list}."""
    s = songs['main']
    L = [f'# {s.title} (`{s.id}`)', '', f'{key_name(s)}, {s.bpb}/4, {s.bpm:g} bpm, {int(s.length / s.bpb)} bars, '
         f'{s.length * s.spb:.1f} s.']
    if 'final' in songs:
        f = songs['final']
        cnt = lambda q: sum(len(p.notes) for p in q.parts.values())
        L.append(f'Final lap: {f.bpm:g} bpm ({(f.bpm / s.bpm - 1) * 100:+.1f}%), {key_name(f)}, {f.length * f.spb:.1f} s, '
                 f'{cnt(f)} notes against {cnt(s)} in the main version. Re-sequenced and re-rendered at the faster tempo.')
        if [c.label for c in f.sections] != [c.label for c in s.sections]:
            L += ['', 'Final-lap order: ' + ' → '.join(f'{c.label} ({c.bars} bars, {_fmt(c.start * f.spb)})'
                                                       for c in f.sections) + '.']
    L += ['', '## Sections', '', '| Section | Bars | Start | Energy | Description |', '|---|---|---|---|---|']
    for c in s.sections:
        b0 = int(c.start / s.bpb) + 1
        L.append(f'| {c.label} | {b0}-{b0 + c.bars - 1} | {_fmt(c.start * s.spb)} | {c.energy:.2f} | {c.desc} |')
    L += ['', '## Chord chart', '', '```']
    for c in s.sections:
        L.append(f'[{c.label}]')
        bars = _bars(s, c)
        for i in range(0, len(bars), 4):
            L.append('| ' + ' | '.join(f'{b:13s}' for b in bars[i:i + 4]) + ' |')
    L += ['```']
    for v, (bal, notes) in (extra or {}).items():
        L += ['', f'## Checks ({v})', '']
        if bal:
            L += ['Lead above the pitched backing in its own octaves (dB), before and after balancing:', '',
                  ' · '.join(f"{b['section']} {b['before']} → {b['after']}" for b in bal), '']
        L += ['```'] + notes + ['```']
    for v, rep in reports.items():
        L += ['', f'## Stems ({v})', '', 'Level is LU relative to the mix reference.', '',
              '| Stem | Instrument | Role | Bus | Level | Pan | Notes | Active in |', '|---|---|---|---|---|---|---|---|']
        L += [f"| {r['stem']} | {r['instrument']} | {r['role']} | {r['bus']} | {r['level']} | {r['pan']} | {r['notes']} | "
              f"{' '.join(r['sections'])} |" for r in rep]
    with open(path, 'w') as f:
        f.write('\n'.join(L) + '\n')


def plot(song, path, other=None):
    parts = [p for p in song.parts.values() if p.notes or (other and other.parts.get(p.name) and other.parts[p.name].notes)]
    fig = Figure()
    FigureCanvasAgg(fig)
    fig.set(size_inches=(20, 12), facecolor='#0c1b21')
    top, mid, bot = fig.subplots(3, 1, sharex=True,
                                 gridspec_kw=dict(height_ratios=[len(parts) * 0.3 + 0.5, 6, 2.4], hspace=0.06))
    for ax in (top, mid, bot):
        ax.set_facecolor('#0c1b21')
        ax.tick_params(colors='#9fb3b5', labelsize=9)
        for sp in ax.spines.values():
            sp.set_color('#12343d')
        for c in song.sections:
            ax.axvline(c.start, color='#f3ede1', lw=0.8, alpha=0.35)
    for i, p in enumerate(parts):
        y = len(parts) - i
        rows = [(p, y - 0.4, 0.8, 1.0)] if not other else [(p, y, 0.42, 1.0), (other.parts.get(p.name), y - 0.45, 0.42, 0.55)]
        for q, y0, h, al in rows:
            if not q:
                continue
            used = {}
            for n in q.notes:
                if 0 <= n[0] < song.length:
                    k = int(n[0] // song.bpb)
                    used[k] = used.get(k, 0) + 1
            mx = max(used.values(), default=1)
            for k, cnt in used.items():
                top.add_patch(Rectangle((k * song.bpb, y0), song.bpb * 0.97, h, color=TINT[p.role], alpha=al * (0.35 + 0.65 * cnt / mx)))
    top.set_yticks([len(parts) - i for i in range(len(parts))])
    top.set_yticklabels([p.name for p in parts])
    top.set_ylim(0.4, len(parts) + 1.6)
    for c in song.sections:
        top.text(c.start + 0.5, len(parts) + 0.8, c.label, color='#f3ede1', fontsize=13, weight='bold')
    order = sorted((p for p in parts if not p.is_kit), key=lambda p: p.role in ('lead', 'counter'))
    lo, hi = 127, 0
    for p in order:
        fg = p.role in ('lead', 'counter')
        for b, d, m, v, _ in p.notes:
            lo, hi = min(lo, m), max(hi, m)
            mid.add_patch(Rectangle((b, m - 0.45), max(d, 0.2), 0.9, color=TINT[p.role], lw=0,
                                    alpha=(0.55 + 0.45 * v) if fg else 0.25 + 0.35 * v))
    mid.set_ylim(lo - 2, hi + 2)
    ticks = list(range((lo // 12 + 1) * 12, hi + 1, 12))
    mid.set_yticks(ticks)
    mid.set_yticklabels([theory.name(t) for t in ticks])
    lanes = ['crash', 'ride', 'ohat', 'hat', 'tak', 'shaker', 'clap', 'snare', 'tom_mid', 'dum', 'kick']
    alias = {'taiko': 'dum', 'gran': 'dum', 'tumba': 'dum', 'cajon': 'kick', 'cajon_slap': 'snare', 'conga': 'tak',
             'slap': 'tak', 'bongo_hi': 'tak', 'bongo_lo': 'dum', 'log_hi': 'tak', 'log_lo': 'dum', 'cabasa': 'shaker',
             'snare2': 'snare', 'snap': 'snare', 'crash2': 'crash', 'tom_hi': 'tom_mid', 'tom_lo': 'tom_mid', 'pak': 'tak'}
    for p in parts:
        if p.is_kit and p.role != 'fx':
            pts = [(b, lanes[::-1].index(alias.get(m, m)), 2 + 6 * v) for b, _, m, v, _ in p.notes if alias.get(m, m) in lanes]
            if pts:
                xs, ys, ss = zip(*pts)
                bot.scatter(xs, ys, s=ss, color=TINT[p.role], marker='s', lw=0)
    bot.set_yticks(range(len(lanes)))
    bot.set_yticklabels(lanes[::-1], fontsize=8)
    xt = list(range(0, int(song.length) + 1, song.bpb * 4))
    bot.set_xticks(xt)
    bot.set_xticklabels([str(t // song.bpb + 1) for t in xt])
    bot.set_xlabel('bar', color='#9fb3b5')
    bot.set_xlim(0, song.length)
    fig.suptitle(f'{song.title}   {key_name(song)}, {song.bpm:g} bpm' + (
        f'   (dimmer lane: final lap, {other.bpm:g} bpm)' if other else ''), color='#f3ede1', fontsize=15, y=0.915)
    fig.savefig(path, dpi=90, bbox_inches='tight', facecolor=fig.get_facecolor())


def _excerpt(x, start, length, fade=1.0):
    a, n = int(start * SR), int(length * SR)
    y = np.take(x, np.arange(a, a + n) % len(x), axis=0).copy()
    k = min(int(fade * SR), n)
    y[-k:] *= np.linspace(1, 0, k)[:, None]
    return y


def clips(outdir, id, main, final=None, peak=None, solos=None):
    """Write the fixed review clips. `peak` (seconds) marks the main section when it starts after the opening clip."""
    os.makedirs(outdir, exist_ok=True)
    out = {id: _excerpt(main, 0, min(45, len(main) / SR), 1.5)}
    if peak is not None:
        out[f'{id}-chorus'] = _excerpt(main, peak, 25, 1.5)
    if final is not None:
        out[f'{id}-final'] = _excerpt(final, 0, min(45, len(final) / SR), 1.5)
    out[f'{id}-seam'] = np.concatenate([main[-4 * SR:], main[:4 * SR]])
    for k, x in (solos or {}).items():
        out[f'{id}-solo-{k}'] = _excerpt(aud.norm(x, -16, -2), 0, len(x) / SR, 0.5)
    made, old = [], aud.ASSETS
    aud.ASSETS = outdir
    try:
        for name, x in out.items():
            aud.export(name + '.mp3', x)
            made.append(name + '.mp3')
    finally:
        aud.ASSETS = old
    return made
