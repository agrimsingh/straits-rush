"""Song model and the composer-facing API. See README.md for a walkthrough."""
import numpy as np

from . import instruments, motif, theory

VEL = {'X': 1.0, 'x': 0.78, 'o': 0.55, 'g': 0.3, 'm': 0.6}
EPS = 1e-6
CORE_KIT = ('kick', 'snare', 'snare2', 'hat', 'ohat', 'tom_hi', 'tom_mid', 'tom_lo', 'snap')
LIVE_DRUMS = ('snare', 'hat', 'tak', 'pak', 'shaker', 'bongo_hi', 'dum')


def steps(pat):
    """Grid string -> [(index, char)], length, cleaned string. Spaces and | are ignored."""
    s = pat.replace(' ', '').replace('|', '')
    return [(i, c) for i, c in enumerate(s) if c not in '.-'], len(s), s


def vary_grid(grid, strong=False):
    """Deterministic variation of the last quarter of a grid. Gentle: shift or drop its last hit.
    Strong: add a two-step pickup into the next phrase."""
    hits, L, s = steps(grid)
    if not hits or L < 8:
        return s
    q = L // 4
    g = list(s)
    tail = [i for i, _ in hits if i >= L - q]
    level = hits[0][1] in VEL
    main, last = hits[len(hits) // 2][1], hits[-1][1]
    soft = ('g' if 'g' in s else 'o') if level else last

    def clear(i):
        g[i] = '.'
        j = i + 1
        while j < L and g[j] == '-':
            g[j] = '.'
            j += 1

    if strong:
        for i in (L - 2, L - 1):
            clear(i)
        g[L - 2] = 'x' if level else main
        g[L - 1] = soft
    elif tail:
        i = tail[-1]
        c = g[i]
        clear(i)
        if i > L - q and g[i - 1] == '.':
            g[i - 1] = c
    else:
        g[L - 2] = soft
    return ''.join(g)


class Part:
    def __init__(self, name, inst, role='keys', **mix):
        self.name, self.inst, self.role = name, inst, role
        self.instrument = instruments.get(inst)
        self.is_kit = isinstance(self.instrument, instruments.Kit)
        self.human = mix.pop('human', None)
        self.push = mix.pop('push', 0.0)
        self.gate = mix.pop('gate', None)
        self.mix = mix
        self.notes = []  # (beat, dur, midi|drum, vel, ex)
        self.auto = []   # (beat0, beat1, dB0, dB1) gain ramps; 0 dB elsewhere
        self.sweep = []  # (beat0, beat1, Hz0, Hz1) low-pass sweeps; open elsewhere
        self.root = None


class Section:
    def __init__(self, song, label, start, length, chart, desc='', energy=0.7):
        self.song, self.label, self.start, self.length, self.chart = song, label, start, length, chart
        self.desc, self.energy = desc, energy
        self.bars = int(round(length / song.bpb))

    @property
    def end(self):
        return self.start + self.length

    def at(self, bar=0, beat=0.0):
        return self.start + bar * self.song.bpb + beat

    def chord(self, beat):
        """Chord at an absolute beat (wraps around the loop)."""
        return self.song.chord(beat)

    def part(self, part):
        return self.song.parts[part] if isinstance(part, str) else part

    def _span(self, bars):
        a, b = bars if bars else (0, self.bars)
        return self.at(a), self.at(b)

    # ---- writing -------------------------------------------------------
    def note(self, part, beat, dur, pitch, vel=0.75, **ex):
        """One note at `beat` from the section start."""
        self.song.add(part, self.start + beat, dur, pitch, vel, {'_b': dur, **ex})

    def play(self, part, text, bar=0, beat=0.0, vel=None, tr=0, harm=None, below=0, check=True, times=1,
             shape=True, **ex):
        """Write notation starting at `bar` of this section. harm=(-1,-2) adds chord tones below
        each note; below=-1 writes only that lower harmony (for a second voice). Harmony notes held
        across a chord change are re-voiced there. `shape` gives each phrase a dynamic arc."""
        p = self.part(part)
        vel = (0.52 + 0.28 * self.energy) if vel is None else vel
        evs, total = theory.parse(text, self.song.bpb, check)
        arcs = phrase_arcs(evs) if shape else [0.0] * len(evs)
        for k in range(times):
            for (s, d, ps, e, vm), arc in zip(evs, arcs):
                t = self.at(bar, beat) + s + k * total
                ex2 = {**ex, **e, '_b': d}
                v = vel * vm + arc
                grace = ex2.pop('grace', 0)
                for q in ps:
                    top = q + tr
                    if not below:
                        if grace:
                            self.song.add(p, t - 0.12, 0.12, self._grace(top, t, grace), v * 0.85,
                                          {'grace': 1, '_b': 0.3})
                        self.song.add(p, t, d, top, v, ex2)
                    for st in ([below] if below else []) + list(harm or ()):
                        for t0, d0, h in self._harmony(top, t, d, st):
                            self.song.add(p, t0, d0, h, v if below else v * 0.9, {**ex2, 'auto': 1})

    def _grace(self, top, t, direction):
        c = self.chord(t + 0.01)
        return next((top + direction * i for i in (2, 1, 3) if (top + direction * i) % 12 in c.pcs | c.scale),
                    top + 2 * direction)

    def _harmony(self, top, t, d, st):
        segs = self.song.segments(t, d)
        out = []
        for t0, d0, c in segs:
            h = theory.harmonise(top, c, (st,))[0]
            if out and out[-1][2] % 12 in c.pcs:
                out[-1][1] += d0
            else:
                out.append([t0, d0, h])
        return out

    def voicing(self, part, lo=55, hi=74, n=4):
        return self.song.voicings(self.part(part).name, lo, hi, n)

    def chords(self, part, lo=55, hi=74, n=4, vel=0.65, bars=None, push=0.0, strum=0.0, **ex):
        """Held, voice-led chords, one per chart entry."""
        a, b = self._span(bars)
        for (s, ln, _), v in self.voicing(part, lo, hi, n):
            if a - EPS <= s < b - EPS:
                for i, q in enumerate(v):
                    self.song.add(part, s + push + i * strum, ln - i * strum, q, vel, {**ex, 'auto': 1, '_b': ln, 'held': 1})

    def _grid(self, pat, bars, res, vary=None, auto_vary=True):
        a, b = self._span(bars)
        pats = list(pat) if isinstance(pat, (list, tuple)) else [pat]
        L = steps(pats[0])[1]
        for g in pats + ([vary] if vary else []):
            if steps(g)[1] != L:
                raise ValueError(f'grids in one call must share a length ({L}): {g!r}')
        span, bpb = L * res, self.song.bpb
        live = auto_vary and self.song.vary and len(pats) <= 2 and b - a >= 6 * bpb - EPS and span <= 2 * bpb
        for bi, t0 in enumerate(np.arange(a, b - EPS, span)):
            t1 = t0 + span
            cur = pats[bi % len(pats)]
            pos = (t1 - self.start) / bpb
            if vary and t1 >= b - EPS:
                cur = vary
            elif live and abs(pos - round(pos)) < EPS and round(pos) % 4 == 0:
                cur = vary_grid(cur, strong=round(pos) % 8 == 0)
            hits, _, s = steps(cur)
            for i, c in hits:
                t = float(t0 + i * res)
                if t >= b - EPS:
                    break
                k = 1
                while i + k < L and s[i + k] == '-':
                    k += 1
                yield t, k * res, c, bi

    def comp(self, part, pat, lo=55, hi=74, n=4, vel=0.7, bars=None, res=0.25, gate=0.8, anticipate=None,
             strum=None, vary=None, **ex):
        """Chord rhythm on a grid. X x o g = velocity, m = muted guitar scratch, '-' holds, '.' rests.
        A list cycles per repetition. Hits in the last eighth before a change anticipate the next chord:
        always (True), never (False), or by default unless another part holds a clashing chord there."""
        p = self.part(part)
        vs = self.voicing(p, lo, hi, n)
        step = p.instrument.strum / self.song.spb if strum is None else strum
        for t, ln, c, _ in self._grid(pat, bars, res, vary):
            now = self.song.lookup(vs, t, False)
            v = now if anticipate is False else self.song.lookup(vs, t, True)
            e = {**ex, 'auto': 1, '_b': ln}
            d = max(0.05, ln * (gate if ln <= res else 0.95))
            if c == 'm':
                if p.instrument.strum:
                    for q in now[::2][:2]:
                        self.song.add(p, t, d, q, vel * 0.8, {**e, 'mute': 1})
                else:
                    self.song.add(p, t, d, now[-1], vel * 0.35, e)
                continue
            order = list(range(len(v)))
            if step and int(round(t / res)) % 2:  # up stroke
                order.reverse()
            for j, i in enumerate(order):
                ee = dict(e)
                if v != now:
                    ee['ant'] = (now[min(i, len(now) - 1)] + self.song.shift, bool(anticipate))
                self.song.add(p, t + j * step, max(0.05, d - j * step * 0.5), v[i], vel * VEL[c] * 1.15, ee)

    def _figure(self, pat, bars, res, vary):
        cyc, last = 0, -1
        for t, ln, c, bi in self._grid(pat, bars, res, vary):
            if bi != last:
                cyc, last = 0, bi
            if c.isdigit():
                yield t, ln, int(c), 0.8, False
            elif 'A' <= c <= 'J':
                yield t, ln, ord(c) - 65, 1.1, False
            else:
                yield t, ln, cyc, VEL.get(c, 0.8), True
                cyc += 1

    def arp(self, part, pat, lo=60, hi=79, n=4, vel=0.7, bars=None, res=0.25, gate=0.9, vary=None, **ex):
        """Arpeggio over the moving voicing. Digits 0-9 index upward (continuing into the next octave);
        capitals A-J are the same indices accented; 'x' climbs automatically. '-' holds."""
        vs = self.voicing(part, lo, hi, n)
        for t, ln, i, acc, run in self._figure(pat, bars, res, vary):
            v = self.song.lookup(vs, t, False)
            i = i % (len(v) * 2) if run else i
            self.song.add(part, t, ln * gate, v[i % len(v)] + 12 * (i // len(v)), vel * acc, {**ex, 'auto': 1, '_b': ln})

    def ostinato(self, part, pat, lo=62, pitches=None, vel=0.7, bars=None, res=0.25, gate=0.9, vary=None,
                 follow=0, **ex):
        """Figure over one fixed pitch set that stays put across chord changes.
        pitches: 'D F G A C' or None for the key's pentatonic set. Indices as in `arp`, counted up from `lo`.
        Only a tone that clashes with the current chord moves, to the nearest one that fits.
        follow=k lifts the figure k steps whenever the chord leaves the section's first root."""
        if isinstance(pitches, str):
            pitches = pitches.split()
        if pitches:
            pcs = {theory.pc(q) if isinstance(q, str) else q % 12 for q in pitches}
        else:
            pcs = {(self.song.key - self.song.shift + i) % 12 for i in theory.PENTA[self.song.scale]}
        lo = theory.note(lo)
        ladder = [q for q in range(lo, lo + 60) if q % 12 in pcs]
        home = self.chart[0][2].root
        for t, ln, i, acc, run in self._figure(pat, bars, res, vary):
            c = self.chord(t)
            j = (i % (2 * len(pcs)) if run else i) + (follow if c.root != home else 0)
            m = ladder[j]
            if not self.song.fits(m, c):
                alt = [m + d for d in (-1, 1) if (m + d) % 12 in c.pcs]
                alt += [ladder[k] for k in (j - 1, j + 1, j - 2, j + 2) if 0 <= k < len(ladder) and self.song.fits(ladder[k], c)]
                alt += [m + d for d in (-2, 2) if (m + d) % 12 in c.pcs]
                m = alt[0] if alt else m
            self.song.add(part, t, ln * gate, m, vel * acc, {**ex, 'auto': 1, '_b': ln})

    def bass(self, part, line, low='E1', vel=0.8, bars=None, vary=None, high='A2'):
        """Chord-relative bass line in notation where pitch is a chord degree: 1 2 3 4 5 6 7 9, 8 (octave),
        'a' chromatic approach from below to the next root, 'b' from above.
        Example: "1:1.5 r:.5 1:.5' 8:.5 5:.5 a:.5". A list of lines cycles.
        Roots move to the nearest octave within low..high (sounding range, whatever the song's shift);
        a note over a chord change is re-struck."""
        p = self.part(part)
        sh = self.song.shift
        low, high = theory.note(low) - sh, theory.note(high) - sh
        top = max(high, low + 11)
        lines = list(line) if isinstance(line, (list, tuple)) else [line]
        a, b = self._span(bars)
        parsed = [self._degs(l) for l in lines]
        centre = low + 5.5

        def nearest(pc, prev):
            ref = centre if prev is None else 0.7 * prev + 0.3 * centre
            cands = [q for q in range(low, top + 1) if q % 12 == pc]
            return min(cands, key=lambda q: abs(q - ref))

        t0, i, cur, prev = a, 0, None, p.root
        live = self.song.vary and len(parsed) <= 2 and b - a >= 6 * self.song.bpb - EPS
        while t0 < b - EPS:
            evs, total = parsed[i % len(parsed)]
            if vary and t0 + total >= b - EPS:
                evs, total = self._degs(vary)
            elif live and evs and abs(((t0 + total - self.start) / self.song.bpb) % 8 - 4) < EPS and evs[-1][1] <= 0.6:
                s, d, _, e, vm = evs[-1]
                evs = evs[:-1] + [(s, d, 'b', e, vm)]
            for s, d, deg, e, vm in evs:
                t = t0 + s
                if t >= b - EPS:
                    break
                end = t + d
                while t < end - 0.05:
                    cs, cl, c = self.song.entry(t)
                    stop = cs + cl
                    ln = end - t if (end <= stop + 0.05 or (not self.song.loop and stop >= self.song.length)) else stop - t
                    if not (cur and cur[0] == cs):
                        prev = nearest(c.bass, prev)
                        cur = (cs, prev)
                    root = cur[1]
                    nxt = self.song.entry(stop + 0.01)[2]
                    if deg in ('a', 'b') and nxt.bass != c.bass and stop - t <= 1.0 + EPS:
                        q = nearest(nxt.bass, root) + (-1 if deg == 'a' else 1)
                        if q < low:
                            q += 2
                    else:
                        q = self._deg(c, root, '5' if deg in ('a', 'b') else deg, low)
                    self.song.add(p, t, ln if ln == end - t else ln * 0.95, q, vel * vm, {**e, 'auto': 1, '_b': ln})
                    t, deg, vm = t + ln, '1', 0.95
            t0 += total
            i += 1
        p.root = prev

    @staticmethod
    def _degs(line):
        dmap, out = {}, []
        for tok in line.replace('|', ' | ').split():
            if tok[0] in '|r~':
                out.append(tok)
                continue
            head, sep, rest = tok.partition(':')
            tail = ''
            while not sep and head and head[-1] in ">'?-*^\\<":
                tail, head = head[-1] + tail, head[:-1]
            out.append(theory.name(dmap.setdefault(head, 40 + len(dmap))) + sep + rest + tail)
        evs, total = theory.parse(' '.join(out), check=False)
        inv = {v: k for k, v in dmap.items()}
        return [(s, d, inv[ps[0]], e, vm) for s, d, ps, e, vm in evs], total

    @staticmethod
    def _deg(c, root, deg, low=28):
        if deg == '1':
            return root
        if deg == '8':
            return root + 12
        base = root + ((c.root - c.bass) % 12)
        if base - root > 6:
            base -= 12
        d = int(deg)
        iv = {6: 9, 2: 2, 4: 5, 12: 19}.get(d)
        q = base + (c.degree(d) if iv is None else iv)
        while q < low:
            q += 12
        while q > root + 14:
            q -= 12
        return q

    def motif(self, part, form='call', tonic=None, bar=0, beat=0.0, scale=None, stretch=1.0, **kw):
        """Place the shared Straits Rush motif (lib/motif.py) on this song's tonic."""
        tonic = self.song.key + 12 - self.song.shift if tonic is None else tonic
        self.play(part, motif.text(form, tonic, scale or self.song.scale, stretch), bar, beat, check=False, **kw)

    def drums(self, part, pat, bars=None, res=0.25, vel=1.0, fill=None, fill_bars=1, vary=True):
        """pat = {'kick': 'X...x...', 'snare': '....X...'} on a grid (lists cycle). `fill` replaces the
        kick/snare/toms/hats of the last `fill_bars` bars; other voices keep playing."""
        a, b = bars if bars else (0, self.bars)
        for voice, grid in pat.items():
            end = b - fill_bars if fill and voice in CORE_KIT + tuple(fill) else b
            for t, ln, c, _ in self._grid(grid, (a, end), res, auto_vary=vary and voice in LIVE_DRUMS):
                self.song.add(part, t, ln, voice, vel * VEL[c], {})
        if fill:
            for voice, grid in fill.items():
                for t, ln, c, _ in self._grid(grid, (b - fill_bars, b), res, auto_vary=False):
                    self.song.add(part, t, ln, voice, vel * VEL[c], {})

    def hit(self, part, voice, bar=0, beat=0.0, vel=0.9, dur=0.5):
        """Single drum hit. 'revcym' ends at this point; 'riser' lasts `dur` beats from it."""
        self.song.add(part, self.at(bar, beat), dur, voice, vel, {})

    def roll(self, part, voice, bar, beat, dur, v0=0.3, v1=1.0, res=0.25):
        k = int(round(dur / res))
        for i in range(k):
            self.hit(part, voice, bar, beat + i * res, v0 + (v1 - v0) * i / max(1, k - 1))

    def ramp(self, part, db0, db1=None, bars=None):
        """Gain offset in dB over the section or bar range (held, or ramped to db1). 0 dB elsewhere."""
        a, b = self._span(bars)
        self.part(part).auto.append((a, b, db0, db0 if db1 is None else db1))

    def filter(self, part, hz0, hz1, bars=None):
        """Low-pass sweep in Hz across the section or bar range."""
        a, b = self._span(bars)
        self.part(part).sweep.append((a, b, hz0, hz1))

    def cut(self, bar, beat, length, keep=(), only=None):
        """Clear `length` beats from (bar, beat) for a stop or break. Parts in `keep` survive;
        with `only`, just those parts are cleared."""
        a = self.at(bar, beat)
        b = a + length
        for p in self.song.parts.values():
            if p.name in keep or (only is not None and p.name not in only):
                continue
            kept = []
            for t, d, m, v, e in p.notes:
                if a - EPS <= t < b - EPS:
                    continue
                kept.append((t, a - t if t < a < t + d and not p.is_kit else d, m, v, e))
            p.notes = kept
        if only is None:
            self.song.stops.append((a, b))


def phrase_arcs(evs):
    """Velocity offsets following each phrase: lift into its high point, ease off at its end."""
    groups, out = [], [0.0] * len(evs)
    for i, e in enumerate(evs):
        prev = evs[i - 1] if i else None
        if not prev or e[0] - (prev[0] + prev[1]) > 0.6 or e[0] - evs[groups[-1][0]][0] >= 8:
            groups.append([])
        groups[-1].append(i)
    for g in groups:
        if len(g) < 3:
            continue
        top = [max(evs[i][2]) for i in g]
        lo, hi = min(top), max(top)
        for j, i in enumerate(g):
            u, h = j / (len(g) - 1), ((top[j] - lo) / (hi - lo) if hi > lo else 0.5)
            arc = 0.18 * (h - 0.5) + 0.07 * np.sin(np.pi * u) - 0.04
            arc -= 0.07 if j == len(g) - 1 else 0
            arc -= 0.06 if evs[i][1] < 0.3 else 0
            out[i] = float(arc)
    return out


class Song:
    """One renderable piece: a loop (`loop=True`) or a one-shot stinger."""

    def __init__(self, id, bpm, key, scale, title='', bpb=4, loop=True, swing=0.0, shift=0, final=False,
                 tail=4.0, master=None, reverb=None, gain=-4.0, vary=True):
        assert scale in theory.SCALES
        self.id, self.title, self.bpm, self.bpb, self.loop = id, title or id, bpm, bpb, loop
        self.shift = shift            # semitones added to every pitched note and chart (for key lifts)
        self.key = theory.note(key) + shift
        self.scale, self.swing, self.final, self.tail = scale, swing, final, tail
        self.master, self.reverb, self.gain = master or {}, reverb or {}, gain
        self.vary = vary and loop
        self.parts, self.sections, self.chart, self.length, self.stops = {}, [], [], 0.0, []
        self._voic = {}
        self.finalized = False

    def part(self, name, inst, role='keys', **mix):
        assert name not in self.parts, name
        p = self.parts[name] = Part(name, inst, role, **mix)
        if p.is_kit:
            p.instrument.key = self.key
        return p

    def section(self, label, chart, desc='', energy=0.7):
        ch, ln = theory.parse_chart(chart, self.bpb)
        ents = [(self.length + s, l, theory.Chord(sym)) for s, l, sym in ch]
        sec = Section(self, label, self.length, ln, ents, desc, energy)
        self.sections.append(sec)
        self.chart += ents
        self.length += ln
        return sec

    def entry(self, beat):
        if not self.loop and not 0 <= beat < self.length:
            return self.chart[0] if beat < 0 else self.chart[-1]
        b = beat % self.length
        if self.loop and b > self.length - EPS:
            b = 0.0
        for e in reversed(self.chart):
            if e[0] <= b + EPS:
                return (e[0] + beat - b, e[1], e[2])
        return self.chart[0]

    def fits(self, m, c):
        home = (self.key - self.shift) % 12
        mode = [(home + i) % 12 for i in theory.SCALES[self.scale]] if c.root == home else ()
        return theory.fits(m, c, mode)

    def chord(self, beat):
        return self.entry(beat)[2]

    def segments(self, t, d):
        """[(start, length, chord)] covered by a note. Short anticipations belong to the coming chord."""
        out, cur, end = [], t, t + d
        while cur < end - EPS:
            s0, ln, c = self.entry(cur)
            nxt = s0 + ln
            beyond = not self.loop and nxt >= self.length - EPS
            if not beyond and cur == t and nxt - t <= 0.5 + EPS and end - nxt >= 0.5:
                s0, ln, c = self.entry(nxt + EPS)
                nxt = s0 + ln
                beyond = not self.loop and nxt >= self.length - EPS
            stop = end if beyond or nxt > end - 0.1 else nxt
            out.append((cur, stop - cur, c))
            cur = stop
        return out

    def voicings(self, key, lo, hi, n):
        k = (key, lo, hi, n, len(self.chart))
        if k not in self._voic:
            prev, out = None, []
            for _ in range(2 if self.loop else 1):  # second pass leads smoothly over the seam
                out = []
                for e in self.chart:
                    prev = theory.voice(e[2], prev, lo, hi, n)
                    out.append((e, prev))
            self._voic[k] = out
        return self._voic[k]

    def lookup(self, vs, beat, anticipate):
        s, ln, _ = self.entry(beat)
        i = next(j for j, (e, _) in enumerate(vs) if abs((e[0] - s + self.length / 2) % self.length - self.length / 2) < 1e-4)
        if anticipate and s + ln - beat <= 0.5 + EPS and ln >= 2 and (self.loop or s + ln < self.length - EPS):
            i = (i + 1) % len(vs)
        return vs[i][1]

    def add(self, part, beat, dur, pitch, vel, ex):
        p = self.parts[part] if isinstance(part, str) else part
        if p.is_kit:
            if pitch not in instruments.DRUMS:
                raise ValueError(f'unknown drum {pitch!r}')
            m = pitch
        else:
            m = theory.note(pitch) + self.shift
            while p.role == 'bass' and m < 28:
                m += 12
        ex = {'_b': dur, **ex}
        p.notes.append((beat, dur if p.gate is None else dur * p.gate, m, float(min(1.0, max(0.05, vel))), ex))

    def rubs(self):
        """(part, index, other part) for anticipated notes that rub against another part's sounding note."""
        held = {}
        for p in self.parts.values():
            if p.is_kit or p.role in ('bass', 'gong', 'fx'):
                continue
            for t, d, m, _, e in p.notes:
                if (e.get('held') or d >= 0.9) and 'ant' not in e:
                    for k in range(int(t), int(t + d) + 1):
                        held.setdefault(k, []).append((t, t + d, m, p.name))
        out = []
        for p in self.parts.values():
            for i, (t, d, m, _, e) in enumerate(p.notes):
                if 'ant' not in e or (m - self.shift) % 12 in self.chord(t).pcs:
                    continue
                for a, b, q, who in held.get(int(t), ()):
                    if who != p.name and a <= t + 0.05 < b - 0.05 and abs(q - m) < 24 and (q - m) % 12 in (1, 2, 10, 11):
                        out.append((p, i, who))
                        break
        return out

    def finalize(self):
        """Resolve things that depend on the whole arrangement. Idempotent."""
        if not self.finalized:
            for p, i, _ in self.rubs():
                t, d, _, v, e = p.notes[i]
                alt, forced = e['ant']
                if not forced:
                    e = {k: x for k, x in e.items() if k != 'ant'}
                    p.notes[i] = (t, d, alt, v, e)
            self.finalized = True
        return self

    def start_at(self, label, bars=0):
        """Rotate the loop so playback begins `bars` before the given section."""
        self.finalize()
        off = next(s.start for s in self.sections if s.label == label) - bars * self.bpb
        L = self.length
        rot = lambda t: (t - off) % L

        def spans(items, mid=None):
            out = []
            for a, b, *rest in items:
                a2 = rot(a)
                if a2 + (b - a) <= L + EPS:
                    out.append((a2, a2 + b - a, *rest))
                else:
                    v = mid(*rest, (L - a2) / (b - a)) if mid else None
                    out.append((a2, L, *((rest[0], v) if mid else rest)))
                    out.append((0.0, a2 + b - a - L, *((v, rest[1]) if mid else rest)))
            return sorted(out, key=lambda q: q[0])

        for p in self.parts.values():
            p.notes = [(rot(t), *n) for t, *n in p.notes]
            p.auto = spans(p.auto, lambda v0, v1, u: v0 + (v1 - v0) * u)
            p.sweep = spans(p.sweep, lambda v0, v1, u: v0 * (v1 / v0) ** u)
        self.stops = spans(self.stops)
        self.chart = [(a, b - a, c) for a, b, c in spans([(s, s + l, c) for s, l, c in self.chart])]
        new = []
        for s in self.sections:
            for a, b, _ in spans([(s.start, s.end, 0)]):
                new.append(Section(self, s.label, a, b - a, [e for e in self.chart if a - EPS <= e[0] < b - EPS],
                                   s.desc, s.energy))
        self.sections = sorted(new, key=lambda s: s.start)
        self._voic = {}
        return self

    @property
    def spb(self):
        return 60.0 / self.bpm

    def seconds(self, beat):
        """Beat -> seconds, applying 16th-note swing (0 = straight, 0.33 = triplet)."""
        if self.swing:
            pos = (beat * 2) % 1.0
            w = 0.5 + self.swing * 0.5
            beat += ((pos / 0.5 * w if pos < 0.5 else w + (pos - 0.5) / 0.5 * (1 - w)) - pos) / 2
        return beat * self.spb
