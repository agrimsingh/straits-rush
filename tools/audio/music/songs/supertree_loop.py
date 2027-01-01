"""supertree-loop: 'Canopy Afterglow'. Flowing, organic garden music: rolling break, harp, marimba and flute.
Written in C and sounded in Bb major."""
from lib.instruments import Kit, Layer
from lib.song import Song
from songs._common import Band, curve, fill, kit

ID = 'supertree-loop'
TITLE = 'Canopy Afterglow'
MOOD = 'garden'

CH_IN = '| Fmaj9 | Fmaj9 | Cadd9 | Am11 |'
CH_A = '| Cmaj9 | Cmaj9/E | Fmaj7#11 | Dm9 | Cmaj9 | Em7 | Fmaj9 | G13sus4 |'
CH_A2 = '| Cmaj9 | Cmaj9/E | Fmaj7#11 | Dm9 | Am9 | Em7 | Abmaj7 | Bb6 G9sus4 |'
CH_B = '| Fmaj9 | G6 | Em7 | Am9 | Dm9 | Em7 | Fmaj9 | G13sus4 G7 |'
CH_C = """| Cmaj9 | Dm9/C | Em7 | Fmaj7#11 |
          | Cmaj9/E | Am9 | Dm11 | G13sus4 |
          | Cmaj9 | Dm9/C | Em7 | A7sus4 |
          | Fmaj9 | Em7 Am7 | Dm9 | G13sus4 |"""

# Flute: long, arching lines.
MEL_IN = fill({2: "r:1 G5:.5 A5:.5 C6:1.5% G5:.5", 3: "E5:1 D5:.5 C5:.5 D5:1.5 r:.5"}, 4)
A_HEAD = """E5:.75 G5:.75 B5:1.5 A5:.5 G5:.5 |
    D5:2 E5:.5 G5:.5 r:1 |
    A5:.75 C6:.75 B5:1.5 A5:.5 E5:.5 |
    F5:2.5* r:1.5 |"""
MEL_A = A_HEAD + """
    G5:.75 E5:.75 D5:1 C5:.5 D5:.5 E5:.5 |
    B5:2.5 G5:.5 E5:1 |
    A5:.75 G5:.75 E5:1.5 C5:1 |
    D5:2 r:2 |"""
MEL_A2 = A_HEAD + """
    E5:.75 A5:.75 C6:1.5 B5:.5 A5:.5 |
    G5:2 E5:1 r:1 |
    Eb5:.75 G5:.75 C6:2 Bb5:.5 |
    G5:1.5 F5:.5 C5:1 r:1 |"""

MEL_B = """A4:3* C5:1 |
    B4:2 D5:1 r:1 |
    B4:2.5 G4:.5 E4:1 |
    A4:3 r:1 |
    F4:1 A4:1 E5:2 |
    D5:2.5 B4:.5 G4:1 |
    A4:1 C5:1 E5:1 G5:1 |
    F5:2 r:2 |"""

C_HEAD = """G5:1 C6:.5 D6:1.5 E6:.5 D6:.5 |"""
MEL_C = C_HEAD + """
    C6:1.5 A5:1.5 r:1 |
    G5:1 B5:.5 D6:1.5 E6:.5 B5:.5 |
    A5:2.5* r:1.5 |
    G5:1 C6:.5 D6:1.5 E6:.5 G6:.5 |
    E6:1.5 C6:1 B5:.5 A5:1 |
    G5:3 F5:.5 E5:.5 |
    D5:2 r:2 |""" + C_HEAD + """
    F6:1.5 E6:.5 C6:1.5 r:.5 |
    D6:1 B5:.5 E6:1.5 D6:.5 B5:.5 |
    D6:2.5* r:1.5 |
    C6:1 A5:.5 G5:1.5 E5:1 |
    G5:1.5 B5:.5 C6:1.5 A5:.5 |
    F5:1.5 A5:1.5 E6:1 |
    D6:2 r:2 |"""

CTR_A2 = """r:1.5 B3:.75 D4:.75 E4:1 |
    r:.5 G4:1 E4:.75 D4:.75 B3:1 |
    r:4 |
    r:2.25 A3:.25 C4:.5 E4:1 |
    r:1.75 C4:.75 E4:1.5 |
    r:4 |
    r:1.25 Eb4:.75 G4:1 F4:1 |
    r:.5 D4:1 C4:.5 r:2 |"""
CTR_C = fill({
    1: "r:1.25 F4:.75 E4:1 D4:1",
    3: "r:.5 C4:.5 E4:.5 G4:.75 F4:.75 A4:1",
    6: "r:.75 A3:.75 C4:1 D4:1.5",
    7: "r:1.5 C4:.5 E4:.5 G4:1.5",
    8: "r:1.75 E4:.75 D4:.75 C4:.75",
    11: "r:.5 G4:1 E4:.75 D4:.75 E4:1",
    12: "r:1.25 A3:.75 C4:1 E4:.5 r:.5",
    14: "r:.75 D4:.75 C4:1 A3:1.5",
}, 16)

# Rolling two-step break.
BREAK = {'kick': ['X.........x.....', 'X..o......x.....'], 'snare': ['....X..o....X...', '....X.....o.X...'],
         'hat': 'x.o.x.ogx.o.x.oo'}
LIGHT = {'kick': 'x.........x.....', 'stick': '....x.......o...', 'hat': 'o.o.o.o.o.o.o.o.'}
ROLL = {'kick': ['X.......x.x.....', 'X..x......x.....'], 'snare': ['....X..g.x..X..g', '.g..X.......X.gx'],
        'clap': '....o.......o...', 'ride': 'x.o.x.o.x.o.x.o.'}
# Final lap: double-time break.
RUSH = {'kick': ['X....xX....x....', 'X....xX..x.x....'], 'snare': ['..X...X...X...Xg', '..X..gX...X.g.X.'],
        'hat': 'xoxoxoxoxoxoxoxo', 'ride': 'x.x.x.x.x.x.x.x.'}
FILL = {'kick': 'X.........x.....', 'snare': '....x..g.o.gx.xX', 'hat': 'x.o.x.o.x.......'}
FILL2 = {'kick': 'X.......x.......', 'snare': '....x..gx.x.....', 'tom_hi': '...........xx...', 'tom_mid': '.............xX.'}
GROVE = {'tumba': ['X.....x...x.....', 'X.....x.......o.'], 'log_hi': ['...x.....x....x.', '...o..x......x..'],
         'log_lo': '........x.......', 'shaker': 'goxggoxggoxggoxg'}

FLOW = ['A.2.1.3.B.3.4.2.', '0.2.1.4.C.3.1.3.', 'C.1.3.2.E.3.2.1.']
HARP = ['A0123432', 'C3210123']
LOW = ["1:1.5> 1:.5 5:1 1:.5 5:.5", "1:1.5 5:.5 8:.5 5:.5 7:.5 5:.5"]
DRIVE = ["1:.5> 1:.5 8:.5 1:.5 1:.5 1:.5 8:.5 5:.5", "1:.5 8:.5 1:.5 5:.5 1:.5 8:.5 7:.5 5:.5"]
RUN = ["1:1 r:.5 1:1 8:.5' 1:.5 5:.5", "1:1.5 1:1 r:.25 5:.75 7:.5"]


def chorus_lead(fin=False):
    layers = [('flute', 0), ('soloviolin', -3, 0) if fin else ('clarinet', -6, -12)]
    if fin:
        layers.append(('anthem', -10))
    return Layer(*layers, mono=True, gm=73)


def build(v='main'):
    fin = v == 'final'
    s = Song(ID, 143 if fin else 130, 'C4', 'major', TITLE, final=fin, swing=0.08, shift=0 if fin else -2,
             reverb=dict(t60=2.4, damp=0.5), master=dict(dynamics=4.5 if fin else 7, low=0, air=3.0, width=1.2))
    s.part('kit', kit('hybrid' if fin else 'acoustic', {'kick': 2, 'snare': 1}, kick=(-1, 0.4), snare=(0, 0.4)), 'drums', gain=-1, hall=0.1)
    s.part('perc', Kit('acoustic', {'log_hi': 3, 'log_lo': 3}), 'perc', gain=4, solo='colour')
    s.part('fx', Kit('hybrid'), 'fx')
    s.part('bass', Layer(('upright', 0), ('subbass', -6), mono=True, gm=32, loose=0), 'bass', duck=3.5, gain=-1.5)
    s.part('harp', 'harp', 'pluck', pan=-0.4, gain=1, delay=0.1, solo='colour')
    s.part('mallets', 'marimba', 'pluck', pan=0.4, gain=0.5, delay=0.08)
    s.part('chimes', 'ringbronze', 'pluck', pan=0.2, gain=-2, delay=0.15)
    s.part('pad', 'pad', 'pad', gain=3, duck=4)
    s.part('keys', 'piano', 'keys', gain=0)
    s.part('flute', 'bambooflute', 'lead', delay=0.2)
    s.part('clar', 'clarinet', 'lead', gain=1, solo='')
    s.part('lead', chorus_lead(fin), 'lead', delay=0.18, gain=1, solo='lead', eqx=[('peak', 3000, 3, 0.8)])
    s.part('ctr', 'cellopizz' if not fin else 'cellos', 'counter', pan=0.25, gain=1.5)
    s.part('strings', 'violins', 'strings', gain=0)
    s.part('gong', 'gong', 'gong', gain=-2)

    e = curve(fin)
    brk, roll, run = (RUSH, RUSH, DRIVE) if fin else (BREAK, ROLL, RUN)
    i = s.section('Intro', CH_IN, 'The groove starts at once; flute calls in the third bar.', e(0.65))
    a = s.section('A', CH_A, 'Bamboo flute over a soft break and marimba.', e(0.6))
    a2 = s.section("A'", CH_A2, 'The theme again, borrowing from the minor side before the bridge.', e(0.75))
    b = s.section('B', CH_B, 'Clarinet in long notes while the pad opens.', e(0.7))
    c = s.section('C', CH_C, 'The garden lights up: soaring flute over a rolling break.', 1.0)

    i.arp('harp', HARP, 55, 72, 4, 0.75, res=0.5)
    i.arp('mallets', FLOW, 57, 74, 4, 0.7, bars=(0, 2))
    i.drums('perc', GROVE)
    i.play('flute', MEL_IN, vel=0.75)
    i.chords('pad', 52, 69, 4, 0.7)
    i.drums('kit', brk, fill=FILL)
    i.bass('bass', DRIVE if fin else LOW)
    i.hit('fx', 'revcym', 4)

    a.drums('kit', brk, fill=FILL)
    a.hit('kit', 'crash', vel=0.6)
    a.bass('bass', DRIVE if fin else LOW)
    a.arp('mallets', FLOW[::-1], 55, 72, 4, 0.7)
    a.ramp('mallets', 3, bars=(0, 4))
    a.chords('pad', 55, 72, 4, 0.7)
    if not fin:  # the kit steps aside to leave harp and mallets in front
        a.cut(4, 0, 8, only=('kit', 'mallets'))
        a.arp('mallets', FLOW, 57, 74, 4, 0.8, bars=(4, 6))
        a.ramp('mallets', 4, bars=(4, 6))
        a.drums('perc', GROVE, bars=(4, 6))
    a.play('flute', MEL_A)
    a.play('harp', fill({3: 'r:2 A4:.25 C5:.25 E5:.25 F5:.25 A5:1', 7: 'r:2 G4:.25 A4:.25 C5:.25 D5:.25 E5:1'}))

    a2.drums('kit', brk, fill=FILL2)
    a2.drums('perc', GROVE)
    a2.hit('kit', 'crash2', vel=0.7)
    a2.bass('bass', run)
    a2.arp('harp', HARP[::-1], 55, 72, 4, 0.7, res=0.5)
    a2.chords('pad', 50, 67, 4, 0.75)
    a2.play('flute', MEL_A2)
    a2.play('ctr', CTR_A2, vel=0.75)

    b.drums('kit', brk if fin else LIGHT, bars=(0, 4))
    b.drums('kit', brk, bars=(4, 6))
    b.drums('perc', GROVE)
    b.bass('bass', LOW, bars=(0, 4))
    b.bass('bass', run, bars=(4, 8))
    b.note('gong', 0, 4, 'F1', 0.8)
    b.chords('pad', 55, 74, 4, 0.8)
    b.ramp('pad', -6, 0)
    b.arp('mallets', FLOW, 62, 79, 4, 0.65, bars=(4, 8))
    b.play('clar', MEL_B, vel=0.8)
    b.roll('kit', 'snare', 6, 0, 7, 0.3, 0.9)
    for k in range(7):
        b.hit('kit', 'kick', 6, k, 0.8)
    b.hit('fx', 'riser', 4, 0, 0.7, dur=15)
    b.cut(7, 3, 1)
    b.play('harp', 'r:3 G4:.25 A4:.25 B4:.25 D5:.25', bar=7, vel=0.9)

    c.drums('kit', roll, bars=(8, 16), fill=FILL2)
    c.drums('kit', roll, bars=(0, 8), fill=FILL)
    for bar in (0, 8):
        c.hit('kit', 'crash', bar, vel=0.9)
    c.hit('fx', 'impact', vel=0.6)
    c.bass('bass', [run[1], run[0]])
    c.chords('pad', 50, 67, 4, 0.8)
    c.arp('mallets', ['A.1.2.3.E.3.2.1.', 'A.2.1.3.D.2.4.1.'], 50, 67, 4, 0.7, bars=(0, 8))
    c.ostinato('chimes', ['A..1..2...3.2...', '..2..1..A...3...'], 'G4', 'C D E G A', 0.7, bars=(8, 16))
    c.drums('perc', GROVE, bars=(8, 16))
    c.chords('strings', 57, 72, 3, 0.7, bars=(8, 16))
    c.play('lead', MEL_C, vel=0.82)
    c.play('ctr', CTR_C, vel=0.75)
    if fin:
        c.comp('keys', 'X..x..x...x..x..', 55, 69, 3, 0.7, bars=(4, 12), gate=1.5)
        s.start_at('C', 2)
    return s


def stingers(main):
    band = Band(lambda: Layer(('flute', 0), ('clarinet', -6, -12), mono=True), 69, 'strings', 'ringbronze', bass='upright', hand='log_hi')
    return band.stingers(main, build('final'))
