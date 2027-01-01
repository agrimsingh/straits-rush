"""roam: 'Lepak Cruise'. Warm, unhurried music for driving around the city, soft enough to sit under ambience.
Written in C and sounded in Eb major."""
from lib.instruments import Kit, Layer
from lib.song import Song
from songs._common import fill, kit

ID = 'roam'
TITLE = 'Lepak Cruise'
FINAL = False

CH_IN = '| Fmaj7 | Em7 | Dm7 | G9sus4 |'
CH_A = '| Cmaj7 | Am7 | Fmaj7 | G6 | Cmaj7/E | A7 | Dm9 | G13 |'
CH_B = '| Abmaj7 | Bb6 | Gm7 | C7 | Fmaj7 | Fm6 | Em7 Am7 | Dm7 G7 |'
CH_C = '| Fmaj7 | G/F | Em7 | Am7 | Dm7 | G6 | Cmaj7 | C7 |'
CH_OUT = '| Fmaj7 | Em7 | Dm7 | G9sus4 |'

MEL_A = """r:1 E4:.5 G4:.5 B4:2 |
    A4:1.5 G4:.5 E4:1 r:1 |
    r:.5 C4:.5 E4:.5 F4:.5 A4:2 |
    G4:2.5 r:1.5 |
    r:1 G4:.5 B4:.5 D5:1.5 C5:.5 |
    C#5:1.5 A4:.5 G4:1 r:1 |
    F4:1 A4:1 E5:1.5 D5:.5 |
    B4:2.5 r:1.5 |"""
MEL_A2 = """r:1 E4:.5 G4:.5 B4:1.5 D5:.5 |
    C5:2 A4:1 r:1 |
    r:.5 A4:.5 G4:.5 E4:.5 C4:2 |
    D4:2 r:2 |
    r:1 E4:.5 G4:.5 C5:2 |
    B4:1 A4:1 G4:1.5 r:.5 |
    F4:1.5 E4:.5 D4:1 F4:1 |
    E4:2 r:2 |"""
MEL_B = """C5:3 Bb4:.5 G4:.5 |
    F4:2 G4:1 r:1 |
    r:1 Bb4:1 A4:1 G4:1 |
    E4:2.5 r:1.5 |
    A4:2 C5:1 E5:1 |
    D5:2 C5:1 r:1 |
    B4:1.5 G4:.5 A4:2 |
    F4:1.5 r:.5 G4:1 r:1 |"""
MEL_C = """A4:1.5 C5:.5 E5:2 |
    D5:2 B4:1 r:1 |
    G4:1.5 B4:.5 D5:2 |
    C5:2.5 r:1.5 |
    r:.5 F4:.5 A4:1 C5:1.5 A4:.5 |
    B4:1.5 D5:.5 E5:1 r:1 |
    E5:2 D5:1 B4:1 |
    Bb4:2 r:2 |"""
MEL_OUT = fill({0: "A4:2 G4:1 E4:1", 1: "G4:2.5 r:1.5"}, 4)
CTR = fill({1: "r:2.5 C5:.5 E5:1", 3: "r:1.5 D5:1 B4:1.5", 5: "r:2.5 E5:.5 C#5:1", 7: "r:2 D5:.5 B4:.5 G4:1"})
CTR_C = fill({1: "r:2.5 G5:.5 D5:1", 3: "r:2 E5:1 C5:1", 7: "r:2 G5:.5 E5:.5 C5:1"})

BEAT = {'kick': ['x.........o.....', 'x.......o.......'], 'stick': ['....x.......x...', '....x.......x...'],
        'hat': '..g...g...g...g.'}
HANDS = {'shaker': 'g.o.g.o.g.o.g.o.', 'conga': ['......o.......x.', '......o.....o.x.'], 'tumba': 'x...............'}
BASS = ["1:1.5 r:.5 5:1 1:.5 r:.5", "1:2 r:.5 5:.5 7:.5 a:.5", "1:1.5 1:.5' r:1 5:.5 3:.5"]
KEYS = ['x-----....o---..', '..x---......o-..']


def build(v='main'):
    s = Song(ID, 102, 'C4', 'major', TITLE, shift=3, swing=0.18, reverb=dict(t60=2.0, damp=0.65),
             master=dict(dynamics=3.5, low=-1, air=1.5, carve=1.5, margin=4, width=0.95))
    s.part('kit', kit('acoustic', {'hat': -5, 'kick': -2}, kick=(-1, 0.3)), 'drums', gain=-7,
           eqx=[('peak', 3000, -3)])
    s.part('perc', Kit('acoustic', {'shaker': -3}), 'perc', gain=0)
    s.part('bass', 'bass', 'bass', gain=-4.5, duck=1.5, eqx=[('hp', 45)])
    s.part('keys', 'epiano', 'keys', pan=0.25, gain=1, duck=1)
    s.part('gtr', 'guitar', 'guitar', pan=-0.35, gain=-1, cab=0, duck=1, eq=[('hp24', 160), ('lp', 4500)])
    s.part('pad', ('warmpad', dict(cut=1200, a=0.8)), 'pad', gain=0, duck=1.5)
    s.part('lead', Layer(('guitar', 0), ('vibes', -9), gm=26, mono=True), 'lead', gain=0.5, delay=0.12, hall=0.3,
           eqx=[('lp', 7000)], solo='lead')
    s.part('vibes', Layer(('vibes', 0), ('marimba', -8), gm=11), 'lead', gain=-0.5, delay=0.1, hall=0.35, eqx=[('lp', 6000)], solo='')
    s.part('ctr', 'vibes', 'counter', pan=0.3, gain=0, eqx=[('lp', 4000)])

    i = s.section('Intro', CH_IN, 'Electric piano and bass roll out.', 0.7)
    a = s.section('A', CH_A, 'Clean guitar melody over a lazy beat.', 0.85)
    b = s.section('B', CH_B, 'Vibes wander through borrowed chords.', 0.8)
    a2 = s.section("A'", CH_A, 'The guitar returns with a varied line and vibes replies.', 0.9)
    c = s.section('C', CH_C, 'The warmest stretch, with pad and hand drums.', 1.0)
    o = s.section('Out', CH_OUT, 'Settles back toward the start.', 0.75)

    for sec in s.sections:
        sec.drums('kit', BEAT if sec not in (i, o) else {'kick': 'o...............', 'stick': '....o.......o...'})
        sec.bass('bass', BASS)
        sec.comp('keys', KEYS, 50, 65, 4, 0.6)
    for sec in (i, a2, c, o):
        sec.arp('gtr', ['0.2.1.3.', '0.2.3.1.'], 47, 62, 4, 0.6, res=0.5, gate=1.5)
    for sec in (b, c):
        sec.chords('pad', 50, 67, 4, 0.7)
        sec.drums('perc', HANDS, vel=0.8)
    a.play('lead', MEL_A, vel=0.75)
    b.play('vibes', MEL_B, vel=0.75)
    a2.play('lead', MEL_A2, vel=0.75)
    a2.play('ctr', CTR, vel=0.65)
    c.play('lead', MEL_C, vel=0.8)
    c.play('ctr', CTR_C, vel=0.65)
    o.play('lead', MEL_OUT, vel=0.7)
    return s
