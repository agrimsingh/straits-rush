"""marina-night: 'Under the Floodlights'. Sleek night-drive hybrid funk in D dorian."""
from lib.instruments import Kit, Layer
from lib.song import Song

ID = 'marina-night'
TITLE = 'Under the Floodlights'
MOOD = 'night'
BPM, FINAL_BPM = 138, 154
LIFT = 2                  # the final lap rises a whole tone into E dorian
PENT = 'D F G A C'        # pitch set shared by the two metal parts

# ---------------------------------------------------------------- harmony
CH_IN = '| Dm11 | Dm11 | G9/D | A7sus4 A7b13 |'
CH_A = '| Dm9 | G13 | Dm11 | Fmaj9 | G9 | Dm9 | Bbmaj9 | Em7b5 A7b13 |'
CH_A2 = '| Dm9 | G13 | Dm11 | Am7 D9 | Gmaj9 | Em9 | Bbmaj9 | A7sus4 A7#9 |'
CH_B = '| Bbmaj9 | Cadd9 | Am9 | Dm9 C6 | Gm9 | Dm9/F | Ebmaj9 | A7sus4 A7b13 |'
CH_C = """| Bbmaj9 | C6 | Dm9 | Dm9/C |
          | Bbmaj9 | G9/B | Gm9 | A7sus4 A7b13 |
          | Bbmaj9 | C6 | Dm9 | G13 |
          | Fmaj9 | Em7b5 A7b13 | Dm9 | Dm11 A9sus4 |"""
CH_OUT = '| Dm11 | Dm11 | G9/D | A7sus4 A7b13 |'

# ---------------------------------------------------------------- melodies
# Tenor sax sits around middle C; every phrase leaves room to breathe.
HEAD_A = "r:.5 A3:.5 E4:.75> F4:.25 E4:.5 C4:1 D4:.5- | ~:1 B3:1 r:2 | r:.5 G3:.5 D4:.75> E4:.25 D4:.5 B3:1 C4:.5- |"
MEL_A = HEAD_A + """ ~:1.5 A3:.5 r:2 |
    r:.5 B3:.5 F4:.75> G4:.25 F4:.5 D4:1 E4:.5- | ~:1.5 C4:.5 r:2 |
    D4:.75 F4:.75 D4:.5 C4:1 A3:1 | D4:.75 Bb3:.75 G3:.5 A3:1 r:1 |"""
MEL_A2 = HEAD_A + """ ~:1.5 r:1 F#3:.5 A3:.5 C4:.5 |
    B3:.5 D4:.5 F#4:.75> G4:.25 F#4:.5 D4:1 E4:.5- | ~:1.5 B3:.5 r:2 |
    r:.5 D4:.5 F4:.75> G4:.25 F4:.5 D4:1 C4:.5 | D4:1.5 E4:.5 C#4:1 r:1 |"""

# Horn answers fill the breaths.
ANS_A = "| r:4 | r:2 D4:.5' E4:.25 F4:.75' r:.5 | r:4 | r:2 A4:.5' G4:.25 E4:.75' r:.5 |"
ANS_A2 = """| r:4 | r:2 F4:.5' G4:.25 A4:.75' r:.5 | r:4 | r:4 |
    r:4 | r:2 B4:.5' A4:.25 G4:.5' F#4:.75' | r:4 | r:2.75 G4:.5' r:.75 |"""

MEL_B = """D4:3* C4:.5 A3:.5 | C4:1.5 E4:1.5 r:1 | E4:2.5 C4:.5 B3:.5 A3:.5 | D4:1.5 E4:1.5 r:1 |
    F4:2.5>* D4:.5 Bb3:1 | E4:2.5 D4:.5 r:1 | D4:1 F4:1 G4:2* | E4:1.5 r:2.5 |"""

# The chorus hook climbs from F5 through G5 and A5 to its peak on B5.
HOOK = "A4:.75> D5:.25 C5:.5 F5:1.5> D5:.5 A4:.5 |"
MEL_C = HOOK + """ C5:.75> D5:.75 E5:1.5 r:1 |
    C5:.75> F5:.25 E5:.5 G5:1.5> F5:.5 D5:.5 | E5:.75 D5:.75 A4:1.5 r:1 |
    C5:.75> D5:.75 F5:1.5 D5:.5 C5:.5 | B4:.75 D5:.75 G5:1.5> r:1 |
    F5:.75> G5:.75 A5:1.5>* G5:.5 F5:.5 | E5:1.5 r:2.5 |"""
MEL_C2 = HOOK + """ C5:.75> E5:.75 G5:1.5 E5:.5 G5:.5 |
    F5:.75> A5:.25 G5:.5 A5:1.5> G5:.5 A5:.5 | B5:2.5>* A5:.5 r:1 |
    A5:2>* G5:.5 E5:.5 C5:1 | D5:1.5 E5:.5 F5:1 E5:1 | D5:3* r:1 | r:4 |"""

# Counterlines move while the lead holds.
CTR_A2 = """r:2.5 F5:.75 G5:.25 A5:.5 | r:.5 G5:.5 F5:.5 E5:.5 r:2 | r:2.5 D5:.75 E5:.25 G5:.5 | E5:2 r:2 |
    r:2 G5:.5 F#5:.5 E5:.5 D5:.5 | G5:1 F#5:.5 E5:.5 r:2 | r:2 C5:.75 D5:.25 F5:1 | E5:1.5 r:2.5 |"""
CTR_B = """r:4 | r:4 | r:4 | r:4 |
    r:3.25 D5:.75 |
    r:.75 A4:.75 C5:1.5 D5:1 |
    Bb4:.75 D5:.75 F5:1 D5:1.5 |
    D5:1.5 r:2.5 |"""
# Cellos recall the A hook (rising fifth, upper neighbour) beneath the long chorus notes.
CTR_C = """r:1.5 D3:.5 A3:.75 C4:.25 A3:.5 F3:.5 |
    G3:1.5 r:2.5 |
    r:1.5 A3:.5 E4:.75 F4:.25 E4:.5 C4:.5 |
    D4:1.5 r:2.5 |
    r:1 A3:.75 C4:.25 D4:1.5 C4:.5 |
    D4:1 r:.5 G3:.5 D4:.75 E4:.25 D4:1 |
    r:1.5 Bb3:.5 F4:.75 G4:.25 F4:1 |
    D4:1 r:3 |"""
CTR_C2 = """r:1.5 D3:.5 A3:.75 C4:.25 A3:.5 F3:.5 |
    r:1.5 G3:.5 C4:.75 D4:.25 E4:1 |
    r:1.5 A3:.5 E4:.75 F4:.25 E4:1 |
    r:.75 F4:.75 E4:.5 D4:1 B3:1 |
    r:.75 C4:.5 E4:.75 G4:1.5 F4:.5 |
    G4:.75 E4:.75 D4:.5 C#4:1.5 A3:.5 |
    r:.5 A3:.5 E4:.75 F4:.25 E4:1 r:1 |
    r:4 |"""

# Colour features: dan tranh and bamboo flute, with slides (%) and grace notes (& ,).
ZITH_IN = "D5:.5 F5:.25 G5:.25 A5:1.5& G5:.5 F5:.5 D5:.5 | C5:.75 D5:.25 F5:1, r:1 G4:.25 A4:.25 C5:.25 D5:.25 |"
ZITH_A = "| r:4 | r:4 | r:4 | r:4 | r:2.5 A5:.5 G5:.5 D5:.5 | r:2 F5:.5 G5:.25 A5:.75& F5:.5 | r:4 | r:3 E5:.5 C#5:.25 A4:.25 |"
FLUTE_OUT = """r:.5 D5:.5 F5:.5 A5:2% r:.5 |
    G5:.25 F5:.25 D5:1, F5:.5 A5:1 G5:1 |
    B5:1.5% A5:.5 G5:1 r:1 |
    A5:1.5% r:1.5 G5:.5 F5:.5 |"""
HORN_IN = "r:4 | r:4 | B4:.5>' r:1 D5:.75> r:.25 F5:.75>' r:.75 | E5:.75>' r:1.25 C#5:.75> r:1.25 |"

# ---------------------------------------------------------------- rhythm
D_IN = {'kick': ['X...x...X...x...', 'X...x...X..ox.o.'], 'clap': '....x.......x...',
        'hat': 'o... o... o... o...', 'ohat': '..x. ..o. ..x. ..o.'}
D_A = {'kick': ['X.....o...x.....', 'X..o......x...o.'], 'snare': ['....X..g.g..X...', '.g..X..g....X.g.'],
       'hat': 'x.o.x.ogx.o.x.o.'}
D_A2 = {'kick': ['X...x...X.x.....', 'X...x..oX...x.o.'], 'snare': ['....X..g.g..X...', '....X..g....X.gg'],
        'clap': '....o.......o...', 'hat': 'xo.g xo.g xo.o xo.g', 'ohat': '..x. ..o. ..x. ..o.'}
D_B = {'kick': 'X.......X.o.....', 'stick': '....x.......x...', 'hat': 'x.o.x.o.x.o.x.o.'}
D_B2 = {'kick': ['X...x...X...x...', 'X...x...X..ox...'], 'snare': '....x.......x..g', 'hat': 'xoxoxoxoxoxoxoxo'}
D_C = {'kick': ['X...x...X...x...', 'X...x..oX...x.o.'], 'snare2': '....X.......X...', 'snare': '.......g.g.....g',
       'hat': 'o... o... o... o...', 'ohat': '..x. ..x. ..x. ..x.'}
D_OUT = {'kick': 'X.....x.X.......', 'stick': '....x.......x...', 'hat': 'o.o.o.o.o.o.o.o.'}
FILL_S = {'kick': 'X.....o.........', 'snare': '....X..g..o.xoXX', 'tom_mid': '........x.......', 'hat': 'x.o.x.o.........'}
FILL_D = {'kick': 'X...x...X...x...', 'snare': '....X...x.go.xXX', 'hat': 'o...o...........', 'ohat': '..x...x.........'}
FILL_T = {'kick': 'X...x...x...x.x.', 'snare': '....X.xoXx......', 'tom_hi': '..........xx....',
          'tom_mid': '............xo..', 'tom_lo': '..............XX'}

# Two frame-drum players share one stream of strokes.
P_A = {'dum': ['X..x..x.........', 'X.....x...x.....'], 'tak': ['........x....xx.', '...x....x....x.x']}
P_B = {'dum': 'X..x..x...x.x...', 'tak': '..x.xx.x.x.x..xx', 'pak': '.o..........o...'}
P_C = {'dum': 'X......x..x.....', 'tak': '...x..x.....x.x.', 'shaker': '..x...x...x...x.'}

BASS_A = ["1:1.5> 8:.25' r:.75 1:.5 r:.25 5:.5' 7:.25", "1:.75> 1:.5' r:1.25 5:.75> 7:.5 a:.25"]
BASS_DRIVE = ["1:.5> 8:.5' 1:.5 8:.5' 1:.5 8:.5' 1:.5 5:.5'", "1:.5> 8:.5' 1:.5 8:.5' 1:.25' 1:.25 8:.5' 7:.5 a:.5"]
BASS_LOCK = ["r:.5 1:.5 r:.5 1:.5 r:.5 1:.5 r:.25 1:.25 8:.5'", "r:.5 1:.5 r:.5 8:.5' 1:.75 1:.25 5:.5 a:.5"]
BASS_B = ["1:.5> 1:.5' 1:.5 1:.5' 1:.5 1:.5' 5:.5 1:.5'"]

GTR_A = ['..X..m.o..x-..m.', '.m..x-....m.x...']
KEYS_A = ['X---..o-........', '......x---......']

# Three pairs of interlocking figures. Indices walk up the pentatonic set from D.
PAIRS = [('A...C...D...C...', '..F4.G.5..G5.F.4'),
         ('C..2D...E..3C...', '.F....5F..6...5F'),
         ('E.3...2.C.2...0.', '..6.G5.6..5.G6.F')]


def band(s, fin):
    s.part('kit', Kit('hybrid'), 'drums')
    s.part('perc', Kit('acoustic'), 'perc', gain=1)
    s.part('fx', Kit('hybrid'), 'fx')
    s.part('bass', Layer(('bass', 0, 0), ('subbass', -10, 0), ('synthbass', -4 if fin else -11, 0), mono=True, gm=33, loose=0),
           'bass')
    s.part('gtr', 'funkguitar', 'guitar', pan=-0.5)
    s.part('keys', 'fmpiano', 'keys', pan=0.35)
    s.part('pad', 'supersaw' if fin else ('supersaw', dict(cut=2600, a=0.03)), 'pad', gain=1, duck=8, eqx=[('peak', 900, -3)])
    s.part('metalL', 'metallophone', 'pluck', pan=-0.55, gain=0, delay=0.06)
    s.part('metalR', 'bonang', 'pluck', pan=0.55, gain=-1, delay=0.06)
    s.part('sax', 'tenorsax', 'lead', eqx=[('peak', 300, -2), ('peak', 1500, 3, 0.8)])
    top = ('supersaw', -2, 12) if fin else ('anthem', -5, 0)
    s.part('lead', Layer(('trumpet', 0, 0, 0, (60, 84)), ('trumpet', -5, 0, 0.3, (60, 84)), top,
                         mono=True, gm=56, loose=0.003, range=(60, 86)), 'lead')
    s.part('horns', 'brass', 'horns', gain=2 if fin else 0)
    s.part('violins', 'violins', 'counter', pan=-0.3, gain=1)
    s.part('cellos', 'cellos', 'counter', pan=0.3, gain=1)
    s.part('strings', 'violins', 'strings', gain=-1)
    s.part('zither', 'zither', 'pluck', pan=0.2, gain=4, delay=0.1)
    s.part('flute', 'bambooflute', 'lead', delay=0.2)
    s.part('gong', 'gong', 'gong', gain=2)


def interlock(sec, bars, pair=0, boost=0.0, lo='D4'):
    left, right = PAIRS[pair]
    sec.ostinato('metalL', left, lo, PENT, 0.8, bars=bars)
    sec.ostinato('metalR', right, lo, PENT, 0.75, bars=bars, gate=0.8)
    if boost:
        sec.ramp('metalL', boost, bars=bars)
        sec.ramp('metalR', boost, bars=bars)


def build(v='main'):
    fin = v == 'final'
    s = Song(ID, FINAL_BPM if fin else BPM, 'D4', 'dorian', TITLE, final=fin, swing=0.06, shift=LIFT if fin else 0,
             reverb=dict(t60=1.8), master=dict(dynamics=4.5 if fin else 7.5, air=3.0 if fin else 2.0))
    band(s, fin)
    e = (lambda x: 0.5 + x / 2) if fin else (lambda x: x)
    i = s.section('Intro', CH_IN, 'Dan tranh and interlocking metal alone, then the band kicks in.', e(0.7))
    a = s.section('A', CH_A, 'Bare groove under the tenor sax; metal and dan tranh open up in the second half.', e(0.5))
    a2 = s.section("A'", CH_A2, 'Full groove, brass answers and a violin counterline.', e(0.7))
    b = s.section('B', CH_B, 'An eighth-note pulse builds from a thin start into a dead stop.', e(0.65))
    c = s.section('C', CH_C, 'Climbing chorus hook, brief metal breaks, and the fullest texture only at the end.', 1.0)
    o = s.section('Turn', CH_OUT, 'Bamboo flute over the metal pair and frame drums.', e(0.7))

    # Intro: two exposed bars
    interlock(i, (0, 2), 0, 5)
    i.play('zither', ZITH_IN, vel=0.85)
    i.drums('perc', P_B, bars=(0, 2) if not fin else (0, 4))
    i.ramp('perc', 4, bars=(0, 2))
    i.note('gong', 0, 4, 'D2', 0.9)
    full = (0, 4) if fin else (2, 4)
    i.drums('kit', D_IN, bars=full, fill=FILL_D)
    i.hit('kit', 'crash', full[0])
    i.bass('bass', BASS_DRIVE if fin else BASS_LOCK, bars=full)
    interlock(i, (2, 4), 1, 1)
    i.play('horns', HORN_IN, harm=(-1, -2), vel=0.85)

    # A: sparse
    a.drums('kit', D_A2 if fin else D_A, fill=FILL_S)
    a.hit('kit', 'crash', vel=0.6)
    a.bass('bass', BASS_DRIVE if fin else BASS_A)
    a.comp('keys', KEYS_A, 52, 67, 4, 0.6, bars=(0, 8) if fin else (0, 4))
    a.play('sax', MEL_A)
    a.play('horns', ANS_A, harm=(-1,), vel=0.8 if fin else 0.65)
    a.play('zither', ZITH_A, vel=0.8)
    interlock(a, (4, 8), 2, 4 if fin else 6, lo='G4' if fin else 'D5')
    a.drums('perc', P_B, bars=(4, 8))
    a.ramp('perc', 3, bars=(4, 8))
    if not fin:  # the band steps back for two bars so the metal and dan tranh speak
        a.cut(4, 0, 8, only=('kit',))
        a.drums('kit', {'kick': 'X.........x.....', 'stick': '....x.......x...'}, bars=(4, 6))
        a.ramp('kit', -4, bars=(4, 6))
        a.ramp('bass', -4, bars=(4, 6))

    # A'
    a2.drums('kit', D_C if fin else D_A2, fill=FILL_T)
    a2.drums('perc', P_A)
    a2.hit('kit', 'crash')
    a2.bass('bass', BASS_DRIVE if fin else [BASS_A[0], BASS_LOCK[1]])
    a2.comp('gtr', GTR_A, 55, 69, 3, gate=1.2)
    a2.comp('keys', KEYS_A[::-1], 50, 65, 4, 0.65)
    interlock(a2, (2, 4), 1, lo='G4')
    interlock(a2, (4, 6), 2, lo='G4')
    a2.play('sax', MEL_A2)
    a2.play('horns', ANS_A2, harm=(-1, -2), vel=0.95 if fin else 0.8, tr=12 if fin else 0)
    a2.play('violins', CTR_A2, vel=0.7)

    # B: pulse throughout, thin at first
    b.drums('kit', D_B2 if fin else D_B, bars=(0, 4))
    b.drums('kit', D_B2, bars=(4, 6))
    b.hit('kit', 'crash', vel=0.7)
    b.note('gong', 0, 4, 'Bb1', 0.9)
    b.bass('bass', BASS_B)
    b.ramp('bass', -4, 0, (0, 4))
    b.play('sax', MEL_B)
    b.chords('keys', 52, 67, 4, 0.6, bars=(0, 4))
    b.chords('pad', 55, 72, 4, 0.8, bars=(4, 8))
    b.filter('pad', 600, 12000, (4, 8))
    interlock(b, (4, 8), 0, lo='A4')
    b.play('violins', CTR_B, vel=0.75)
    b.drums('kit', {'snare2': 'x.x.x.x.xxxxxxxx', 'kick': 'X...X...X...X...'}, bars=(6, 8), vary=False)
    b.ramp('kit', -3, 2, (6, 8))
    b.cut(7, 2, 2)
    b.hit('fx', 'riser', 4, 0, 0.8, dur=14)
    b.play('horns', 'A4+C#5+E5:.5> r:1.5', bar=7, beat=2, vel=0.95, check=False)
    b.roll('kit', 'snare2', 7, 3.5, 0.5, 0.6, 1.0)
    if fin:
        b.play('lead', 'r:1 E5:.25 F5:.25 G5:.5', bar=7, beat=2, check=False, vel=0.8)

    # C: three or four backing roles at a time
    c.drums('kit', D_C, bars=(0, 7))
    c.drums('kit', {'kick': 'X...x...........', 'snare': '....X...........', 'ohat': '..x.............'}, bars=(7, 8))
    c.drums('kit', D_C, bars=(8, 16), fill=FILL_T)
    for bar in (0, 8, 12):
        c.hit('kit', 'crash2' if bar == 8 else 'crash', bar, vel=0.95)
    c.hit('fx', 'impact', vel=0.7)
    c.note('gong', 0, 4, 'Bb1', 0.8)
    c.bass('bass', BASS_DRIVE if fin else BASS_LOCK, bars=(0, 7))
    c.play('bass', 'A1:1 r:3', bar=7)
    c.bass('bass', BASS_DRIVE if fin else [BASS_LOCK[1], BASS_LOCK[0]], bars=(8, 16))
    c.play('lead', MEL_C, vel=0.8)
    c.play('lead', MEL_C2, bar=8, vel=0.85)
    c.chords('pad', 50, 65, 4, 0.8)
    c.cut(7, 2, 2, only=('pad',))
    c.drums('perc', P_C, bars=(8, 15))
    c.comp('gtr', ['..x-..x-..x-..m.', '..x-..m-..x-.mx-'], 57, 69, 3, 0.7, bars=(0, 7))
    c.play('cellos', CTR_C, vel=0.75)
    c.play('cellos', CTR_C2, bar=8, vel=0.8)
    interlock(c, (8, 15), 1, lo='G3')
    interlock(c, (15, 16), 2, 6, lo='G4')
    # Break at the end of bar 8 of the chorus: metal and dan tranh alone.
    interlock(c, (7, 8), 2, 6, lo='D4')
    c.cut(7, 0, 2, only=('metalL', 'metalR'))
    c.play('zither', 'r:2 A5:.25 G5:.25 E5:.25 C#5:.25 E5:.5 G5:.5', bar=7, vel=0.9)
    c.comp('horns', ['X.....x.........', '..........x-..x.'], 57, 70, 3, 0.9 if fin else 0.8, bars=(8 if fin else 12, 16), gate=1.5)
    c.chords('strings', 60, 72, 3, 0.75, bars=(12, 15))
    # Last chorus bar: everything but the groove drops out for the dan tranh.
    c.cut(15, 0, 4, only=('horns', 'pad'))
    if not fin:
        c.cut(15, 1, 2, only=('kit', 'perc'))
    c.play('zither', 'D5:1% F5:.5 G5:.5 A5:1, G5:.5 E5:.5 |', bar=15, vel=0.9)
    if fin:  # high string answers in the gaps and hard brass from the top
        c.play('violins', "r:4 | r:2.5 E5:.5 G5:.5 A5:.5 | r:4 | r:2.5 A5:.5 G5:.5 E5:.5 | r:4 | r:2.5 G5:.5 F5:.5 D5:.5 |", vel=0.85)
        c.comp('horns', 'X.......x.......', 55, 67, 3, 0.9, bars=(0, 4), gate=1.2)
        c.ramp('violins', 1.5)
        c.ramp('pad', -3)
        c.ramp('lead', 1.5)

    # Turnaround: flute and metal in front
    o.drums('kit', D_A2 if fin else D_OUT, fill=FILL_T)
    o.hit('kit', 'crash2', vel=0.7)
    o.note('gong', 0, 4, 'D2', 0.8)
    o.drums('perc', P_B)
    o.ramp('perc', 3)
    o.bass('bass', BASS_LOCK if fin else ["1:1.5 r:.25 1:.25 1:1 r:1", "1:1.5 r:.5 1:1 5:.5 a:.5"])
    interlock(o, (0, 2), 0, 4)
    interlock(o, (2, 4), 2, 4)
    o.play('flute', FLUTE_OUT, vel=0.8)
    if fin:
        s.start_at('C', bars=2)
    return s


def stinger_lead():
    return Layer(('trumpet', 0, 0, -0.1, (57, 84)), ('supersaw', -6, 0), mono=True, gm=56, loose=0.003)


PALETTE = {'lead': stinger_lead}   # the chorus lead also carries this track's stingers
