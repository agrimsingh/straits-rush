"""Cue registry. Each recipe renders one variation from its own seeded generator."""
CUES = {}


def cue(cid, gain=-6, pri=50, var=1, loop=False, kbps=None, **kw):
    def wrap(fn):
        CUES[cid] = dict(fn=fn, gain=gain, pri=pri, var=var, loop=loop, kbps=kbps, kw=kw)
        return fn
    return wrap
