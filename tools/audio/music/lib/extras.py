"""Default companions to a race track: the invincibility overlay and in-key stingers.
A song module may override them with `overlay(main)` or `stingers(main)`. `PALETTE` in the module
chooses the lead and colour instruments for the default stingers."""
from . import motif, theory
from .instruments import Kit, Layer
from .song import Song


OVERLAY_LUFS = -23.0  # the runtime plays the overlay at the music's gain, so the file itself sits 7 dB under


def overlay(main, bpm=None, voices=('dum', 'tak', 'pak')):
    """Four bars of festive hand percussion above the melody.
    The runtime speeds this up to finalBpm during the final lap; pass bpm to render at another tempo.
    `voices` (low, mid, high stroke) lets a track use its own hand drums."""
    lo, mid, hi = voices
    s = Song(main.id + '-overlay', bpm or main.bpm, main.key, main.scale, 'Overlay', bpb=main.bpb, swing=main.swing,
             vary=False, master=dict(width=0.9, carve=0, low=0, air=0, lufs=OVERLAY_LUFS))
    s.part('hands', Kit('acoustic', {lo: -3, mid: 4, hi: 4}), 'perc', gain=1,
           eq=[('hp24', 400), ('peak', 1100, -6, 0.8), ('hs', 4000, 4)])
    s.part('wood', Kit('acoustic', {'clave': -2}), 'perc', gain=0, pan=0.3, eq=[('hp24', 1000), ('peak', 2800, -3)])
    s.part('top', Kit('hybrid', {'tri': -6}), 'perc', gain=-2, pan=-0.3,
           eq=[('hp24', 1500), ('peak', 3000, -3), ('lp', 13000)])
    sec = s.section('Overlay', ' | '.join([theory.NAMES[main.key % 12] + '5'] * 4), energy=1)

    def fit(p):  # patterns are written for 4/4; fit them to other bar lengths
        return (p * 4)[:main.bpb * 4]

    sec.drums('hands', {mid: [fit('X..x..X..x..X.x.'), fit('x..x..X.x...X..x')], hi: fit('..x......x...x..'),
                        lo: fit('x.....x...x.....')})
    sec.drums('wood', {'wood': [fit('......x.......x.'), fit('..x.......x.....')], 'clave': fit('.x........x.....')})
    sec.drums('top', {'shaker': fit('o.x.o.x.o.x.o.xg'), 'tri': fit('............o...')})
    return s


def _is_dark(scale):
    return scale in ('minor', 'dorian')


def harmony(key, scale):
    """Chords that carry the motif's degrees 1, 2, 4, 5 in any mode."""
    if _is_dark(scale):
        f = {'pre': (5, 'm7'), 'dom': (10, '6'), 'home': (0, 'm69' if scale == 'dorian' else 'madd9')}
    else:
        f = {'pre': (5, 'maj9'), 'dom': (7, '13sus4'), 'home': (0, '69')}
    return {k: theory.NAMES[(key + n) % 12] + q for k, (n, q) in f.items()}


def _stage(id, main, bpm, chart, tail, lead=None, colour=None, kit='hybrid', bass='bass'):
    s = Song(id, bpm, main.key, main.scale, id, loop=False, tail=tail, reverb=dict(t60=1.5), master=dict(margin=4.0))
    top = theory.at_least(main.key % 12, 57)   # the motif's highest note stays at or below B5
    s.part('kit', Kit(kit), 'drums')
    s.part('perc', Kit('acoustic'), 'perc', gain=3)
    s.part('bass', Layer((bass, 0), ('subbass', -12), mono=True, gm=33, loose=0), 'bass', duck=2)
    s.part('lead', lead() if callable(lead) else lead or Layer(
        ('trumpet', 0, 0, -0.15, (57, 84)), ('trumpet', -5, 0, 0.35, (57, 84)), gm=56, mono=True), 'lead', delay=0.06)
    s.part('chords', 'brass', 'horns')
    s.part('metal', colour or 'metallophone', 'pluck', gain=3, pan=-0.4, delay=0.06)
    return s, s.section(id, chart, energy=1), top


def _line(s, part, base, text, at=0.0, vel=0.85, **ex):
    s.sections[0].play(part, motif.degrees(text, base, s.scale), beat=at, vel=vel, check=False, **ex)


def _stab(sec, at, dur, vel=0.85, bass=True, **ex):
    for q in sec.song.lookup(sec.voicing('chords', 54, 70, 4), at, False):
        sec.note('chords', at, dur, q, vel, **ex)
    if bass:
        sec.note('bass', at, dur, theory.at_least(sec.chord(at).bass, 30), vel, **ex)


def final_lap(main, bpm=None, key=None, octave=0, **pal):
    """Urgent reading of the shared motif in the track's (or the final lap's) key, landing on the tonic."""
    bpm = bpm or min(168, main.bpm * 1.12)
    if key is not None:
        main = Song(main.id, main.bpm, key, main.scale)
    h = harmony(main.key, main.scale)
    s, sec, top = _stage(main.id + '-finalLap', main, bpm, f"| {h['pre']}:1.5 {h['dom']}:1.5 {h['home']}:1 | {h['home']} |",
                         1.0, **pal)
    _line(s, 'lead', top + 12 * octave, '1:.5> 4:.5 5:.75> 9:.75 8:2.25', at=0.5, vel=0.92)
    _line(s, 'metal', top, '5:.25 4:.25 5:.25 9:.25 8:1', at=3.5, vel=0.7)
    for at, d in ((0.5, .5), (1.5, .4), (2.25, .4)):
        _stab(sec, at, d)
        sec.hit('kit', 'kick', 0, at, .95)
    _stab(sec, 3, 1.75, .95, rel=0.8)
    sec.roll('kit', 'snare', 0, 0, .5, .5, .85)
    sec.hit('kit', 'snare', 0, 1.5)
    sec.roll('kit', 'tom_mid', 0, 2.5, .5, .6, .9)
    sec.roll('perc', 'tak', 0, .75, 2, .5, .9, .5)
    sec.hit('kit', 'kick', 0, 3, 1)
    sec.hit('kit', 'crash', 0, 3, 1)
    return s


def intro(main, octave=0, **pal):
    """Fills the three-second countdown and stops on the dominant, ready for the track to drop in."""
    h = harmony(main.key, main.scale)
    s, sec, top = _stage(main.id + '-intro', main, 160,
                         f"| {h['pre']} | {h['home']}:1.5 {h['dom']}:2.5 |", 0.25, **pal)
    _line(s, 'lead', top + 12 * octave, '1:.75> 4:.25 5:1.5 r:1.5 1:.75> 4:.25 5:.5 9:1.75>', vel=0.85)
    _line(s, 'metal', top, '8:.5 5:.5 4:.5 1:.5 r:2 5:.25 9:.25 12:.5 9:1', at=2, vel=0.75)
    for at, d in ((0, .5), (1, 1.25), (4, .5)):
        _stab(sec, at, d)
        sec.hit('kit', 'kick', 0, at)
    _stab(sec, 5.5, 1.75, .9, rel=0.3)
    sec.hit('kit', 'kick', 0, 5.5)
    sec.hit('kit', 'crash', 0, 5.5, .7)
    sec.roll('perc', 'dum', 0, 2.5, 1.5, .6, .9, .5)
    sec.roll('kit', 'snare', 0, 6, 1.75, .3, .9)
    return s


def stingers(main, final=None, **pal):
    out = {'intro': intro(main, **pal), 'finalLap': final_lap(main, **pal)}
    if final is not None:
        out['finalLap'] = final_lap(main, bpm=min(168, final.bpm), key=final.key, **pal)
    return out
