"""Lays out vendors, shoppers, queues and walking lanes from the measured streets.

python3 tools/characters/it/market/layout.py PROBE carts.json OUT [--maps DIR]
Writes OUT/market.json and OUT/market.bin (see src/characters/it/market/data.ts).
"""
import argparse, json, math, os, random, zlib
import numpy as np
from scipy import ndimage as nd

S = 0.2      # probe cell
CELL = 0.4   # stored cell
STEP = 0.01
ROLES = ['browse', 'touch', 'show', 'confer', 'vendor', 'sell', 'tidy', 'cook', 'serve', 'order', 'queue', 'wait', 'chat', 'carry', 'sit', 'pair']
R = {r: i for i, r in enumerate(ROLES)}
# Stretches of each street, in metres along it, that have shopfronts worth stopping at.
SPANS = {'pagoda': [(4, 185)], 'trengganu': [(8, 56), (68, 112), (150, 160)], 'smith': [(4, 145)], 'sago': [(8, 106)]}


def heading(dx, dz): return math.atan2(-dx, -dz)


class Area:
    def __init__(self, d, name):
        m = json.load(open(f'{d}/{name}.json'))
        self.id, self.W, self.D, self.half, self.base = name, m['W'], m['D'], m['half'], m['base']
        N = self.W * self.D; b = open(f'{d}/{name}.bin', 'rb').read()
        f = np.frombuffer(b[:N * 12], '<f4').reshape(3, self.D, self.W).astype(float)
        u = np.frombuffer(b[N * 12:], 'u1').reshape(2, self.D, self.W)
        self.floor, self.top, self.roof, self.cell, self.cover = f[0], f[1], f[2], u[0].astype(int) - 1, u[1]
        a, e = np.array(m['a']), np.array(m['b']); self.L = np.linalg.norm(e - a)
        self.a, self.u = a, (e - a) / self.L; self.n = np.array([-self.u[1], self.u[0]])
        has = self.floor > -50
        # Fill pinholes in the floor.
        idx = nd.distance_transform_edt(~has, return_distances=False, return_indices=True)
        near = nd.distance_transform_edt(~has) < 2.5
        self.floor = np.where(near, self.floor[tuple(idx)], -100)
        self.h = np.where(self.top > -50, self.top - self.floor, 0)
        self.solid = (self.h > 0.22) | ((self.cover & (1 | 4 | 16 | 32 | 64)) > 0) | (self.floor < -50)
        self.road = ((self.cover & 8) > 0) | (self.cell == 6)
        self.roofed = self.roof < 50
        self.groups, self.lanes, self.taken = [], [], []
        self.rng = random.Random(name)

    def world(self, s, l): return self.a + self.u * s + self.n * l
    def wdir(self, s, l): return self.u * s + self.n * l
    def local(self, x, z):
        v = np.array([x, z]) - self.a; return float(v @ self.u), float(v @ self.n)
    def ij(self, s, l): return int(s / S), int((l + self.half) / S)
    def inside(self, i, j): return 0 <= i < self.W and 0 <= j < self.D
    def y(self, s, l): i, j = self.ij(s, l); return float(self.floor[j, i])
    def room(self, s, l):
        i, j = self.ij(s, l); return float(self.clear[j, i]) if self.inside(i, j) else 0.0
    def free(self, s, l, room=0.3, gap=0.7):
        return self.room(s, l) >= room and all((s - p) ** 2 + (l - q) ** 2 >= gap * gap for p, q in self.taken)
    def jit(self, a): return (self.rng.random() - 0.5) * 2 * a

    def cramped(self, s, l, ds, dl):
        """Whether an outstretched arm would meet a pillar, wall or goods."""
        n = math.hypot(ds, dl) or 1; ds, dl = ds / n, dl / n
        if self.wall[self.ij(s, l)[::-1]] < 0.6: return True
        for f in (0.3, 0.5, 0.7, 0.9):
            for o in (-0.3, 0, 0.3):
                i, j = self.ij(s + ds * f - dl * o, l + dl * f + ds * o)
                if not self.inside(i, j) or self.solid[j, i]: return True
        return False

    def member(self, s, l, ds, dl, role, y=None):
        self.taken.append((s, l))
        x, z = self.world(s, l); i, j = self.ij(s, l)
        tight = role not in ('cook', 'serve', 'sit', 'touch') and self.cramped(s, l, ds, dl)
        return [round(float(x), 2), round(self.y(s, l) if y is None else y, 2), round(float(z), 2), round(heading(*self.wdir(ds, dl)), 2),
                R[role] + (32 if self.roofed[j, i] else 0) + (64 if tight else 0)]

    def group(self, rank, members):
        if members: self.groups.append([round(rank, 3)] + [v for m in members for v in m])

    def finish(self, ok):
        self.ok = ok
        self.clear = nd.distance_transform_edt(ok) * S
        self.wall = nd.distance_transform_edt(~self.solid) * S


def turned(ds, dl, a): return ds * math.cos(a) - dl * math.sin(a), ds * math.sin(a) + dl * math.cos(a)


# ------------------------------------------------------------------ streets

def fronts(A, side):
    """Per column: where the walkway starts and where the shopfront stands, in metres from the axis."""
    W, c = A.W, A.D // 2
    kerb, front, goods = np.full(W, np.nan), np.full(W, np.nan), np.zeros(W)
    for i in range(W):
        js = np.arange(c, A.D if side > 0 else -1, side)
        fl, cell, solid, roof = A.floor[js, i], A.cell[js, i], A.solid[js, i], A.roofed[js, i]
        b = np.nonzero(cell == 5)[0]
        if not len(b): continue
        b = b[0]
        # The walkway begins where the floor steps up under cover.
        k = next((q for q in range(5, b) if cell[q] == 3 or (roof[q] and fl[q] > A.base + 0.08)), None)
        if k is None: continue
        while k > 5 and abs(fl[k - 1] - fl[k]) < 0.02 and fl[k] > A.base + 0.08: k -= 1
        kerb[i] = k * S
        # Past the pillars, the first thing standing across the way, or a little beyond the mapped edge.
        q = k + 5
        while q < min(len(js) - 1, b + 3) and not solid[q] and abs(fl[q] - fl[min(k + 4, len(js) - 1)]) < 0.2: q += 1
        front[i] = q * S
        if q < len(js) and solid[q]: goods[i] = A.h[js[min(q + 1, len(js) - 1)], i]
    return kerb, front, goods


def trading(A, side, front):
    """Per column, whether an open shop stands behind the front. Shutters down and blank walls draw nobody."""
    c = A.D // 2
    js = np.arange(c, A.D if side > 0 else -1, side)
    cov = A.cover[js]
    live = np.zeros(A.W, bool)
    for i in range(A.W):
        if np.isnan(front[i]): continue
        q = int(front[i] / S)
        col = cov[max(0, q - 3):q + 25, i]
        shut, shop = np.nonzero(col & 2)[0], np.nonzero(col & 128)[0]
        live[i] = len(shop) > 0 and not (len(shut) and shut[0] <= shop[0] + 2)
    # Door frames and mullions leave narrow gaps.
    return nd.uniform_filter1d(live.astype(float), 7) > 0.5


def street(A):
    spans = SPANS[A.id]
    along = (np.arange(A.W) + 0.5) * S
    live = np.zeros(A.W, bool)
    for s0, s1 in spans: live |= (along >= s0) & (along < s1)
    F = {sd: fronts(A, sd) for sd in (-1, 1)}
    lat = (np.arange(A.D) + 0.5) * S - A.half
    ok = ~A.solid & ~A.road & np.isin(A.cell, (2, 3, 5))
    for sd in (-1, 1):
        kerb, front, _ = F[sd]
        # The mapped edge is coarse, so the front line is smoothed over each shop.
        sm = front.copy()
        for i in range(A.W):
            w = front[max(0, i - 8):i + 9]; w = w[~np.isnan(w)]
            if len(w) > 6 and not np.isnan(front[i]): sm[i] = max(front[i], min(np.percentile(w, 60), front[i] + 0.6))
        F[sd] = (kerb, sm, F[sd][2])
        lim = np.where(np.isnan(sm), 6.0, sm + 0.2)
        ok &= ~((lat[:, None] * sd) > lim[None, :])
    A.finish(ok)
    rng = A.rng

    # Walking lanes down the street, kept off the kerbs.
    for s0, s1 in spans:
        s = s0
        while s < s1 - 10:
            e = min(s1, s + 45)
            for l in (-2.2, -1.0, 0.2, 1.4, 2.4):
                l += A.jit(0.3)
                run = [q for q in np.arange(s, e, 1.0)]
                good = [A.room(q, l) > 0.7 for q in run]
                k = 0
                while k < len(run):
                    if not good[k]: k += 1; continue
                    m = k
                    while m + 1 < len(run) and good[m + 1]: m += 1
                    if m - k >= 12: A.lanes.append([round(float(v), 2) for v in (*A.world(run[k], l), *A.world(run[m], l))] + [0])
                    k = m + 1
            s = e - 8

    for sd in (-1, 1):
        kerb, front, goods = F[sd]
        shop = trading(A, sd, front)
        # A lane along the five-foot way where it runs clear.
        for s0, s1 in spans:
            i0, i1 = int(s0 / S), int(s1 / S)
            i = i0
            while i < i1 - 40:
                seg = slice(i, min(i1, i + 100))
                kb, fr = kerb[seg], front[seg]
                if np.isnan(kb).mean() < 0.2:
                    best = None
                    for l in np.arange(np.nanmedian(kb) + 0.9, np.nanmedian(fr) - 0.3, 0.2):
                        run = [A.room(q * S, sd * l) >= 0.4 for q in range(seg.start, seg.stop, 3)]
                        n = next((k for k, g in enumerate(run) if not g), len(run))
                        if n >= 20 and (best is None or n > best[0]): best = (n, l)
                    if best:
                        n, l = best
                        A.lanes.append([round(float(v), 2) for v in (*A.world(i * S, sd * l), *A.world(i * S + (n - 1) * 0.6, sd * l))] + [1])
                i += 80

        s = spans[0][0] + rng.random() * 2
        while s < spans[-1][1]:
            i = int(s / S); s0 = s; s += 1.8 + rng.random() * 2.0
            if not live[i] or np.isnan(front[i]): continue
            kb, fr = kerb[i], front[i]
            # Something to look at: goods set out in the walkway, or the front itself.
            depth = fr
            for q in np.arange(kb + 0.6, fr, S):
                ii, jj = A.ij(s0, sd * q)
                if A.solid[jj, ii] and (A.cover[jj, ii] & 1) == 0: depth = q; break
            ii, jj = A.ij(s0, sd * (depth + 0.3))
            hgt = A.h[max(0, jj - 2):jj + 3, max(0, ii - 2):ii + 3].max() if A.inside(ii, jj) else 0
            low = 0.4 < hgt < 1.3
            P = lambda a, d: (s0 + a, sd * d)
            toward = (0, sd)
            rank = rng.random()
            kind = rng.random()
            M = []

            def put(a, d, ds, dl, role, room=0.4, gap=0.65):
                # Step back from pillars and goods until there is room for the arms.
                for back in (0, 0.2, 0.4, 0.6):
                    p = P(a, d - back)
                    ii, jj = A.ij(*p)
                    if A.free(*p, room, gap) and A.wall[jj, ii] >= (0.4 if role == 'touch' else 0.5): break
                else: return False
                M.append(A.member(*p, ds, dl, role)); return True

            shut = not shop[i]
            if shut:  # nobody browses a closed front; a few stop beside it to talk or wait
                if kind > 0.55: continue
                kind = 0.8 if kind < 0.35 else 0.9
            if not shut and depth - kb < 1.3:  # the walkway is full of goods or tables, so people look from the street
                d = min(kb, depth) - 0.5 - rng.random() * 0.3
                if kind < 0.6:
                    put(-0.45, d, *turned(*toward, A.jit(0.3)), rng.choice(['show', 'browse', 'touch' if low else 'browse']))
                    put(0.5, d - 0.15 - rng.random() * 0.3, *turned(*toward, A.jit(0.35)), rng.choice(['confer', 'browse']))
                elif kind < 0.85: put(0, d, *turned(*toward, A.jit(0.5)), 'browse')
            elif kind < 0.5:  # browsing
                n = rng.choices([1, 2, 3], [4, 5, 1.5])[0]
                d = depth - (0.55 if low else 0.7 + rng.random() * 0.6)
                lead = 'touch' if low else 'browse'
                if n == 1: put(0, d, *turned(*toward, A.jit(0.6)), lead)
                else:
                    first = 'show' if rng.random() < 0.4 else lead
                    put(-0.45, d, *turned(*toward, A.jit(0.3)), first)
                    put(0.5, d - 0.2 - rng.random() * 0.4, *turned(*toward, A.jit(0.35)), 'confer' if rng.random() < 0.5 else 'browse')
                    if n == 3: put(0.1 + A.jit(0.4), d - 1.2, *turned(*toward, A.jit(0.6)), rng.choice(['browse', 'wait']))
            elif kind < 0.68:  # a shopkeeper in the doorway, perhaps with a customer
                a = 0.6 if rng.random() < 0.5 else -0.6
                out = (0, -sd)
                if rng.random() < 0.7:
                    sg = 1 if a > 0 else -1
                    d = depth - 0.6
                    if put(a, d, -sg, -sd * 0.5, 'sell'):
                        put(a - sg * 1.0, d - 0.45, sg, sd * 0.45, 'order')
                        if rng.random() < 0.4: put(a - sg * 1.5, d - 1.1, sg, sd * 0.8, 'wait')
                else:
                    put(a, depth - 0.5, *turned(*out, A.jit(0.6)), 'vendor')
            elif kind < 0.74:  # a short queue along the front
                sg = 1 if rng.random() < 0.5 else -1
                d = depth - 0.6
                if put(0, d, *toward, 'order'):
                    for k in range(1, 2 + rng.randrange(3)):
                        if not put(sg * (0.75 * k + 0.1), d - 0.35 - 0.1 * k + A.jit(0.12), -sg, sd * 0.45, 'queue'): break
                rank *= 0.8
            elif kind < 0.86:  # friends stopped at the edge of the walkway
                d = kb - 0.6 - rng.random() * 0.5 if rng.random() < 0.5 else (kb + depth) / 2 + 0.2
                n = rng.choice([2, 2, 3])
                a0 = rng.random() * 6.28; r = 0.55 if n == 2 else 0.7
                pts = [(math.cos(a0 + k * 6.283 / n) * r, math.sin(a0 + k * 6.283 / n) * r) for k in range(n)]
                if all(A.free(*P(a, d + b), 0.35, 1.2) for a, b in pts):
                    for a, b in pts: put(a, d + b, -a, -sd * b, 'chat')
            else:
                if rng.random() < 0.5 and not shut: put(0, kb - 0.5 - rng.random() * 0.6, *turned(*toward, A.jit(0.5)), 'browse')
                else: put(0, kb - 0.4 - rng.random() * 0.8, *turned(1 if rng.random() < 0.5 else -1, -sd * 0.5, A.jit(0.6)), 'wait')
            A.group(rank, M)


# ------------------------------------------------------------------ Lau Pa Sat

def forecourt(A, C):
    ox, oz = C['o']; cr, sr = math.cos(C['rot']), math.sin(C['rot'])
    I, J = np.meshgrid((np.arange(A.W) + 0.5) * S, (np.arange(A.D) + 0.5) * S - A.half)
    X, Z = A.a[0] + I - ox, A.a[1] + J - oz
    px, pz = np.abs(X * cr - Z * sr), np.abs(X * sr + Z * cr)
    octd = np.maximum(np.maximum(px, pz), (px + pz) * math.sqrt(0.5))
    ok = ~A.solid & ~A.road & (octd > 33.2) & (octd < 62)
    for f in C['annexes']:
        dx, dz = X + ox - f['x'], Z + oz - f['z']
        ok &= ~((np.abs(dx * f['ax'] + dz * f['az']) < f['w'] / 2 + 0.3) & (np.abs(dx * f['fx'] + dz * f['fz']) < f['d'] / 2 + 0.3))
    A.finish(ok)
    rng = A.rng
    for x, z in C['taken']: A.taken.append(A.local(x, z))

    def at(f, a, b): return A.local(f['x'] + f['ax'] * a + f['fx'] * b, f['z'] + f['az'] * a + f['fz'] * b)
    def vec(f, a, b): return (f['ax'] * a + f['fx'] * b, f['az'] * a + f['fz'] * b)  # the strip runs along +x

    def put(M, f, a, b, da, db, role, room=0.28, gap=0.65):
        p = at(f, a, b)
        if not A.free(*p, room, gap): return False
        M.append(A.member(*p, *vec(f, da, db), role)); return True

    def line(M, f, a, b, da, db, n):
        """A loose queue: it bends, people stand staggered and half turned, and some wait in pairs."""
        l = math.hypot(da, db); da, db = da / l, db / l
        bend = (0.25 + rng.random() * 0.3) * (1 if rng.random() < 0.5 else -1)
        side = 1 if rng.random() < 0.5 else -1
        k, paired = 0, rng.choice([0, 1, 1, 9])
        while k < n:
            da, db = turned(da, db, bend + A.jit(0.15))
            st = 0.85 + rng.random() * 0.5; a += da * st; b += db * st
            side = -side if rng.random() < 0.75 else side
            o = side * (0.15 + rng.random() * 0.3)
            for o in (o, -o, 0):
                pa, pb = a - db * o, b + da * o
                if A.free(*at(f, pa, pb), 0.35, 0.7): break
            # Face the counter more than the back of the person ahead.
            ta, tb = -0.4 - pa, 0.6 - pb; tl = math.hypot(ta, tb); ta, tb = ta / tl, tb / tl
            if k >= paired and n - k >= 2:
                qa, qb = pa + db * side * 0.75 + da * 0.25, pb - da * side * 0.75 + db * 0.25
                if A.free(*at(f, pa, pb), 0.35, 0.7) and A.free(*at(f, qa, qb), 0.35, 0.7):
                    ua, ub = (qa - pa) / 0.79, (qb - pb) / 0.79
                    put(M, f, pa, pb, ua * 0.75 + ta * 0.65, ub * 0.75 + tb * 0.65, 'pair', 0.35, 0.7)
                    put(M, f, qa, qb, -ua * 0.75 + ta * 0.65, -ub * 0.75 + tb * 0.65, 'pair', 0.35, 0.7)
                    k += 2; paired = 9; a += da * 0.3; b += db * 0.3
                    continue
            turn = (0.25 + rng.random() * 0.6) * (1 if rng.random() < 0.5 else -1)
            if rng.random() < 0.1: turn *= 2
            if not put(M, f, pa, pb, *turned(ta, tb, turn), 'queue', 0.35, 0.7): break
            k += 1

    for i, f in enumerate(C['carts']):
        M = []
        # The skewers' handles face the front, so the cook works from that side of the grill.
        for a, b, da, db in ((0.75, 1.02, -0.25, -1), (1.62, 0.3, -1, -0.15), (0.4, 1.05, 0, -1), (0.3, -1.0, 0, 1)):
            if put(M, f, a, b, da, db, 'cook', 0.25): break
        put(M, f, -1.65, 0.5, 0.5, 1, 'serve', 0.25) or put(M, f, -1.2, 1.05, 0.3, 1, 'serve', 0.25)
        A.group(0, M)
        M = []
        busy = i % 3 != 1
        if put(M, f, -0.75, 1.45, -0.4, -1, 'order') or put(M, f, -0.4, 1.5, 0, -1, 'order'):
            n = 3 + rng.randrange(3) if busy else 2
            ways = [(-0.5, 1), (0.2, 1), (-1, 0.7)]; rng.shuffle(ways)
            for da, db in ways + [(0.8, 0.8)]:
                before = len(M); line(M, f, -0.75, 1.45, da, db, n)
                if len(M) - before >= min(2, n): break
        A.group(0.05 if busy else 0.3, M)
        M = []
        for k in range(12):
            a, b = 1.5 + rng.random() * 2.5, 1.5 + rng.random() * 2.5
            if rng.random() < 0.5: a = -a
            if put(M, f, a, b, *turned(0, 1, A.jit(1.5)), 'carry', 0.4, 1.2):
                # Often with a friend.
                if rng.random() < 0.6:
                    t = rng.random() * 6.28; c, e = a + math.cos(t) * 0.9, b + math.sin(t) * 0.9
                    if A.free(*at(f, c, e), 0.4, 0.8):
                        M[-1][3] = round(heading(*A.wdir(*vec(f, c - a, e - b))) + A.jit(0.4), 2)
                        put(M, f, c, e, *turned(a - c, b - e, A.jit(0.4)), 'chat', 0.4, 0.8)
                break
        A.group(0.3 + rng.random() * 0.4, M)

    for i, f in enumerate(C['parasols']):
        M = []
        for x, z, dx, dz in f['seats']:
            if rng.random() < 0.7:
                s, l = A.local(x, z)
                M.append(A.member(s, l, dx, dz, 'sit', A.base + 0.01))
        A.group(0.1 + rng.random() * 0.5, M)

    # Lanes around the apron.
    for k in range(16):
        a = k * math.pi / 8
        for r in (40, 43, 46, 49):
            cx, cz = ox + math.cos(a) * r, oz + math.sin(a) * r
            s, l = A.local(cx, cz)
            if A.room(s, l) < 0.8: continue
            best = None
            for t in np.linspace(-0.6, 0.6, 9):
                ds, dl = math.cos(a + math.pi / 2 + t), math.sin(a + math.pi / 2 + t)
                ext = []
                for sg in (1, -1):
                    e = 0
                    while e < 18 and A.free(s + ds * sg * (e + 0.5), l + dl * sg * (e + 0.5), 0.6, 0.9): e += 0.5
                    ext.append(e)
                if best is None or sum(ext) > sum(best[0]): best = (ext, ds, dl)
            (e0, e1), ds, dl = best
            if e0 + e1 >= 12:
                A.lanes.append([round(float(v), 2) for v in (*A.world(s - ds * e1, l - dl * e1), *A.world(s + ds * e0, l + dl * e0))] + [0])
                break


def draw(A, path):
    from PIL import Image, ImageDraw
    k = 3
    im = np.zeros((A.D, A.W, 3), np.uint8) + 40
    im[A.ok] = 150; im[A.ok & A.roofed] = 110; im[A.solid] = (150, 50, 50); im[A.road] = (60, 60, 120)
    I = Image.fromarray(im).resize((A.W * k, A.D * k), Image.NEAREST); d = ImageDraw.Draw(I)
    P = lambda x, z: (lambda s, l: (s / S * k, (l + A.half) / S * k))(*A.local(x, z))
    for ln in A.lanes: d.line([P(*ln[:2]), P(*ln[2:4])], fill=(80, 200, 255) if ln[4] else (255, 255, 255))
    col = [(0, 255, 0), (0, 160, 0), (120, 255, 120), (0, 255, 200), (255, 0, 255), (255, 120, 255), (200, 0, 200), (255, 140, 0), (255, 200, 0), (255, 255, 0), (200, 200, 0), (0, 0, 255), (100, 100, 255), (255, 255, 255), (0, 0, 0), (255, 100, 100)]
    for g in A.groups:
        for m in range(1, len(g), 5):
            x, y = P(g[m], g[m + 2]); h = g[m + 3]
            fx, fz = -math.sin(h), -math.cos(h); v = np.array([fx, fz])
            d.ellipse([x - 3, y - 3, x + 3, y + 3], fill=col[g[m + 4] & 31]); d.line([x, y, x + (v @ A.u) * 9, y + (v @ A.n) * 9], fill='black', width=2)
    if A.W > 700:
        w = I.width // 3; O = Image.new('RGB', (w, I.height * 3))
        for q in range(3): O.paste(I.crop((q * w, 0, (q + 1) * w, I.height)), (0, q * I.height))
        I = O
    I.save(path)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('probe'); ap.add_argument('carts'); ap.add_argument('out'); ap.add_argument('--maps')
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    C = json.load(open(a.carts)); blob = b''; areas = []
    for name in [*SPANS, 'laupasat']:
        A = Area(a.probe, name)
        forecourt(A, C) if name == 'laupasat' else street(A)
        w, d = A.W // 2, A.D // 2
        ok = A.ok[:d * 2, :w * 2].reshape(d, 2, w, 2).all((1, 3))
        fl = A.floor[:d * 2, :w * 2].reshape(d, 2, w, 2).mean((1, 3))
        base = A.base - 1
        q = np.where(ok, np.clip(np.round((fl - base) / STEP), 1, 255), 0).astype('u1')
        areas.append(dict(id=name, food=name == 'laupasat', x=A.a[0], z=A.a[1], ux=round(float(A.u[0]), 6), uz=round(float(A.u[1]), 6), half=A.half, w=w, d=d, base=base, at=len(blob),
                          groups=A.groups, lanes=A.lanes))
        blob += q.tobytes()
        print(name, len(A.groups), 'groups', sum((len(g) - 1) // 5 for g in A.groups), 'people', len(A.lanes), 'lanes')
        if a.maps: os.makedirs(a.maps, exist_ok=True); draw(A, f'{a.maps}/{name}.png')
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    open(f'{a.out}/market.bin', 'wb').write(z.compress(blob) + z.flush())
    json.dump(dict(v=1, cell=CELL, step=STEP, roles=ROLES, areas=areas), open(f'{a.out}/market.json', 'w'), separators=(',', ':'), default=int)


if __name__ == '__main__': main()
