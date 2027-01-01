"""Assemble a tree: a trunk forks into sinuous limbs, limbs fork again toward shelves of foliage,
and every shelf is built from boughs of the baked library fanning out along its branches."""
import math
import numpy as np
from common import UP, unit, Density, Mesh, tube, along


# h, w, clear, trunk radius in metres. fork: share of h. rise: limb elevation (deg). waist: height of the widest part.
# lump: irregularity. fill: bough density. flat: how level each shelf lies. hang: how far outer boughs fall.
# open: how much sky shows between shelves. arch: how far foliage lifts above the fork. taper: narrowing toward the top.
def sp(fam, h, w, clear, trunk, fork=0.22, rise=(35, 58), waist=0.42, lump=0.22, fill=1.0, tint=(1, 1, 1), bark=1.0, limbs=4,
       flat=0.6, hang=0.0, open_=1.0, arch=0.3, flare=0.4, wide=1.0, taper=0.5):
    return dict(fam=fam, h=h, w=w, clear=clear, trunk=trunk, fork=fork, rise=rise, waist=waist, lump=lump, fill=fill, tint=tint, bark=bark,
                limbs=limbs, flat=flat, hang=hang, open=open_, arch=arch, flare=flare, wide=wide, taper=taper)


SPECIES = {
    'rain-tree': sp('fine', 17.5, 26, 5.8, 0.62, 0.15, (22, 40), 0.45, 0.16, 1.0, (1.0, 1.0, 0.95), 0.92, 5, 0.55, 0.1, 0.9, 0.2, 0.5, 0.92, 0.3),
    'angsana': sp('droop', 17, 16, 4.8, 0.46, 0.2, (32, 52), 0.45, 0.22, 1.0, (1.02, 1.0, 0.95), 0.97, 4, 0.6, 0.5, 1.0, 0.3, 0.6, 1.02, 0.45),
    'tembusu': sp('open', 16, 12, 4.6, 0.39, 0.23, (40, 62), 0.42, 0.26, 1.0, (1.04, 1.0, 0.95), 0.8, 4, 0.6, 0.0, 1.1, 0.3, 0.4, 1.05, 0.6),
    'yellow-flame': sp('fine', 14, 13, 4.2, 0.37, 0.21, (32, 52), 0.45, 0.22, 1.0, (1.0, 1.03, 0.93), 1.02, 4, 0.55, 0.1, 1.15, 0.3, 0.4, 0.92, 0.45),
    'sea-almond': sp('open', 13, 12, 4.2, 0.34, 0.23, (22, 42), 0.4, 0.22, 0.95, (1.06, 1.02, 0.98), 1.02, 5, 0.45, 0.0, 1.2, 0.28),
    'mahogany': sp('broad', 18, 13, 4.6, 0.45, 0.22, (42, 62), 0.42, 0.2, 1.1, (0.98, 1.0, 1.0), 0.97, 4, 0.65, 0.05, 0.95, 0.3, 0.4, 1.05, 0.6),
    'trumpet-tree': sp('open', 13, 9, 4.0, 0.29, 0.25, (42, 62), 0.45, 0.24, 0.95, (1.05, 1.05, 1.0), 1.07, 4, 0.6, 0.0, 1.2),
    'young-street-tree': sp('broad', 8, 4.6, 2.5, 0.14, 0.28, (45, 65), 0.42, 0.2, 1.0, (1.12, 1.1, 1.06), 1.12, 3, 0.75, 0.0, 0.6, 0.2),
    # Grown at the size of the circuit's pruned roadside trees, so their trunks stay in view.
    'street-tree': sp('open', 11, 8.5, 4.3, 0.3, 0.3, (38, 58), 0.45, 0.2, 1.05, (1.02, 1.0, 0.96), 1.0, 4, 0.6, 0.1, 1.0, 0.32, 0.4, 1.0, 0.45),
    'pulai': sp('open', 20, 11, 6.2, 0.41, 0.28, (32, 52), 0.42, 0.22, 1.0, (1.0, 1.0, 1.0), 1.12, 4, 0.55, 0.0, 1.1),
    'gelam': sp('open', 13, 7, 3.8, 0.27, 0.26, (50, 68), 0.42, 0.26, 0.9, (1.06, 1.06, 1.1), 1.4, 3, 0.75, 0.2, 1.2),
    'hopea': sp('broad', 14, 9, 4.5, 0.32, 0.25, (40, 60), 0.4, 0.2, 1.1, (1.04, 1.04, 1.04), 0.9, 4, 0.65, 0.15, 0.95, 0.3, 0.4, 1.2, 0.65),
    'sterculia': sp('open', 12, 7.5, 4.4, 0.27, 0.28, (42, 62), 0.42, 0.22, 1.0, (1.02, 1.04, 1.04), 1.0, 4, 0.7, 0.0, 1.0),
}


def limb(a, b, n, R, lift=0.2, wob=0.06, lead=None):
    """A sinuous limb: leaves steeply, leans outward and changes heading at a kink or two."""
    d = b - a; L = np.linalg.norm(d) + 1e-6
    st = unit(d) * 0.8 + UP * 0.6 if lead is None else unit(lead) * 0.7 + unit(d) * 0.6
    c1 = a + unit(st) * L * 0.35 + UP * L * lift * R.uniform(0.3, 1.0)
    c2 = a + d * 0.7 + UP * L * R.uniform(-0.02, 0.1) + R.normal(0, wob, 3) * L
    t = np.linspace(0, 1, n)[:, None]
    p = (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * b
    k = R.normal(0, wob * 0.6, (5, 3)) * L; k[0] = k[-1] = 0
    return p + np.stack([np.interp(t[:, 0], np.linspace(0, 1, 5), k[:, i]) for i in range(3)], 1)


def grow(name, seed, variant, lib, opt):
    S = {**SPECIES[name], **opt.get('sp', {}).get(name, {})}; R = np.random.default_rng(seed)
    O = lambda k, d: opt.get(k, d)
    wide = O('wide', 0.95) * S['wide']
    H, W, clear = S['h'] * R.uniform(0.96, 1.04), S['w'] * R.uniform(0.95, 1.05) * wide, S['clear'] + O('lift', 0.5) * min(1, S['h'] / 12)
    z = H / 12
    ch = H - clear
    ph = R.uniform(0, 6.28, 8)
    la = R.uniform(0, 6.28); ld = np.array([math.cos(la), 0, math.sin(la)]); sd = np.array([-ld[2], 0, ld[0]])
    lean = ld * R.uniform(0.2, 0.6) * z
    C0 = np.array([lean[0] * 1.3, clear + ch * S['waist'], lean[2] * 1.3])
    lump = S['lump'] * 1.4 * O('lump', 1.0)

    # ---- trunk ----
    r0 = S['trunk'] * R.uniform(0.95, 1.08) * O('girth', 0.85)
    fy = H * (S['fork'] - 0.02 + R.uniform(-0.03, 0.03) + O('fork', 0.0))
    cap = 0.9 * min(z, 1.3)
    ys = np.concatenate([[-0.5, 0], np.linspace(0.3, fy - 0.3, 8), [fy + 0.2, fy + cap]])
    bow = (sd * 0.8 + ld * 0.5) * R.uniform(-0.14, 0.18) * z
    axis = lambda y: np.array([0, y, 0]) + lean * (max(y, 0) / fy) ** 1.3 + bow * math.sin(math.pi * min(max(y, 0) / fy, 1.4) * 0.7)
    tp = np.array([axis(y) for y in ys])
    tr = np.array([r0 * (1 - 0.18 * min(max(y, 0) / fy, 1)) * (1 if y <= fy else max(0.35, 1 - 0.65 * (y - fy) / cap)) for y in ys])
    at = lambda y: np.array([np.interp(y, ys, tp[:, i]) for i in range(3)])
    wood = [(tp, tr, 0, R.random())]

    cells = lib['part']; angs = np.radians([c['kind'] for c in cells])
    cover = np.mean([c['cover'] for c in cells])
    size = float(np.clip(max(W, ch) * 0.2, 1.8, 3.3)) * O('csize', 1.0)
    area = (W * W + 2 * W * ch) / 3
    n = int(np.clip(190 * (area / 110) / (size / 3.6) ** 2 * S['fill'] * O('fill', 0.95) * (0.38 / cover) ** 0.8, 100, O('nmax', 900)))
    ext = np.array([W, ch * 1.15, W])
    flat = S['flat'] * O('flat', 1.0)
    openness = S['open'] * O('open', 1.0)
    hang = S['hang'] * O('hang', 1.0)

    # ---- crown envelope: irregular, fuller on the side of the heaviest limb ----
    rx = W / 2
    ha = R.uniform(0, 6.28)
    asym = O('asym', 0.16)
    sq = 2.2 + 1.2 * (0.6 - S['taper'])

    def env(d):
        d = np.atleast_2d(d)
        ry = np.where(d[:, 1] > 0, (H - C0[1]) * 0.98, (C0[1] - clear) * 1.25)
        hz = np.hypot(d[:, 0], d[:, 2])
        r = 1 / ((hz / rx) ** sq + (np.abs(d[:, 1]) / ry) ** sq) ** (1 / sq)
        az, el = np.arctan2(d[:, 2], d[:, 0]), d[:, 1]
        l = np.sin(2 * az + ph[0] + el * 2) * 0.5 + np.sin(3 * az + ph[1] - el * 3) * 0.4 + np.sin(5 * az + ph[2] + el * 5) * 0.3
        return r * (1 + lump * l + asym * np.cos(az - ha) * hz)

    sph = lambda az, el: np.array([math.cos(az) * math.cos(el), math.sin(el), math.sin(az) * math.cos(el)])

    # ---- skeleton: stout limbs fork below the foliage; each fork carries one patch of the crown ----
    nl = max(3, S['limbs'] + [0, 1, -1][variant % 3] * (S['limbs'] > 3))
    stagger = R.uniform(0.5, 1.1) * z
    reach_k = O('reach', 0.55)
    el0 = math.radians((S['rise'][0] + S['rise'][1]) / 2)
    SC, SR, owner, branches, lobes = [], [], [], [], []
    nsec = max(2, round(9 / nl))
    for i in range(nl):
        lead = i == nl - 1
        az = ha + 2 * math.pi * i / (nl - 1) + R.normal(0, 0.18)
        big = 1.15 if i == 0 else R.uniform(0.84, 1.1)
        y = max(fy + 0.3 - stagger * (1 - i / (nl - 1)) * R.uniform(0.8, 1.1), fy * 0.65)
        a = at(y)
        el = 1.35 if lead else (el0 - 0.75) + R.uniform(-0.15, 0.25) - (0.1 if i == 0 else 0)
        d = sph(az, el)
        lc = C0 + d * env(d)[0] * 0.7
        lc[1] = max(lc[1], clear + 1.8 * z)
        lobes.append(lc)
        rr = r0 * R.uniform(0.5, 0.62) * (4 / nl) ** 0.4 * (1.12 if i == 0 else 1)
        j1 = a + (lc - a) * reach_k * R.uniform(0.9, 1.15)
        p1 = limb(a, j1, 7, R, 0.16, 0.05)
        wood.append((p1, rr * np.linspace(1.05, 0.72, 7), 1, R.random()))
        span = 2 * math.pi / (nl - 1)
        for k in range(nsec):
            if lead:
                saz, sel = az + 2 * math.pi * k / nsec + R.normal(0, 0.3), R.uniform(0.75, 1.2)
            else:
                saz = az + span * 0.75 * ((k + 0.5) / nsec - 0.5) + R.normal(0, 0.1)
                sel = el + (0.55 if (k + i) % 2 else -0.05) + R.uniform(-0.1, 0.15)
            sd_ = sph(saz, sel)
            er = env(sd_)[0]
            pr = 0.2 * big * (1.25 - 0.25 * openness) * O('ssize', 1.0) * (9 / (nl * nsec)) ** 0.4
            rad3 = pr * ext * np.array([1, 0.5 + flat * 0.6, 1])
            c = C0 + sd_ * er * R.uniform(0.7, 0.8) * (1.05 if i == 0 else 1)
            c[1] = max(c[1], clear + rad3[1] * 0.6 + 0.5 * z)
            s = len(SC); SC.append(c); SR.append(rad3); owner.append(i)
            s0, td = along(p1, 1.0 if k == nsec - 1 else R.uniform(0.7, 1.0))
            foot = c - UP * rad3[1] * 0.45
            r2 = rr * R.uniform(0.62, 0.75)
            q2 = limb(s0, foot, 6, R, 0.1, 0.06, lead=td)
            wood.append((q2, r2 * np.linspace(1.0, 0.42, 6), 1, R.random()))
            branches.append((q2, i, s, 0.3, 0.85))
            nb3 = 4
            for j in range(nb3):
                s1, t1 = along(q2, R.uniform(0.35, 1.0))
                e_d = unit(R.normal(0, 1, 3) * np.array([1, 0.8, 1]) + sd_ * 0.6 + UP * 0.2)
                e = c + e_d * rad3 * R.uniform(0.6, 1.0)
                e[1] = max(e[1], clear + 0.8 * z)
                q3 = limb(s1, e, 4, R, 0.12, 0.07, lead=t1)
                wood.append((q3, np.linspace(max(r2 * 0.55, 0.06 * z), 0.03 * z, 4), 2, R.random()))
                branches.append((q3, i, s, R.uniform(0.7, 1.3), O('tlo', 0.45)))
    SC, SR, owner, lobes = map(np.array, (SC, SR, owner, lobes))

    bl = np.array([b[1] for b in branches]); bs = np.array([b[2] for b in branches])
    wts = np.array([b[3] * SR[b[2], 0] ** 1.5 for b in branches]); wts /= wts.sum()
    st_ = R.normal(0, 0.7, (nl, 2))[owner] + R.normal(0, 0.6, (len(SC), 2))

    # ---- boughs leave the branches in fans ----
    per = O('per', 4)
    nb = max(24, n // per)
    pick = R.choice(len(branches), nb, p=wts)
    Lb0 = size * O('blen', 0.7)
    pos, bdir, bidx, midx, bc = [], [], [], [], []
    sc = np.array([1, flat, 1])
    for b in range(nb):
        mi = pick[b]; q, li, s, _, t_lo = branches[mi]
        c, r = SC[s], SR[s]
        s0, td = along(q, 1 - (1 - t_lo) * R.random() ** 1.2)
        o = unit((s0 - c) / r + 1e-3)
        d = unit(td * 0.5 + o * 0.5 + R.normal(0, 0.6, 3) * sc + UP * 0.25)
        end = s0 + d * Lb0 * R.uniform(0.6, 1.4)
        rel = (end - c) / (r * 1.2); l = np.linalg.norm(rel)
        if l > 1: end = c + rel / l * r * 1.2
        d = unit(end - s0 + d * 0.3)
        side = unit(np.cross(d, UP + 0.01)); upv = np.cross(side, d)
        drop = hang * size * R.uniform(0.3, 1.1) * min(1, np.linalg.norm((end - c)[[0, 2]]) / r[0])
        for j in range(per):
            t = 0.3 + 0.7 * (j + R.uniform(0.2, 1)) / per
            spread = size * O('spread', 0.35) * math.sin(math.pi * min(t, 0.9))
            p = s0 + (end - s0) * t + side * R.normal(0, spread) + upv * R.normal(0, spread * flat)
            # Foliage rides above its branch, so the wood shows from below.
            p = p + UP * size * O('ride', 0.1)
            pos.append(p - UP * drop * t * t * R.uniform(0.4, 1.2)); bdir.append(d); bidx.append(b); midx.append(mi); bc.append(s0)
        if b % 4 == 0:
            wood.append((np.array([s0, (s0 + end) / 2 + UP * 0.1, s0 + (end - s0) * 0.8]), np.array([0.035, 0.022, 0.012]) * z, 3, R.random()))
    pos, bdir, bidx, midx, bc = map(np.array, (pos, bdir, bidx, midx, bc))
    n = len(pos)
    rel = pos - C0; dist = np.linalg.norm(rel, axis=1)
    pos = C0 + rel * np.minimum(1, (env(unit(rel)) * 1.1 - size * 0.25) / dist)[:, None]
    # Foliage near the fork sits higher, which leaves the limbs in view.
    inner = np.clip(1.5 - np.hypot(pos[:, 0] - C0[0], pos[:, 2] - C0[2]) / (W * 0.3), 0, 1)
    floor_ = clear + size * 0.3 + inner * ch * S['arch'] * 1.35 * O('arch', 1.0) + R.uniform(0, 1.0, n) * z
    pos[:, 1] = np.maximum(pos[:, 1], floor_)
    # A few windows between limbs let sky and inner branches show.
    hr = ext * O('hsize', 0.19)
    for h in range(int(round(O('holes', 6) * openness))):
        hd_ = sph(ha + 2 * math.pi * (h + 0.5) / (nl - 1) + R.normal(0, 0.2), R.uniform(-0.2, 0.7))
        hc = C0 + hd_ * env(hd_)[0] * 0.8
        q = (pos - hc) / hr; l = np.linalg.norm(q, axis=1) + 1e-6
        pos = hc + q / l[:, None] * np.maximum(l, 1)[:, None] * hr

    # ---- occlusion through the whole crown ----
    sizes = size * R.uniform(0.7, 1.25, n)
    D = Density(pos, sizes ** 2 * cover * 1.5, max(0.4, size / 4, max(W, ch) / 24), 1.0)
    kk = O('k', 0.3)
    vis, bent = D.vis(pos, kk, reach=max(W, ch) * 0.7)
    v10, v90 = np.percentile(vis, [10, 90])
    norm_v = lambda v: np.clip((v - v10) / (v90 - v10 + 1e-6), 0, 1) ** O('vgamma', 0.8)
    occ = norm_v(vis)
    lo_v, hi_v = O('vis', (0.56, 1.0))
    shade_k = O('shade', 0.0)

    li = bl[midx]; si = bs[midx]
    out = unit((pos - pos.mean(0) * [0, 1, 0] - C0 * [1, 0, 1]) / ext)
    lob = unit(pos - lobes[li] - UP * ch * 0.1); sh_n = unit((pos - SC[si]) / SR[si]); loc = unit(pos - bc)
    wl = O('local', 0.4)
    nrm = unit(out * (1.0 - wl) + lob * 0.2 + sh_n * wl + loc * 0.1 + unit(bent) * 0.1 + R.normal(0, 0.08, (n, 3)))
    nrm = unit(nrm + UP * (O('ny', 0.2) - nrm[:, 1].mean()))
    tv = st_[si] * 0.6 + R.normal(0, 0.5, (nb, 2))[bidx] * 0.7 + R.normal(0, 0.35, (n, 2))
    k = O('vary', 1.0)
    tint = np.array(S['tint']) * np.array(O('hue', (1, 1, 1))) * O('gain', 1.12) * (1 + 0.13 * k * tv[:, :1]) * np.stack([1 + 0.07 * k * tv[:, 1], np.ones(n), 1 - 0.08 * k * tv[:, 1]], 1)
    tint = tint * ((1 - shade_k) + 2 * shade_k * occ)[:, None]

    yaw = np.arctan2(out[:, 2], out[:, 0]) + R.uniform(-1.35, 1.35, n)
    tilt = R.uniform(-0.1, 0.65, n)
    phase = R.random(nb)[bidx]
    jit = R.integers(-1, 2, n) * (R.random(n) < 0.5)
    order = R.permutation(n)
    up = O('up', 0.1)

    def frame_(yaw, tilt):
        f = np.stack([np.cos(yaw) * np.cos(tilt), np.sin(tilt), np.sin(yaw) * np.cos(tilt)], 1)
        r = unit(np.cross(UP, f)); return f, r, np.cross(f, r)
    _, r_, u_ = frame_(yaw, tilt)
    g = unit(nrm * 0.6 + bdir * 0.4)
    ox, oy = (g * r_).sum(1), (g * u_).sum(1) + 0.15
    flip = ox < 0
    ci = np.clip(np.abs(angs[None] - np.arctan2(oy, np.abs(ox))[:, None]).argmin(1) + jit, 0, len(cells) - 1)
    rects = np.array([c['rect'] for c in cells])[ci]

    levels = []
    LODS = [(1.0, 1.0), (0.6, 1.2), (0.36, 1.45), (0.3, 1.65)]
    for lod, (share, grow_) in enumerate(LODS):
        if lod not in O('lods', (0, 1, 2, 3)): continue
        wm, lm = Mesh(), Mesh()
        sides = [(10, 6, 4, 3), (6, 4, 3, 0), (5, 4, 3, 0), (4, 3, 0, 0)][lod]
        for j, (pts, rad, rank, v) in enumerate(wood):
            if not sides[rank] or (lod == 2 and rank == 2 and j % 3) or (lod == 1 and rank == 2 and j % 2) or (lod == 3 and rank == 1 and len(pts) < 7): continue
            keep = np.arange(len(pts))
            if lod and len(pts) > 4: keep = np.unique(np.linspace(0, len(pts) - 1, min(len(pts), [0, 5, 3, 3][lod])).round().astype(int))
            tube(wm, pts[keep], rad[keep], sides[rank], v, H, S['flare'] if rank == 0 else 0, 0.1 if rank == 0 and lod == 0 else 0, sway=0.5)
        G = wm.done()
        y = G[0][:, 1]
        mot = 1 + 0.18 * np.sin(y * 1.9 + ph[4] + G[0][:, 0] * 2.1) * np.sin(y * 0.8 + G[0][:, 2] * 2.7 + ph[5])
        base = 0.62 + 0.38 * np.clip(y / 1.6, 0, 1)
        G[3][:, :3] = (np.array([1.0, 0.97, 0.95]) * S['bark'] * O('bark', 0.95))[None] * (mot * base)[:, None]
        G[3][:, 3] = np.clip(0.72 + D.vis(G[0], kk, reach=max(W, ch) * 0.7)[0] * 0.4, 0.72, 0.95)

        idx = order[:int(n * share)]; m = len(idx)
        tl = tilt[idx].copy(); s = sizes[idx] * grow_
        if lod >= 2 and O('cast', 1):
            # The coarser levels cast the shadows, so some cards lean back to face the sun.
            back = np.arange(m) % O('cast', 5 - lod) == 0
            tl[back] = 1.1; s[back] *= O('castsize', 1.0)
        f, r, u = frame_(yaw[idx], tl)
        c = pos[idx] + (C0 - pos[idx]) * (grow_ - 1) * 0.2
        # Corners in order, and on the nearest level a raised centre.
        U_, V_ = np.array([-1., 1, 1, -1, 0]), np.array([-1., -1, 1, 1, 0])
        if lod: U_, V_ = U_[:4], V_[:4]
        off = r[:, None] * U_[None, :, None] + u[:, None] * V_[None, :, None]
        bend = (0.12 - 0.1 * (U_ ** 2 + V_ ** 2)) if lod == 0 else np.zeros_like(U_)
        P = c[:, None] + (off * 0.5 + f[:, None] * bend[None, :, None]) * s[:, None, None]
        N = unit(nrm[idx][:, None] + off * 0.25 + UP * up)
        uu = np.where(flip[idx][:, None], 0.5 - U_ * 0.5, 0.5 + U_ * 0.5); vv = np.broadcast_to(V_ * 0.5 + 0.5, uu.shape)
        rc = rects[idx]
        UV = np.stack([rc[:, :1] + uu * (rc[:, 2:3] - rc[:, :1]), rc[:, 1:2] + vv * (rc[:, 3:4] - rc[:, 1:2])], 2)
        nv = len(U_)
        # Light falls off across each bough as well as between boughs.
        vv_ = norm_v(D.vis((c[:, None] + off * 0.3 * s[:, None, None]).reshape(-1, 3), kk, reach=max(W, ch) * 0.7)[0]).reshape(m, nv)
        ov = 0.5 * occ[idx][:, None] + 0.5 * vv_
        col = np.concatenate([np.repeat(tint[idx][:, None], nv, 1), (lo_v + (hi_v - lo_v) * ov)[..., None]], 2)
        Wd = np.zeros((m, nv, 4)); Wd[..., 0] = np.clip(P[..., 1] / H, 0, 1); Wd[..., 1] = phase[idx][:, None]
        Wd[..., 2] = np.where((U_ == 0) & (V_ == 0), 0.3, 0.6); Wd[..., 3] = 0.55
        I = np.array([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]) if lod == 0 else np.array([0, 1, 2, 0, 2, 3])
        I = (I[None] + np.arange(m)[:, None] * nv).ravel()
        lm.add(P.reshape(-1, 3), N.reshape(-1, 3), UV.reshape(-1, 2), col.reshape(-1, 4), Wd.reshape(-1, 4), I)
        levels.append((G, lm.done()))

    # Fit the catalog size, measuring inside the empty card corners.
    Q = levels[0][1][0]
    lo, hi = Q.min(0), Q.max(0)
    k = np.array([S['w'] * 1.12 * wide / ((hi[0] - lo[0] + hi[2] - lo[2]) / 2), S['h'] * 1.03 / hi[1], 0]); k[2] = k[0]
    k = np.clip(k, 0.8, 1.25)
    for lv in levels:
        for G in lv: G[0] = G[0] * k
    if 'keep' in opt: opt['keep'].update(size=size * k[0], cover=cover, groups=[bidx[order[:int(n * LODS[l][0])]] for l in O('lods', (0, 1, 2, 3))], shelves=[si[order[:int(n * LODS[l][0])]] for l in O('lods', (0, 1, 2, 3))])
    return levels, clear * k[1]
