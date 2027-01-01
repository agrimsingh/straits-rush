"""river-run: 'Bumboat Bounce'. Sunny, springy shuffle for a golden-hour run down the river.
It opens on the chorus. Written in C mixolydian and sounded in G."""
from lib.instruments import Kit, Layer
from lib.song import Song
from songs._common import Band, curve, fill, kit

ID = 'river-run'
TITLE = 'Bumboat Bounce'
MOOD = 'river'

CH_IN = '| C6 | F6 |'
CH_A = '| C9 | C | Bb6 | F | C9 | Gm7 | Bb | F Gsus4 |'
CH_A2 = '| C9 | C | Bb6 | F | Am7 | Dm7 | Bb6 | Gsus4 G7 |'
CH_B = '| Fmaj7 | F6 | C/E | Am7 | Dm7 | Gm7 | Bbmaj7 | G9sus4 |'
CH_C1 = '| Bb | C6 | Dm7 | F | Bbmaj7 | C | Am7 | G9sus4 |'
CH_C2 = '| Bb | C6 | A7 | Dm7 | Bbmaj7 | F/A | Gm7 | G9sus4 C7 |'

# Hopping figure: a long note, a quick pickup, then a push onto the off-beat.
A_HEAD = """G5:1> E5:.5 G5:.5 C6:1' A5:.5- G5:.5 |
    E5:.5 D5:.5 C5:1 r:2 |
    F5:1> D5:.5 F5:.5 Bb5:1' G5:.5- F5:.5 |
    A5:.5 G5:.5 F5:1 r:2 |"""
MEL_A = A_HEAD + """
    r:.5 E5:.5 G5:.5 C6:1.5> A5:.5 G5:.5 |
    Bb5:1 A5:.5 G5:1 r:1.5 |
    F5:.5 G5:.5 Bb5:1 A5:.5 G5:.5 F5:1 |
    A5:1.5 G5:1 r:1.5 |"""
MEL_A2 = A_HEAD + """
    r:.5 C6:.5 B5:.5 A5:1 E5:.5 G5:.5 A5:.5 |
    C6:1 A5:.5 F5:1 r:1.5 |
    D5:.5 F5:.5 Bb5:1.5> C6:.5 D6:1 |
    C6:1.5 B5:1 r:1.5 |"""

MEL_B = """r:.5 A5:1 C6:1 E6:1.5 |
    D6:1 C6:.5 A5:1.5 r:1 |
    r:.5 G5:1 A5:1 C6:1.5 |
    B5:1 A5:.5 E5:1.5 r:1 |
    F5:1 A5:.5 C6:1.5 D6:1 |
    F6:2 D6:1 r:1 |
    D6:1.5 C6:.5 A5:1 F5:1 |
    G5:2 r:2 |"""

C_HEAD = """D6:1> C6:.5 A5:1- C6:1' A5:.5 |"""
MEL_C1 = C_HEAD + """
    G5:.5 A5:1 E5:1.5 r:1 |
    F5:.5 A5:.5 D6:1> E6:.5 D6:1 C6:.5 |
    A5:2.5 r:1.5 |""" + C_HEAD + """
    E6:1 D6:.5 C6:1.5 r:1 |
    C6:1 B5:.5 A5:.5 E5:1.5 G5:.5 |
    G5:2 D5:1 r:1 |"""
MEL_C2 = C_HEAD + """
    G5:.5 C6:1 E6:1.5 r:1 |
    E6:1> C#6:.5 A5:1 C#6:.5 E6:.5 G6:.5 |
    F6:2.5* r:1.5 |
    D6:.5 F6:1> D6:.5 C6:1 A5:1 |
    C6:1 A5:.5 G5:1.5 r:1 |
    Bb5:1 A5:.5 G5:.5 F5:1 D5:1 |
    F5:1.5 G5:.5 E5:1 r:1 |"""

ANS_A = fill({1: "r:2 G4:.5' A4:.5' C5:.5' r:.5", 3: "r:2 C5:.5' A4:.5' F4:.5' r:.5",
              5: "r:2.5 G4:.5' Bb4:.5' D5:.5'"})
ANS_A2 = fill({1: "r:2 C5:.5' A4:.5 G4:1'", 3: "r:2 A4:.5' G4:.5 F4:1'",
               5: "r:2.5 D4:.5 F4:.5 A4:.5'", 7: "r:2.5 G4:.5' B4:.5' D5:.5'"})
CTR_C1 = fill({0: "r:1.5 F4:.5 G4:2", 1: "r:2 C4:.5 E4:.5 G4:.5 A4:.5", 3: "r:.5 C4:1 D4:.5 F4:1 A4:1",
               5: "r:2.5 E4:.5 D4:.5 C4:.5", 7: "r:2 C4:1 D4:.5 F4:.5"})
CTR_C2 = fill({0: "r:1.5 D4:.5 F4:1.5 r:.5", 1: "r:1.5 E4:.5 G4:1 A4:.5 C5:.5",
               3: "r:.5 F4:1 E4:.5 D4:1 C4:.5 A3:.5", 4: "r:2 F4:1 D4:1", 5: "r:2.5 E4:1 C4:.5"})
# Final lap: a brass riff that answers the harmonica.
RIFF_C1 = fill({1: "r:2.5 G4:.5' C5:.5' E5:.5'", 3: "r:2 C5:.5' F5:.5' E5:.5' C5:.5'", 5: "r:2.5 C5:.5' E5:.5' C5:.5'",
                7: "r:2 C5:.5' D5:.5' F5:1'"})
RIFF_C2 = fill({1: "r:2.5 G4:.5' C5:.5' E5:.5'", 3: "r:2 D5:.5' F5:.5' E5:.5' D5:.5'", 5: "r:2.5 C5:.5' F5:.5' C5:.5'",
                7: "r:2.5 C5:.5' E5:.5' C5:.5'"})

HOP = {'kick': ['X.....x.X.......', 'X.....x...x.x...'], 'snare': ['....X.....o.X...', '....X.......X.o.'],
       'hat': 'xoxgxoxgxoxgxoxg', 'clap': '....o.......o...'}
SKIP = {'kick': 'X.......x.x.....', 'stick': '....x.......x...', 'hat': 'x.o.x.o.x.o.x.o.'}
SURGE = {'kick': ['X.....x.X.....x.', 'X...x...X.....x.'], 'snare': ['....X.......X.o.', '...oX.......X...'],
         'clap': '....x.......x...', 'ride': 'x.o.x.o.x.o.x.o.'}
FILL = {'kick': 'X.....x.X.......', 'snare': '....X..g..x.xoXX'}
FILL2 = {'kick': 'X.......X.....x.', 'snare': '....X.x.x.......', 'tom_hi': '..........x.....', 'tom_mid': '............x...',
         'tom_lo': '..............X.'}
HANDS = {'bongo_hi': ['..x..x.o..x..x..', '..x..o.x..x.o.x.'], 'bongo_lo': ['x.....x.....x...', 'x.....x.....x..o'],
         'tamb': '....x.......x...'}

BOUNCE = ["1:.75> 8:.25' r:.5 5:.5 8:.75 1:.25' r:.5 7:.5", "1:.75> 3:.25 r:.5 5:.75 8:.75' 5:.5 a:.5"]
WALK = ["1:1> 5:.5' 8:.5 7:1 5:.5 3:.5", "1:1 3:.5 5:.5 8:.75 7:.75 a:.5"]
CHOP = ['..x-..x...x-..x.', '..x...x-..x...xo']
STRUM = ['X-.x..X-..x.X-.x', 'X-.x..X-..xoX-.x']
# Two interlocking frame-drum parts in the manner of kompang.
KOMPANG = {'dum': ['X.....x...x.....', 'X..x......x.....'], 'tak': ['..x.x...x...x.x.', '....x.x.x...x.xx'],
           'pak': ['.......o.......o', '......o........o']}


def hook(fin=False):
    """Chromatic harmonica, reinforced by trumpet in the final lap."""
    extra = [('trumpet', -5, 0, 0.3)] if fin else []
    return Layer(('harmonica', 0, 0, -0.1), *extra, mono=True, gm=22)


def section():
    return Layer(('trumpet', 0, 0, 0.25, (55, 84)), ('trombone', -3, -12, -0.3, (40, 70)), ('saxstab', -9, 0, 0, (48, 78)),
                 gm=61, loose=0.01, range=(55, 84))


def build(v='main'):
    fin = v == 'final'
    s = Song(ID, 156 if fin else 142, 'C4', 'mixolydian', TITLE, final=fin, swing=0.24, shift=-4 if fin else -5,
             reverb=dict(t60=1.4), master=dict(dynamics=4 if fin else 6.5, low=1.5, air=-1))
    s.part('kit', kit('acoustic', {'hat': -4, 'ride': -4, 'clap': -2}, snare=(2, 0.3)), 'drums', gain=-1,
           eqx=[('hs', 6000, -3), ('peak', 4000, -2.5, 0.8)])
    s.part('perc', Kit('acoustic', {'bongo_hi': 3, 'bongo_lo': 2}), 'perc', gain=3.5, eqx=[('peak', 4000, -2.5, 0.8)])
    s.part('fx', Kit('acoustic'), 'fx', gain=-3)
    s.part('bass', Layer(('bass', 0), ('subbass', -9), mono=True, gm=33, loose=0), 'bass', duck=3)
    s.part('gtr', 'acguitar', 'guitar', pan=-0.45, gain=2, eqx=[('peak', 4000, -2.5, 0.8)])
    s.part('piano', 'piano', 'keys', pan=0.4, gain=2)
    s.part('vibes', 'vibes', 'pluck', pan=0.3, gain=0, delay=0.08)
    s.part('lead', hook(fin), 'lead', delay=0.1, solo='lead', eqx=[('peak', 2500, -4, 0.8), ('peak', 4200, -3, 1.0), ('lp24', 6000)])
    s.part('clar', 'clarinet', 'lead', gain=1, solo='')
    s.part('horns', section(), 'horns', gain=2 if fin else 0)
    s.part('ctr', 'clarinet', 'counter', pan=-0.25, gain=1.5)

    e = curve(fin)
    i = s.section('Intro', CH_IN, 'Two bars of brass and strummed guitar.', e(0.85))
    c1 = s.section('Chorus', CH_C1, 'Straight into the bounding chorus.', 0.95)
    a = s.section('A', CH_A, 'Call-and-answer verse with brass replies.', e(0.65))
    a2 = s.section("A'", CH_A2, 'Second pass with hand drums and a longer climb.', e(0.8))
    b = s.section('B', CH_B, 'Out on open water: clarinet over vibes.', e(0.65))
    c2 = s.section('Chorus 2', CH_C2, 'The chorus returns with its higher second half.', 1.0)

    i.drums('kit', HOP, fill=FILL)
    i.hit('kit', 'crash', vel=0.8)
    i.bass('bass', BOUNCE)
    i.comp('gtr', STRUM, 57, 72, 4, 0.8)
    i.play('horns', "C5:.5> E5:.5 G5:1' r:.5 G5:.5' A5:.5' r:.5 | A5:1> G5:.5' F5:.5' r:2 |", harm=(-1,), vel=0.8)

    for c, text, ctr, riff in ((c1, MEL_C1, CTR_C1, RIFF_C1), (c2, MEL_C2, CTR_C2, RIFF_C2)):
        c.drums('kit', SURGE, fill=FILL2)
        c.drums('perc', KOMPANG)
        c.hit('kit', 'crash')
        c.hit('kit', 'crash2', 4, vel=0.8)
        c.bass('bass', [BOUNCE[0], WALK[1]])
        c.comp('gtr', STRUM[::-1], 57, 71, 3, 0.75)
        c.comp('piano', ['X-....x-..x-....', '..x-......x-..x-'], 62, 76, 3, 0.75)
        c.play('lead', text, vel=0.85)
        if fin:
            c.play('horns', riff, tr=12, harm=(-1, -2), vel=0.9)
            c.comp('horns', 'X...............', 62, 76, 3, 0.9, gate=1.5)
        else:
            c.play('ctr', ctr, tr=12, vel=0.8)

    for sec, text, ans, second in ((a, MEL_A, ANS_A, False), (a2, MEL_A2, ANS_A2, True)):
        sec.drums('kit', SURGE if fin and second else HOP, fill=FILL2 if second else FILL)
        sec.hit('kit', 'crash2' if second else 'crash', vel=0.7)
        sec.bass('bass', BOUNCE[::-1] if second else BOUNCE)
        sec.comp('piano', CHOP, 60, 74, 3, 0.7)
        sec.play('lead', text)
        sec.play('horns', ans, harm=(-1, -2) if fin else (-1,), tr=12, vel=0.8)
        if second or fin:
            sec.drums('perc', HANDS)
            sec.comp('gtr', STRUM, 57, 71, 3, 0.7, bars=(0, 8) if fin else (4, 8))

    b.drums('kit', HOP if fin else SKIP, bars=(0, 4))
    b.drums('kit', HOP, bars=(4, 8), fill=FILL2)
    b.drums('perc', HANDS, vel=0.8)
    b.hit('kit', 'crash', vel=0.6)
    b.bass('bass', WALK)
    b.arp('vibes', ['A.2.1.3.C.1.2.4.', '0.2.B.3.1.3.C.1.'], 60, 76, 4, 0.7, gate=2)
    b.comp('gtr', ['X---..x-........', '..x-....X---....'], 57, 71, 4, 0.65, bars=(2, 8))
    b.play('clar', MEL_B, vel=0.8)
    b.hit('fx', 'revcym', 8)
    if fin:
        s.start_at('Chorus 2', 2)
    return s


def stingers(main):
    band = Band(lambda: hook(True), 62, 'piano', 'vibes', kit='acoustic', hand='tak')
    return band.stingers(main, build('final'))
