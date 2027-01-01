"""Score proofreading without rendering audio."""
from collections import Counter, defaultdict

import numpy as np

from . import theory

BACKING = ('keys', 'pad', 'pluck', 'guitar', 'strings', 'horns')


def where(song, beat):
    return f'bar {int(beat // song.bpb) + 1}.{beat % song.bpb + 1:g}'


def clashes(song):
    """Notes outside the chord they sound over, including the part of a tied note after a chord change."""
    out = []
    for p in song.parts.values():
        if p.is_kit or p.role in ('gong', 'fx'):
            continue
        for t, d, m, _, e in sorted(p.notes, key=lambda n: n[0]):
            if e.get('mute') or e.get('grace') or 'ant' in e or not -song.bpb <= t < song.length:
                continue
            q = m - song.shift
            for k, (s, ln, c) in enumerate(song.segments(t, d)):
                on_beat = abs(s - round(s)) < 0.06
                if not song.fits(q, c) and (ln >= 0.9 or (on_beat and ln > 0.4) or (k > 0 and ln > 0.2 and e.get('auto'))):
                    out.append(f'{p.name:10s} {where(song, s):13s} {theory.name(q)}{" (held)" if k else ""} '
                               f'over {c.sym} ({ln:.1f} beats)')
    return out


def ranges(song):
    out = []
    for p in song.parts.values():
        rg = p.instrument.range
        if not rg or p.is_kit:
            continue
        lo, hi = rg
        bad = [n for n in p.notes if not lo - 1 <= n[2] <= hi + 1 and not n[4].get('grace')]
        if bad:
            ms = [n[2] for n in bad]
            out.append(f'{p.name:10s} {len(bad)} of {len(p.notes)} notes outside {theory.name(lo)}-{theory.name(hi)} '
                       f'({theory.name(min(ms))}..{theory.name(max(ms))}), first at {where(song, bad[0][0])}')
    return out


def crowding(song):
    """Per section: backing parts playing at once and the share of lead notes with backing in the octave above them."""
    out = []
    idx = defaultdict(list)
    for p in song.parts.values():
        if p.role in BACKING and not p.is_kit:
            for t, d, m, _, _ in p.notes:
                for k in range(int(np.floor(t)), int(t + d) + 1):
                    idx[k].append((t, t + d, m, p.name))
    leads = [n for p in song.parts.values() if p.role == 'lead' for n in p.notes]
    for s in song.sections:
        busy = []
        for bar in range(s.bars):
            a, b = s.at(bar), s.at(bar + 1)
            busy.append(len({w for k in range(int(a), int(b)) for t0, t1, _, w in idx.get(k, ()) if t0 < b and t1 > a + 0.1}))
        inside = [n for n in leads if s.start <= n[0] < s.end]
        above, who = 0, Counter()
        for t, d, m, _, _ in inside:
            over = {w for k in (int(t), int(t + min(d, 0.5))) for t0, t1, q, w in idx.get(k, ())
                    if m < q <= m + 12 and t0 < t + d and t1 > t + 0.02}
            above += bool(over)
            who.update(over)
        out.append(dict(section=s.label, backing=max(busy, default=0), lead=len(inside), above=above,
                        share=above / len(inside) if inside else 0.0, by=who.most_common(2)))
    return out


def report(song):
    song.finalize()
    out = [f'clash: {c}' for c in clashes(song)] + [f'range: {r}' for r in ranges(song)]
    seen = Counter((p.name, who, int(p.notes[i][0] // song.bpb) + 1) for p, i, who in song.rubs())
    out += [f'rub:   {n} anticipation in bar {b} against {w}' for (n, w, b) in list(seen)[:12]]
    for c in crowding(song):
        flag = '  <-- crowded' if c['backing'] > 5 or (c['share'] > 0.5 and c['lead'] > 6) else ''
        by = ', '.join(w for w, _ in c['by'])
        out.append(f"mix:   {c['section']:8s} up to {c['backing']} backing parts, backing just above "
                   f"{c['above']}/{c['lead']} lead notes{' (' + by + ')' if by else ''}{flag}")
    return out
