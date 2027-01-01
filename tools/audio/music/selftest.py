#!/usr/bin/env python3
"""Smoke test: renders the README example, the generic extras and a few notes of every instrument.
python3 tools/audio/music/selftest.py [--quick]"""
import os
import re
import sys

import numpy as np

from lib import extras, instruments, mix, synth, theory
from lib.core import SR
from lib.song import Song

HERE = os.path.dirname(os.path.abspath(__file__))


def ok(x, what):
    assert np.isfinite(x).all() and np.abs(x).max() > 1e-3, what


def main():
    doc = open(os.path.join(HERE, 'README.md')).read()
    ns = {}
    exec(re.search(r'```python\n(.*?)```', doc, re.S)[1], ns)
    song = ns['build']('final')
    x, _, _ = mix.render(song)
    ok(x, 'example')
    assert abs(len(x) - song.length * song.spb * SR) <= 1
    ref = Song('t', 140, 64, 'dorian')
    ok(mix.render(extras.final_lap(ref, key=66))[0], 'stinger')
    ok(mix.render(extras.intro(ref))[0], 'intro')
    if '--quick' in sys.argv:
        return print('ok')
    s = Song('palette', 120, 60, 'major', loop=False, tail=0.5)
    sec = s.section('A', '| Cmaj9 | Am9 |')
    for n in [*instruments.INSTRUMENTS, *synth.PATCHES]:
        p = s.part(n, n)
        if p.is_kit:
            for i, d in enumerate(instruments.DRUMS):
                sec.hit(n, d, 0, i * 0.15, dur=2)
            continue
        root = 'E2' if n in ('bass', 'synthbass', 'subbass', 'gong', 'gongbody') else 'G5' if n in ('glock', 'xylo') else 'G4'
        base = theory.note(root)
        for t, d, iv in ((0, 0.2, 0), (0.5, 1.0, 4), (1.5, 1.5, 7), (3.5, 4.5, 5)):
            sec.note(n, t, d, base + iv, 0.8)
    for n in s.parts:
        mix._JOB.update(song=s, n=4 * SR, total=int(4.5 * SR))
        ok(mix._stem(n)[1], n)
    print('ok', len(s.parts), 'instruments')


if __name__ == '__main__':
    main()
