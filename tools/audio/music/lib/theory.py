"""Notes, chords, scales, voice leading and the compact score notation."""
import itertools
import re
from functools import lru_cache

LETTER = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
SCALES = {'major': [0, 2, 4, 5, 7, 9, 11], 'minor': [0, 2, 3, 5, 7, 8, 10],
          'dorian': [0, 2, 3, 5, 7, 9, 10], 'mixolydian': [0, 2, 4, 5, 7, 9, 10]}
PENTA = {'major': [0, 2, 4, 7, 9], 'minor': [0, 3, 5, 7, 10], 'dorian': [0, 3, 5, 7, 10], 'mixolydian': [0, 2, 4, 7, 9]}


def pc(name):
    return (LETTER[name[0].upper()] + name.count('#') - name[1:].count('b')) % 12


def note(n):
    """'C4' -> 60, 'F#3' -> 54, 'Bb2' -> 46. Ints pass through."""
    if not isinstance(n, str):
        return int(n)
    m = re.fullmatch(r'([A-Ga-g])([#b]?)(-?\d)', n)
    if not m:
        raise ValueError(f'bad note {n!r}')
    return 12 * (int(m[3]) + 1) + LETTER[m[1].upper()] + {'#': 1, 'b': -1, '': 0}[m[2]]


def name(n):
    return f'{NAMES[n % 12]}{n // 12 - 1}'


def at_least(pitch_class, low):
    return low + (pitch_class - low) % 12


Q = {
    '': ([0, 4, 7], [0, 2, 4, 7, 9, 11]), 'm': ([0, 3, 7], [0, 2, 3, 5, 7, 10]),
    '6': ([0, 4, 7, 9], [0, 2, 4, 7, 9]), '69': ([0, 4, 7, 9, 14], [0, 2, 4, 7, 9]),
    'm6': ([0, 3, 7, 9], [0, 2, 3, 5, 7, 9]), 'm69': ([0, 3, 7, 9, 14], [0, 2, 3, 5, 7, 9]),
    'add9': ([0, 4, 7, 14], [0, 2, 4, 7, 9, 11]), 'madd9': ([0, 3, 7, 14], [0, 2, 3, 5, 7, 10]),
    'maj7': ([0, 4, 7, 11], [0, 2, 4, 7, 9, 11]), 'maj9': ([0, 4, 7, 11, 14], [0, 2, 4, 7, 9, 11]),
    'maj7#11': ([0, 4, 7, 11, 18], [0, 2, 4, 6, 7, 9, 11]), 'maj9#11': ([0, 4, 7, 11, 14, 18], [0, 2, 4, 6, 7, 9, 11]),
    'm7': ([0, 3, 7, 10], [0, 2, 3, 5, 7, 10]), 'm9': ([0, 3, 7, 10, 14], [0, 2, 3, 5, 7, 10]),
    'm11': ([0, 3, 7, 10, 14, 17], [0, 2, 3, 5, 7, 10]), 'mmaj7': ([0, 3, 7, 11], [0, 2, 3, 5, 7, 9, 11]),
    '7': ([0, 4, 7, 10], [0, 2, 4, 7, 9, 10]), '9': ([0, 4, 7, 10, 14], [0, 2, 4, 5, 7, 9, 10]),
    '13': ([0, 4, 7, 10, 14, 21], [0, 2, 4, 7, 9, 10]), '7sus4': ([0, 5, 7, 10], [0, 2, 5, 7, 9, 10]),
    '9sus4': ([0, 5, 7, 10, 14], [0, 2, 5, 7, 9, 10]), '13sus4': ([0, 5, 7, 10, 14, 21], [0, 2, 5, 7, 9, 10]),
    'sus4': ([0, 5, 7], [0, 2, 5, 7, 9]), 'sus2': ([0, 2, 7], [0, 2, 5, 7, 9]), '5': ([0, 7, 12], [0, 2, 3, 5, 7, 10]),
    '7b9': ([0, 4, 7, 10, 13], [0, 1, 3, 4, 7, 8, 10]), '7#9': ([0, 4, 7, 10, 15], [0, 3, 4, 6, 7, 10]),
    '7b13': ([0, 4, 10, 13, 20], [0, 1, 4, 5, 7, 8, 10]), '7alt': ([0, 4, 10, 15, 20], [0, 1, 3, 4, 6, 8, 10]),
    'm7b5': ([0, 3, 6, 10], [0, 2, 3, 5, 6, 8, 10]), 'dim7': ([0, 3, 6, 9], [0, 2, 3, 5, 6, 8, 9, 11]),
    'aug': ([0, 4, 8], [0, 2, 4, 6, 8, 10]),
}


class Chord:
    def __init__(self, sym, shift=0):
        m = re.fullmatch(r'([A-G][#b]?)([^/]*)(?:/([A-G][#b]?))?', sym)
        if not m or m[2] not in Q:
            raise ValueError(f'bad chord {sym!r}; qualities: {" ".join(Q)}')
        self.root = (pc(m[1]) + shift) % 12
        self.quality = m[2]
        tones, scale = Q[m[2]]
        self.tones = tones
        self.pcs = {(self.root + t) % 12 for t in tones}
        self.scale = {(self.root + t) % 12 for t in scale} | self.pcs
        self.bass = (pc(m[3]) + shift) % 12 if m[3] else self.root
        self.sym = NAMES[self.root] + m[2] + ('/' + NAMES[self.bass] if m[3] else '')

    def degree(self, d):
        """Semitones above the root for chord degree 1, 3, 5, 7, 9, 11, 13."""
        table = {1: [0], 3: [3, 4, 5, 2], 5: [7, 6, 8], 7: [10, 11, 9], 9: [14, 13, 15], 11: [17, 18], 13: [21, 20, 9]}
        for c in table[d]:
            if c in self.tones:
                return c
        return {7: 12, 9: 14, 11: 17, 13: 21}.get(d, 7 if d == 3 else 0)

    def voicing_pcs(self, n):
        t = [x % 12 for x in self.tones]
        if len(t) > n:
            # Keep colour first: drop the root (bass has it), then the fifth.
            for drop in (0, 7):
                if len(t) > n and drop in t and self.quality != '5':
                    t.remove(drop)
            t = t[:n]
        return sorted({(self.root + x) % 12 for x in t})


@lru_cache(None)
def _candidates(pcs, lo, hi, n):
    m = len(pcs)
    pool = [p for p in range(lo, hi + 1) if p % 12 in pcs]
    out = []
    for combo in itertools.combinations(pool, n):
        if combo[-1] - combo[0] > (14 if n <= 4 else 19):
            continue
        have = {c % 12 for c in combo}
        if len(have) < min(m, n):
            continue
        gaps = [b - a for a, b in zip(combo, combo[1:])]
        if any(g > 7 for g in gaps) or (gaps and gaps[0] < 3 and combo[0] < 55):
            continue
        out.append(combo)
    return out or [tuple(sorted(at_least(p, lo + 4) for p in pcs))]


def voice(chord, prev=None, lo=55, hi=74, n=4):
    """Choose a close voicing that moves least from `prev`."""
    pcs = tuple(chord.voicing_pcs(n))
    n = min(n, max(len(pcs), 3))
    mid = (lo + hi) / 2
    best, cost = None, 1e9
    for c in _candidates(pcs, lo, hi, n):
        k = abs(sum(c) / len(c) - mid) * 0.6
        if 1 in [b - a for a, b in zip(c, c[1:])]:
            k += 1.5
        if prev:
            k += sum(min(abs(a - b) for b in prev) for a in c) + sum(min(abs(a - b) for a in c) for b in prev)
            k += abs(c[-1] - prev[-1]) * 0.5
        if k < cost:
            best, cost = c, k
    return list(best)


def fits(m, chord, mode=()):
    # `mode`: pitch classes of the song's scale, admitted over a chord rooted on the tonic.
    return m % 12 in chord.scale or m % 12 == chord.bass or m % 12 in mode


def harmonise(top, chord, steps=(-1,)):
    """Notes below `top`: steps=(-1, -2) gives the first and second chord tones under it."""
    allowed = chord.pcs if len(chord.pcs) >= 3 else chord.scale
    out = []
    for s in steps:
        p, k = top, 0
        while k < abs(s):
            q = next((p - d for d in (3, 4, 5, 2) if (p - d) % 12 in allowed), None)
            if q is None:
                q = next((p - d for d in (2, 4, 3) if (p - d) % 12 in chord.scale), p - 5)
            p, k = q, k + 1
        out.append(p)
    return out


def parse_chart(text, beats=4):
    """'| Dm9 | G13 | Em7b5 A7alt |' -> [(start_beat, length, symbol)], total beats.
    Several chords in a bar split it evenly; 'C:3 G:1' gives lengths; '%' repeats the bar."""
    out, t, last = [], 0.0, None
    for bar in [b.strip() for b in text.replace('\n', '|').split('|')]:
        if not bar:
            continue
        if bar == '%':
            bar = last
        last = bar
        toks = bar.split()
        fixed = sum(float(k.split(':')[1]) for k in toks if ':' in k)
        free = [k for k in toks if ':' not in k]
        each = (beats - fixed) / len(free) if free else 0
        used = 0.0
        for k in toks:
            sym, ln = (k.split(':')[0], float(k.split(':')[1])) if ':' in k else (k, each)
            out.append((t + used, ln, sym))
            used += ln
        if abs(used - beats) > 1e-6:
            raise ValueError(f'bar {bar!r} has {used} beats')
        t += beats
    return out, t


def parse(text, beats=4, check=True):
    """Score notation -> [(start, dur, [midi], ex, velmul)], total beats.

    Tokens `PITCH:DUR` where DUR is in beats (default: previous).
      E5:1.5  F#4:.5  C4+E4+G4:2  r:1 (rest)  ~:1 (tie onto previous note)  1/3 style fractions allowed.
    Suffixes on the token: > accent, ' staccato, - tenuto, ? soft, ^ scoop, \\ fall, * vibrato, < bend up a tone,
    % slide up into the note, & grace note from the scale step above, , grace note from below.
    `|` marks a bar line and is checked.
    """
    out, t, dur, bar0 = [], 0.0, 1.0, 0.0
    for tok in text.replace('|', ' | ').split():
        if tok == '|':
            if t > bar0:
                if check and abs((t - bar0) - beats) > 1e-3:
                    raise ValueError(f'bar ending at beat {t:g} has {t - bar0:g} beats in: {text[:80]!r}')
            bar0 = t
            continue
        m = re.fullmatch(r"([A-Ga-gr~#\d+]+)(?::([\d./]+))?([>'\-?^\\*<&,%]*)", tok)
        if not m:
            raise ValueError(f'bad token {tok!r}')
        p, d, fl = m.groups()
        if d:
            a, _, b = d.partition('/')
            dur = float(a) / float(b) if b else float(a)
        ex, vm, ln = {}, 1.0, dur * 0.92
        if '>' in fl:
            vm = 1.2
            ex['acc'] = True
        if '?' in fl:
            vm = 0.7
        if "'" in fl:
            ln, ex['stac'] = min(dur * 0.5, 0.45), True
        if '-' in fl:
            ln = dur
        if '^' in fl:
            ex['scoop'] = 1.0
        if '\\' in fl:
            ex['fall'] = 5.0
        if '*' in fl:
            ex['vib'] = 0.22
        if '<' in fl:
            ex['bend'] = 2.0
        if '%' in fl:
            ex['scoop'], ex['slide'] = 2.5, 0.07
        if '&' in fl or ',' in fl:
            ex['grace'] = 1 if '&' in fl else -1
        if p == '~' and out:
            s, _, ps, e0, v0 = out[-1]
            out[-1] = (s, t - s + ln, ps, {**e0, **ex}, v0)
        elif p != 'r':
            out.append((t, ln, [note(q) for q in p.split('+')], ex, vm))
        t += dur
    return out, t
