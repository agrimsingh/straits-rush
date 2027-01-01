"""Cue registry."""
CUES = {}


def _reg(name, loop, gain, n, bed, **kw):
    def deco(fn):
        CUES[name if name.startswith('step.') else 'amb.' + name] = dict(fn=fn, loop=loop, gain=gain, n=n, bed=bed, kw=kw)
        return fn
    return deco


def loop(name, gain=-8, n=1, bed=False, **kw):
    return _reg(name, True, gain, n, bed, **kw)


def shot(name, gain=-8, n=1, **kw):
    return _reg(name, False, gain, n, False, **kw)
