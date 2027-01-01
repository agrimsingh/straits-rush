"""results: 'Cool Down'. Unhurried trio for the results screen, in A major like the finish stingers.
Written in G."""
from lib.instruments import Kit
from lib.song import Song

ID = 'results'
TITLE = 'Cool Down'
FINAL = False

CH_A = '| Gmaj9 | Bm7 E9 | Am9 | D13sus4 D9 | Gmaj9 | Em9 A9 | Am9 | D13 Cm6 |'
CH_B = '| Cmaj9 | Bm7 E7b9 | Am9 | D9 Gmaj9 | Cmaj9 | F9 | Bm7 Em9 | Am9 D13 |'

MEL_A = """D5:.75 G5:.25 A5:1.5 E5:.5 D5:1 |
    r:1 B4:.5 A4:.5 G#4:1.5 r:.5 |
    G4:1 C5:.5 E5:1.5 D5:.5 C5:.5 |
    A4:2 r:2 |
    B4:1 D5:.5 F#5:1.5 E5:.5 D5:.5 |
    G5:2 E5:1 r:1 |
    r:.5 C5:.5 E5:.5 G5:1 E5:1.5 |
    F#5:1.5 r:1 A4:.5 C5:.5 Eb5:.5 |"""
MEL_B = """E5:2.5 D5:.5 B4:1 |
    A4:2 G#4:1 r:1 |
    A4:.75 D5:.25 E5:1.5 G5:.5 E5:1 |
    F#5:2 r:2 |
    G5:2 E5:.5 D5:.5 C5:1 |
    Eb5:2 D5:1 r:1 |
    D5:1.5 F#5:.5 E5:2 |
    C5:1.5 B4:.5 A4:1 r:1 |"""

CH_C = '| Em9 | A13 | Dmaj7 | Bm7 | Gmaj7 | C#m7b5 F#7 | Bm7 E9 | Am9 D9 |'
MEL_C = """r:1 B4:.5 D5:.5 F#5:2 |
    E5:1.5 C#5:.5 B4:1 r:1 |
    A4:1 C#5:1 E5:1.5 D5:.5 |
    D5:2.5 r:1.5 |
    r:.5 B4:.5 D5:1 G5:2 |
    E5:2 C#5:1 r:1 |
    D5:1.5 B4:.5 G#4:1.5 B4:.5 |
    C5:2 A4:1 r:1 |"""

WALK = ["1:1.5 r:.5 5:1 3:.5 b:.5", "1:1 3:1 5:1.5 a:.5", "1:2 5:1.5 a:.5"]
BOX = {'cajon': ['x.....o...x.....', 'x.........x.....'], 'cajon_slap': ['....o.......o..g', '....o.......o...'],
       'cabasa': 'o.x.o.x.o.x.o.x.'}


def build(v='main'):
    s = Song(ID, 108, 'G3', 'major', TITLE, shift=2, reverb=dict(t60=1.8),
             master=dict(dynamics=3, low=0, air=0.5, carve=1.0, width=0.8))
    s.part('kit', Kit('acoustic', {'cabasa': -4}), 'perc', gain=2)
    s.part('bass', 'upright', 'bass', gain=-4, duck=0)
    s.part('piano', 'piano', 'keys', pan=-0.25, gain=3, duck=0, chorus=0)
    s.part('solo', 'piano', 'lead', gain=0.5, delay=0.05, pan=0.1)
    s.part('clar', 'clarinet', 'lead', gain=-1.5, delay=0.08)
    s.part('pad', 'violins', 'strings', gain=-4, duck=0)

    a = s.section('A', CH_A, 'Clarinet recalls the shared motif over easy piano chords.', 0.9)
    b = s.section('B', CH_B, 'Piano takes the melody, with low strings.', 1.0)
    c = s.section('C', CH_C, 'A detour through the relative minor before heading home.', 0.95)
    for sec in (a, b, c):
        sec.drums('kit', BOX)
        sec.bass('bass', WALK)
        sec.comp('piano', ['x---......o-....', '..x---....o.....'], 50, 64, 4, 0.6)
    a.play('clar', MEL_A, tr=-12, vel=0.75)
    c.play('clar', MEL_C, tr=-12, vel=0.75)
    b.play('solo', MEL_B, vel=0.8)
    b.chords('pad', 55, 70, 3, 0.55, bars=(4, 8))
    return s
