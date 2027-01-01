"""Cue registry filled by the recipe modules."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'music'))
from lib import motif  # noqa: E402

REG = {}


def mot(shape='call', base=72, beat=0.16):
    """The shared Straits Rush motif as [(midi, start_s, len_s)]. Default base: C5."""
    t, out = 0.0, []
    for m, b in motif.notes(shape, base):
        out.append((m, t, b * beat))
        t += b * beat
    return out


def cue(cid, n=1, loop=False, bus='sfx', gain=-5.0, pri=55, note='', verb=0.10, space='room', kbps=96, cut=None, low=110, **kw):
    def deco(fn):
        REG[cid] = dict(id=cid, fn=fn, n=n, loop=loop, bus=bus, gain=gain, pri=pri, note=note,
                        verb=verb, space=space, kbps=kbps, cut=cut, low=low, kw=kw)
        return fn
    return deco


def alias(cid, src, note=''):
    REG[cid] = dict(id=cid, alias=src, note=note)
