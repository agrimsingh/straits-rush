"""The global stinger set. Written in C here and sounded a minor third lower, in A major like the menu
theme, so the trumpets stay at or below C6. Each stinger turns the shared motif a new way."""
from lib.instruments import Kit, Layer
from lib.song import Song

ID = 'stingers'
TITLE = 'Global stingers'
def lead_brass():
    return Layer(('trumpet', 0, 0, -0.15), ('trumpet', -5, 0, 0.35), ('saxstab', -8, -12, 0, (46, 74)),
                      gm=56, mono=True, loose=0.004)


def cue(name, bpm, chart, tail=1.4, drums=0):
    s = Song(f'stinger-{name}', bpm, 'C4', 'major', name, loop=False, shift=-3, tail=tail, reverb=dict(t60=1.6),
             master=dict(margin=4.0, low=0.5))
    s.part('kit', Kit('hybrid'), 'drums', gain=drums)
    s.part('perc', Kit('acoustic'), 'perc', gain=2)
    s.part('bass', Layer(('bass', 0), ('subbass', -12), mono=True, gm=33, loose=0), 'bass', duck=2)
    s.part('lead', lead_brass(), 'lead', delay=0.05)
    s.part('sax', 'tenorsax', 'lead', delay=0.06)
    s.part('flute', 'bambooflute', 'counter', gain=3, delay=0.08)
    s.part('brass', 'brass', 'horns')
    s.part('strings', 'strings', 'strings', gain=2)
    s.part('keys', 'fmpiano', 'keys', gain=2, pan=0.3)
    s.part('gtr', 'acguitar', 'guitar', pan=-0.35, gain=1)
    s.part('metal', 'metallophone', 'pluck', pan=-0.35, gain=3, delay=0.08)
    s.part('gong', 'gong', 'gong')
    return s, s.section(name, chart, energy=1.0)


def hits(sec, parts, *spec, vel=0.85, rel=None, lo=53, hi=70):
    """hits(sec, ('brass', 'bass'), (beat, length), ...) strikes the chart's chord."""
    ex = {'rel': rel} if rel else {}
    for t, d in spec:
        c = sec.chord(t + 0.01)
        for p in parts:
            if p == 'bass':
                sec.note(p, t, d, 31 + (c.bass - 31) % 12, vel, **ex)
                continue
            a, b = (59, 76) if p == 'strings' else (lo, hi)
            for k, q in enumerate(sec.song.lookup(sec.voicing(p, a, b, 4), t, False)):
                sec.note(p, t + (0.05 * k if p in ('keys', 'gtr') else 0), d, q, vel, **ex)


def groove(sec, start, beats, floor=False, vel=0.9):
    for k in range(int(beats * 4)):
        t = start + k / 4
        if (k % 8 == 0) or (floor and k % 4 == 0) or (not floor and k % 16 == 10):
            sec.hit('kit', 'kick', 0, t, vel)
        if k % 8 == 4:
            sec.hit('kit', 'snare', 0, t, vel)
        if k % 4 == 2:
            sec.hit('kit', 'hat', 0, t, vel * 0.8)
        if k % 8 in (0, 3, 6):
            sec.hit('perc', 'dum' if k % 8 == 0 else 'tak', 0, t, vel * 0.85)


BB = ('brass', 'bass')


def intro():
    """Fits the three-second countdown and stops on the dominant, ready for the drop."""
    s, c = cue('intro', 160, '| Fmaj9 G13sus4 | Am9:1.5 G13sus4:2.5 |', tail=0.25)
    c.play('lead', 'C5:.75> F5:.25 G5:1.5 r:1.5 | C5:.75> E5:.25 G5:.5 A5:.5 G5:1.25 r:.75 |', vel=0.85)
    c.play('metal', 'r:2.5 G4:.5 A4:.5 C5:.5 |', vel=0.8)
    hits(c, BB, (0, .5), (1, 1.5), (4, .5))
    hits(c, ('brass', 'bass', 'strings'), (5.5, 1.75), rel=0.3)
    for t in (0, 1, 4, 5.5):
        c.hit('kit', 'kick', 0, t)
    c.hit('kit', 'snare', 0, 2)
    c.hit('kit', 'crash', 0, 5.5, 0.7)
    c.roll('kit', 'snare', 0, 6, 1.75, 0.3, 0.9)
    c.roll('perc', 'dum', 0, 2.5, 1.5, 0.6, 0.85, 0.5)
    return s


def final_lap():
    s, c = cue('finalLap', 152, '| Fmaj9:1.5 G13sus4:1.5 C69:1 | C69 |', tail=1.0)
    c.play('lead', 'r:.5 C5:.5> F5:.5 G5:.75> D6:.75 C6:2.25', vel=0.92, check=False)
    c.play('metal', 'r:3.75 E5:.25 | G5:.25 A5:.25 G5:.5 E5:1 r:2 |', vel=0.7)
    hits(c, BB, (0.5, .5), (1.5, .4), (2.25, .4))
    hits(c, ('brass', 'bass', 'strings'), (3, 2), vel=0.95, rel=0.7)
    c.roll('kit', 'snare', 0, 0, .5, .5, .85)
    for t in (0.5, 1.5, 2.25, 3):
        c.hit('kit', 'kick', 0, t, .95)
        c.hit('perc', 'dum', 0, t + .25, .7)
    c.hit('kit', 'snare', 0, 1.5)
    c.roll('kit', 'tom_mid', 0, 2.5, .5, .6, .9)
    c.hit('kit', 'crash', 0, 3, 1)
    return s


def finish_win():
    """The call, a higher answer, and a bright landing."""
    s, c = cue('finishWin', 168, '| Cadd9 Fmaj9 | Am9:2.5 G13:1.5 | Fmaj9:1.5 G13sus4:1.5 C69:1 | C69 |', tail=1.2)
    c.play('lead', 'C5:.75> F5:.25 G5:1.5> D6:.5 C6:1 | B5:.75> A5:.25 G5:.5 A5:1 B5:.5 G5:1 | '
                   'A5:1> F5:.5 G5:.75> A5:.75 G5:1- | ~:2.5* r:1.5 |', vel=0.9)
    c.play('metal', 'C5:.25 E5:.25 G5:.25 A5:.25 C6:1 r:2 |', bar=3, vel=0.7)
    hits(c, BB, (0, 1.5), (1.5, .4), (2.5, 1), (4, 1.25), (5.5, .5), (6.5, .5), (7.25, .5), (8, 1.25), (9.5, 1.25))
    hits(c, ('brass', 'bass', 'strings'), (11, 3.25), vel=0.95, rel=0.9)
    groove(c, 0, 10)
    c.roll('kit', 'snare', 0, 10, 1, .6, 1)
    c.hit('kit', 'kick', 0, 11, 1)
    c.hit('kit', 'crash', 0, 11, 1)
    c.note('gong', 11, 3, 'C2', .8)
    return s


def finish_mid():
    """Warm and content: the call on tenor sax, settling on the fifth."""
    s, c = cue('finishMid', 132, '| Cadd9 Fmaj9 | Dm9 G13 | Cadd9 |', tail=1.5, drums=-3)
    c.play('sax', 'C4:.75 F4:.25 G4:1.5 D5:.5 C5:1 | A4:.75 G4:.75 F4:.5 G4:2- | ~:2* r:2 |', vel=0.8)
    hits(c, ('gtr', 'bass'), (0, 2), (2, 2), (4, 1.75), (6, 1.75), vel=0.7)
    hits(c, ('keys', 'bass', 'strings'), (8, 2.5), vel=0.7, rel=0.8)
    c.play('metal', 'r:.5 E5:.5 G5:.5 A5:.5 G5:1 r:1 |', bar=2, vel=0.6)
    for t in (0, 2.5, 4, 6.5, 8):
        c.hit('kit', 'kick', 0, t, .75)
        c.hit('perc', 'dum', 0, t, .7)
    for t in (1, 3, 5, 7):
        c.hit('kit', 'stick', 0, t, .85)
    c.roll('perc', 'tak', 0, 7, 1, .5, .8)
    return s


def finish_low():
    """A rueful shrug: the motif's rhythm turned downward, then a small lift to try again."""
    s, c = cue('finishLow', 108, '| Am9 Fmaj9 | Dm9:3 Am9:1 |', tail=2.0, drums=-5)
    c.play('sax', 'E4:.75 C4:.25 B3:1 A3:.5 C4:1 A3:.5 | G3:.75 F3:.25 E3:1.25 r:.5 E3:.25 A3:1 |', vel=0.72, tr=12,
           rel=0.25)
    hits(c, ('keys', 'bass'), (0, 1.9), (2, 1.9), (4, 2.6), vel=0.6, lo=55, hi=70)
    hits(c, ('keys', 'bass'), (7, 1.25), vel=0.62, rel=0.8, lo=55, hi=70)
    c.play('metal', 'r:2 C5:.25 E5:.25 r:.5 A4:1 |', bar=1, vel=0.55)
    c.hit('kit', 'kick', 0, 0, .6)
    c.hit('kit', 'stick', 0, 2, .7)
    c.hit('kit', 'kick', 0, 4, .6)
    c.hit('perc', 'dum', 0, 6.75, .5)
    c.hit('perc', 'dum', 0, 7, .8)
    return s


def record():
    """A sparkling run up, then the tail of the motif in triumph."""
    s, c = cue('record', 150, '| Fmaj9:2 Dm9:1 G13sus4:.5 Cmaj9:.5 | Cmaj9 |', tail=1.2)
    c.play('metal', 'F4:.25 A4:.25 C5:.25 E5:.25 G5:.25 A5:.25 C6:.5 r:2 | r:1 G5:.25 E5:.25 D5:.25 E5:.25 G5:1 r:1 |', vel=0.85)
    c.play('lead', 'r:2 G5:.75> C6:.25 D6:.5 C6:.5- | ~:2* r:2 |', vel=0.88)
    hits(c, ('strings',), (0, 2), vel=0.7)
    hits(c, BB, (2, .75), (3, .4))
    hits(c, ('brass', 'bass', 'strings'), (3.5, 2.25), vel=0.9, rel=0.9)
    c.hit('kit', 'kick', 0, 0, .8)
    c.hit('kit', 'kick', 0, 2)
    c.roll('kit', 'snare', 0, 2.75, .75, .4, .9)
    c.hit('kit', 'kick', 0, 3.5, 1)
    c.hit('kit', 'crash', 0, 3.5)
    return s


def cup_win():
    """The fullest statement: call, answer, a higher sequence and a long held arrival."""
    s, c = cue('cupWin', 160, '| Cadd9 Fmaj9 | Fmaj9:1 C/E:3 | Dm9:3 F6:1 | G13:3 C69:1 | C69 |', tail=1.6)
    c.play('lead', 'C5:.75> F5:.25 G5:1.5> D6:.5 C6:1 | C6:.75 A5:.25 G5:1.5 D5:.5 E5:1 | '
                   'F5:.75> A5:.25 C6:1.5> G5:.5 A5:1 | B5:.5 C6:.5 D6:1> B5:.5 G5:.5 C6:1- | ~:3* r:1 |', vel=0.9)
    c.play('strings', 'E4+G4:2 E4+A4:2 | F4+A4:1 E4+G4:3 | F4+A4:4 | F4+B4:3 E4+A4:1- | ~:3 r:1 |', vel=0.75)
    c.play('flute', 'r:4 | r:2 G5:.5 B5:.5 C6:1 | r:2 F5:.5 A5:.5 C6:1 | r:4 | r:.5 E5:.5 G5:.5 A5:.5 C6:1.5 r:.5 |', vel=0.8)
    c.ostinato('metal', 'A.2.3.B.4.3.C.4.', 'C5', vel=0.6, bars=(0, 3))
    hits(c, BB, (0, 1.25), (1.5, .4), (2.5, 1), (4, .75), (5, 1.25), (6.5, .4), (7, .75),
         (8, 1.25), (9.5, .4), (10, .75), (11, .75), (12, .5), (13, .75), (14, .4), (14.5, .4))
    hits(c, BB, (15, 3.75), vel=1.0, rel=1.0)
    groove(c, 0, 14, floor=True)
    for t in (0, 8):
        c.hit('kit', 'crash2', 0, t, .8)
    c.roll('kit', 'snare', 0, 14, 1, .6, 1)
    c.hit('kit', 'kick', 0, 15, 1)
    c.hit('kit', 'crash', 0, 15, 1)
    c.hit('kit', 'timp', 0, 15, .9)
    c.note('gong', 15, 4, 'C2', .9)
    return s


def global_stingers():
    return {'intro': intro(), 'finalLap': final_lap(), 'finishWin': finish_win(), 'finishMid': finish_mid(),
            'finishLow': finish_low(), 'record': record(), 'cupWin': cup_win()}
