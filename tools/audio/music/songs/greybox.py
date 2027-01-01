"""greybox: 'Test Lap'. Light, tidy electronic groove for the prototype course. Written in D dorian and sounded in C dorian."""
from lib.instruments import Kit, Layer
from lib.song import Song
from songs._common import fill

ID = 'greybox'
TITLE = 'Test Lap'
FINAL = False

CH_A = '| Dm9 | G9 | Dm9 | G9 | Bbmaj9 | Am7 | Gm9 | A7sus4 |'
CH_A2 = '| Dm9 | G9 | Dm9 | G9 | Bbmaj9 | C6 | Dm9 | A7sus4 A7 |'
CH_B = '| Bbmaj9 | C6 | Am7 Dm9 | Gm9 C9 | Bbmaj9 | C6 | Fmaj9 | G9 A7sus4 |'

HEAD = """r:.5 A5:.5' C6:.5' D6:.5 r:.5 F6:.5' D6:.5' r:.5 |
    B5:1 G5:.5' r:2.5 |
    r:.5 A5:.5' C6:.5' E6:.5 r:.5 D6:.5' A5:.5' r:.5 |
    F5:1 D5:.5' r:2.5 |"""
MEL_A = HEAD + """
    r:.5 F5:.5 A5:.5 C6:1.5 A5:.5' r:.5 |
    G5:.75 E5:.75 C5:1 r:1.5 |
    D5:.5' F5:.5' G5:.5 A5:1 G5:.5' r:1 |
    E5:1.5 r:2.5 |"""
MEL_A2 = HEAD + """
    r:.5 F5:.5 A5:.5 D6:1.5 C6:.5' r:.5 |
    C6:.75 A5:.75 G5:1 r:1.5 |
    F5:.5' A5:.5' D6:1 C6:.5' A5:.5' r:1 |
    A5:1 r:1 G5:.5 E5:.5 r:1 |"""
MEL_B = """A5:2 G5:.5 F5:.5 r:1 |
    E5:2 G5:1 r:1 |
    C6:1.5 r:.5 D6:1.5 r:.5 |
    Bb5:1.5 A5:.5 G5:1 r:1 |
    D6:2 C6:.5 A5:.5 r:1 |
    G5:2 C6:1 r:1 |
    A5:1.5 G5:.5 E5:1 r:1 |
    D5:1 F5:1 E5:1 r:1 |"""
ANS = fill({1: "r:2 D5:.25 F5:.25 G5:.5 B5:.5' r:.5", 3: "r:2 A5:.5 F5:.5' D5:.5' r:.5", 5: "r:2.5 E5:.5 G5:.5' A5:.5'",
            7: "r:2 E5:.5' G5:.5' A5:.5' r:.5"})
ANS2 = fill({1: "r:2 G5:.5 A5:.5 B5:.5' r:.5", 3: "r:2 F5:.5' D5:.5' B4:.5' r:.5", 5: "r:2.5 C6:.5 A5:.5' G5:.5'"})

BEAT = {'kick': 'X...x...X...x...', 'snap': '....x.......x...', 'hat': '..x...x...x...xo'}
SOFT = {'kick': 'x...x...x...x...', 'snap': '....o.......o...', 'hat': '..o...o...o...o.'}
BASS = ["r:.5 1:.5' r:.5 1:.5' r:.5 8:.5' r:.5 1:.5'", "r:.5 1:.75 r:.75 5:.5' r:.5 7:.5' 8:.5' 5:.5'"]
SEQ = ['A.1.2.1.B.2.3.2.', '0.2..1.3C.2..1.2', 'C..1.2..D..2.1.3']


def build(v='main'):
    s = Song(ID, 128, 'D4', 'dorian', TITLE, shift=-2, reverb=dict(t60=1.5), master=dict(dynamics=5, low=-2, air=1.5))
    s.part('kit', Kit('electro', {'kick': -4}), 'drums', gain=-3, eqx=[('hp', 50), ('ls', 60, -3), ('peak', 100, 3, 1.0)])
    s.part('bass', Layer((('synthbass', dict(cut=500, s=0.5)), 0), ('subbass', -12), mono=True, gm=38), 'bass', gain=-4, eqx=[('ls', 60, -3), ('peak', 110, 3, 1.0)])
    s.part('seq', ('arp', dict(cut=1800, d=0.18)), 'pluck', pan=-0.3, delay=0.2, gain=3)
    s.part('keys', 'epiano', 'keys', pan=0.3, gain=3)
    s.part('marimba', 'marimba', 'pluck', pan=0.4, gain=2, delay=0.15)
    s.part('lead', Layer(('recorder', 0), (('lead', dict(cut=1500, res=0.1)), -12), mono=True, gm=74), 'lead',
           gain=-1.5, delay=0.2)

    a = s.section('A', CH_A, 'Short recorder phrases answered by marimba.', 0.75)
    a2 = s.section("A'", CH_A2, 'The phrases again with off-beat keys.', 1.0)
    b = s.section('B', CH_B, 'Longer notes in a softer groove.', 0.7)
    for sec, text in ((a, MEL_A), (a2, MEL_A2), (b, MEL_B)):
        sec.drums('kit', SOFT if sec is b else BEAT, fill={'kick': 'X...x...........', 'snap': '....x...x.x.x.xx'})
        sec.bass('bass', BASS)
        sec.play('lead', text, vel=0.75)
    a.arp('seq', SEQ, 50, 65, 4, 0.7)
    a.play('marimba', ANS)
    a2.arp('seq', SEQ[::-1], 50, 65, 4, 0.7)
    a2.comp('keys', '..x-..x-..x-..x-', 48, 62, 3, 0.7)
    a2.play('marimba', ANS2)
    b.chords('keys', 50, 65, 4, 0.7)
    b.arp('marimba', ['..1...2...3...2.', '3.......2...1...'], 55, 70, 4, 0.7)
    return s
