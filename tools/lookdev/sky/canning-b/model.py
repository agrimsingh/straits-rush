"""CanningHill Piers: four towers under one white lattice, lifted at the sky terraces and crowns.
python3 model.py OUTDIR [key=value ...]"""
import json, math, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from relief import F, Atlas, Mesh, Relief, bake, down, lin, noise, pack_lod, sstep

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = json.load(open(os.path.join(HERE, 'site.json')))
CFG = dict(white='#f4f4f1', glass='#6c7a88', hglass='#8a96a2', refl=.14, srefl=.14, grefl=.08, hrefl=.12, col=.46, slab=.64, depth=1.0, ppm=6.5, back=.5, size=2048,
           geo=0, geo0=1, lift=.12, shade=.06, lit=.45, light=1.2, glow=.09, crown=.36, terrace=.8, ao=.4, blind=.22, seed=7,
           lightmax=6., night=.1, rails=1., sky0=.95, grough=.1, hrough=.2, srough=.29, hsrough=.33, gfill=.75, hfill=1.1, env=1., lip=.45, fill=.12, sfill=.6, fin=.5, trans=.22, bay=3.4, hbay=3.5, cage=.95)
CFG['fit'] = 1.
CFG.update(share=.30, dim=.05, lamp=1.25, clus=.85, lay=5, edge=4.5, tall=1.25, low=.65, hotel=1., frame=.36, lightmax=8.)
for kv in sys.argv[2:]:
    k, v = kv.split('='); CFG[k] = v if isinstance(CFG[k], str) else float(v)


def fit(old, new):
    """Night lighting between the first look (fit=0) and the November 2026 night photo (fit=1)."""
    return old + (new - old) * CFG['fit']


# `share` is the share of lit windows once occupied, taken from comparable lived-in towers

WHITE, GLASS, HGLASS = lin(CFG['white']), lin(CFG['glass']), lin(CFG['hglass'])
SUN = np.array([.67, .62, .41])
WARM, NEUTRAL, COOL = np.array([1., .74, .50], F), np.array([1., .88, .74], F), np.array([.86, .92, 1.], F)
AUX_WALL = (0, CFG['refl'], 0, 0)
AUX_SOLID = (0, 0, 0, 0)
AMBER = np.array([1., .70, .42], F)
UP = np.array([0., 1., 0.])
# the photo's lights are a paler warm white than the first amber
LINE = fit(AMBER, np.array([1., .82, .60], F))
WASH = fit(NEUTRAL, np.array([1., .85, .71], F))
GLOW = fit(CFG['glow'], .4)          # even wash on the lattice
FRAME = fit(CFG['crown'] * .8, CFG['frame'])  # open crown frames
EDGE = fit(CFG['crown'] * 1.8, CFG['edge'])   # light lines along the lifted edges
INNER = fit(CFG['terrace'], .35)     # glow inside terraces and crowns


def lattice(T):
    """The tall tower's lattice reads brightest in the photo, 5 Clarke Quay's dimmest."""
    return fit(1., CFG['tall'] if T.top > 120 else CFG['low'] if T.kind == 'res' else CFG['hotel'])


def curve(keys, q):
    """Periodic smooth curve through (q, value) keys around the perimeter."""
    k = np.array(sorted(keys), float); x, v = k[:, 0], k[:, 1]
    X = np.concatenate([x - 4, x, x + 4]); V = np.tile(v, 3)
    m = (V[2:] - V[:-2]) / (X[2:] - X[:-2]); m = np.concatenate([[m[0]], m, [m[-1]]])
    # no overshoot at turning points
    sl = np.diff(V) / np.diff(X)
    flatm = np.concatenate([[False], sl[1:] * sl[:-1] <= 0, [False]]); m = np.where(flatm, 0, m)
    q = np.asarray(q, float) % 4
    i = np.clip(np.searchsorted(X, q, 'right') - 1, 0, len(X) - 2)
    h = X[i + 1] - X[i]; t = (q - X[i]) / h
    return (2 * t ** 3 - 3 * t ** 2 + 1) * V[i] + (t ** 3 - 2 * t ** 2 + t) * h * m[i] + (-2 * t ** 3 + 3 * t ** 2) * V[i + 1] + (t ** 3 - t ** 2) * h * m[i + 1]


def ramp(keys, q):
    """Periodic polyline through (q, value) keys, with its corners eased."""
    k = np.array(sorted(keys), float); X = np.concatenate([k[:, 0] - 4, k[:, 0], k[:, 0] + 4]); V = np.tile(k[:, 1], 3)
    q = np.asarray(q, float) % 4
    return sum(np.interp(q + o, X, V) for o in (-.08, -.04, 0, .04, .08)) / 5


class Scoop:
    """An opening where the lattice lifts off a sky terrace.
    keys: (q, deck height, opening, depth of the recess). `tall` is the height above which
    the lattice keeps only its columns."""
    def __init__(self, keys, tall=None, cage=0., always=False):
        self.always = always
        self.k = keys; self.tall = tall; self.cage = cage
        self.y = float(np.mean([k[1] for k in keys])); self.gmax = max(k[2] for k in keys)

    def lo(self, q): return curve([(k[0], k[1]) for k in self.k], q)
    def gap(self, q): return np.maximum(curve([(k[0], k[2]) for k in self.k], q), 0)
    def hi(self, q): return self.lo(q) + self.gap(q)
    def w(self, q): return np.clip(self.gap(q) / self.gmax, 0, 1)
    def depth(self, q): return np.maximum(curve([(k[0], k[3]) for k in self.k], q), 1.5)
    def bare(self, q):
        """Top of the stretch above the opening that has columns only."""
        return np.maximum(self.hi(q), self.tall) if self.tall else self.hi(q)


class Tower:
    def __init__(self, id, kind, top, floor, bay, deck, hem, pav, rad=2.6, scoops=(), flare=(), base=15., fins=None, inset=None, shrink=0., finfaces=(0, 1, 2, 3), slot=None):
        s = SITE[id]; self.id, self.kind = id, kind
        self.c = np.array(s['c']); self.u = np.array(s['u']) / np.linalg.norm(s['u']); self.v = np.array([-self.u[1], self.u[0]])
        self.A, self.B, self.R = s['w'] / 2 - shrink, s['d'] / 2 - shrink, rad
        self.top, self.floor, self.base, self.scoops, self.flare, self.fins, self.finfaces = top, floor, base, list(scoops), list(flare), fins, finfaces
        self.deck, self.hemk, self.pav, self.slot = deck, hem, pav, slot
        self.depth = inset or CFG['depth']
        arc = math.pi / 2 * rad
        self.len = [2 * (self.A - rad) + arc, 2 * (self.B - rad) + arc] * 2
        self.nb = [max(4, round(L / bay)) for L in self.len]
        # a floor line lands on the roof deck
        self.y0 = deck - math.ceil((deck - base) / floor) * floor

    # ---- plan
    def plan(self, q, inset=0.):
        """Local (a, b) and outward normal at perimeter position q (face index + fraction)."""
        q = np.asarray(q, float); f = np.floor(q).astype(int) % 4; t = q - np.floor(q)
        A, B, R = self.A, self.B, self.R
        half = np.where(f % 2 == 0, A, B); other = np.where(f % 2 == 0, B, A)
        arc = math.pi / 2 * R; L = 2 * (half - R) + arc; s = t * L - L / 2; st = half - R
        e = np.clip(np.abs(s) - st, 0, None); ang = np.sign(s) * e / R
        x = np.clip(s, -st, st); nx, ny = np.sin(ang), np.cos(ang)
        rr = np.maximum(R - inset, .3)
        # beyond the corner radius the inset pulls the straight run in as well
        extra = np.maximum(inset - (R - .3), 0)
        x = x * (1 - extra / np.maximum(st, 1))
        px, py = x + nx * rr, other - R - extra + ny * rr
        # face 0 looks along +b with +a to the right; each next face turns a quarter
        a = np.select([f == 0, f == 1, f == 2], [px, py, -px], -py); b = np.select([f == 0, f == 1, f == 2], [py, -px, -py], px)
        na = np.select([f == 0, f == 1, f == 2], [nx, ny, -nx], -ny); nb = np.select([f == 0, f == 1, f == 2], [ny, -nx, -ny], nx)
        return np.stack([a, b], -1), np.stack([na, nb], -1)

    def world(self, p, y):
        p = np.asarray(p, float); y = np.broadcast_to(y, p.shape[:-1])
        xz = self.c + p[..., :1] * self.u + p[..., 1:] * self.v
        return np.stack([xz[..., 0], y, xz[..., 1]], -1)

    def wdir(self, n):
        xz = n[..., :1] * self.u + n[..., 1:] * self.v
        return np.stack([xz[..., 0], np.zeros(xz.shape[:-1]), xz[..., 1]], -1)

    def at(self, q, y, inset=0.):
        p, _ = self.plan(q, inset); return self.world(p, y)

    def roof(self, q):
        return np.full(np.shape(q), self.deck)

    def hem(self, q):
        """Lower edge of the open crown lattice, lifted off the deck in a wave."""
        return self.deck + np.maximum(ramp(self.hemk, q), 0)

    def spans(self, q):
        """(bottom, top) of each walled stretch at q."""
        out, b = [], np.full(np.shape(q), self.base)
        for s in self.scoops:
            out.append((b, s.lo(q))); b = s.hi(q)
        out.append((b, self.roof(q)))
        return out

    def slabbed(self, f, q, y):
        """Where the lattice keeps its horizontal members."""
        ok = np.ones(np.broadcast(q, y).shape, bool)
        if self.fins and f in self.finfaces:
            ok &= ~((y > self.fins[0]) & (y < self.fins[1]))
            for b in self.fins[2:]: ok |= np.abs(y - b) < .6
        for s in self.scoops:
            if s.tall: ok &= ~((y > s.lo(q) - .1) & (y < s.tall) & ((s.gap(q) > .4) | s.always))
        return ok

    def samples(self, f, per, corner=3):
        """Perimeter positions across face f, denser on the corner arcs."""
        L = self.len[f]; arc = math.pi / 4 * self.R / L
        mid = np.linspace(arc, 1 - arc, per + 1)
        c0 = np.linspace(0, arc, corner + 1)[:-1]; c1 = np.linspace(1 - arc, 1, corner + 1)[1:]
        return f + np.concatenate([c0, mid, c1])

    def loop(self, per, corner=3):
        return np.concatenate([self.samples(f, per, corner)[:-1] for f in range(4)] + [[4.]])


# ---------------------------------------------------------------- detailed facades
def lit_homes(T, f, nf, nb, share):
    """Occupied homes gathered in loose, uneven groups between darker stretches, each with its own
    lamp colour and level. Returns (on, colour, gain) per cell."""
    g = np.random.default_rng([int(CFG['seed']), int(T.id[1:]), f, int(CFG['lay'])])
    res = T.kind == 'res'
    top = nf - 3 - (0 if res else 1)
    nr = top - 1
    widths = [1, 2, 2, 3, 3, 4] if res else [1, 1, 2, 2, 3]

    def layout():
        # slow drift of occupancy over the face
        fld = nd.gaussian_filter(g.standard_normal((nr + 12, nb + 12)), (2.4, 3.), mode='wrap')[6:-6, 6:-6]
        band = nd.gaussian_filter1d(g.standard_normal(nr + 12), 2., mode='wrap')[6:-6]
        W = np.exp(CFG['clus'] * (.8 * fld / fld.std() + .6 * band[:, None] / band.std()))
        on = np.zeros((nr, nb), bool); home = np.full((nr, nb), -1)
        st = [share * nr * nb, 0]

        def put(i, a, n):
            a = max(0, min(nb - n, a))
            if not 0 <= i < nr or on[i, a:a + n].any(): return False
            on[i, a:a + n] = True; home[i, a:a + n] = st[1]; st[0] -= n; st[1] += 1
            return True
        for o in np.argsort(-g.random(nr * nb) ** (1 / W.ravel())):
            if st[0] <= 0: break
            i, a = divmod(int(o), nb); n = int(g.choice(widths)); a = max(0, min(nb - n, a - n // 2))
            if not put(i, a, n): continue
            # a few neighbours beside, above or below
            for _ in range(int(g.choice([0, 0, 1, 1, 2, 3]))):
                if st[0] <= 0: break
                m = int(g.choice(widths))
                if g.random() < .45:
                    gap = int(g.choice([0, 1, 1, 2, 3] if res else [1, 1, 2, 3]))
                    put(i, a + n + gap if g.random() < .5 else a - gap - m, m)
                else:
                    j = i + int(g.choice([-1, 1])) * int(g.choice([1, 1, 2, 3]))
                    put(j, a + int(g.choice([0, 0, -1, 1, -3, 3])), m)
        return on, home, W

    def flaws(m):
        # runs that touch the next floor's run only at a corner read as stairs
        lo, hi = m[:-1], m[1:]; step = 0
        for k in (1, 2, 3):
            for A, B in ((lo, hi), (hi, lo)):
                step += (A[:, :-k] & ~A[:, k:] & ~B[:, :-k] & B[:, k:]).sum() + (A[:, k:] & ~A[:, :-k] & ~B[:, k:] & B[:, :-k]).sum()
        lab, _ = nd.label(m); big = np.bincount(lab.ravel())[1:].max() / m.sum()
        dens = nd.uniform_filter(m.astype(F), (5, 5), mode='nearest')
        wide = nd.uniform_filter1d(m.mean(1), 10, mode='nearest')
        long = (m[:, :-5] & m[:, 1:-4] & m[:, 2:-3] & m[:, 3:-2] & m[:, 4:-1] & m[:, 5:]).sum() / m.sum()
        # only keep out merged masses, office-like rows and a whole dark half; dark stretches stay
        return step / m.sum() + 2 * max(0, big - .2) + 2 * max(0, dens.max() - .8) + 3 * max(0, .12 - wide.min()) + 3 * max(0, long - .04)

    m, hm, W = min((layout() for _ in range(30)), key=lambda c: flaws(c[0]))
    on = np.zeros((nf, nb), F); on[2:top + 1] = m
    home = np.full((nf, nb), -1); home[2:top + 1] = hm
    H = home.max() + 1
    # mostly warm white, with the odd cool lamp
    pal = np.array([[1., .58, .26], [1., .68, .38], [1., .77, .50], [1., .86, .68], [.80, .90, 1.]], F)
    pal = pal / (pal @ np.array([.2126, .7152, .0722], F))[:, None] * .85
    w = np.array([.15, .33, .32, .14, .06] if res else [.2, .4, .3, .08, .02])
    tint = pal[g.choice(len(pal), H, p=w)]
    level = .5 + 1.3 * g.random(H) ** 1.6
    k = np.maximum(home, 0)
    col = np.where(on[..., None] > 0, tint[k], WARM).astype(F)
    gain = (level[k] * g.uniform(.65, 1.15, (nf, nb))).astype(F)
    # a few dim rooms behind drawn curtains, mostly near the groups
    dim = np.zeros((nf, nb), bool)
    dim[2:top + 1] = ~m & (g.random((nr, nb)) < CFG['dim'] * W / W.mean())
    col[dim] = pal[g.choice(len(pal), dim.sum(), p=w)]
    gain[dim] = g.uniform(.2, .35, dim.sum())
    return np.maximum(on, dim).astype(F), col, gain


def facade(T, f, rng, k=2):
    L = T.len[f]; y0, y1 = T.base, T.deck
    front = f in (0, 1)
    ppm = CFG['ppm'] * (1 if front else CFG['back'])
    W, H = int(round(L * ppm)) * k, int(round((y1 - y0) * ppm)) * k
    r = Relief.__new__(Relief); _init(r, L, y1 - y0, W, H, y0)
    x, y = r.x, r.y
    nb = T.nb[f]; bw = L / nb; fl = T.floor
    bi = np.clip((x / bw).astype(int), 0, nb - 1); bx = x - bi * bw
    nf = int((y1 - T.y0) / fl) + 3
    fi = np.clip(((y - T.y0) / fl).astype(int) + 1, 0, nf - 1); fy = y - T.y0 - (fi - 1) * fl
    q = f + x / L
    D = T.depth
    res = T.kind == 'res'

    # per-unit randomness: homes span two or three bays, hotel rooms one
    unit = np.cumsum(rng.random((nf, nb)) < (.36 if res else .5), 1) + np.arange(nf)[:, None] * 100
    U = unit.max() + 1
    def per(fn=None):
        a = rng.random(U).astype(F); return a[unit][fi, bi]
    def cell(): return rng.random((nf, nb)).astype(F)[fi, bi]
    lit_u, warm_u, gain_u, blind_u, kind_u, tone_u = per(), per(), per(), per(), per(), per()
    c1, c2, c3, c4 = cell(), cell(), cell(), cell()
    # some floors busier than others
    # each group of four floors keeps its share of lit rooms
    busy = rng.random(nf).astype(F) * .7 + .65
    busy = (busy / np.repeat(np.add.reduceat(busy, np.arange(0, nf, 4)) / np.diff(np.append(np.arange(0, nf, 4), nf)), 4)[:nf])[fi]
    lit = (lit_u < CFG['lit'] * busy * (1 if res else 1.1)).astype(F)
    lc = np.where((warm_u < .55)[..., None], WARM, np.where((warm_u < .88)[..., None], NEUTRAL, COOL))
    gain = CFG['light'] * (.4 + 1.0 * gain_u ** 1.5)
    if CFG['fit']:
        on, col, gn = lit_homes(T, f, nf, nb, CFG['share'])
        lit, lc, gain = on[fi, bi], col[fi, bi], CFG['lamp'] * (1.15 if res else 1.) * gn[fi, bi]

    # glazing with what shows through it
    if res:
        tone = (.75 + .5 * c1)[..., None]
        # a slow drift of reflected sky across the face
        drift = 1 + .12 * noise(r.shape, 14 / r.px, rng)
        g = GLASS * tone * drift[..., None] * (.8 + .4 * fy / fl)[..., None]
        # some homes show warm interiors and pale screens through the glass
        warm = (kind_u > .72)[..., None] * (.25 + .5 * tone_u[..., None])
        g = g * (1 - warm) + lin('#9a8f80') * warm
    else:
        # flush curtain wall: even silver glass with a faint drift down each strip
        strip = rng.random(nb).astype(F)[bi]
        tone = (.92 + .1 * c1 + .08 * strip)[..., None]
        drift = 1 + .08 * noise(r.shape, 12 / r.px, rng, (2, .5))
        g = HGLASS * tone * drift[..., None] * (.94 + .12 * fy / fl)[..., None]
    # sheer curtains and blinds
    bl = (blind_u < CFG['blind'] * (1 if res else .3)).astype(F)
    drop = fl * (1 - (.25 + .7 * c2))
    if res:
        side = (kind_u < .5)
        cover = np.where(side, (bx / bw < .2 + .6 * c2) | (bx / bw > 1.1 - .5 * c3), fy > drop) * bl
        folds = .85 + .15 * np.sin(x * 9 + c3 * 6)
    else:
        cover = (fy > drop) * bl; folds = np.ones_like(x)
    cover = cover[..., None].astype(F)
    cloth = lin('#a39d92') * (.6 + .5 * tone_u[..., None]) * folds[..., None]
    cv = cover * (.55 if res else .25)
    g = g * (1 - cv) + cloth * cv
    # rooms glow from the ceiling down, with furniture low and a lamp here and there
    room = (.45 + .75 * sstep(.2, 2.6, fy)) * (.7 + .3 * np.sin(bx / bw * math.pi))
    furn = ((fy < .5 + .7 * c4) & (np.abs(bx / bw - c3) < .3)).astype(F)
    room = room * (1 - .6 * furn)
    lamp = np.exp(-(((bx / bw - c4) * bw) ** 2 + (fy - 1.5) ** 2) / .25) * (c1 > .6)
    if CFG['fit']:
        # each room its own way: open, half curtained, blind drawn or one lamp
        u = bx / bw; v = fy / fl; mode = (c1 * 7.3 + c4 * 3.1) % 1
        ceil = .55 + .9 * sstep(.25, .85, v)
        spot = np.exp(-(((u - .25 - .5 * c2) * bw) ** 2 + (fy - 1.3 - .8 * c3) ** 2) / 1.1)
        curt = np.where(np.abs(u - .5) > .45 - .2 * c3, .5, 1.1)
        drawn = np.where(v > .6 + .2 * c2, .5, 1.1) * (.85 + .15 * np.sin(x * 7))
        room = np.select([mode < .35, mode < .65, mode < .85], [ceil * curt, drawn * (.7 + .4 * v), .5 + 1.5 * spot], ceil + .6 * spot)
        room = room * (1 - .4 * furn) * (.75 + .25 * np.sin(u * math.pi))
        em = lc * (gain * room * (lit + .015 * (1 - lit)))[..., None]
    else:
        em = lc * ((gain * (room + .5 * lamp)) * (lit + .04 * (1 - lit)))[..., None]
        em = em * (1 - .45 * cover) + lc * (gain * lit * .25)[..., None] * cover
    _, n2 = T.plan(np.array(f + .5)); sun = float(np.clip(T.wdir(n2) @ SUN / .6, 0, 1))
    g0, g1 = (CFG['srough'], CFG['grough']) if res else (CFG['hsrough'], CFG['hrough'])
    gr = g0 + (g1 - g0) * sun
    r.put(True, D, g, gr + (.04 if res else .015) * c2, em)
    r.tilt[..., 0] = (c3 - .5) * .05; r.tilt[..., 1] = (c4 - .5) * .05

    frame = lin('#2b2f33')
    if res:
        # mullion in each bay, a transom, and party walls between homes
        r.solid(np.abs(bx - bw * .5) < .05, D - .05, frame, .5)
        r.solid(np.abs(fy - 2.55) < .05, D - .05, frame, .5)
        left = np.concatenate([unit[:, :1] - 1, unit[:, :-1]], 1) != unit
        party = (left[fi, bi] & (bx < .35))
        r.solid(party, D * .6, WHITE * .7, .7, WASH * GLOW * .5)
        # balcony slab behind the lattice and its glass balustrade
        slab_in = fy < .28
        r.solid(slab_in, .3, WHITE * .9, .7)
        rail = (fy >= .28) & (fy < 1.25)
        if CFG['rails']:
            rc = r.col * .55 + lin('#7d8790') * .45 * (.8 + .4 * c1[..., None])
            r.put(rail, .45, rc, gr + .03, r.emit * .7)
            r.solid(np.abs(fy - 1.25) < .05, .42, lin('#8a8f93'), .4)
            r.solid(rail & (np.abs(bx - bw * .5) < .03), .43, frame, .5)
        # the odd plant or chair on a balcony
        pl = (c4 > .93) & (((bx / bw - .3 - .4 * c2) * bw) ** 2 / .3 + (fy - 1.3) ** 2 / .5 < 1)
        r.solid(pl, .9, lin('#3f5230') * (.7 + .5 * c1[..., None]), .9)
        # light spilling onto the balcony ceiling
        spill = lc * (gain * lit * .22)[..., None]
        r.emit = np.where(np.broadcast_to(slab_in, r.shape)[..., None], spill * .5, r.emit)
        if T.slot and f in T.slot:
            # a recessed slot down the middle of the face
            sl = np.abs(x - L / 2) < 1.3
            r.put(sl, D + .8, lin('#8d9094') * (.8 + .3 * (fy / fl))[..., None], .7, WASH * GLOW * .6)
    else:
        # curtain wall behind the long fins, with a slim pale transom on every floor
        r.solid(np.abs(bx - bw * .5) < .04, D - .04, HGLASS * .85, gr + .05)
        tr = np.minimum(fy, fl - fy) < CFG['trans'] / 2
        r.solid(tr, D - .06, HGLASS * 1.35, g0 + (g1 - g0) * sun + .08, WASH * GLOW * .5)
        # louvred plant floor under the roof deck
        band = y > T.deck - fl
        lv = lin('#6f6a64') * (.88 + .24 * ((y * 3) % 1 < .5))[..., None] * np.ones((1, W, 1), F)
        r.put(band, D, lv, .7, fit(AMBER * CFG['glow'] * .5, WASH * .06 + LINE * 2. * ((np.abs(bx / bw - .5) < .12) & (np.abs(fy / fl - .5) < .1) & (c1 > .4))[..., None]))

    # the lattice
    cw, sw = CFG['col'], CFG['slab']
    dc = np.minimum(bx, bw - bx)
    ds = np.minimum(fy, fl - fy)
    colm = np.broadcast_to(dc < np.where(T.slabbed(f, q, y), cw, CFG['fin']) / 2, r.shape)
    slabm = np.broadcast_to(ds < sw / 2, r.shape).copy()
    slabm &= T.slabbed(f, q, y)
    # inside the openings the lattice is lifted away
    inside = np.zeros(r.shape, bool)
    for s in T.scoops:
        inside |= (y > s.lo(q)) & (y < s.hi(q))
    # weathering: faint streaks and panel-to-panel drift
    wear = 1 + .035 * noise(r.shape, 6 / r.px, rng) + .03 * noise(r.shape, 1. / r.px, rng, (6, .5))
    wc = WHITE * wear[..., None]
    # night: a soft wash on the lattice, stronger toward crowns and terraces
    wash = np.full(r.shape, GLOW * lattice(T), F)
    wash += fit(CFG['crown'] * .5, .03) * sstep(T.deck - 14, T.deck, y) * np.ones_like(x)
    wash += fit(CFG['crown'] * .6, .05) * sstep(T.base + 14, T.base, y) * np.ones_like(x)
    for s in T.scoops:
        near = np.minimum(np.abs(y - s.lo(q)), np.abs(y - s.hi(q)))
        wash += fit(CFG['crown'] * .8, .3) * np.exp(-near / fit(4., 2.5)) * (s.gap(q) > .5)
    # each member is grazed from its foot
    graze = fit(.65, .85) + fit(.7, .3) * np.exp(-fy / 1.2)
    wem = WASH * (wash * graze)[..., None] * wc
    if res: wem = wem + lc * (gain * lit * (.06 if CFG['fit'] else .05))[..., None]
    r.solid(colm & ~inside, .06, wc, .55, wem)
    r.solid(slabm & ~inside, 0., wc, .55, wem, side=wc * .8)
    # members that end on a lifted edge are filled out to it, so no slivers of glass remain
    for s in T.scoops:
        on = s.gap(q) > .3
        r.solid(on & (y < s.lo(q) + .1) & (y > s.lo(q) - .45), 0., wc, .55, LINE * fit(CFG['crown'] * 1.6, CFG['edge']) * wc)
        r.solid(on & (y > s.hi(q) - .1) & (y < s.hi(q) + .45), 0., wc, .55, LINE * fit(CFG['crown'] * 1.6, CFG['edge']) * wc)
    r.solid(y > T.roof(q) - .5, 0., wc, .55, LINE * fit(CFG['crown'], .4) * wc)

    # large-scale openness: lower floors sit among the neighbours
    r.occ = (CFG['sky0'] + (1 - CFG['sky0']) * sstep(T.base, T.base + (70 if T.top > 120 else 55), y)) * np.ones_like(x)
    if not front: r.occ = r.occ * (.9 + .1 * sstep(60, 100, y))
    r.occ = r.occ.astype(F)
    m = bake(r, k, lift=CFG['lift'], ao_gain=CFG['ao'], shade=CFG['shade'])
    # light thrown back by the white members keeps the shaded faces pale
    solid = sstep(.3, .45, m['rough'])
    gf = CFG['gfill'] if res else CFG['hfill']
    m['bnc'] = np.clip(.05 + (CFG['fill'] + CFG['sfill'] * (1 - sun)) * (gf + (1 - gf) * solid), 0, 1)
    return m


def _init(r, w, h, W, H, y0):
    r.w, r.h, r.y0, r.W, r.H = w, h, y0, W, H
    r.px, r.py = w / W, h / H; r.ppm = 1 / r.px
    r.x = ((np.arange(W) + .5) * r.px).astype(F)[None, :]
    r.y = (y0 + h - (np.arange(H) + .5) * r.py).astype(F)[:, None]
    s = r.shape = (H, W)
    r.d = np.zeros(s, F); r.col = np.zeros(s + (3,), F); r.rough = np.full(s, .6, F)
    r.emit = np.zeros(s + (3,), F); r.tilt = np.zeros(s + (2,), F); r.occ = np.ones(s, F); r.side = np.zeros(s + (3,), F)


def flat(col, n=8, rough=.6, emit=(0, 0, 0), ao=1., sky=1., bnc=.1, var=0., rng=None, grad=None):
    s = (n, n)
    c = np.ones(s + (3,), F) * np.asarray(col, F)
    if var: c = c * (1 + var * noise(s, n / 6, rng))[..., None]
    e = np.ones(s + (3,), F) * np.asarray(emit, F)
    a = np.full(s, ao, F); k = np.full(s, sky, F)
    if grad is not None:
        t = np.linspace(1, 0, n, dtype=F)[:, None] * np.ones((1, n), F)  # 1 at top
        g0, g1 = grad
        a = a * (g0 + (g1 - g0) * t); k = k * (g0 + (g1 - g0) * t)
        c = c * (.6 + .4 * (g0 + (g1 - g0) * t))[..., None]
    z = np.zeros(s, F)
    return dict(col=c, rough=np.full(s, rough, F), emit=e, ao=a, sky=k, bnc=np.full(s, bnc, F), nx=z, ny=z.copy())


def swatches(at, rng):
    S = {}
    g = GLOW; cr = CFG['crown']; tr = INNER
    fb = .05 + CFG['fill'] + CFG['sfill'] * .6
    S['white'] = at.add(flat(WHITE, emit=WASH * g * WHITE, bnc=fb))
    S['under'] = at.add(flat(WHITE * .95, emit=WASH * g * 1.2 * WHITE, ao=.9, sky=.8, bnc=fb))
    S['side'] = at.add(flat(WHITE * .95, emit=WASH * g * WHITE, ao=.9, sky=.9, bnc=fb))
    S['lit'] = at.add(flat(WHITE, emit=WASH * FRAME * WHITE, bnc=fb))
    S['litunder'] = at.add(flat(WHITE * .95, emit=LINE * fit(cr, CFG['frame'] * 1.1) * WHITE, ao=.9, sky=.8, bnc=fb))
    S['edge'] = at.add(flat(WHITE, emit=LINE * EDGE * WHITE, bnc=fb))
    S['dim'] = at.add(flat(WHITE, emit=(NEUTRAL * .5 + LINE * .5) * fit(cr * .7, .45) * WHITE, bnc=fb))

    # soffit of a terrace: pale coffered ceiling, darker inward, with downlights. t=0 outer edge, t=1 inner.
    r = Relief.__new__(Relief); _init(r, 24, 10, 192, 80, 0)
    x, y = r.x, r.y
    r.put(True, .15, lin('#c9c8c3'), .7)
    r.solid((np.abs((x % 3) - 1.5) > 1.42), 0., lin('#d6d5d0'), .6)
    lamp = (((x % 3) - 1.5) ** 2 + ((y % 2.5) - 1.25) ** 2) < .05
    halo = np.exp(-(((x % 3) - 1.5) ** 2 + ((y % 2.5) - 1.25) ** 2) / 1.2)
    r.emit = LINE * (tr * (.35 + .5 * halo + 3 * lamp))[..., None] * r.col
    r.occ = (1 - .2 * y / 10) * np.ones_like(x)
    S['soffit'] = at.add(bake(r, 2, lift=0)); S['soffit']['m']['bnc'] = S['soffit']['m']['bnc'] + .7

    # terrace deck: stone paving with planted beds
    r = Relief.__new__(Relief); _init(r, 24, 10, 192, 80, 0); x, y = r.x, r.y
    n1 = noise(r.shape, 6, rng); n2 = noise(r.shape, 20, rng)
    r.put(True, .6, lin('#8d877c') * (1 + .1 * n1)[..., None], .8)
    bed = ((y > 1.0) & (y < 3.2) & ((x % 12) < 9)) | ((n2 > .45) & (y > 4))
    r.solid(bed, .1 + .2 * n1, lin('#44552f') * (1 + .35 * n1)[..., None], .9)
    r.solid((y > 5) & (y < 8.5) & (x > 14) & (x < 22), .5, lin('#3d7f8c'), .1, np.array([.1, .5, .6], F) * tr)
    r.emit = r.emit + WARM * (tr * .25 * (.5 + y / 10))[..., None] * r.col
    r.occ = (1 - .5 * y / 10) * np.ones_like(x)
    S['deck'] = at.add(bake(r, 2, lift=0))

    # glazed core behind a terrace
    r = Relief.__new__(Relief); _init(r, 24, 12, 192, 96, 0); x, y = r.x, r.y
    ci = (x / 1.5).astype(int); fl = (y / 4).astype(int)
    rnd = rng.random((4, 17)).astype(F)[fl, ci]; rnd2 = rng.random((4, 17)).astype(F)[fl, ci // 3]
    fy = y % 4
    em = LINE * (fit(CFG['terrace'], 1.3) * (.5 + .8 * rnd2) * (.4 + .8 * sstep(0, 3.5, fy)) * fit(1., np.where(rnd2 > .35, 1.2, .3)))[..., None]
    r.put(True, .4, GLASS * (.9 + .5 * rnd)[..., None], CFG['grough'], em)
    r.solid(np.abs((x % 1.5) - .75) > .68, .3, lin('#30353a'), .5)
    r.solid(fy < .4, 0., lin('#b9b7b1'), .6, WARM * .2 * tr)
    r.solid((x % 6) < .5, 0., lin('#b5b3ad'), .6, WARM * .3 * tr)
    r.occ = np.full(r.shape, .85, F)
    S['core'] = at.add(bake(r, 2, lift=0, shade=.3))

    # glazed club floor behind the crown
    r = Relief.__new__(Relief); _init(r, 24, 9, 192, 72, 0); x, y = r.x, r.y
    ci = (x / 1.6).astype(int); rnd = rng.random(17).astype(F)[ci]
    r.put(True, .3, lin('#66788a') * (.9 + .3 * rnd)[..., None], .27, LINE * (fit(CFG['terrace'], 1.7) * 1.6 * (.6 + .5 * rnd) * (.4 + .8 * sstep(0, 5, y)) * fit(1., .1 + sstep(6., 3., y) * sstep(0, 1.5, 6 - np.abs((x + 2) % 16 - 8))))[..., None])
    r.solid(np.abs((x % 1.6) - .8) > .72, .2, lin('#30353a'), .5)
    r.solid(y > 8.6, 0., lin('#8a847c'), .7, LINE * fit(.2, .03))
    r.solid(np.abs(y - 3.6) < .15, .1, lin('#8a847c'), .7, LINE * fit(.2, .03))
    r.occ = np.full(r.shape, .9, F)
    S['pent'] = at.add(bake(r, 2, lift=0)); S['pent']['m']['bnc'] = S['pent']['m']['bnc'] + .15

    # bronze louvred plant box above it
    r = Relief.__new__(Relief); _init(r, 24, 11, 192, 88, 0); x, y = r.x, r.y
    lv = lin('#8a8279') * (.93 + .14 * ((x * 2.5) % 1 < .5))[..., None] * np.ones((88, 1, 1), F)
    r.put(True, .2, lv, .7, LINE * (fit(CFG['terrace'], .15) * .45 * np.exp(-y / 3.))[..., None] * np.ones((1, 192, 1), F))
    r.solid((x % 4) < .15, 0., lin('#948d85'), .6, LINE * fit(.1, .02))
    r.solid(y > 10.6, 0., lin('#a09a92'), .6, LINE * fit(.1, .02))
    S['plant'] = at.add(bake(r, 2, lift=0)); S['plant']['m']['bnc'] = S['plant']['m']['bnc'] + .35
    S['cap'] = at.add(flat(lin('#8a847d'), emit=LINE * fit(.05, .01), bnc=.3))
    S['glaze'] = at.add(flat(lin('#6c7c8c'), rough=.27, emit=LINE * fit(CFG['terrace'] * .5, .05), bnc=.2))

    # skybridge: dark cladding inside the white lattice
    r = Relief.__new__(Relief); _init(r, 44, 16, 352, 128, 0); x, y = r.x, r.y
    r.put(True, .5, lin('#5a5550') * (.9 + .2 * ((x * 2) % 1 < .5))[..., None] * np.ones((128, 1, 1), F), .6, LINE * fit(CFG['terrace'] * .25, .03))
    r.solid((y > 5.6) & (y < 7.2) & ((x % 3.4) > .8), .45, lin('#3c4650'), .3, LINE * fit(CFG['terrace'] * .8, .5))
    for yy in (1.5, 5, 8.5, 12, 15.3): r.solid(np.abs(y - yy) < .35, 0., WHITE, .55, (LINE * .5 + NEUTRAL * .5) * fit(CFG['crown'] * 1.1, 1.6))
    r.solid(np.abs((x % 3.4) - 1.7) > 1.4, .05, WHITE, .55, (LINE * .5 + NEUTRAL * .5) * fit(CFG['crown'] * 1.1, 1.6))
    S['bridge'] = at.add(bake(r, 2, lift=0, ao_gain=.5, shade=.1)); S['bridge']['m']['bnc'] = S['bridge']['m']['bnc'] + fb

    # roof with planting, pool and plant
    r = Relief.__new__(Relief); _init(r, 40, 40, 256, 256, 0); x, y = r.x, r.y
    n1 = noise(r.shape, 5, rng); n2 = noise(r.shape, 24, rng)
    r.put(True, 1., lin('#8a867e') * (1 + .12 * n1)[..., None], .85)
    edge = np.minimum(np.minimum(x, 40 - x), np.minimum(y, 40 - y))
    r.solid((edge < 5 + 2 * n2) & (edge > 1), .3 + .3 * n1, lin('#46582f') * (1 + .35 * n1)[..., None], .9)
    r.solid((x > 9) & (x < 30) & (y > 8) & (y < 13), .9, lin('#3f8794'), .1, np.array([.1, .45, .55], F) * tr)
    r.solid((x > 12) & (x < 28) & (y > 20) & (y < 31), 0., lin('#a3a29c'), .8)
    r.solid((x > 14) & (x < 26) & (y > 22) & (y < 29) & ((x % 3) < 2), -.0, lin('#6f7273'), .6)
    S['roof'] = at.add(bake(r, 2, lift=0))

    S['dark'] = at.add(flat(lin('#3a3f44'), rough=.5, ao=.7, sky=.6))
    return S


# ---------------------------------------------------------------- meshes
class Kit:
    def __init__(self, at, S, lod):
        self.at, self.S, self.lod, self.m = at, S, lod, Mesh()

    def sw(self, name, shape):
        return np.broadcast_to(self.at.uv(self.S[name], .5, .5), tuple(shape) + (2,))

    def strip(self, A, B, name, toward, aux=AUX_SOLID, mask=None, N=None):
        """Band between two polylines."""
        P = np.stack([A, B]); self.m.grid(P, self.sw(name, P.shape[:2]), aux, N=N, mask=None if mask is None else mask[None], toward=toward)

    def beam(self, a, b, w, d, n, name, faces=3, under=None):
        """A member from a to b, `w` wide across and `d` deep behind the plane facing n."""
        a, b, n = np.asarray(a, float), np.asarray(b, float), np.asarray(n, float)
        t = b - a; L = np.linalg.norm(t)
        if L < 1e-3: return
        t /= L; s = np.cross(n, t); s /= np.linalg.norm(s) + 1e-9
        h = s * w / 2; k = -n * d
        uv = self.sw(name, (4,))
        self.m.quad(a - h, b - h, b + h, a + h, uv, AUX_SOLID, n)
        if faces >= 2:
            lo = -1 if s[1] > 0 else 1
            e = h * lo
            self.m.quad(a + e, b + e, b + e + k, a + e + k, self.sw(under or name, (4,)), AUX_SOLID, s * lo)
        if faces >= 3:
            e = -h * lo
            self.m.quad(a + e, b + e, b + e + k, a + e + k, uv, AUX_SOLID, -s * lo)
        if faces >= 4:
            self.m.quad(a - h + k, b - h + k, b + h + k, a + h + k, uv, AUX_SOLID, -n)

    def run(self, P, N, w, d, name, under='under', top=True, back=False, mask=None):
        """A horizontal member swept along polyline P with outward normals N."""
        h = UP * w / 2; k = -N * d
        self.strip(P - h, P + h, name, N, mask=mask, N=np.stack([N, N]))
        self.strip(P - h, P - h + k, under, -UP, mask=mask, N=-UP)
        if top: self.strip(P + h, P + h + k, name, UP, mask=mask, N=UP)
        if back: self.strip(P - h + k, P + h + k, name, -N, mask=mask, N=np.stack([-N, -N]))


def runs(mask):
    """Index ranges of consecutive true entries."""
    out, i = [], 0
    while i < len(mask):
        if mask[i]:
            j = i
            while j < len(mask) and mask[j]: j += 1
            out.append((i, j)); i = j
        else: i += 1
    return out


def tower_mesh(K, T, charts, geo):
    lod = K.lod; at = K.at
    per, corner = [(12, 3), (8, 2), (4, 1)][lod]
    cw, sw = CFG['col'], CFG['slab']

    # ---- walls
    for f in range(4):
        g = geo[f]; ch = charts[f]; inset = CFG['lip'] if g else 0.
        q = T.samples(f, per, corner)
        _, n2 = T.plan(q); N = T.wdir(n2)
        aux = (0, CFG['srefl'] if f == 0 else CFG['grefl'] if f == 1 else CFG['refl'], 0, 0)
        if T.kind != 'res' and f == 1: aux = (0, CFG['hrefl'], 0, 0)
        for b, t in T.spans(q):
            P = np.stack([T.at(q, b, inset), T.at(q, t, inset)])
            U = np.stack([at.uv(ch, q - f, (y - T.base) / (T.deck - T.base)) for y in (b, t)])
            K.m.grid(P, U, aux, N=np.broadcast_to(N, P.shape))
        if not g: continue
        # geometric lattice standing in front of the baked wall
        qs = T.samples(f, 1, 2 if lod == 0 else 1)
        _, n2 = T.plan(qs); Ns = T.wdir(n2)
        fine = f + np.linspace(0, 1, T.nb[f] * 2 + 1)
        _, n3 = T.plan(fine); Nf = T.wdir(n3)
        spf = T.spans(fine)
        for i in range(1, int(round((T.deck - T.y0) / T.floor))):
            y = T.y0 + i * T.floor
            ok = np.zeros(len(fine), bool)
            for b, t in spf: ok |= (y > b + .6) & (y < t - .6)
            ok &= T.slabbed(f, fine, np.full_like(fine, y))
            name = 'white'
            if ok.all():
                K.run(T.at(qs, y), Ns, sw, inset, name, top=lod == 0)
            else:
                for a, b in runs(ok):
                    if b - a < 2: continue
                    sel = np.unique(np.concatenate([[a], np.arange(a, b)[::6], [b - 1]]))
                    K.run(T.at(fine[sel], y), Nf[sel], sw, inset, name, top=lod == 0)
        for i in range(T.nb[f]):
            qc = np.array(f + i / T.nb[f])
            _, nc = T.plan(qc); nc = T.wdir(nc)
            for b, t in T.spans(qc):
                b, t = float(b), float(t)
                if t - b < 1: continue
                if g >= 2: segs = [(b, t)]
                else:
                    yy = np.arange(b, t, .5); bare = ~T.slabbed(f, np.full_like(yy, qc), yy)
                    segs = [(yy[a], yy[e - 1] + .5) for a, e in runs(bare)]
                for a, e in segs:
                    if e - a > .8: K.beam(T.at(qc, a, .05), T.at(qc, e, .05), cw, inset, nc, 'white', faces=3)

    # ---- terraces
    q = T.loop(per, corner)
    _, n2 = T.plan(q); N = T.wdir(n2)
    for s in T.scoops:
        lo, hi = s.lo(q), s.hi(q); gap = hi - lo
        op = gap > .3; mask = op[:-1] | op[1:]
        if not mask.any(): continue
        w = s.w(q); D = 1.2 + (s.depth(q) - 1.2) * sstep(0, 3, gap)
        A, B = T.at(q, lo), T.at(q, hi)
        # the deck settles toward the core and the soffit rises into it
        ilo = lo - .6 * w
        ihi = hi + 1.2 * w
        C, E = T.at(q, ilo, D), T.at(q, ihi, D)
        arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(A[:, [0, 2]], axis=0), axis=1))])
        for a, b in runs(mask):
            i = a
            while i < b:
                j = i + 1
                while j < b and arc[j + 1] - arc[i] <= 24: j += 1
                sl = slice(i, j + 1); u = np.minimum((arc[sl] - arc[i]) / 24, 1) * .98 + .01
                def band(P0, P1, name, toward, t1=1., aux=AUX_SOLID):
                    U = np.stack([at.uv(K.S[name], u, np.zeros_like(u) + .02), at.uv(K.S[name], u, np.zeros_like(u) + min(t1, .98))])
                    K.m.grid(np.stack([P0[sl], P1[sl]]), U, aux, toward=toward)
                band(A, C, 'deck', UP); band(B, E, 'soffit', -UP)
                band(C, E, 'core', N[sl], min(1, float((ihi - ilo)[sl].max()) / 12), AUX_WALL)
                i = j
            sl = slice(a, b + 1)
            if lod < 2:
                K.run(A[sl] + N[sl] * .12, N[sl], .65, 1.2, 'edge', 'edge' if CFG['fit'] else 'litunder')
                K.run(B[sl] + N[sl] * .12, N[sl], .65, 1.2, 'edge', 'edge' if CFG['fit'] else 'litunder')
        if lod < 2 and s.cage:
            # stretches of lattice left standing across the opening
            for f in range(4):
                for i in range(T.nb[f]):
                    qc = np.array(f + i / T.nb[f]); g_ = float(s.gap(qc))
                    if .8 < g_ < s.cage * s.gmax:
                        _, nc = T.plan(qc)
                        K.beam(T.at(qc, s.lo(qc), .05), T.at(qc, s.hi(qc), .05), cw, .5, T.wdir(nc), 'lit', faces=3)

    # ---- roof and open crown
    qr = T.loop(max(2, per // 2), max(1, corner - 1)) if lod < 2 else T.loop(2, 1)
    ry = T.roof(qr); p2, _ = T.plan(qr)
    R0 = T.world(p2, ry); R1 = T.world(p2 * .6, ry)
    cen = T.world(np.zeros(2), ry.mean())
    ruv = lambda p: at.uv(K.S['roof'], .5 + p[..., 0] / (2 * T.A) * .96, .5 + p[..., 1] / (2 * T.B) * .96)
    K.m.grid(np.stack([R0, R1]), np.stack([ruv(p2), ruv(p2 * .6)]), AUX_SOLID, toward=UP)
    K.m.grid(np.stack([R1, np.broadcast_to(cen, R1.shape)]), np.stack([ruv(p2 * .6), ruv(p2 * 0)]), AUX_SOLID, toward=UP)
    crown(K, T, lod)
    if lod < 2:
        for (qa, qb, out, h) in T.flare: flare(K, T, qa, qb, out, h, lod)


def at_rect(K, it): return K.at.uv(it, np.array([.02, .98, .98, .02]), np.array([.02, .02, .98, .98]))


def block(K, T, a0, a1, b0, b1, y0, ys, name, h, aux=AUX_SOLID, cap='cap'):
    """A box in tower coordinates whose four top corners may differ in height."""
    c = np.array([[a0, b1], [a1, b1], [a1, b0], [a0, b0]], float); it = K.S[name]
    for i in range(4):
        j = (i + 1) % 4; e = c[j] - c[i]; L = np.linalg.norm(e); n = T.wdir(np.array([-e[1], e[0]]) / L)
        m = max(1, math.ceil(L / 24))
        for k in range(m):
            t0, t1 = k / m, (k + 1) / m; p, q = c[i] + e * t0, c[i] + e * t1
            ya, yb = ys[i] + (ys[j] - ys[i]) * t0, ys[i] + (ys[j] - ys[i]) * t1
            u1 = min(.98, .02 + L / m / 24)
            va, vb = min(.98, (ya - y0) / h), min(.98, (yb - y0) / h)
            U = K.at.uv(it, np.array([.02, u1, u1, .02]), np.array([.02, .02, vb, va]))
            K.m.quad(T.world(p, y0), T.world(q, y0), T.world(q, yb), T.world(p, ya), U, aux, n)
    P = [T.world(c[i], ys[i]) for i in range(4)]
    n = np.cross(P[1] - P[0], P[3] - P[0]); n = n / np.linalg.norm(n)
    K.m.quad(*P, at_rect(K, K.S[cap]), AUX_WALL if cap == 'glaze' else AUX_SOLID, n if n[1] > 0 else -n)


def crown(K, T, lod):
    """Open lattice crown over the roof deck. Its lower edge lifts in a wave off one corner."""
    cw, sw = CFG['col'], CFG['slab']
    A, B = T.A, T.B
    for a0, a1, b0, b1, g, ys in T.pav:
        box = (a0 * A, a1 * A, b0 * B, b1 * B)
        ys = [T.deck + v for v in ys]
        if g: block(K, T, *box, T.deck, [min(T.deck + g, v) for v in ys], 'pent', 9, AUX_WALL, 'glaze')
        if max(ys) > T.deck + g + .1: block(K, T, *box, T.deck + g, [max(v, T.deck + g + .05) for v in ys], 'plant', 11)

    step = [1, 1, 2][lod]; thick = CFG['cage'] if lod < 2 else 1.6
    for f in range(4):
        for i in range(0, T.nb[f], step):
            qc = f + i / T.nb[f]; y = float(T.hem(qc))
            _, n = T.plan(qc); n = T.wdir(n)
            if lod == 2:
                K.beam(T.at(qc, y - .2), T.at(qc, T.top), cw * thick, .5, n, 'lit', faces=1)
                K.beam(T.at(qc, y - .2, .2), T.at(qc, T.top, .2), cw * thick, .5, -n, 'lit', faces=1)
            else: K.beam(T.at(qc, y - .2), T.at(qc, T.top), cw * thick, .4, n, 'lit', faces=4 if lod == 0 else 3)
    q = T.loop([2, 1, 1][lod], [3, 2, 1][lod])
    _, n2 = T.plan(q); N = T.wdir(n2)
    qf = T.loop([12, 8, 4][lod], [2, 2, 1][lod]); _, n3 = T.plan(qf); Nf = T.wdir(n3); ry = T.hem(qf)

    def member(P, NN, name='lit', w=sw):
        if lod == 2:
            K.strip(P - UP * .45, P + UP * .45, name, NN); K.strip(P - UP * .45 - NN * .2, P + UP * .45 - NN * .2, name, -NN)
        else: K.run(P, NN, w * CFG['cage'], .5, name, 'edge' if name == 'edge' and CFG['fit'] else 'litunder', top=lod == 0, back=True)
    rows = max(1, round((T.top - T.deck) / T.floor)); rh = (T.top - T.deck) / rows
    for i in range(1, rows + 1):
        y = T.deck + i * rh - (sw / 2 if i == rows else 0)
        ok = ry < y - .8
        if ok.all() or i == rows: member(T.at(q, y), N)
        else:
            for a, b in runs(ok):
                if b - a > 1: member(T.at(qf[a:b], y), Nf[a:b])
    hem = T.at(qf, ry + .2)
    if not CFG['fit']: return member(hem, Nf, 'edge', sw * 1.25)
    # only the lifted stretch of the hem carries a light line
    up = (ry[:-1] + ry[1:]) / 2 > T.deck + 1.2
    cut = [0, *(np.nonzero(up[1:] != up[:-1])[0] + 1), len(up)]
    for a, b in zip(cut, cut[1:]):
        member(hem[a:b + 1], Nf[a:b + 1], 'edge' if up[a] else 'lit', sw * 1.25)


def flare(K, T, qa, qb, out, h, lod):
    """Lattice members sweeping outward to the podium like a lifted hem."""
    n = max(2, int((qb - qa) * 13))
    seg = 5 if lod == 0 else 3
    ts = np.linspace(0, 1, seg + 1)
    qs = np.linspace(qa, qb, n + 1)
    def o(q, t):
        e = sstep(0, .25, np.minimum(q - qa, qb - q) / (qb - qa) + 1e-9)
        return out * e * (1 - np.sqrt(np.maximum(1 - t * t, 0)))
    for q in qs:
        _, nn = T.plan(q); nn = T.wdir(nn)
        P = [T.at(q, T.base + h * (1 - t), -float(o(q, t))) for t in ts]
        for i in range(seg):
            d = P[i + 1] - P[i]; s = np.cross(UP, nn); fn = np.cross(s, d); fn /= np.linalg.norm(fn)
            if fn @ nn < 0: fn = -fn
            K.beam(P[i], P[i + 1], CFG['col'], .4, fn, 'dim', faces=3 if lod == 0 else 1)
    qq = np.linspace(qa, qb, n + 1 if lod == 0 else n // 2 + 2)
    _, nn = T.plan(qq); NN = T.wdir(nn)
    for t in (.6, 1.):
        K.run(T.at(qq, T.base + h * (1 - t) + .2, -o(qq, t)), NN, .4, .5, 'dim', top=False)


def bridge(K, y):
    """Skybridge between the residential towers: a clad span in white lattice that flares into both towers."""
    a, b = np.array([-950., -934.4]), np.array([-905., -940.6])
    L = np.linalg.norm(b - a); d = (b - a) / L; nrm = np.array([-d[1], d[0]])
    n = [20, 14, 6][K.lod]
    t = np.linspace(0, 1, n + 1); t = .5 - .5 * np.cos(t * math.pi) * .6 - (.5 - t) * .4
    e = np.minimum(t, 1 - t) * L
    fl = np.clip(1 - e / 15, 0, 1) ** 2.2
    mid = y + 1.5 * (1 - 2 * t)
    top = mid + 3.2 + fl * 6
    bot = mid - 2.6 - fl * 12 + .8 * np.sin(t * math.pi)
    wid = 3.0 + fl * 5

    def P(off, yy):
        xz = a + np.outer(t * L, d) + np.outer(off, nrm); return np.stack([xz[:, 0], yy, xz[:, 1]], -1)
    N3 = np.array([nrm[0], 0, nrm[1]]); it = K.S['bridge']
    u = .01 + .98 * t
    v = lambda yy: np.clip((yy - (y - 8)) / 16, .02, .98)
    for sg in (1, -1):
        A, B = P(sg * wid, bot), P(sg * wid, top)
        M = (bot + top) / 2
        rows = [bot, M, top] if K.lod < 2 else [bot, top]
        K.m.grid(np.stack([P(sg * wid, r) for r in rows]), np.stack([K.at.uv(it, u, v(r)) for r in rows]), AUX_SOLID, N=N3 * sg)
        if K.lod < 2:
            NN = np.broadcast_to(N3 * sg, A.shape)
            K.run(B + NN * .15, NN, .6, .8, 'dim', top=False)
            K.run(A + NN * .15, NN, .6, .8, 'edge', 'litunder', top=False)
    K.m.grid(np.stack([P(-wid, bot), P(wid, bot)]), np.stack([K.at.uv(it, u, u * 0 + .2), K.at.uv(it, u, u * 0 + .5)]), AUX_SOLID, N=-UP)
    K.m.grid(np.stack([P(-wid, top), P(wid, top)]), np.stack([K.at.uv(K.S['deck'], u, u * 0 + .5), K.at.uv(K.S['deck'], u, u * 0 + .85)]), AUX_SOLID, N=UP)


# ---------------------------------------------------------------- the four towers
def towers():
    # q: 0 west corner, 0..1 south-west face, 1 south corner, 1..2 south-east face, 2 east corner, 3 north corner
    # Heights in world metres (ground near 4), measured from photos.
    F_, L24, L45 = 3.4, 89., 159.
    bay, hbay = CFG['bay'], CFG['hbay']
    t1 = Tower('w1057491643', 'res', 184, F_, bay, deck=L45 + 6 * F_ - 2.4, base=16.,
               hem=[(0, 0), (2, 0)], pav=[(-.62, .62, -.62, .62, 0, [4.6] * 4)], slot=(2,),
               scoops=[Scoop([(0, L24, 8, 8), (.45, L24, 4.5, 6), (.9, L24, 1.5, 4), (1.05, L24, 3.5, 6), (1.3, L24, .8, 3), (1.5, L24, 0, 2),
                              (2.6, L24, 0, 2), (3.2, L24, 2.5, 5), (3.6, L24, 6, 7)], tall=L24 + 3 * F_ - .5, always=True),
                       Scoop([(0, L45, 1, 3), (.5, L45, 4.5, 7), (1.0, L45, 8.5, 11), (1.5, L45, 4.5, 8), (1.95, L45, .8, 3), (2.3, L45, 0, 2),
                              (2.8, L45, 3, 6), (3.3, L45, 4.5, 8), (3.8, L45, .5, 3)], tall=L45 + 3 * F_ - .5, cage=.25)],
               flare=[(-.1, .9, 3, 6), (3.1, 3.9, 3, 6)])
    # pav: (a0, a1, b0, b1) as shares of the half extents, glazed height, top at the (+b -a), (+b +a), (-b +a), (-b -a) corners
    t5 = Tower('r14107426', 'res', 101, F_, bay, deck=89., base=15.,
               hem=[(0, 0), (1.1, 0), (1.95, 7.5), (2.05, 7.5), (2.6, 2.5), (2.9, 0)],
               pav=[(-.72, .74, -.74, .74, 4., [10.2] * 4)],
               flare=[(1.1, 1.9, 3, 6)])
    t7 = Tower('w1057491644', 'hotel', 86, 3.3, hbay, deck=73., base=15., fins=(30, 73 - 3.3 - .5), inset=.5,
               hem=[(0, 0), (.42, 0), (.88, 7.5), (1.02, 7.5), (1.97, .3), (2.05, 0)],
               pav=[(-.72, .15, -.75, .62, 0, [10.5] * 4), (.15, .76, -.75, .5, 12, [7.2, 7.2, 2., 2.]), (.15, .62, .5, .74, 0, [7.6] * 4)],
               flare=[(-.6, .9, 4, 7), (1.1, 1.9, 3, 6)])
    t3 = Tower('w1057491641', 'hotel', 85, 3.3, hbay, deck=72., base=15., fins=(30, 72 - 3.3 - .5), inset=.5,
               hem=[(1.5, 0), (2.3, 0), (3.0, 7), (3.9, 0), (.6, 0)],
               pav=[(-.7, .7, -.7, .7, 3.6, [10] * 4)],
               flare=[(3.1, 4.3, 4, 7)])
    return [t1, t5, t7, t3]


def panorama(W=512):
    """Sky, a low city horizon and ground, as the glass mirrors them. Stores sqrt(radiance / 4)."""
    H = W // 2; rng = np.random.default_rng(3)
    el = (.5 - (np.arange(H) + .5) / H) * math.pi
    e = el[:, None, None]
    zen, hor, gnd = np.array([.55, .85, 1.5]), np.array([1.5, 1.65, 1.8]), np.array([.22, .23, .22])
    sky = hor + (zen - hor) * np.clip(e / 1.2, 0, 1) ** .6
    img = np.where(e > 0, sky, gnd * np.ones(3)) * np.ones((H, W, 3))
    cl = noise((H, W), 18, rng, (.5, 1.5)); img = img + (np.clip(cl, 0, 1)[..., None] * .5) * (e > .05)
    x = 0
    while x < W:
        w = int(rng.integers(4, 16)); hgt = rng.random() ** 2 * .22 + .02
        c = np.array([.45, .47, .5]) * (.5 + rng.random())
        rows = (el < hgt) & (el > -.3)
        img[rows, x:x + w] = c * (1 + .3 * (np.arange(rows.sum()) % 3 == 0))[:, None, None]
        x += w
    img = nd.gaussian_filter(img, (1, 1, 0))
    return (np.sqrt(np.clip(img / 4, 0, 1)) * 255 + .5).astype(np.uint8)


def main(out):
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(int(CFG['seed']))
    Ts = towers()
    at = Atlas(int(CFG['size']))
    S = swatches(at, rng)
    geo1 = [int(CFG['geo']), int(CFG['geo']), 0, 0]
    geo0 = [int(CFG['geo0']), int(CFG['geo0']), 0, 0]
    charts = {(T.id, f): at.add(facade(T, f, np.random.default_rng(int(rng.integers(1 << 30))))) for T in Ts for f in range(4)}
    at.pack(); print('atlas fill', round(at.used, 2))
    maps = at.compose(CFG['lightmax'])
    if CFG['env']: maps['env'] = panorama()
    for k, a in maps.items(): Image.fromarray(a).save(f'{out}/{k}.png')
    origin = np.array([-925., 0., -935.])
    lods = []; allp = []
    for lod, geo in enumerate([geo0, geo1, [0] * 4]):
        K = Kit(at, S, lod)
        for T in Ts:
            tower_mesh(K, T, [charts[T.id, f] for f in range(4)], geo)
        bridge(K, 86.)
        data = pack_lod(K.m, origin); open(f'{out}/lod{lod}.bin', 'wb').write(data)
        P, N, U, A, I = K.m.arrays(); allp.append(P)
        np.savez(f'{out}/lod{lod}.npz', P=P, N=N, U=U, I=I)
        lods.append(dict(file=f'lod{lod}.bin', tris=K.m.tris, bytes=len(data)))
        print(f'lod{lod}: {K.m.tris} tris, {len(data) / 1e3:.0f} kB')
    P = np.concatenate(allp)
    json.dump(dict(id='canning-b', replaces=list(SITE), min=P.min(0).round(1).tolist(), max=P.max(0).round(1).tolist(), ground=4, lods=lods, lights=[],
                   baked=dict(maps={k: f'{k}.png' for k in maps}, origin=origin.tolist(), lightMax=CFG['lightmax'], bytes=0, night=CFG['night'])), open(f'{out}/site.json', 'w'))


if __name__ == '__main__':
    main(sys.argv[1])
