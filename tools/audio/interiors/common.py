"""Shared setup for the interiors bank: ambience DSP helpers plus a second source cache."""
import os
import sys
from functools import lru_cache

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(HERE, '..', 'ambience'))
import dsp  # noqa: E402

SOURCES = os.environ.get('INT_SOURCES', os.path.join(dsp.STORE, 'internal', 'audio', 'sources', 'interiors'))
_amb_load = dsp._load


@lru_cache(maxsize=None)
def _load(name, ch):
    p = os.path.join(SOURCES, name + '.flac')
    return dsp.aud.load(p, ch).astype(np.float64) if os.path.exists(p) else _amb_load(name, ch)


dsp._load = _load  # dsp.src and dsp.walla resolve excerpts through this

CUES = {}


def _reg(name, loop, gain, n, bus, **kw):
    def deco(fn):
        CUES[name] = dict(fn=fn, loop=loop, gain=gain, n=n, bus=bus, kw=kw)
        return fn
    return deco


def room(name, gain, **kw):
    return _reg('amb.' + name, True, gain, 1, 'ambience', **{'pri': 25, 'reverb': 0.1, 'maxVoices': 1, **kw})


def shot(name, gain, n=1, bus='ambience', **kw):
    return _reg(name, False, gain, n, bus, **kw)
