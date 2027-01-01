"""The shared Straits Rush motif: five notes, used by the menu theme and every stinger.

Call (in C):  C5 . F5 G5 ... D6 C6   -- rising fourth, step, leap of a fifth, settle on the octave.
Rhythm: dotted eighth, sixteenth, dotted quarter, eighth, held note.
Its degrees (1, 2, 4, 5) are common to all four modes, so it keeps its shape in any track key.
"""
import re

from . import theory

# (scale degree, beats). 8 = upper tonic, 9 = upper second, 0 = the seventh below the tonic.
SHAPES = {
    'call': [(1, .75), (4, .25), (5, 1.5), (9, .5), (8, 2.0)],
    # Answer: the same rhythm turned downward, coming home.
    'answer': [(8, .75), (6, .25), (5, 1.5), (2, .5), (1, 2.0)],
    # Driving version for urgent stingers: pushes forward and ends open on the ninth.
    'drive': [(1, .5), (4, .5), (5, .75), (9, .75), (8, .5)],
    # Sombre: slower, the leap falls short and sinks.
    'low': [(5, .75), (4, .25), (3, 1.5), (2, .5), (1, 2.0)],
    # Opening three notes only, for pickups and inner voices.
    'head': [(1, .75), (4, .25), (5, 1.0)],
}

def pitch(deg, tonic, scale):
    steps = theory.SCALES[scale]
    i = deg - 1
    return theory.note(tonic) + 12 * (i // 7) + steps[i % 7]


def notes(shape, tonic, scale='major'):
    """[(midi, beats)]"""
    return [(pitch(d, tonic, scale), b) for d, b in SHAPES[shape]]


def text(shape, tonic, scale='major', stretch=1.0):
    """The motif as notation text for Section.play."""
    return ' '.join(f'{theory.name(m)}:{b * stretch:g}' for m, b in notes(shape, tonic, scale))


def degrees(text, tonic, scale='major'):
    """Degree notation -> absolute notation. `5:.75> -2:.5 7:1 #4:.5 3+5+8:2`. Every note needs its own duration.
    Degrees run 1, 2 ... 8 (octave up), 9 ...; 0 is the step below the tonic, -2 the fifth below.
    Prefix b or # to alter chromatically. Rests, ties, durations and suffixes are as in theory.parse."""
    out = []
    for tok in text.replace('|', ' | ').split():
        m = re.fullmatch(r'([b#]?-?\d+(?:\+[b#]?-?\d+)*)(:.*|)', tok)
        if not m:
            out.append(tok)
            continue
        if not m[2]:
            raise ValueError(f'give every degree token a duration: {tok!r}')
        ns = []
        for d in m[1].split('+'):
            alt, k = re.fullmatch(r'([b#]?)(-?\d+)', d).groups()
            ns.append(theory.name(pitch(int(k), tonic, scale) + {'b': -1, '#': 1, '': 0}[alt]))
        out.append('+'.join(ns) + m[2])
    return ' '.join(out)
