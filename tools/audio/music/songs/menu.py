"""menu: 'Harbour Lights'. Laid-back but buoyant live-band funk built on the shared motif.
Written in C and sounded in A major, the key of the global stingers."""
from lib.instruments import Kit, Layer
from lib.song import Song

ID = 'menu'
TITLE = 'Harbour Lights'
FINAL = False

CH_IN = '| Cadd9 | Cadd9 | Fmaj9 | G13sus4 |'
CH_A = '| Cadd9 Fmaj9 | Cadd9 | Am9 D9 | G13sus4 G13 | Cadd9 Fmaj9 | Em7 A7b9 | Dm9 | G13sus4 G13 |'
CH_A2 = '| Cadd9 Fmaj9 | Cadd9 | Am9 D9 | G13sus4 G13 | Fmaj9 | Fm6 Bb9 | Em7 A7b9 | Dm9 G13 |'
CH_B = '| Abmaj9 | Bb6 | Gm7 C9 | Fmaj9 | Abmaj9 | Bb6 | Dm9 | G13sus4 G7b9 |'
CH_C = '| Fmaj9 | G6/F | Em7 | Am9 | Dm9 | G13 | Cadd9 Fm6 | Cmaj9 G13sus4 |'

# Sax melody. The first bar is the shared call.

MEL_A = """C4:.75> F4:.25 G4:1.5 D5:.5 C5:1 |
    ~:1.5 A4:.5 G4:.5 E4:.5 r:1 |
    E4:.75> A4:.25 C5:1.5 B4:.5 A4:.5 F#4:.5 |
    G4:1.5 F4:.5 E4:1 r:1 |
    C4:.75> F4:.25 G4:1.5 D5:.5 C5:1 |
    D5:.75 B4:.75 G4:.5 A4:1 Bb4:.5 A4:.5 |
    F4:.75 A4:.75 E5:1.5 D5:.5 C5:.5 |
    C5:1.5 A4:.5 B4:1 r:1 |"""
MEL_A2 = """C4:.75> F4:.25 G4:1.5 D5:.5 C5:1 |
    ~:1 G4:.25 A4:.25 C5:1 A4:.5 r:1 |
    E4:.75> A4:.25 C5:1.5 D5:.5 C5:.5 A4:.5 |
    A4:1.5 G4:.5 B4:1 r:1 |
    C5:.75> A4:.25 G4:.5 E4:1.5 G4:.5 A4:.5 |
    Ab4:1.5 G4:.5 F4:.5 Ab4:.5 G4:1 |
    G4:.75 B4:.75 D5:.5 C#5:1 A4:.5 G4:.5 |
    F4:1 A4:1 B4:1.5 r:.5 |"""
MEL_B = """C5:2.5* Bb4:.5 G4:1 |
    G4:1.5 F4:1.5 r:1 |
    r:.5 D4:.5 G4:.5 Bb4:.5 A4:1 G4:.5 E4:.5 |
    A4:3* r:1 |
    Eb4:.75> Ab4:.25 Bb4:1.5 C5:.5 Eb5:1 |
    D5:1.5 C5:1.5 r:1 |
    r:.5 F4:.5 A4:.5 C5:.5 E5:1.5> D5:.5 |
    C5:1.5 D5:.5 B4:1.5 r:.5 |"""
MEL_C = """C5:.75> F5:.25 G5:1.5 A5:.5 G5:1 |
    r:.5 D5:.5 G5:.75 A5:.75 B5:1 r:.5 |
    B5:.75> G5:.25 E5:1.5 G5:.5 D5:1 |
    C5:1.5 B4:.5 A4:1 r:1 |
    A4:.75> D5:.25 E5:1.5 F5:.5 A5:1 |
    G5:.75> A5:.75 B5:1> A5:.5 G5:1 |
    C6:2* Ab5:1.5 G5:.5 |
    G5:2 r:2 |"""
ANS_A = """r:4 |
    r:3 E5:.25 G5:.25 A5:.5' |
    r:4 |
    r:3 D5:.25 E5:.25 G5:.5' |
    r:4 |
    r:4 |
    r:4 |
    r:3 G5:.5' D5:.25 E5:.25 |"""
ANS_A2 = """r:4 |
    r:3 G5:.5' E5:.25 G5:.25 |
    r:4 |
    r:3 B4:.25 D5:.25 G5:.5' |
    r:4 |
    r:4 |
    r:4 |
    r:4 |"""
CTR_A2 = """r:1.25 E4:.5 G4:.5 F4:1.25 E4:.5 |
    r:.25 G4:.5 A4:.75 G4:1 r:1.5 |
    r:1.25 C4:.75 D4:1 F#4:1 |
    F4:.75 r:.25 E4:1 D4:1 r:1 |
    r:1.5 A4:.75 G4:.25 E4:1.5 |
    r:.75 F4:.75 Ab4:.5 F4:1 D4:1 |
    r:1 G4:1 E4:.75 G4:.25 E4:1 |
    r:.5 C4:.5 D4:1 F4:.75 E4:.25 D4:1 |"""
CTR_B = """r:1 Eb4:.5 F4:.5 G4:1 r:1 |
    r:1.75 D4:.25 C4:.5 D4:.5 r:1 |
    r:4 |
    r:4 |
    r:1.25 C4:.75 Eb4:1 G4:1 |
    r:4 |
    r:2.25 C4:.75 E4:1 |
    r:4 |"""
CTR_C = """r:1 F4:.5 C5:.75 D5:.25 C5:1 A4:.5 |
    r:4 |
    r:1.25 G4:.75 B4:1.5 G4:.5 |
    r:4 |
    r:1 A4:.75 C5:.75 D5:1 r:.5 |
    r:4 |
    r:.75 G4:.5 A4:.75 C5:1.5 D5:.5 |
    r:4 |"""
FL_IN = """C5:.75 F5:.25 G5:1.5% D6:.5 C6:1, |
    ~:1 r:3 |
    r:1 A5:.5 C6:.5 D6:1& C6:1 |
    A5:1 G5:.5 F5:.5 G5:1.5 r:.5 |"""

GROOVE = {'kick': ['X......x..X.....', 'X..o......X..o..'], 'snare': ['....X..g.g..X...', '....X.......X..g'],
          'hat': 'x.o.x.o.x.o.x.oo'}
LIGHT = {'kick': 'X......x..x.....', 'stick': '....x.......x...', 'hat': 'o.o.o.o.o.o.o.o.'}
DRIVE = {'kick': ['X......xX.x.....', 'X..x......X.x...'], 'snare': ['....X..g.g..X...', '.g..X..g....X.g.'],
         'clap': '....o.......o...', 'ride': 'x.o.x.o.x.o.x.o.'}
FILL = {'kick': 'X......x........', 'snare': '....X..gx.o.x.xX', 'hat': 'x.o.x.o.........'}
FILL2 = {'kick': 'X......xX.....x.', 'snare': '....X..gx.......', 'tom_hi': '.........xx.....',
         'tom_mid': '...........xx...', 'tom_lo': '.............x.X'}
HANDS = {'dum': ['X.....x...x.....', 'X..x......x.....'], 'tak': ['...x....x....x.x', '......x.x...xx.o']}
CALL_L, CALL_R = 'A..1B...C..2B...', '..D.3.E5..E4.D.5'
CALL_L2, CALL_R2 = 'C.2...1.B...1.2.', '..5.E5...5D5...E'
PENT = 'C D E G A'

B1 = ["1:1.5> r:.25 8:.25' r:.5 1:.75 5:.5' 7:.25", "1:.75> 1:.5' r:.75 1:.5> 5:.5 8:.5' a:.5"]
B2 = ["1:1> r:.75 1:.25' 1:.5 5:.5 r:.25 7:.25 8:.5'", "1:1.5 5:.25' r:.25 1:1 3:.5 b:.5"]
KEYS = ['X---..x-...o-...', '..x--...X--...o.']
GTR = ['.m.x..m.x-.m.x..', '..x-..m..mx.m.x-']


def interlock(sec, bars, alt=False, boost=0):
    sec.ostinato('metalL', CALL_L2 if alt else CALL_L, 'C5', PENT, 0.8, bars=bars)
    sec.ostinato('metalR', CALL_R2 if alt else CALL_R, 'C4', PENT, 0.75, bars=bars)
    if boost:
        sec.ramp('metalL', boost, bars=bars)
        sec.ramp('metalR', boost, bars=bars)


def build(v='main'):
    s = Song(ID, 123, 'C4', 'major', TITLE, swing=0.16, shift=-3, reverb=dict(t60=1.6),
             master=dict(dynamics=7, carve=1.0, margin=5, air=0.5, low=1.5))
    s.part('kit', Kit('acoustic'), 'drums', gain=-0.5)
    s.part('perc', Kit('acoustic'), 'perc', gain=1.5)
    s.part('bass', 'bass', 'bass', duck=2.5)
    s.part('keys', 'fmpiano', 'keys', pan=0.35, gain=1)
    s.part('gtr', 'acguitar', 'guitar', pan=-0.45, gain=1)
    s.part('sax', 'tenorsax', 'lead', gain=1.5)
    s.part('flute', 'bambooflute', 'lead', gain=-1)
    s.part('lead', Layer(('trumpet', 0), ('saxstab', -5, -12, 0.3, (46, 74)), mono=True, gm=56), 'lead', gain=1.5)
    s.part('horns', 'brass', 'horns')
    s.part('cellos', 'cellos', 'counter', pan=-0.3, gain=3)
    s.part('strings', 'violins', 'strings')
    s.part('metalL', 'metallophone', 'pluck', pan=0.5, delay=0.05)
    s.part('metalR', 'bonang', 'pluck', pan=-0.5, delay=0.05)
    s.part('gong', 'gong', 'gong')

    i = s.section('Intro', CH_IN, 'The motif on bamboo flute over interlocking metal.', 0.6)
    a = s.section('A', CH_A, 'Tenor sax spins the motif into a full theme.', 0.7)
    a2 = s.section("A'", CH_A2, 'Second statement with a borrowed minor iv and a cello counterline.', 0.8)
    b = s.section('B', CH_B, 'Sidestep to the flat sixth, where the motif appears in the new key.', 0.65)
    c = s.section('C', CH_C, 'Brass and band together for the chorus.', 1.0)

    interlock(i, (0, 4), boost=3)
    i.play('flute', FL_IN, vel=0.75)
    i.drums('perc', HANDS)
    i.note('gong', 0, 4, 'C2', 0.8)
    i.chords('keys', 55, 70, 4, 0.55, bars=(2, 4), strum=0.04)
    i.bass('bass', B1, bars=(2, 4))
    i.drums('kit', LIGHT, bars=(2, 4), fill=FILL)

    a.drums('kit', GROOVE, fill=FILL)
    a.drums('perc', HANDS, vel=0.7)
    a.hit('kit', 'crash', vel=0.6)
    a.bass('bass', B1)
    a.comp('keys', KEYS, 55, 70, 4, 0.65)
    a.comp('gtr', GTR, 52, 67, 4, 0.7, gate=1.3)
    a.play('sax', MEL_A)
    a.play('horns', ANS_A, harm=(-1,), vel=0.7)

    a2.drums('kit', GROOVE, fill=FILL2)
    a2.drums('perc', HANDS, vel=0.8)
    a2.hit('kit', 'crash', vel=0.75)
    a2.bass('bass', B2)
    a2.comp('keys', KEYS[::-1], 55, 70, 4, 0.65)
    interlock(a2, (0, 2), alt=True)
    a2.play('sax', MEL_A2)
    a2.play('horns', ANS_A2, harm=(-1,), vel=0.75)
    a2.play('cellos', CTR_A2, tr=-12, vel=0.7)

    b.drums('kit', LIGHT, bars=(0, 4))
    b.drums('kit', GROOVE, bars=(4, 8), fill=FILL2)
    b.drums('perc', HANDS)
    b.note('gong', 0, 4, 'Ab1', 0.8)
    b.bass('bass', ["1:2> r:.5 5:.5 8:.75 a:.25", "1:2 5:1 3:.5 b:.5"], bars=(0, 4))
    b.bass('bass', B1, bars=(4, 8))
    b.chords('strings', 60, 74, 3, 0.6, bars=(2, 8))
    b.ramp('strings', -5, 0)
    b.arp('gtr', 'A.1.2.1.B.2.3.2.', 50, 67, 4, 0.7, gate=2)
    b.play('sax', MEL_B)
    b.play('cellos', CTR_B, tr=-12, vel=0.7)

    c.drums('kit', DRIVE, fill=FILL)
    c.drums('perc', HANDS)
    c.hit('kit', 'crash')
    c.bass('bass', [B1[0], B2[1]])
    c.comp('keys', ['X--..x-..x-.....', '..x---.ox--..x..'], 55, 69, 4, 0.75)
    c.comp('gtr', GTR[::-1], 50, 64, 3, 0.7, gate=1.3)
    c.play('lead', MEL_C, vel=0.8)
    c.play('cellos', CTR_C, tr=-12, vel=0.8)
    c.comp('horns', '..........X...x.', 57, 69, 3, 0.8, bars=(1, 2), gate=1.2)
    c.comp('horns', '..........X...x.', 57, 69, 3, 0.8, bars=(3, 4), gate=1.2)
    interlock(c, (6, 8), boost=3)
    c.cut(7, 2, 2, only=('keys', 'gtr'))
    return s
