#!/usr/bin/env python3
"""Refits the night light of the baked South Beach towers to recent night photos.

Replays bake.py with the same random stream, so every facade lands where it did, and replaces only
the emission. Geometry, albedo, surface and glass cover are copied unchanged from the baked bundle.

  python3 tools/lookdev/sky-southbeach-b/relight.py [in.bin] [out.bin]
"""
import io, json, os, struct, sys, zlib
import numpy as np
from PIL import Image
from scipy import ndimage

DIR = 'public/__cursor/assets/lookdev/sky/southbeach-b/'
SRC = sys.argv[1] if len(sys.argv) > 1 else DIR + 'towers.bin'
OUT = sys.argv[2] if len(sys.argv) > 2 else DIR + 'towers-nf2.bin'

# Shares of lit panes, gains and glow, matched to the photos.
# grid, louvre: faint light on slab edges and louvre bands; glow: city glow on frames and louvres; glass: share of it left on glass;
# far: share of the light that mips take from sparse windows, given back at distance;
# dim: share of scene light and reflection taken off the glass after dusk.
FITS = {
    'fit': dict(hotel=.16, home=.16, office=.36, gain=1.35, ogain=1.0, open=.55, dark=.006, grid=.012, louvre=.025, warm=.3, garden=.3, glint=.25,
                steel=.6, crown=.32, plant=.8, line=1.0, screen=1.2, tick=.4, glow=.1, glass=.3, far=.25, dim=.5),
}

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bake.py')).read()
defs, rest = src.split('# ------------------------------------------------------------------ towers')
towers = rest.split('for T in (SOUTH, NORTH): prepare(T)')[0]
plains = rest.split('for T in (SOUTH, NORTH): prepare(T)')[1].split('RECT, ALB, SRF, EMI = pack()')[0]


def rooms(kind, floors, panes, pw, r, F):
    """Lit level and warmth per pane: clusters of short runs, often over two floors, between dark stretches."""
    L = np.zeros((floors, panes), np.float32); T = np.zeros_like(L)
    want = F[kind] * floors * panes
    # A few busy zones per face.
    zone = ndimage.gaussian_filter(r.random((floors, panes)), (1.6, 5 / pw))
    zone = (zone - zone.min()) / (np.ptp(zone) + 1e-9)
    weight = (zone ** 2.5 + .15).ravel(); weight /= weight.sum()
    unit = 4.4 / pw
    tries = 0
    while (L > 0).sum() < want and tries < 2000:
        tries += 1
        f, b = divmod(int(r.choice(weight.size, p=weight)), panes)
        lvl = .55 + .6 * r.random() ** 1.2
        t = r.uniform(.55, .85) if r.random() < F['warm'] else r.uniform(.05, .35)
        stack = int(r.choice([1, 1, 1, 1, 2, 2]))
        n = max(1, round(r.choice([.5, 1, 1, 1.5, 1.5, 2, 2.5]) * unit))
        for k in range(stack):
            g = f + k
            if g >= floors or (L > 0).sum() >= want: break
            m = max(1, n - int(r.integers(0, 3)) * k); c = int(np.clip(b + int(r.integers(-2, 3)) * k, 0, max(0, panes - m)))
            seg = slice(c, min(panes, c + m))
            v = lvl * r.uniform(.55, 1.1, len(L[g, seg])) * (r.random(len(L[g, seg])) > .15)
            L[g, seg] = np.maximum(L[g, seg], v); T[g, seg] = t
    return L, T


def offices(floors, panes, r, F):
    """Tenants light whole stretches of a floor, usually two to four floors together."""
    L = np.zeros((floors, panes), np.float32); T = np.zeros_like(L)
    want = F['office'] * floors * panes
    on = np.zeros(floors, bool); tries = 0
    while (L > 0).sum() < want - .3 * panes and tries < 500:
        tries += 1
        run = int(r.integers(1, 4)) if floors > 6 else 1; f = int(r.integers(0, max(1, floors - run + 1)))
        if tries < 200 and on[max(0, f - 1):f + run + 1].any(): continue
        if tries >= 200 and on[f]: continue
        lvl, t = r.uniform(.5, .85), r.uniform(.2, .5)
        n = max(2, round(panes * r.uniform(.6, 1))); b = int(r.integers(0, panes - n + 1))
        for g in range(f, min(floors, f + run)):
            if on[g] or (L > 0).sum() >= want - .3 * panes: continue
            on[g] = True
            c0 = int(np.clip(b + r.integers(-2, 3), 0, panes - 2)); c1 = int(np.clip(b + n + r.integers(-2, 3), c0 + 2, panes))
            L[g, c0:c1] = lvl * r.uniform(.8, 1.1) * np.repeat(r.uniform(.55, 1.15, panes), 3)[:c1 - c0]; T[g] = t
    for g in np.nonzero(~on)[0]:
        if r.random() < .15:
            b = int(r.integers(0, max(1, panes - 3))); L[g, b:b + 3] = .4; T[g] = .3
    return L, T


def relight(F):
    g = {'__name__': 'bake'}
    exec(defs, g); exec(towers, g)
    Face, temp, WARM, NEUT = g['Face'], g['temp'], g['WARM'], g['NEUT']
    old_occ, old_room, old_put = g['occupancy'], Face.room, Face.put
    state = dict(name='', stats=[], panes=[])

    def occ(kind, floors, bays):
        L, T = old_occ(kind, floors, bays)  # Keeps the random stream of the first bake.
        return L * 0, T

    def room(s, x0, y0, x1, y1, d, glass, gl, light, col, kind, tx=0., ty=0., blind=None):
        old_room(s, x0, y0, x1, y1, d, glass, gl, light, col, kind, tx, ty, blind)
        if state['name'] in ('sg', 'ng'): return
        state['panes'].append((x0, y0, x1, y1, d, kind))

    def put(s, x0, y0, x1, y1, d, alb, gl=0., em=None, tx=0., ty=0.):
        if em is not None and state['name'][1:2] == 'l': em = None  # Open balcony bays stay dark.
        return old_put(s, x0, y0, x1, y1, d, alb, gl, em, tx, ty)

    def bake(s):
        down = lambda a: a.reshape((s.H, g['SS'], s.W, g['SS']) + a.shape[2:]).mean((1, 3))
        z = np.zeros((s.H, s.W), np.float32)
        return dict(alb=down(s.alb), gl=down(s.gl), nx=z, ny=z, ao=z + 1, em=down(s.em))

    g['occupancy'] = occ; Face.room = room; Face.put = put; Face.bake = bake

    def paint(s, name, panes, r):
        kind = panes[0][5]; side = name[1] == 'l' or name == 'podium'
        cols = max(2, round(s.w / (1.5 if side else 1.8 if kind == 'office' else 2.2)))
        rows = max(1, round(s.h / (4.6 if kind == 'office' else 3.7)))
        pw = s.w / cols; fh = s.h / rows
        L, T = offices(rows, cols, r, F) if kind == 'office' else rooms(kind, rows, cols, pw, r, F)
        if name != 'podium': state['stats'].append((kind, (L > 0).sum(), L.size))
        gain = F['ogain'] if kind == 'office' else F['gain']
        if name.endswith('r'): gain *= .5 * F['screen']
        em = np.zeros_like(s.em)
        for x0, y0, x1, y1, d, _ in panes:
            f, c = int(y0 / fh), int(x0 / pw)
            q = s.sl(x0, y0, x1, y1)
            if q[0].stop <= q[0].start or q[1].stop <= q[1].start: continue
            u, v = np.broadcast_arrays(*s.local(q, x0, y0, x1, y1))
            edge = np.minimum(1, np.minimum(u, 1 - u) * (5 if kind != 'office' else 8))
            if kind == 'office':
                # A lit ceiling band over dimmer desks.
                lo = .25 if side else .2
                prof = np.where(v > .88, .1, np.where(v > .5, 1.2, np.where(v > lo, .5, .05))) * (.5 + .5 * edge)
            else:
                lo = .45 if side else .5 - F['open'] / 2
                hi = .9 if side else .5 + F['open'] / 2
                cx = r.uniform(.3, .7)
                pool = .75 + .45 * np.exp(-((u - cx) ** 2 / .2 + (v - (lo + hi) / 2) ** 2 / .15))
                prof = np.where((v > lo) & (v < hi), pool, .06) * np.clip((np.minimum(u, 1 - u) - .08) * 8, 0, 1)
            lvl = L[f, c] * gain * (.8 if d < -1.5 else 1)
            col = temp(T[f, c]) if lvl > 0 else NEUT
            lit = (prof * (lvl if lvl > 0 else F['dark']))[..., None] * col
            em[q] = lit * (s.gl[q] > .2)[..., None]
            if side and lvl > 0:
                # Light spilling onto the blades below.
                e = s.sl(x0, f * fh, x1, f * fh + 1.6)
                em[e] += ((s.gl[e] == 0)[..., None] * col * lvl * .07).astype(np.float32)
        if name.endswith('r'):
            for x in np.linspace(0, s.w, 6)[1:-1]: em[s.sl(x - .4, 0, x + .4, s.h)] = 0
        s.em = (s.em + em).astype(np.float32)
        if side and kind != 'office':
            # A little light on the louvre bands keeps the banding readable.
            s.em += ((s.gl == 0) & (s.d < .45))[..., None] * F['louvre'] * np.array([.9, .95, 1.05], np.float32)
        if not side:
            # Faint slab edges keep the floor grid readable.
            for f in range(rows):
                e = s.sl(0, f * fh, s.w, f * fh + .3)
                s.em[e] += F['grid'] * np.array([.9, .95, 1.05], np.float32)

    def tile(name, mk):
        if name in g['tiles']: return name
        state['name'] = name; state['panes'] = []
        f = mk() if callable(mk) else mk
        r = np.random.default_rng(zlib.crc32(name.encode()))
        if name.endswith('r') and name[0] == 'n':
            # Light lines on the raked screen.
            f.em *= F['line']
        if state['panes']: paint(f, name, state['panes'], r)
        if name in ('sg', 'ng'):
            # Patchy wash with a few lit panes along the back wall.
            patch = np.interp(f.x[0], np.linspace(0, f.w, 9), r.uniform(.35, 1.25, 9))
            f.em *= (F['garden'] * patch)[None, :, None]
            for x in np.arange(1, f.w - 2, 3):
                if r.random() < .3:
                    f.em[f.sl(x, 3.2, x + r.uniform(1, 2.4), 5.2)] += WARM * F['glint'] * r.uniform(.4, 1)
        k = dict(steel=F['steel'], steelw=F['crown'], plant=F['plant'], line=F['line'], soffit=F['garden'] * .7, under=max(F['garden'], .6),
                 lawn=F['garden'], leaf=F['garden'], conc=F['garden']).get(name)
        if k is not None: f.em *= k
        if name == 'tip':
            # Only the upper end of each crown fin is lit.
            f.em[:] = (np.clip((f.y / f.h - (1 - F['tick'])) / .06, 0, 1) * 1.4 + .03)[..., None] * np.array([.95, .97, 1.0], np.float32)
        g['tiles'][name] = f.bake()
        return name

    g['tile'] = tile
    for T in (g['SOUTH'], g['NORTH']): g['prepare'](T)
    exec(plains, g)
    rect, A, _, E = g['pack']()
    for kind in ('hotel', 'home', 'office'):
        a = [s for s in state['stats'] if s[0] == kind]
        print(f'  {kind}: {sum(s[1] for s in a) / sum(s[2] for s in a):.0%} lit')
    return rect, A, E


def read(p):
    b = open(p, 'rb').read(); n = struct.unpack('<I', b[:4])[0]
    head = json.loads(b[4:4 + n]); d = b[4 + n:]
    return head, lambda s: d[s[0]:s[0] + s[1]]


head, part = read(SRC)
decode = lambda k: np.asarray(Image.open(io.BytesIO(part(head['maps'][k]))).convert('RGB'))
old, alb = decode('light'), decode('albedo')
blobs = []
def add(b):
    o = sum(len(x) for x in blobs); blobs.append(b + b'\0' * (-len(b) % 4)); return [o, len(b)]

out = dict(head, lods=[dict(l, at=add(part(l['at']))) for l in head['lods']], maps={k: add(part(head['maps'][k])) for k in ('albedo', 'surface')}, fits={})
for name, F in FITS.items():
    print(name)
    rect, A, E = relight(F)
    off = np.abs(A[..., :3] * 255 - alb).mean()
    if off > 5: sys.exit(f'atlas layout differs from {SRC} ({off:.1f})')
    lum = E.max(-1); lit = lum > 1e-3
    warm = np.where(lit, np.clip((E[..., 0] - E[..., 2]) / np.maximum(lum, 1e-3) * 1.4 + .3, 0, 1), 0)
    warm = np.where(lit, warm, ndimage.maximum_filter(warm, 5))
    img = np.dstack([np.sqrt(np.clip(lum / head['emax'], 0, 1)) * 255, warm * 255, old[..., 2]])
    b = io.BytesIO(); Image.fromarray((img + .5).astype(np.uint8)).save(b, 'WEBP', lossless=True, quality=80, method=4)
    key = 'light' if name == 'fit' else 'light-' + name
    out['maps'][key] = add(b.getvalue())
    out['fits'][name] = dict(map=key, glow=F['glow'], glass=F['glass'], far=F['far'], dim=F['dim'])
    print(f'  {key}: {len(b.getvalue()) // 1024} KB')
hj = json.dumps(out).encode(); hj += b' ' * (-len(hj) % 4)
open(OUT, 'wb').write(struct.pack('<I', len(hj)) + hj + b''.join(blobs))
