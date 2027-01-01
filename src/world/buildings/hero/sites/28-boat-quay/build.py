"""Build 26-28 Boat Quay.  python build.py <data dir> [--out dir] [--preview dir]
Reads <data>/measure.json and <data>/photo-front.png (rectified CC BY photo); writes traced.json to --out or <data>."""
import sys, os, json, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'traced')); sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import numpy as np, cv2
from kit import Tex, Surf, Mesh, pack, export, render, overlay, blur
from solve import Frame, Cam, look, sub_view, load_cams, resample
import tex as X
from parts import *
import front28 as F28, front26 as F26, side as SD

a = math.radians(-38); N = np.array([math.cos(a), math.sin(a)]); T = np.array([N[1], -N[0]])
FR = Frame(np.array([-324.2, -320.3]) - N * .6, T, 4.0)
DATA = sys.argv[1]


def fern():
    r = np.random.default_rng(4); t = Tex(1, 1, 160, '#3c5a2a', .6)
    for k, col in enumerate(('#24381a', '#344e24', '#48662e')):
        def d(p):
            for _ in range(14):
                a = r.uniform(-1.2, 1.2); l = r.uniform(.5, .95); pts = [(.5 + math.sin(a) * l * .55 * s, l * (s - .35 * s * s * abs(a)) * 1.05) for s in np.linspace(0, 1, 8)]
                p.line(pts, .015)
                for x, y in pts[1:]: p.ell(x + r.uniform(-.04, .04), y, .045, .025)
        mk = t.mask(d); t.paint(mk, col); t.b = np.maximum(t.b, mk)
    return t


def common(L):
    S = L.S
    S['white'] = L.flat(COL['white'], .45); S['dark'] = L.flat(COL['dark'], .5); S['black'] = L.flat(COL['black'], .45)
    S['pipe'] = L.flat('#cfcabd', .5); S['cord'] = L.flat('#2a2623', .9); S['kerb'] = L.flat('#8d8a84', .85)
    S['wood'] = Surf(L.t(X.timber(COL['wood'], 1, 1, 96)), 'tile')
    S['floor'] = Surf(L.t(X.tiles(COL['floor'], '#6b5a50', 4, 1.2, 128, .55, .1, True)), 'tile')
    S['roof'] = Surf(L.t(X.clay_roof(COL['roof'], 80)), 'tile', contact=.4, vertex=.3)
    S['plain'] = Surf(L.t(X.plaster(4, 4, 40, COL['side'], wrap=True)), 'tile', 'plaster', grain=.8, vertex=.3)
    S['ceil'] = Surf(S['plain'].tex, 'tile', 'plaster', tint='#f0e6d4')
    S['inwall'] = L.flat('#4a3a2e', .8, indoor=.6); S['infloor'] = Surf(S['wood'].tex, 'tile', tint='#6a5448', indoor=.6)
    S['inwood'] = Surf(S['wood'].tex, 'tile', tint='#6a4a3a', indoor=.6)
    S['ridge'] = L.flat('#8a4a36', .7); S['flat'] = L.flat('#8a867e', .9); S['sky'] = L.flat('#4a5258', .2)
    S['leaf'] = Surf(L.t(fern()), cut=True, ghost=True); S['redseat'] = L.flat('#6e1c1c', .6); S['booth'] = L.flat('#3a4a3a', .8, indoor=.6)
    S['glass'] = Surf(None, None, 'glass-clear', tint='#c8d4d4')


def far(m, L):
    """LOD2: flat elevations over the same sheets."""
    S = L.S; Wl = S['plain']; R = S['roof']
    def win(b, lit=.4, z=.05, **k): m.window(*b, z, room='restaurant', lit=lit, kelvin=2900, tint='#3a4044', **k)
    # front
    m.rect(0, -.3, 6.1, 9.2, 0, s=S['w26']); m.rect(6.1, -.3, 11.6, 13.1, 0, s=S['w26']); m.rect(11.6, -.3, 20.8, 13.2, 0, s=S['w28'])
    m.shape(Polygon([(14.45, 13.2), (18.2, 13.2), (18.2, 13.8), (16.32, 14.95), (14.45, 13.8)]), 0, s=S['w28'])
    for g in (F26.G26, F26.G27): win((g[0], 0, g[2], 2.6), .35); m.rect(g[0], 2.4, g[2], 3.1, .3, s=S['canu'])
    m.rect(.85, 3.2, 5.55, 3.82, .05, s=S['pb26']); m.rect(6.95, 3.2, 11.05, 3.98, .05, s=S['pb27'])
    for c in F26.W26: m.rect(c - .6, 4.5, c + .6, 6.1, .05, s=S['dark'])
    m.rect(*F26.ATT, .05, s=S['dark']); m.rect(.1, 6.9, 6.1, 7.2, .2, s=S['green'])
    win(F26.W27, .15); m.rect(*F26.LOG, .05, s=S['sh27'])
    m.rect(11.7, 11.55, 21, 11.85, .3, s=S['eave'])
    for i, b in enumerate(F28.BAYS):
        win((b - .95, 0, b + .95, 2.5), .35); m.rect(b - .95, 2.4, b + .95, 3.4, .3, s=S['awu'])
        win((b - .61, 4.95, b + .61, 7.05), [.6, 0, .4][i]); m.rect(b - 1.2, 4.95, b - .61, 7.05, .05, s=S['blue']); m.rect(b + .61, 4.95, b + 1.2, 7.05, .05, s=S['blue'])
        win((b - .63, 8.77, b + .63, 11.3), [0, .5, .2][i])
    # side
    with m.frame(SD.P(0), SD.P(1)):
        m.shape(Polygon([(SD.U0, -.4)] + SD.TOP + [(35, -.4)]), 0, s=S['wd'])
        for b in SD.LOWV + SD.WIN1 + [SD.WIN3, SD.WIN4, SD.DOOR, SD.SDOOR]: m.rect(*b, .05, s=S['gtrim'])
        m.rect(14.62, 3.18, 19.68, 3.89, .05, s=S['mc'])
    with m.frame(tuple(SD.BEND), (0, 0)):
        m.shape(Polygon([(0, -.4)] + SD.STOP + [(18.0, -.4)]), 0, s=S['ws'])
        for b in SD.SWIN + [SD.SLOW, SD.SOP]: m.rect(*b, .05, s=S['dark'])
    # massing
    clip = SD.FOOT
    def rng(x0, x1, prof, d=.3):
        for (z0, h0), (z1, h1) in zip(prof, prof[1:]):
            if z1 > z0: roof(m, x0, x1, z0, h0 - d, z1, h1 - d, R, None, clip)
    gable_wall(m, 6.1, SD.W27, 4, -1, s=Wl); gable_wall(m, 11.6, SD.W28, 6, -1, s=Wl); gable_wall(m, 20.8, SD.W28, -.4, 1, s=Wl)
    rng(6.1, 11.6, SD.W27); rng(11.6, 20.8, SD.W28); rng(0, 6.1, [(u - 18, h) for u, h in SD.STOP[1:]])
    za, zb, zc, zt = SD.zat(26.5), SD.zat(29.5), SD.zat(32.9), SD.zat(18.6)
    rng(0, 6.1, [(za, 7.2), (zb, 8.85), (zc, 7.0), (-16.8, 7.2)]); rng(0, 11.6, [(SD.zat(14), 7.3), (SD.zat(16.1), 8.3), (zt, 7.35)])
    m.slab(sbox(0, zt, 6.1, za).intersection(clip), 4.4, s=S['deck']); m.slab(sbox(0, -44.2, 14, SD.zat(14)).intersection(clip), 6.3, s=S['flat'])
    m.box(0, 4.3, za, 6.1, 7.0, za + .1, 'k', Wl); m.box(6.1, 8.5, -22.9, 11.6, 12.3, -22.8, 'k', Wl)
    m.box(10.6, -.4, -44.2, 13.7, 6.3, -44.1, 'fk', Wl); m.box(11.6, -.4, -38.5, 20.8, 12.6, -38.4, 'k', Wl)
    m.box(13.4, -.4, -44.2, 13.5, 6.3, -38.5, 'r', Wl)
    for x0, x1, z, y in ((6.7, 11.35, -8, 15.2), (12.2, 20, -8.8, 16.5), (12.2, 20, -16.5, 16.0), (11.9, 20.5, -25, 16.9)):
        m.box(x0 + .5, y - .8, z - 1, x1 - .5, y, z + 1, 'fk', S['dark']); roof(m, x0, x1, z + 1.4, y, z, y + .55, R); roof(m, x0, x1, z - 1.4, y, z, y + .55, R)


def scene(L, lod):
    m = Mesh(lod)
    if lod == 2: far(m, L); return m
    F28.build(m, L); F28.inside(m, L); F28.furniture(m, L)
    F26.build(m, L); F26.inside(m, L)
    SD.diag(m, L); SD.straight(m, L); SD.roofs(m, L); return m


def project(t, boxes, k=.6):
    """Transfer de-lit detail from the rectified CC BY photo inside the given boxes."""
    f = os.path.join(DATA, 'photo-front.png')
    if not os.path.exists(f): return
    J = json.load(open(os.path.join(DATA, 'measure.json')))['photo']; P = cv2.imread(f)
    mx = ((t.X - J['x0']) * J['ppm']).astype(np.float32); my = ((J['y1'] - t.Y) * J['ppm']).astype(np.float32)
    ph = cv2.remap(P, mx, my, cv2.INTER_AREA if t.ppm < J['ppm'] else cv2.INTER_LINEAR)
    hsv = cv2.cvtColor(ph, cv2.COLOR_BGR2HSV).astype(np.float32)
    v = ((hsv[..., 1] < 70) & (hsv[..., 2] > 120)).astype(np.float32); reg = np.zeros_like(v)
    for b in boxes: reg = np.maximum(reg, t.rmask(*b))
    X.photo_detail(t, ph, v * reg, k)


def main():
    L = Lib(); common(L); F28.setup(L); F26.setup(L); SD.setup(L)
    ms = [scene(L, l) for l in (0, 1, 2)]
    project(L.S['t28'], [(11.6, 8.8, 20.8, 11.4), (15.6, 12.4, 17.0, 13.25), (15.6, 13.95, 17.0, 14.4)], .4)
    project(L.S['t26'], [(6.7, 11.2, 11.1, 11.65), (6.1, 7.1, 11.6, 7.7), (.5, 7.25, 4, 7.6)], .3)
    lamps = [(p, 2.4, .25, 1.0, .7) for p in F28.PIL[1:3]] + [(p, 2.8, .25, .6, .6) for p in F28.PIL[1:3]] + [(b, 2.3, .6, .5, 1.2) for b in F28.BAYS]
    lamps += [(b, 6.0, .5, .12, 1.0) for b in F28.BAYS] + [(b, 12.6, .8, .25, 1.5) for b in F28.BAYS] + [(16.3, 4, 6, .08, 8)]
    bake_sheet(L.S['t28'], ms[0], lamps=lamps)
    for t, M, lp, k in SHEETS: bake_sheet(t, ms[0], M, lp, **k)
    atlas = pack(L.T, 2048)
    export(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else DATA, FR, ms, atlas, dict(fill=.14, neutral=.35, glass=.4), COL['wall'])
    if '--preview' in sys.argv:
        d = sys.argv[sys.argv.index('--preview') + 1]; os.makedirs(d, exist_ok=True)
        cams, _ = load_cams(os.path.join(DATA, 'cams.json'))
        for n, c in cams.items():
            f = os.path.join(DATA, 'photos', n + '.jpg')
            if not os.path.exists(f): continue
            ph = cv2.imread(f); tg = c.meta.get('target', [10.4, 7.5, 0]); v = sub_view(c, tg, c.meta.get('vfov', 16), 1000, 800)
            ph = resample(ph, c, v); o, b = overlay(ms[0], v, ph)
            cv2.imwrite(f'{d}/ov-{n}.jpg', np.hstack([o, render(ms[0], v, atlas)[0]]))
        for n, e, t, k in (('p', (-4, 2.5, 12), (6, 5, 0), 0), ('q', (-14, 6, -8), (4, 7, -14), 0), ('r', (40, 30, 25), (10, 8, -18), 0), ('l', (40, 30, 25), (10, 8, -18), 2)):
            c = Cam('p', 'pinhole', 1000, 700, e, None, 600); c.R = look(c.c, t); cv2.imwrite(f'{d}/{n}.jpg', render(ms[k], c, atlas)[0])


main()
