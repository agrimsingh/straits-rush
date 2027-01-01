#!/usr/bin/env python3
"""Offline generator for hero interior images.

Each image is a one-point perspective of a room seen from one room-depth in front of the
opening, so the back wall fills the central half. Offices, meeting rooms, lobbies and dark
rooms are pre-rendered with a small box ray tracer textured from the scanned library;
shops, cafes, restaurants, hotels and plant rooms are reprojected from CC0 Poly Haven
panoramas.

usage: python3 rooms.py <cacheDir> <outDir>    (run pack.py first; writes <out>/rooms.webp and adds to mats.json)
"""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageFilter
import pack
from pack import lin, srgb, lum, fetch

CACHE, OUT = sys.argv[1], sys.argv[2]
R, VARIANTS, COLS = 384, 4, 8
ROOMS = ['office', 'office-open', 'meeting', 'lobby', 'shop', 'cafe', 'restaurant', 'hotel', 'plant', 'dark']
# (panorama, yaw in degrees); entries beyond this list are rendered
PHOTOS = {
 'shop': [('phone_shop', 100), ('decor_shop', 200), ('gear_store', 150), ('witsand_woolshop', 60)],
 'cafe': [('comfy_cafe', 70), ('comfy_cafe', 250), ('newman_cafeteria', 100), ('aft_lounge', 120)],
 'restaurant': [('warm_restaurant_night', 90), ('warm_restaurant', 250), ('warm_bar', 200), ('warm_reception_dinner', 110)],
 'hotel': [('hotel_room', 110), ('hotel_room', 250), ('relax_inn_seaview_suite', 160), ('lythwood_room', 90)],
 'plant': [('boiler_room', 120), ('distribution_board', 200), ('industrial_pipe_and_valve_01', 90), ('storeroom', 100)],
 'lobby': [('rostock_laage_airport', 180)],
 'office-open': [('poly_haven_studio', 80)],
}


def pano(i):
    p = f'{CACHE}/pano-{i}.jpg'
    if not os.path.exists(p):
        open(p, 'wb').write(fetch(f'https://cdn.polyhaven.com/asset_img/primary/{i}.png?height=1024&format=jpeg'))
    return lin(np.asarray(Image.open(p).convert('RGB'), np.float32) / 255)


def rays(n):
    c = (np.arange(n) + .5) / n - .5
    x, y = np.meshgrid(c, -c)
    return x.ravel(), y.ravel()


def photo(i, yaw):
    P = pano(i); H, W = P.shape[:2]
    x, y = rays(R)
    # hit on the unit box from the eye at z = -1
    t = np.minimum(np.minimum(.5 / np.maximum(abs(x), 1e-6), .5 / np.maximum(abs(y), 1e-6)), 2.0)
    hx, hy, hz = x * t, y * t, t - 1
    # the panorama was taken inside the room
    dx, dy, dz = hx * 1.3, hy * .9, hz - .15
    az = np.arctan2(dx, dz) + np.radians(yaw); el = np.arctan2(dy, np.hypot(dx, dz))
    u = ((az / (2 * np.pi) + .5) % 1) * (W - 1); v = np.clip((.5 - el / np.pi) * (H - 1), 0, H - 1)
    return P[v.astype(int), u.astype(int)].reshape(R, R, 3)


# ---------------- rendered rooms ----------------
TEX = {}
def tex(name):
    if name not in TEX:
        k = [m[0] for m in pack.MATS].index(name); s = pack.N
        sh = Image.open(f'{OUT}/albedo.webp'); x, y = (k % pack.COLS) * s, (k // pack.COLS) * s
        a = lin(np.asarray(sh.crop((x, y, x + s, y + s)).resize((256, 256)), np.float32) / 255)
        TEX[name] = (a / a.reshape(-1, 3).mean(0), pack.MATS[k][2])
    return TEX[name]


class Room:
    def __init__(s, w, h, d, wall, floor, ceil, rng):
        s.S = np.array([w, h, d], np.float32); s.rng = rng
        s.shell = [wall, wall, floor, ceil, wall, wall]  # -x +x -y +y -z +z
        s.boxes = []; s.lights = []

    def box(s, x0, y0, z0, x1, y1, z1, col, emit=0.0, t=None):
        s.boxes.append((np.array([x0, y0, z0], np.float32), np.array([x1, y1, z1], np.float32), np.array(col, np.float32), emit, t))

    def lamp(s, x, z, sx, sz, k=1.0, y=None):
        y = s.S[1] if y is None else y
        s.box(x - sx / 2, y - .03, z - sz / 2, x + sx / 2, y, z + sz / 2, (1, 1, 1), emit=6 * k)
        s.lights.append((np.array([x, y - .15, z], np.float32), k * max(.5, min(2, sx * sz * 2.5))))

    def chair(s, x, z, col=(.05, .05, .06), back=1):
        s.box(x - .03, 0, z - .03, x + .03, .45, z + .03, (.05, .05, .05))
        s.box(x - .24, .42, z - .24, x + .24, .5, z + .24, col)
        bz = z + .22 * back
        s.box(x - .22, .5, bz - .03, x + .22, 1.0, bz + .03, col)

    def desk(s, x, z, w=1.5, top=(.6, .58, .54), side=1, screen=True):
        s.box(x - w / 2, .72, z - .38, x + w / 2, .76, z + .38, top)
        for e in (-1, 1): s.box(x + e * (w / 2 - .05) - .02, 0, z - .33, x + e * (w / 2 - .05) + .02, .72, z + .33, (.15, .15, .16))
        s.box(x + .2, .1, z - .3, x + .6, .65, z + .3, (.4, .4, .4))
        if screen:
            for o in ([-.3, .3] if s.rng.random() < .5 else [0]):
                mz = z + .2 * side
                s.box(x + o - .28, .86, mz - .02, x + o + .28, 1.2, mz + .02, (.03, .03, .03))
                if side > 0 and s.rng.random() < .5: s.box(x + o - .26, .88, mz - .03, x + o + .26, 1.18, mz - .02, (.5, .7, 1), emit=.8)
        s.chair(x + s.rng.uniform(-.2, .2), z - .65 * side, back=-side)

    def plant(s, x, z):
        s.box(x - .2, 0, z - .2, x + .2, .45, z + .2, (.2, .2, .2))
        for _ in range(9):
            a, b, c, r = s.rng.uniform(-.25, .25), s.rng.uniform(.6, 1.5), s.rng.uniform(-.25, .25), s.rng.uniform(.12, .22)
            s.box(x + a - r, b - r, z + c - r, x + a + r, b + r, z + c + r, (.08, .16, .05), t='foliage')

    def render(s, n=R):
        x, y = rays(n); W, H, D = s.S
        o = np.array([W / 2, H / 2, -D], np.float32)
        d = np.stack([x * W, y * H, np.full_like(x, D)], -1).astype(np.float32)
        inv = 1 / np.where(abs(d) < 1e-7, 1e-7, d)
        tt = np.where(d > 0, (s.S - o) * inv, -o * inv); tt[:, 2] = (D - o[2]) * inv[:, 2]
        ax = tt.argmin(1); t = tt.min(1); hit = np.full(len(x), -1)
        for k, (lo, hi, *_ ) in enumerate(s.boxes):
            a, b = (lo - o) * inv, (hi - o) * inv
            tn, tf = np.minimum(a, b), np.maximum(a, b)
            t0, t1 = tn.max(1), tf.min(1)
            m = (t0 < t1) & (t0 < t) & (t0 > 0)
            t[m] = t0[m]; ax[m] = tn[m].argmax(1); hit[m] = k
        p = o + d * t[:, None]; idx = np.arange(len(x))
        nrm = np.zeros_like(p); nrm[idx, ax] = -np.sign(d[idx, ax])
        alb = np.zeros_like(p); emit = np.zeros_like(p)
        uv = np.where(ax[:, None] == 0, p[:, [2, 1]], np.where(ax[:, None] == 1, p[:, [0, 2]], p[:, [0, 1]]))

        def paint(m, col, tn):
            c = np.broadcast_to(np.array(col, np.float32), (m.sum(), 3)).copy()
            if tn:
                T, sz = tex(tn); q = ((uv[m] / sz) % 1 * 255).astype(int); c *= .4 + .6 * T[q[:, 1], q[:, 0]]
            alb[m] = c
        for f in range(6):
            m = (hit < 0) & (ax == f // 2) & ((d[idx, ax] > 0) == (f % 2 == 1))
            if m.any(): paint(m, *s.shell[f])
        for k, (lo, hi, col, e, tn) in enumerate(s.boxes):
            m = hit == k
            if not m.any(): continue
            paint(m, col, tn); emit[m] = col * e
        L = np.zeros(len(x), np.float32)
        for lp, k in s.lights:
            v = lp - p; r2 = (v ** 2).sum(1) + .05; r = np.sqrt(r2); l = v / r[:, None]
            c = np.clip((nrm * l).sum(1), 0, 1) * np.clip(.25 + l[:, 1], 0, 1.2)
            L += k * c * 2.2 / (r2 + .6)
        # corner and contact occlusion
        e = np.minimum(p, s.S - p); e[idx, ax] = 9; e[:, 2] = np.where(ax == 2, 9, s.S[2] - p[:, 2])
        ao = 1 - .45 * np.exp(-e.min(1) / .35)
        for lo, hi, col, em, tn in s.boxes:
            if em or (hi - lo).max() < .5: continue
            q = np.maximum(np.maximum(lo - p, p - hi), 0); dist = np.sqrt((q ** 2).sum(1))
            ao *= 1 - .35 * np.exp(-dist / .25) * (dist > 1e-3)
        amb = (.35 + .25 * nrm[:, 1] * -1 + .1) * (1.1 - .4 * p[:, 2] / D)
        col = alb * ((L + amb * .6) * ao)[:, None] + emit
        img = col.reshape(n, n, 3)
        # soft bloom around fixtures
        glow = np.clip(img - 1.5, 0, 4)
        g = np.stack([pack.blur(glow[..., c], 5) for c in range(3)], -1)
        return img + g * .5


def office(rng, v, kind):
    wall = [(.62, .6, .56), (.55, .56, .58), (.6, .55, .48), (.5, .52, .5)][v]
    accent = [(.2, .28, .36), (.35, .22, .14), (.3, .32, .3), (.45, .4, .32)][v]
    fl = [(.16, .17, .19), (.22, .2, .18), (.14, .15, .16), (.25, .24, .22)][v]
    W, H, D = (4.5, 2.9, 5.5) if kind == 'office' else (7.0, 3.0, 9.0) if kind == 'office-open' else (4.5, 2.9, 5.0)
    r = Room(W, H, D, (wall, 'plaster'), (fl, 'fabric'), ((.7, .7, .68), 'plaster'), rng)
    if kind == 'office-open' and v % 2: r.shell[3] = ((.25, .25, .25), 'concrete')
    # ceiling grid
    for gx in np.arange(.6, W, 1.2): r.box(gx, H - .005, 0, gx + .02, H, D, (.5, .5, .5))
    for gz in np.arange(.6, D, 1.2): r.box(0, H - .005, gz, W, H, gz + .02, (.5, .5, .5))
    strip = v % 2 == 0
    for gx in np.arange(1.1, W - .5, 2.2):
        for gz in np.arange(1.2, D - .5, 2.2):
            k = rng.uniform(.7, 1.1) if rng.random() > .12 else .15
            r.lamp(gx, gz, .15 if strip else .6, 1.4 if strip else .6, k, y=H - (.4 if kind == 'office-open' and v % 2 else .005))
    r.box(0, 0, D - .02, W, H, D, accent, t='timber' if v == 1 else 'plaster')
    top = [(.62, .6, .56), (.4, .26, .15), (.3, .3, .32), (.7, .7, .7)][v]
    if kind == 'office':
        r.desk(W * .5 + rng.uniform(-.6, .6), 2.2, 1.8, top, side=-1)
        r.box(.3, 0, D - .5, 2.2, 1.1 if v % 2 else 2.0, D, (.35, .33, .3), t='timber')
        r.box(W - 1.4, 0, D - .06, W - .4, 2.1, D, (.3, .22, .15) if v % 2 else (.2, .22, .24), t='timber')
        r.box(0, 1.0, 1.5, .04, 2.0, 3.5, (.85, .85, .85) if v < 2 else (.5, .3, .2))
        r.plant(W - .5, .8 if v % 2 else 3.5)
        r.box(W - .5, 0, 1.6, W, .7, 3.0, (.3, .3, .32))
    elif kind == 'office-open':
        for gz in (1.8, 4.8):
            for gx in np.arange(1.2, W - .8, 1.6):
                r.desk(gx, gz, 1.5, top, 1); r.desk(gx, gz + .8, 1.5, top, -1, screen=False)
                r.box(gx - .75, .76, gz + .38, gx + .75, 1.2, gz + .42, accent, t='fabric')
        r.box(W * .62, 0, 6.5, W * .62 + .7, H, 7.2, (.6, .6, .58), t='concrete')
        for gx in np.arange(.5, W - 1, 1.8):
            r.box(gx, 0, D - .08, gx + 1.6, 2.4, D, (.12, .14, .16))
            if rng.random() < .6: r.box(gx + .1, .1, D - .1, gx + 1.5, 2.3, D - .08, (1, .9, .75), emit=.35)
        r.plant(.6, 7.5); r.plant(W - .6, 7.8)
    else:
        r.box(W / 2 - .6, .72, 1.0, W / 2 + .6, .77, D - 1.2, top, t='timber')
        r.box(W / 2 - .3, 0, 1.5, W / 2 + .3, .72, D - 1.7, (.1, .1, .1))
        for gz in np.arange(1.4, D - 1.3, .8):
            for e in (-1, 1):
                cx = W / 2 + e * .95
                r.box(cx - .24, .42, gz - .24, cx + .24, .5, gz + .24, (.06, .06, .07))
                r.box(cx + e * .22 - .03, .5, gz - .22, cx + e * .22 + .03, 1.0, gz + .22, (.06, .06, .07))
                r.box(cx - .03, 0, gz - .03, cx + .03, .42, gz + .03, (.1, .1, .1))
        r.box(W / 2 - .9, 1.0, D - .08, W / 2 + .9, 2.0, D, (.02, .02, .02))
        if v != 2: r.box(W / 2 - .86, 1.04, D - .09, W / 2 + .86, 1.96, D - .08, (.45, .65, 1), emit=.7)
        r.box(W - .04, .9, 1.2, W, 2.0, 3.6, (.85, .85, .85))
    return r


def lobby(rng, v):
    W, H, D = 8, 5, 10
    stone = [(.6, .55, .48), (.5, .5, .5), (.4, .27, .17), (.65, .63, .6)][v]
    tn = 'timber' if v == 2 else 'marble'
    r = Room(W, H, D, (stone, tn), ((.35, .33, .3), 'marble'), ((.55, .53, .5), 'plaster'), rng)
    r.box(1.5, H - .05, 1, W - 1.5, H, D - 1, (1, .92, .8), emit=.9)
    for gz in (2.5, 5, 7.5): r.lights.append((np.array([W / 2, H - .5, gz], np.float32), 4.0))
    for gz in (3, 7):
        r.box(.8, 0, gz, 1.6, H, gz + .8, stone, t='marble'); r.box(W - 1.6, 0, gz, W - .8, H, gz + .8, stone, t='marble')
    r.box(2, 0, D - .05, W - 2, 4, D, (.3, .22, .15), t='timber')
    r.box(2, 4, D - .1, W - 2, 4.08, D, (1, .85, .6), emit=4)
    r.box(2.6, 0, 7.5, W - 2.6, 1.1, 8.2, (.7, .68, .64), t='marble')
    r.box(2.6, 0, 7.48, W - 2.6, .06, 7.5, (1, .85, .6), emit=3)
    for gz in (4.5, 8.5):
        r.box(0, 0, gz, .05, 2.6, gz + 1.2, (.5, .5, .5), t='steel-brushed')
    r.box(2.2, 0, 3.5, 3.0, .45, 5.5, (.15, .13, .12), t='fabric'); r.box(2.2, .45, 3.5, 2.4, .8, 5.5, (.15, .13, .12))
    r.plant(W - 2.4, 5); r.plant(2.2, 9.3)
    return r


def dark(rng, v):
    W, H, D = 4, 2.8, 4.5
    r = Room(W, H, D, ((.4, .4, .4), 'plaster'), ((.15, .15, .15), 'fabric'), ((.45, .45, .45), 'plaster'), rng)
    r.box(.4, 0, D - .5, 1.6, 1.8, D, (.25, .25, .25)); r.desk(2.4, 2.0, screen=False)
    if v % 2: r.box(2.5, 0, D - .05, 3.5, 2.1, D, (1, .9, .8), emit=.5); r.lights.append((np.array([3, 1.5, D - .5], np.float32), .5))
    else: r.lamp(2, 3, .3, .3, .3)
    return r


def grade(img, target):
    """Neutralise most of the colour cast (the shader applies kelvin) and normalise exposure."""
    m = img.reshape(-1, 3).mean(0) + 1e-5
    img = img / (m / lum(m)) ** .7
    img = img * (target / (lum(img).mean() + 1e-5))
    return img / (1 + img * .35) * 1.12  # soft shoulder


def main():
    os.makedirs(CACHE, exist_ok=True)
    list(ThreadPoolExecutor(8).map(pano, sorted({p for l in PHOTOS.values() for p, _ in l})))
    total = len(ROOMS) * VARIANTS; rows = (total + COLS - 1) // COLS
    sheet = Image.new('RGB', (COLS * R, rows * R)); k = 0; sets = []
    shape = {'office': (1.55, 5.5), 'office-open': (2.3, 9), 'meeting': (1.55, 5), 'lobby': (1.6, 10), 'dark': (1.4, 4.5)}
    for kind in ROOMS:
        ph = PHOTOS.get(kind, []); acc = np.zeros(3)
        for v in range(VARIANTS):
            rng = np.random.default_rng(100 + k)
            if v < len(ph): img = photo(*ph[v])
            elif kind == 'lobby': img = lobby(rng, v).render()
            elif kind == 'dark': img = dark(rng, v).render()
            else: img = office(rng, v, kind).render()
            img = grade(img, .12 if kind == 'dark' else .3)
            acc += img.reshape(-1, 3).mean(0) / VARIANTS
            sheet.paste(Image.fromarray((np.clip(srgb(img), 0, 1) * 255).astype(np.uint8)), ((k % COLS) * R, (k // COLS) * R)); k += 1
        asp, dep = shape.get(kind, (1.45, 6))
        sets.append(dict(name=kind, first=k - VARIANTS, count=VARIANTS, aspect=asp, depth=dep, avg=[round(float(c), 4) for c in acc]))
        print(kind, flush=True)
    sheet.save(f'{OUT}/rooms.webp', quality=82, method=5)
    man = json.load(open(f'{OUT}/mats.json'))
    man['textures']['rooms'] = {'file': 'rooms.webp', 'cols': COLS}; man['rooms'] = sets; man['roomBack'] = .5
    json.dump(man, open(f'{OUT}/mats.json', 'w'), indent=1)
    sheet.resize((COLS * 192, rows * 192)).save(f'{CACHE}/rooms.jpg')


if __name__ == '__main__':
    main()
