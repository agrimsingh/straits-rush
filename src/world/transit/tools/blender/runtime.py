"""Defaults for the runtime half of a baked hall's manifest (see kit/baked/manifest.ts)."""


def lane(at, core=0.5, reach=1.9, along='z', **kw):
    return dict(along=along, at=at, core=core, reach=reach, **kw)


def walk(a, b, width=1.6, strength=0.8):
    return dict(kind='walk', **{'from': list(a)}, to=list(b), width=width, strength=strength)


def touch(a, b, width=0.2):
    return dict(kind='touch', **{'from': list(a)}, to=list(b), width=width)


def rounded(v):
    if isinstance(v, float):
        return round(v, 3)
    if isinstance(v, (list, tuple)):
        return [rounded(x) for x in v]
    if isinstance(v, dict):
        return {k: rounded(x) for k, x in v.items()}
    return v


# Bayfront's own look, with firmer contact shading and less added ceiling darkening, which the bake carries.
BAYFRONT_LOOK = dict(key=0.118, bias=-0.32, clarity=0.22, shadows=[0.64, 0.82], highlights=[1.2, 1.5], lift=0.8, glow=1.0,
                     saturation=1.2, ceiling=0.15, contact=0.7, white=[0.6, 2.6])


def bayfront_b2(L):
    B1, B2, B3, C1 = L['B1'], L['B2'], L['B3'], L['C1']
    _, N0, _, S0 = L['well']
    top = B2 + L['LOW']
    return dict(
        chunk='core', floors=[B3, B2, B1],
        boxes=[[-8.1, B2 - 0.1, -51.1, 8.1, top + 0.05, 51.1],
               [-4.75, top - 0.05, N0 - 0.05, 4.95, C1 - 0.45, S0 + 0.05],
               [-11.7, B1 - 0.05, -50.1, -4.65, C1 + 0.05, 50.1],
               [-4.75, B1 - 0.05, -50.1, 8.1, C1 + 0.05, N0],
               [-4.75, B1 - 0.05, S0, 8.1, C1 + 0.05, 50.1],
               [-3.1, top - 0.05, -41.9, 3.1, B1, -33.8],
               [-8.1, B3 - 0.1, -51.1, 8.1, B3 + 3.7, 51.1]],
        probes=[dict(at=[0, B2 + 1.8, 7], zone=[-8, B2, N0, 8, top, S0]),
                dict(at=[0, B1 + 1.0, 8], zone=[-4.7, top, N0, 4.9, C1, S0]),
                dict(at=[3.5, B2 + 1.8, -18], zone=[-8, B2, -51, 8, top, N0]),
                dict(at=[3.5, B2 + 1.8, 33], zone=[-8, B2, S0, 8, top, 51]),
                dict(at=[0, B1 + 1.7, -40], zone=[-4, B1, -50, 4, C1, -30]),
                dict(at=[0, B3 + 1.7, -16], zone=[-8, B3, -51, 8, B2, 15]),
                dict(at=[3.5, B3 + 1.7, 40], zone=[-8, B3, 15, 8, B2, 51])],
        traffic=[lane(4.4, wander=0.25), lane(-4.4, wander=-0.25),
                 lane(0, 1.0, 3.2, span=[6, 2, 6], strength=0.8), lane(0, 1.0, 3.2, span=[-28, 1.5, 4], strength=0.8)],
        glazing=dict(band=-6.0, rail=-7.1),
        # Below B2 the banks sit in the dimmer lower hall.
        dimBelow=[-17.5, -14.5, 0.65],
        space=dict(box=[-8, B2 - 0.5, -51, 8, B1 - 0.5, 51], look=BAYFRONT_LOOK),
        wear=[walk((x, B2, -30), (x, B2, 30)) for x in (-4.4, 4.4)] + [touch((x, B2 + 0.95, 1.5), (x, B1 + 0.95, N0)) for x in (-1.2, 1.2)],
    )
