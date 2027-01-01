"""skyline-glide: 'Skyline Leap'. Cinematic finale: driving streets, a long open flight, full orchestra to land.
Written in C and sounded in B major."""
from lib.instruments import Kit, Layer
from lib.song import Song
from songs._common import Band, curve, fill

ID = 'skyline-glide'
TITLE = 'Skyline Leap'
MOOD = 'skyline'

CH_IN = '| C | C | Ab | Bb |'
CH_A = '| Am | F | C | G | Am | Fadd9 | Dm9 | Gsus4 G |'
CH_B = '| Fmaj9 | G/F | Em7 | Am9 | Abmaj7 | Bbadd9 | F/G | G |'
CH_SKY = """| Fmaj9 | % | Cadd9/E | % |
            | Abmaj7#11 | % | Bbadd9 | % |
            | Fmaj7#11 | G6 | F/A | G |"""
CH_C = """| Am | F | C | G |
          | Am | Fadd9 | Dm9 | Gsus4 G |
          | Ab | Bb | Cadd9 | Em7 Am7 |
          | Fadd9 | Dm9 G | Cadd9 | Gsus4 G |"""

# Horn theme on the streets.
MEL_A = """E4:1.5> A4:.5 B4:1 A4:1 |
    G4:.5 F4:.5 E4:.5 C4:1.5 r:1 |
    E4:1.5> G4:.5 C5:2 |
    B4:2 G4:1 r:1 |
    E4:1.5> A4:.5 C5:1.5 B4:.5 |
    C5:2 A4:1 r:1 |
    F4:1 A4:1 D5:1.5 C5:.5 |
    D5:2.5 r:1.5 |"""

MEL_B = """A4:3 G4:.5 A4:.5 |
    B4:3 r:1 |
    B4:2 D5:1 E5:1 |
    C5:3 r:1 |
    C5:2 Eb5:2 |
    D5:2 F5:2 |
    C5:2 D5:2 |
    D5:3 r:1 |"""

# Flight: wide intervals and long held notes.
MEL_SKY = """C6:3* A5:1 |
    E6:3 r:1 |
    D6:2 E6:1 G6:1 |
    E6:3 r:1 |
    Eb6:2 C6:1 D6:1 |
    G6:3 r:1 |
    F6:2 D6:1.5 C6:.5 |
    D6:3.5 r:.5 |
    A5:1 E6:3* |
    D6:3 B5:1 |
    C6:4- |
    B5:3? r:1 |"""

# Home: the horn theme returns an octave up, then turns toward the major.
MEL_C = """Eb5:.75> Ab5:.75 G5:.5 Eb5:2 |
    F5:1.5 Bb5:.5 F5:1 r:1 |
    E5:.75 G5:.75 C6:2.5>* |
    B5:1.5 G5:.5 A5:2 |
    A5:1.5 G5:.5 F5:1 E5:1 |
    D5:1 E5:.5 F5:.5 G5:2 |
    C5:3* r:1 |
    r:2 G4:.5 A4:.5 B4:.5 D5:.5 |"""

CTR_A = fill({1: "r:2 A4:.75 G4:.75 F4:.5", 3: "r:2.5 D5:.5 B4:1", 5: "r:2.25 C5:.75 A4:1",
              6: "r:.5 D5:.75 C5:.75 A4:2"})
CTR_SKY = fill({1: "r:1 C4:.5 E4:1.5 F4:1", 3: "r:1.5 G4:1 E4:1.5", 5: "r:.5 Eb4:1 C4:1.5 D4:1",
                7: "r:1 F4:1.5 G4:.5 F4:1", 10: "r:1.5 A3:1 C4:1.5"}, 12)
CTR_C = fill({3: "r:.75 G4:.75 E4:1.5 C4:1", 6: "r:1.5 G4:.75 E4:.75 D4:.5 E4:.5"})

# Motor rhythm of the low strings and the big drums.
MOTOR = ["1:.5> 1:.5' 8:.5' 1:.5' 1:.5> 1:.5' 5:.5' 1:.5'", "1:.75> 1:.75> 1:.5' 8:.5' 1:.5' 5:.5' 8:.5'"]
PULSE = ["1:.5> 1:.5 8:.5 1:.5 1:.5> 1:.5 8:.5 5:.5", "1:1> 1:.5 1:.5 1:.5 8:.5 1:.5 5:.5"]
BIG = {'taiko': ['X.......X..x....', 'X.....x.X.....x.'], 'tom_lo': ['...x..x.....x...', '...x.......x..x.'],
       'gran': 'x...............'}
DRIVE = {'kick': ['X.....x.X.......', 'X.....x.X..x....'], 'snare2': ['........X.......', '........X.....xx'],
         'ride': 'x...o...x...o...'}
FULL = {'kick': ['X..x....X..x....', 'X..x....X.x.....'], 'snare2': '....X.......X...', 'snare': ['..............gx', '.......o.......x'],
        'ride': 'x.o.x.o.x.o.x.o.'}
SPRINT = {'kick': 'X...X...X...X...', 'snare2': '....X.......X...', 'clap': '....x.......x...', 'ohat': '..x...x...x...x.'}
FLOAT = {'kick': 'x...............', 'tom_lo': '..............oo'}
FILL = {'kick': 'X.....x.........', 'tom_hi': '......xx........', 'tom_mid': '........x.x.....', 'tom_lo': '............x.xX'}
FILL2 = {'snare2': 'X..X..X.x.x.....', 'tom_mid': '..........xx....', 'tom_lo': '............XXXX', 'kick': 'X.....X.....X.X.'}
GALLOP = ['A.11C.11D.21C.11', 'A.12D.21E.32C.21', 'C.21A.12D.32E.32']
SWELL = ['A.1.2.3.E.5.4.3.', 'F.4.3.2.C.3.4.5.']


def hero(fin=False):
    """Trumpets over horns an octave below, with violins doubling the top."""
    return Layer(('trumpet', 0, 0, 0.15, (55, 86)), ('leadhorn', -2, -12, -0.25, (43, 77)),
                 ('violins', -3 if fin else -6, 12 if fin else 0, 0, (55, 96)), mono=True, gm=56, loose=0.01, range=(55, 86))


def soar():
    return Layer(('soloviolin', 0), ('violins', -4, -12), ('flute', -9, 0, 0.2, (67, 96)), mono=True, gm=48, loose=0.008)


def build(v='main'):
    fin = v == 'final'
    s = Song(ID, 152 if fin else 136, 'C4', 'major', TITLE, final=fin, shift=1 if fin else -1, tail=5,
             reverb=dict(t60=2.8, damp=0.45), master=dict(dynamics=5 if fin else 9, low=-2, air=3, width=1.0))
    s.part('kit', Kit('hybrid', {'kick': -3}), 'drums', gain=-3, hall=0.1)
    s.part('war', Kit('acoustic', {'taiko': 2, 'gran': -3, 'tom_lo': 2}), 'drums', gain=-4.5, hall=0.3, eq=[('hp', 35), ('peak', 350, -4)])
    s.part('fx', Kit('hybrid'), 'fx')
    s.part('bass', Layer(('synthbass', -2), ('subbass', -8), mono=True, gm=38, loose=0), 'bass', duck=4, gain=-3.5)
    s.part('celli', 'cellos', 'strings', pan=0.35, gain=3, hall=0.2)
    s.part('spic', 'violins', 'strings', pan=-0.35, gain=1, hall=0.25)
    s.part('harp', 'harp', 'pluck', pan=0.3, delay=0.1)
    s.part('bells', 'ringbronze', 'pluck', pan=-0.3, gain=-1, delay=0.12)
    s.part('horns', Layer(('leadhorn', 0), ('trombone', -6, 0, 0.3, (40, 70)), mono=True, gm=60), 'lead', delay=0.08, gain=1.5, solo='lead', eqx=[('peak', 2500, 3, 0.8)])
    s.part('flight', soar(), 'lead', delay=0.2, hall=0.4, solo='')
    s.part('lead', hero(fin), 'lead', delay=0.08, hall=0.3, solo='', gain=2.5, eqx=[('peak', 2800, 2, 0.8)])
    s.part('ctr', 'violins', 'counter', gain=1.5, pan=-0.25)
    s.part('low', Layer(('horn', 0, 0, -0.2), ('trombone', -3, 0, 0.3, (40, 70)), gm=60, loose=0.012), 'horns', gain=0)
    s.part('pad', 'supersaw', 'pad', duck=6, gain=-1)
    s.part('choir', ('warmpad', dict(cut=1600, a=0.6)), 'pad', gain=2, duck=2)

    e = curve(fin)
    i = s.section('Intro', CH_IN, 'War drums and low strings launch from the first beat.', e(0.85))
    a = s.section('Streets', CH_A, 'French horns state the theme over driving strings.', e(0.7))
    b = s.section('Climb', CH_B, 'The harmony darkens and rises toward the launch.', e(0.8))
    k = s.section('Flight', CH_SKY, 'Open sky: half-time, long string lines and wide chords.', e(0.7))
    c = s.section('Home', CH_C, 'Full orchestra restates the horn theme and turns it home.', 1.0)

    i.drums('war', BIG, vary=False)
    i.drums('kit', DRIVE, fill=FILL)
    i.hit('kit', 'crash')
    i.hit('fx', 'impact', vel=0.7)
    i.bass('bass', PULSE)
    i.bass('celli', MOTOR, low='E2', high='D#3')
    i.chords('low', 48, 64, 3, 0.9, bars=(2, 4))
    i.arp('spic', ['A.11B.11C.21B.11', 'B.12C.21C.12B.21'], 72, 86, 3, 0.75)

    a.drums('war', BIG, vel=0.85, vary=False)
    a.drums('kit', FULL if fin else DRIVE, fill=FILL)
    a.hit('kit', 'crash2', vel=0.8)
    a.bass('bass', PULSE)
    a.bass('celli', MOTOR, low='E2', high='D#3')
    a.arp('spic', ['A..1..2.C..1..2.', '0..2..3.B..2....'], 74, 88, 3, 0.7, bars=(4, 8))
    a.play('horns', MEL_A, vel=0.85)
    a.play('ctr', CTR_A, tr=12, vel=0.75)

    b.drums('kit', FULL, bars=(0, 6))
    b.drums('war', BIG)
    b.hit('kit', 'crash', vel=0.85)
    b.bass('bass', PULSE)
    b.bass('celli', MOTOR, low='E2', high='D#3')
    b.comp('low', ['X-----x-........', 'X-----..x-..x-..'], 46, 60, 3, 0.75)
    b.play('horns', MEL_B, vel=0.9)
    b.chords('pad', 50, 65, 3, 0.8, bars=(4, 8))
    b.roll('kit', 'snare', 6, 0, 6, 0.35, 1.0)
    b.hit('fx', 'riser', 4, 0, 0.8, dur=14)
    b.cut(7, 2, 2)
    b.play('flight', 'r:2 D5:.5 G5:.5 B5:1', bar=7, vel=0.75)

    k.hit('fx', 'impact', vel=0.8)
    k.hit('kit', 'crash2', vel=0.9)
    k.hit('war', 'gran', vel=1.0)
    k.drums('kit', FLOAT, bars=(0, 8))
    k.drums('war', {'taiko': ['X.......x.......', '........x...x...']} if fin else {'taiko': 'o.......o.......'}, bars=(0, 10))
    k.drums('kit', DRIVE, bars=(8, 12), fill=FILL2)
    k.bass('bass', ["1:4", "1:2.5 r:.5 5:1"], bars=(0, 8))
    k.bass('bass', PULSE, bars=(8, 12))
    k.chords('choir', 52, 72, 4, 0.8)
    k.arp('harp', SWELL, 55, 72, 4, 0.7)
    k.ostinato('bells', ['A.....2...1.....', '..3.....2...1...'], 'G4', None, 0.65, bars=(4, 10))
    k.play('flight', MEL_SKY, vel=0.8)
    k.play('ctr', CTR_SKY, tr=12, vel=0.7)
    k.bass('celli', MOTOR, low='E2', high='D#3', bars=(10, 12))
    k.hit('fx', 'riser', 10, 0, 0.8, dur=8)

    beat = SPRINT if fin else FULL
    c.drums('kit', beat, bars=(0, 8), fill=FILL)
    c.drums('kit', beat, bars=(8, 16), fill=FILL2)
    c.drums('war', BIG, vel=0.9)
    for bar in (0, 4, 8, 12):
        c.hit('kit', 'crash2' if bar % 8 else 'crash', bar)
    c.hit('fx', 'impact', vel=0.8)
    c.bass('bass', PULSE[::-1])
    c.bass('celli', MOTOR[::-1], low='E2', high='D#3')
    c.chords('pad', 50, 67, 4, 0.8)
    c.comp('low', ['X-------........', 'X--.....x-......'], 48, 62, 3, 0.85 if fin else 0.75, bars=(0, 16) if fin else (8, 16))
    c.arp('spic', GALLOP, 57, 69, 3, 0.7, bars=(4, 8))
    c.play('lead', MEL_A, tr=12, vel=0.88)
    c.play('lead', MEL_C, bar=8, vel=0.88)
    c.play('ctr', CTR_A, vel=0.75)
    c.play('ctr', CTR_C, bar=8, vel=0.75)
    c.ramp('celli', -2, bars=(0, 16))
    if fin:  # the last stretch turns into a sprint under a racing arpeggio
        s.part('seq', ('arp', dict(cut=2600)), 'pluck', gain=1, delay=0.15)
        c.arp('seq', ['A1234321A1234321', 'C2345432C2345432'], 60, 74, 4, 0.75)
        s.start_at('Home', 2)
    return s


def stingers(main):
    band = Band(hero, 60, 'brass', 'ringbronze', hits=('taiko', 'snare2', 'crash'), hand='tom_lo')
    return band.stingers(main, build('final'))
