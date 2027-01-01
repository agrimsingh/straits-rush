"""Small writing helpers shared by the later race tracks."""
from lib import extras, motif, theory
from lib.instruments import Kit
from lib.song import Song


def fill(bars, n=8):
    """{bar: notation} -> one checked line of n bars with rests elsewhere."""
    return ' | '.join(bars.get(i, 'r:4') for i in range(n)) + ' |'


def curve(fin):
    """Raise the quiet sections for the final lap so they stay urgent."""
    return (lambda x: 0.5 + x / 2) if fin else (lambda x: x)


class Band:
    """The instruments a track lends to its stingers. The lead's tonic is the lowest at or above `low`."""

    def __init__(self, lead, low, chords, colour, kit='hybrid', bass='bass', hits=('kick', 'snare', 'crash'),
                 hand='conga', lo=52, hi=67):
        self.lead, self.low, self.chords, self.colour = lead, low, chords, colour
        self.kit, self.bass, self.hits, self.hand, self.lo, self.hi = kit, bass, hits, hand, lo, hi

    def stage(self, ref, name, bpm, chart, tail, bpb=4):
        for k, v in extras.harmony(ref.key, ref.scale).items():
            chart = chart.replace(k, v)
        s = Song(f'{ref.id}-{name}', bpm, ref.key, ref.scale, name, bpb=bpb, loop=False, tail=tail,
                 reverb=dict(t60=1.6), master=dict(margin=4.0))
        s.part('kit', Kit(self.kit), 'drums', gain=-1)
        s.part('perc', Kit('acoustic'), 'perc', gain=2)
        s.part('bass', self.bass, 'bass', duck=2)
        s.part('lead', self.lead(), 'lead', delay=0.06)
        s.part('chords', self.chords, 'horns', gain=-1)
        s.part('colour', self.colour, 'pluck', gain=3, pan=-0.4, delay=0.08)
        return s, s.section(name, chart, energy=1), theory.at_least(ref.key % 12, self.low)

    def line(self, sec, part, base, text, at=0.0, vel=0.85):
        sec.play(part, motif.degrees(text, base, sec.song.scale), beat=at, vel=vel, check=False)

    def stab(self, sec, at, dur, vel=0.85, **ex):
        for q in sec.song.lookup(sec.voicing('chords', self.lo, self.hi, 3), at, False):
            sec.note('chords', at, dur, q, vel, **ex)
        sec.note('bass', at, dur, theory.at_least(sec.chord(at).bass, 31), vel, **ex)
        sec.hit('kit', self.hits[0], 0, at, vel)

    def intro(self, ref):
        """Three seconds at 120 bpm with an accent on each countdown tick."""
        s, c, t = self.stage(ref, 'intro', 120, '| pre:2 home:2 dom:2 |', 0.2, bpb=6)
        self.line(c, 'lead', t, '1:.75> 4:.25 5:1 5:.5> 4:.5 5:1 9:1.5>')
        self.line(c, 'colour', theory.at_least(ref.key % 12, 62), '1:.5 2:.5 5:1 8:.5 5:.5 8:1 9:.5 12:1', vel=0.7)
        self.stab(c, 0, 1.5)
        self.stab(c, 2, 1.5)
        self.stab(c, 4, 1.5, 0.95)
        c.hit('kit', self.hits[2], 0, 4, 0.6)
        c.roll('kit', self.hits[1], 0, 5, 0.75, 0.4, 0.8)
        for at in (1, 1.5, 3, 3.5):
            c.hit('perc', self.hand, 0, at, 0.8)
        return s

    def final(self, ref):
        s, c, t = self.stage(ref, 'finalLap', min(160, ref.bpm), '| pre:1.5 dom:1.75 home:.75 | home |', 1.0)
        self.line(c, 'lead', t, '1:.5> 4:.5 5:1> 9:.75 8:2.25', at=0.5, vel=0.92)
        self.line(c, 'colour', theory.at_least(ref.key % 12, 62), '5:.5 8:.5 9:.5 12:1.5', at=3.25, vel=0.7)
        for at, d in ((0.5, .75), (1.5, .5), (2.5, .4)):
            self.stab(c, at, d)
        self.stab(c, 3.25, 2, 0.95, rel=0.8)
        c.roll('kit', self.hits[1], 0, 0, .5, .5, .85)
        c.hit('kit', self.hits[2], 0, 3.25, 1)
        for at in (1, 2, 2.75, 3):
            c.hit('perc', self.hand, 0, at, 0.85)
        return s

    def stingers(self, main, final):
        return {'intro': self.intro(main), 'finalLap': self.final(final)}


def kit(style, levels=None, **tune):
    """A kit whose voices are retuned or shortened: kit('acoustic', kick=(-2, 0.3), snare=(3, 0.25))."""
    k = Kit(style, levels)
    k.MAP = dict(Kit.MAP)
    for v, (semis, length) in tune.items():
        name, g, pan, tr, _ = k.MAP[v]
        k.MAP[v] = (name, g, pan, tr + semis, length)
    return k
