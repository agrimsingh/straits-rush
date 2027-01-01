"""chinatown-sprint: 'Five-Foot Dash'. A tight, syncopated break driven by plucked strings and hand drums.
Written in A minor and sounded in F# minor."""
from lib import extras
from lib.instruments import Kit, Layer
from lib.song import Song
from songs._common import Band, curve, fill, kit

ID = 'chinatown-sprint'
TITLE = 'Five-Foot Dash'
MOOD = 'heritage'

CH_IN = '| Am9 | Am9 | Fmaj9 | Esus4:2 E7b9:2 |'
CH_A = '| Am9 | Am9 | Dm9 | Bm7b5 E7b9 | Am9 | Cmaj7 | Fmaj9 | Dm9 E7b9 |'
CH_A2 = '| Am9 | Am11 | Dm9 | G13 | Cmaj9 | Fmaj9 | Bm7b5 | E7sus4 E7b9 |'
CH_B = '| Fmaj9 | Em7 | Dm9 | Am9 | Bbmaj9 | Am9 | Bm7b5 | E7sus4 |'
CH_C = """| Am9:3 G6:1 | Cmaj9 | Dm9:3 Em7:1 | Fmaj9 |
          | Am9:3 G6:1 | Cmaj9:3 A7/C#:1 | Dm9 | E7b9 |
          | Fmaj9 | G6 | Em7:3 Am7:1 | Dm9 |
          | Bm7b5 | E7b9 | Am9 | Am9 E7sus4 |"""

# Riff-like lead built on a snap (short-long) and pushes across the beat.
A_HEAD = """A4:.25 C5:.75> E5:.5' r:.5 D5:.25 C5:.75 E5:.5' r:.5 |
    r:.5 B4:.5 G4:.25 A4:1.25 r:1.5 |
    F4:.25 A4:.75> E5:.5' r:.5 D5:.25 C5:.75 A4:.5' r:.5 |
    B4:.25 A4:.75 F4:1 """
MEL_A = A_HEAD + """G#4:1 r:1 |
    A4:.25 C5:.75> E5:.5' r:.5 G5:.25 E5:.75 D5:.5' r:.5 |
    r:.5 E5:.5 D5:.25 B4:1.25 r:1.5 |
    C5:.5' E5:.5 G5:.25 F5:.75 E5:.5 C5:.5' r:1 |
    D5:.25 F5:.75 r:1 E5:.5 B4:1 r:.5 |"""
MEL_A2 = A_HEAD + """G4:1 r:1 |
    r:.5 G4:.25 C5:.75 E5:.5' G5:1 E5:.5 D5:.5' |
    E5:1.5 r:.5 C5:.25 A4:.75 r:1 |
    D5:.25 F5:.75> A5:.5' r:.5 G5:.5 F5:.5 D5:.5' r:.5 |
    B4:1.5 r:1 G#4:.5 B4:.5 D5:.5' |"""

MEL_B = """E5:2* C5:.5 A4:1.5 |
    B4:2.5 r:1.5 |
    r:.5 A4:.5 C5:1 E5:1.5 D5:.5 |
    C5:2 r:2 |
    D5:1.5 F5:1 A5:1.5 |
    G5:2 E5:1 r:1 |
    F5:1.5 D5:.5 B4:2 |
    A4:2 r:2 |"""

C_HEAD = """E5:.25 A5:.75> G5:.5' E5:1 r:.5 D5:.5' r:.5 |"""
MEL_C = C_HEAD + """
    E5:.5 G5:.5 B5:1.5> r:.5 G5:.5 r:.5 |
    F5:.25 A5:.75> F5:.5' E5:.5 D5:.5 r:.5 E5:.5 G5:.5' |
    A5:2.5 r:1.5 |""" + C_HEAD + """
    E5:.5 G5:.5 C6:1.5> r:.5 A5:.5 G5:.5' |
    F5:.5 E5:.5 D5:.25 F5:.75> A5:.5' r:1.5 |
    G#5:.25 F5:.75 E5:1.5 r:1.5 |
    A5:.25 G5:.75> E5:.5' r:.5 C5:.25 E5:.75 r:1 |
    D5:.25 G5:.75> B5:.5' r:.5 A5:.25 G5:.75 r:1 |
    B5:.25 G5:.75> E5:1.5 r:.5 A5:.5 B5:.5' |
    C6:2.5* r:1.5 |
    A5:.25 F5:.75> D5:.5' r:.5 F5:.25 A5:.75 r:1 |
    G#5:.25 B5:.75> G#5:.5' r:.5 F5:.25 E5:.75 r:1 |
    E5:2> C5:.5 r:1.5 |
    r:2 B4:.5 D5:1 r:.5 |"""

# Final lap: a long bowed line riding over the riff.
SOAR = """E6:3 D6:1 | B5:4 | D6:3 E6:1 | C6:4 |
    E6:3 D6:1 | E6:4 | F6:4 | E6:3 r:1 |
    C6:4 | D6:4 | E6:4 | F6:3 r:1 |
    D6:4 | D6:2 B5:2 | C6:4 | r:4 |"""

CTR_A2 = fill({1: "r:1.5 G3:.75 C4:.75 B3:.5 A3:.5", 3: "r:2.25 B3:.75 A3:.5 G3:.5", 5: "r:2.5 E4:.75 C4:.75",
               6: "r:2 A3:.75 B3:1.25"})
CTR_C = fill({1: "r:1.25 G3:.75 B3:.75 C4:.75 r:.5", 3: "r:.75 C4:.75 A3:.5 G3:.75 A3:1.25",
              7: "r:2.25 D4:.75 B3:.5 G#3:.5", 9: "r:2 B3:.75 G3:1.25",
              11: "r:.5 F3:.75 A3:.75 C4:.5 E4:.75 D4:.75", 14: "r:2 E4:.75 C4:.75 A3:.5"}, 16)

TIGHT = {'kick': ['X..x......x.....', 'X.....xx..x.....'], 'snare': ['....X...o...X..g', '..g.X.......Xg.o'],
         'hat': 'x.xox.xox.xox.xo'}
FAST = {'kick': ['X..x..x...x.....', 'X.....xx..x..x..'], 'snare2': '....X.......X...', 'snare': ['.......g.gg....g', '.g......gg....go'],
        'hat': 'xogoxogxxogoxogo'}
HALF = {'kick': 'X..x......x.....', 'stick': '........x...x...', 'hat': '..x...x...x...x.'}
FILL = {'kick': 'X..x............', 'snare': '....X..gx.gx.xXX', 'hat': 'x.xo............'}
FILL2 = {'kick': 'X.....x.........', 'snare': '....X.gxX.x.....', 'tom_hi': '...........xX...', 'tom_lo': '..............xX'}
SKIN = {'tumba': ['X..x..x.....x...', 'x.....x..x......'], 'conga': ['....x.....x..x.x', '....x.......x.xx'],
        'slap': '.o.......o.....o', 'wood': ['......o.......x.', '..........x.....']}

BASS1 = ["1:.75> 1:.25' r:.75 5:.5 r:.25 8:.5' 7:.5 5:.5'", "1:1 r:.5 1:.25' 8:.5' r:.5 7:.75 a:.5"]
BASS2 = ["1:.75> r:.25 1:.5 8:.5' r:.5 5:.5 7:.5' 8:.5'", "1:.75 8:.75' r:.5 5:.5 1:.75> a:.75"]
RIFF = ['A.1.2..1A..3.2..', '..2.A.1..3..C.1.', 'B..0.3..A.1..2.0']
CHUG = 'A.0.10.0A.0.10.1'


def pluck_lead(fin=False):
    """Zither with tremolo on held notes, doubled by a paired-course lute."""
    layers = [('zithertrem', 0), (('lute', dict(bright=9000, rel=0.25, t60=1.4)), -6)]
    return Layer(*layers, gm=107, loose=0.002)


def build(v='main'):
    fin = v == 'final'
    s = Song(ID, 163 if fin else 148, 'A4', 'minor', TITLE, final=fin, swing=0.1, shift=-2 if fin else -3,
             reverb=dict(t60=1.2), master=dict(dynamics=4 if fin else 6.5, delay=0.5, width=1.3))
    s.part('kit', kit('hybrid', kick=(2, 0.25), snare=(4, 0.22), snare2=(3, 0.22)), 'drums', gain=-1.5, room=0.05)
    s.part('perc', Kit('acoustic', {'wood': -2}), 'perc', gain=4)
    s.part('fx', Kit('hybrid'), 'fx', gain=-2)
    s.part('bass', Layer(('bass', 0), ('synthbass', -6 if fin else -10), mono=True, gm=33, loose=0), 'bass', duck=4, eqx=[('peak', 160, -3, 1.2)])
    s.part('pizz', 'pizz', 'pluck', pan=-0.65, gain=1.5, delay=0.05)
    s.part('lowpizz', 'cellopizz', 'pluck', pan=0.6, gain=1, delay=0.0, eqx=[('peak', 160, -4, 1.2)])
    s.part('gtr', ('lute', dict(t60=0.8, rel=0.08)), 'guitar', pan=0.45, gain=0.5, cab=0)
    s.part('lead', pluck_lead(fin), 'lead', gain=1.5, delay=0.1, crest=9, solo='lead')
    s.part('fiddle', 'soloviolin', 'lead', gain=0.5, solo='')
    s.part('bow', 'violins', 'strings', gain=5 if fin else 0, pan=-0.2)
    s.part('ctr', 'cellopizz', 'counter', gain=2)
    s.part('keys', 'ringkettle', 'pluck', gain=-2, pan=0.2)

    e = curve(fin)
    i = s.section('Intro', CH_IN, 'Pizzicato riff locked to the break from the first beat.', e(0.75))
    a = s.section('A', CH_A, 'Syncopated zither riff over dry pizzicato.', e(0.65))
    c = s.section('C', CH_C, 'Early chorus with pushed chord changes over held strings.', 1.0)
    b = s.section('B', CH_B, 'Half-time breather for solo violin.', e(0.65))
    a2 = s.section("A'", CH_A2, 'The riff comes back through the relative major and its dominant.', e(0.85))

    i.arp('lowpizz', RIFF, 48, 63, 4, 0.85)
    i.arp('pizz', RIFF[1:] + RIFF[:1], 58, 74, 4, 0.75)
    i.drums('perc', SKIN)
    i.drums('kit', TIGHT, fill=FILL)
    i.hit('kit', 'crash', vel=0.8)
    i.bass('bass', BASS1)

    a.drums('kit', TIGHT, fill=FILL)
    a.hit('kit', 'crash', vel=0.7)
    a.bass('bass', BASS1)
    a.arp('pizz', RIFF, 58, 72, 4, 0.7)
    a.play('lead', MEL_A)
    if not fin:  # two bars where only strings and hand drums carry the riff
        a.cut(4, 0, 8, only=('kit', 'bass'))
        a.arp('lowpizz', RIFF, 48, 63, 4, 0.9, bars=(4, 6))
        a.drums('perc', SKIN, bars=(4, 6))
        a.ramp('pizz', 4, bars=(4, 6))

    a2.drums('kit', FAST if fin else TIGHT, fill=FILL2)
    a2.drums('perc', SKIN)
    a2.hit('kit', 'crash2', vel=0.75)
    a2.bass('bass', BASS2)
    a2.arp('pizz', RIFF[::-1], 58, 72, 4, 0.7)
    a2.comp('gtr', ['..x...g...x..g..', 'x-....g.x-...g..'], 50, 64, 3, 0.7)
    a2.play('lead', MEL_A2, vel=0.82)
    a2.play('ctr', CTR_A2, vel=0.8)

    b.drums('kit', TIGHT if fin else HALF, bars=(0, 4))
    b.drums('kit', TIGHT, bars=(4, 8), fill=FILL2)
    b.drums('perc', SKIN, vel=0.9)
    b.bass('bass', ["1:1.5> r:1 1:.5 r:.5 5:.5", "1:2 r:.5 5:.5 7:.5 a:.5"])
    b.arp('lowpizz', ['A..1..2.3..2..1.', 'A.2...1...3.2...'], 47, 62, 4, 0.75)
    b.arp('keys', ['0.....2.....1...', '....3.....2.....'], 60, 74, 4, 0.7, bars=(2, 8))
    b.play('fiddle', MEL_B, vel=0.8)
    a.hit('fx', 'riser', 6, 0, 0.7, dur=8)

    c.drums('kit', FAST, bars=(0, 8), fill=FILL)
    c.drums('kit', FAST, bars=(8, 16), fill=FILL2)
    c.drums('perc', SKIN, vel=0.85)
    for bar in (0, 8, 12):
        c.hit('kit', 'crash', bar)
    c.bass('bass', [BASS1[0], BASS2[1]])
    c.arp('lowpizz', CHUG, 46, 60, 3, 0.8, bars=(0, 16) if fin else (8, 16))
    c.arp('pizz', RIFF, 58, 72, 4, 0.75)
    c.comp('gtr', ['X.....x...x-....', '...x..x.....x...'], 50, 64, 3, 0.75, bars=(0, 8))
    c.play('lead', MEL_C, vel=0.88)
    c.play('ctr', CTR_C, vel=0.85)
    if fin:
        c.play('bow', SOAR, vel=0.85)
    else:
        c.chords('bow', 60, 74, 3, 0.6)
    c.cut(15, 0, 2, keep=('pizz', 'lowpizz', 'perc'))
    if fin:
        s.start_at('C', 2)
    return s


def stingers(main):
    band = Band(lambda: Layer(('zithertrem', 0), ('pizz', -4), gm=107), 62, 'cellopizz', 'ringkettle', hand='conga')
    return band.stingers(main, build('final'))


def overlay(main):
    return extras.overlay(main, voices=('tumba', 'conga', 'slap'))
