"""Models the carved ornament, masonry and lettering of the Bank of China in Blender and bakes atlas tiles.
usage: python relief.py <fontDir> <tilesDir> [tile ...]"""
import json, math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../../../sculpt'))
import bpy, bmesh
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
import blender as B
from pack import save_tile

FONTS, OUT = sys.argv[-3], sys.argv[-2]
ONLY = [a for a in sys.argv[-1].split(',') if a != 'all']
rng = np.random.default_rng(1954)
META = {}
REG = {}


def tile(name, **meta):
    def d(fn): META[name] = meta; REG[name] = fn; return fn
    return d


# ---------- sculpting canvas: heights in metres, drawn in metres ----------
class Canvas:
    def __init__(s, w, h, px, base=0.):
        s.w, s.h, s.px = w, h, px; s.W, s.H = px
        s.x = (np.arange(s.W) + .5) / s.W * w; s.y = h - (np.arange(s.H) + .5) / s.H * h
        s.X, s.Y = np.meshgrid(s.x, s.y); s.z = np.full((s.H, s.W), base, np.float32); s.m = w / s.W

    def mask(s, draw, ss=2):
        im = Image.new('L', (s.W * ss, s.H * ss), 0); d = ImageDraw.Draw(im)
        P = lambda p: (p[0] / s.w * s.W * ss, (1 - p[1] / s.h) * s.H * ss)
        draw(d, P, s.W * ss / s.w)
        return np.asarray(im.resize((s.W, s.H), Image.LANCZOS), np.float32) / 255

    def raise_(s, m, top, bev=.01, mode='max'):
        """Extrude a mask with a rounded bevel."""
        dist = ndimage.distance_transform_edt(m > .5) * s.m
        t = np.clip(dist / max(bev, 1e-4), 0, 1); prof = np.sqrt(1 - (1 - t) ** 2)
        z = top * (.35 + .65 * prof) * (m > .5)
        z = ndimage.gaussian_filter(z, .7)
        s.z = np.maximum(s.z, z) if mode == 'max' else s.z + z
        return m

    def cut(s, m, depth, bev=.01):
        dist = ndimage.distance_transform_edt(m > .5) * s.m
        s.z = s.z - ndimage.gaussian_filter(depth * np.clip(dist / bev, 0, 1), .7)


def poly(c, pts): return c.mask(lambda d, P, k: d.polygon([P(p) for p in pts], fill=255))
def rect(c, x0, y0, x1, y1): return poly(c, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
def lines(c, segs, w):
    def f(d, P, k):
        for a, b in segs:
            d.line([P(a), P(b)], fill=255, width=max(1, round(w * k)))
            for p in (a, b):
                x, y = P(p); r = w * k / 2; d.ellipse((x - r, y - r, x + r, y + r), fill=255)
    return c.mask(f)
def ring(c, pts, w): return lines(c, list(zip(pts, pts[1:] + pts[:1])), w)
def circ(cx, cy, r, n=48): return [(cx + r * math.cos(i * 6.2832 / n), cy + r * math.sin(i * 6.2832 / n)) for i in range(n)]
def notched(x0, y0, x1, y1, n):
    """Rectangle with stepped deco corners."""
    a, b = n, n / 2
    q = [(a, 0), (a, b), (b, b), (b, a), (0, a)]
    return ([(x1 - u, y0 + v) for u, v in q] + [(x1 - u, y1 - v) for u, v in q[::-1]] + [(x0 + u, y1 - v) for u, v in q] + [(x0 + u, y0 + v) for u, v in q[::-1]])


def noise(shape, sig, amp=1., wrap=False):
    a = ndimage.gaussian_filter(rng.standard_normal(shape).astype(np.float32), sig, mode='wrap' if wrap else 'reflect')
    return a / (a.std() + 1e-9) * amp


def grid(z, w, h, col=None, pad=0, wrap=False):
    """Dense sculpt mesh from a height field."""
    if pad:
        z = np.pad(z, pad, mode='wrap' if wrap else 'edge')
        if col is not None: col = np.pad(col, ((pad, pad), (pad, pad), (0, 0)), mode='wrap' if wrap else 'edge')
    H, W = z.shape; dx, dy = w / (W - 2 * pad), h / (H - 2 * pad)
    xs = (np.arange(W) - pad + .5) * dx; ys = h - (np.arange(H) - pad + .5) * dy
    X, Y = np.meshgrid(xs, ys)
    V = np.dstack([X, Y, z]).reshape(-1, 3).astype(np.float32)
    i = (np.arange(H - 1)[:, None] * W + np.arange(W - 1)[None]).ravel()
    F = np.stack([i + W, i + W + 1, i + 1, i], 1).astype(np.int32)
    me = bpy.data.meshes.new('hi'); me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel())
    me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel())
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(len(F), dtype=np.int32) * 4)
    me.update(calc_edges=True); me.shade_smooth()
    o = bpy.data.objects.new('hi', me); bpy.context.scene.collection.objects.link(o)
    a = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    c = np.ones((len(V), 4), np.float32)
    if col is not None: c[:, :3] = col.reshape(-1, 3)
    a.data.foreach_set('color', c.ravel())
    return o


def sculpt(name, c, col=None, rough=.8, ao_dist=.12, ao_k=1., tint=.5, wrap=False, grain=.0006, samples=16):
    z = c.z + noise(c.z.shape, 2, grain, wrap) + noise(c.z.shape, 20, grain * 1.5, wrap)
    B.reset()
    hi = grid(z, c.w, c.h, col, pad=24, wrap=wrap)
    z0, z1 = float(c.z.min()) - grain * 4, float(c.z.max()) + grain * 4
    r = B.bake_relief(hi, c.w, c.h, c.px, z0, z1, ao_dist, samples)
    ao = np.clip(1 - (1 - r['ao']) * ao_k, 0, 1)
    save_tile(OUT, name, r['color'] * tint, rough, r['normal'], ao, r['height'])
    if META[name].get('depth') == 'auto': META[name]['depth'] = round(z1 - z0, 3)


# ---------- masonry: individually bevelled, slightly irregular blocks ----------
def blocks(name, w, h, px, rows, cols, joint, bev, depth, jitter, tone, stagger=.5, rough=.8, ao_k=.5, groove=.9):
    B.reset()
    bm = bmesh.new(); layer = bm.loops.layers.float_color.new('c')
    ch, cw = h / rows, w / cols
    spec = {(i, j): (rng.uniform(-1, 1, 3) * jitter, 1 + rng.uniform(-tone, tone)) for i in range(rows) for j in range(cols)}
    for i in range(-1, rows + 1):
        off = (i % 2) * stagger * cw
        for j in range(-1, cols + 1):
            (dz, tx, ty), t = spec[(i % rows, j % cols)]
            x0, y0 = j * cw + off + joint / 2, i * ch + joint / 2; x1, y1 = x0 + cw - joint, y0 + ch - joint
            if x1 < -.3 or x0 > w + .3: continue
            g = bmesh.ops.create_cube(bm, size=1)['verts']
            for v in g:
                u, q, s = v.co.x, v.co.y, v.co.z
                v.co = (x0 + (u + .5) * (x1 - x0), y0 + (q + .5) * (y1 - y0), (depth + dz + tx * u + ty * q) if s > 0 else -.05)
            for f in {f for v in g for f in v.link_faces}:
                for l in f.loops: l[layer] = (t, t, t, 1)
    edges = [e for e in bm.edges if all(v.co.z > 0 for v in e.verts)]
    bmesh.ops.bevel(bm, geom=edges, offset=bev, segments=3, profile=.5, affect='EDGES')
    g = bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1)['verts']
    for v in g: v.co = (w / 2 + v.co.x * (w + 3), h / 2 + v.co.y * (h + 3), 0)
    for f in {f for v in g for f in v.link_faces}:
        for l in f.loops: l[layer] = (groove, groove, groove, 1)
    o = B.from_bm('hi', bm)
    # move loop colours to points
    me = o.data; src = np.empty(len(me.loops) * 4, np.float32); me.color_attributes['c'].data.foreach_get('color', src)
    vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
    dst = np.ones((len(me.vertices), 4), np.float32); dst[:] = src.reshape(-1, 4)[np.unique(vi, return_index=True)[1]]
    me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', dst.ravel())
    r = B.bake_relief(o, w, h, px, 0, depth + jitter * 2, .05, 16)
    # faint trowelled surface
    n = noise(r['ao'].shape, 3, 1, True); gy, gx = np.gradient(n)
    nrm = r['normal'] + np.dstack([-gx, gy]) * .05
    col = r['color'] * .5 * (1 + noise(r['ao'].shape, 30, .012, True))[..., None]
    save_tile(OUT, name, col, rough + noise(r['ao'].shape, 12, .03, True), nrm, 1 - (1 - r['ao']) * ao_k, r['height'])


@tile('ashlar', size=[4.8, 4.8], map='world')
def _():
    # painted-over courses: broad, shallow joints that wander slightly and fade in places
    c = Canvas(4.8, 4.8, (768, 768)); rows, cols = 10, 4; ch, cw = 4.8 / rows, 4.8 / cols
    X = c.X + noise(c.z.shape, 40, .004, True); Y = c.Y + noise(c.z.shape, 40, .004, True)
    r = np.floor(Y / ch).astype(int); Xs = X + (r % 2) * cw / 2; q = np.floor(Xs / cw).astype(int)
    dy = np.abs((Y / ch + .5) % 1 - .5) * ch; dx = np.abs((Xs / cw + .5) % 1 - .5) * cw
    g = np.maximum(np.exp(-(dy / .009) ** 2), .75 * np.exp(-(dx / .009) ** 2))
    g *= np.clip(.75 + noise(c.z.shape, 50, .3, True), .3, 1.1)
    tone = rng.uniform(-.01, .01, (rows, cols))[r % rows, q % cols]
    c.z = (.004 - .004 * g + noise(c.z.shape, 30, .0008, True)).astype(np.float32)
    col = np.repeat((1 + tone - .07 * g + noise(c.z.shape, 40, .008, True))[..., None], 3, 2)
    sculpt('ashlar', c, col, rough=.82 + noise(c.z.shape, 14, .04, True), ao_dist=.03, ao_k=.4, wrap=True, grain=.0002, samples=8)


@tile('clad', size=[6.0, 8.6], map='world')
def _(): blocks('clad', 6.0, 8.6, (480, 688), 4, 4, .02, .012, .008, .001, .008, stagger=0, rough=.5, ao_k=.3, groove=.8)


@tile('smooth', size=[3, 3], map='world')
def _():
    c = Canvas(3, 3, (384, 384)); c.z = noise((384, 384), 25, .0012, True)
    sculpt('smooth', c, np.ones((384, 384, 3)) * (1 + noise((384, 384), 30, .01, True))[..., None], wrap=True, grain=.0003, samples=4)


@tile('paving', size=[2.4, 2.4], map='world')
def _(): blocks('paving', 2.4, 2.4, (384, 384), 4, 4, .01, .008, .006, .001, .04, stagger=0, rough=.6, ao_k=.5, groove=.7)


# ---------- ornament ----------
@tile('cartouche', size=[.9, .48], depth='auto')
def _():
    c = Canvas(.9, .48, (288, 154)); cx, cy = .45, .24
    def bow(a, b):
        q = [(a, 0), (a * .9, b * .3), (a, b * .62), (a * .78, b), (a * .3, b * .72), (0, b * .95)]
        pts = []
        for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
            pts += [(cx + sx * u, cy + sy * v) for u, v in (q if sx * sy > 0 else q[::-1])]
        return pts
    c.z[:] = .01
    c.raise_(poly(c, bow(.36, .2)), .03, .02)
    f = poly(c, bow(.28, .13)); c.cut(f, .025, .015)
    rim = np.clip(ring(c, bow(.36, .2), .03) + ring(c, bow(.28, .13), .03), 0, 1)
    sculpt('cartouche', c, np.repeat((1 - .3 * rim)[..., None], 3, 2), ao_dist=.1, ao_k=1.5)


def lattice(c, nx, ny, x0, y0, x1, y1, t):
    """Square grid with a diagonal and a crossed roundel in each cell, as on the river podium."""
    cw, ch = (x1 - x0) / nx, (y1 - y0) / ny; S = []
    for i in range(nx + 1): S.append(((x0 + i * cw, y0), (x0 + i * cw, y1)))
    for j in range(ny + 1): S.append(((x0, y0 + j * ch), (x1, y0 + j * ch)))
    for i in range(nx):
        for j in range(ny):
            a, b = x0 + i * cw, y0 + j * ch; mx, my = a + cw / 2, b + ch / 2
            o = circ(mx, my, cw * .3, 16)
            S += list(zip(o, o[1:] + o[:1]))
            S += [((a, b), (a + cw, b + ch)), ((mx, b), (mx, b + ch))]
    return lines(c, S, t)


def curved(c, nx, ny, x0, y0, x1, y1, t):
    """Interlaced circles and crossed roundels, as in the grilles over the entrance."""
    cw, ch = (x1 - x0) / nx, (y1 - y0) / ny; S = []
    for i in range(nx + 1): S.append(((x0 + i * cw, y0), (x0 + i * cw, y1)))
    for j in range(ny + 1): S.append(((x0, y0 + j * ch), (x1, y0 + j * ch)))
    for i in range(nx):
        for j in range(ny):
            mx, my = x0 + (i + .5) * cw, y0 + (j + .5) * ch
            o = [(mx + cw * .5 * math.cos(a), my + ch * .5 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 33)]
            S += list(zip(o, o[1:]))
            S += [((mx - cw / 2, my), (mx + cw / 2, my)), ((mx, my - ch / 2), (mx, my + ch / 2))]
            for sx in (-1, 1):
                for sy in (-1, 1):
                    S.append(((mx + sx * cw * .35, my + sy * ch * .35), (mx + sx * cw * .5, my + sy * ch * .5)))
    return lines(c, S, t)


def fret(name, w, h, px, nx, ny, t, back, pattern=curved):
    c = Canvas(w, h, px); e = t * .8
    m = np.maximum(pattern(c, nx, ny, e, e, w - e, h - e, t), ring(c, [(e, e), (w - e, e), (w - e, h - e), (e, h - e)], t * 1.6))
    c.raise_(m, .06, t * .35)
    col = np.repeat((back + (1 - back) * m)[..., None], 3, 2)
    sculpt(name, c, col, ao_dist=.15, ao_k=.25 if pattern is lattice else .6)


@tile('fret', size=[1.9, 1.45], depth='auto')
def _(): fret('fret', 1.9, 1.45, (416, 318), 4, 3, .05, .35)
@tile('fret-sq', size=[1.2, 1.2], depth='auto')
def _(): fret('fret-sq', 1.2, 1.2, (256, 256), 3, 3, .045, .35)
@tile('fret-tall', size=[.6, 1.2], depth='auto')
def _(): fret('fret-tall', .6, 1.2, (128, 256), 1, 2, .05, .35)
@tile('lattice', size=[3.0, 3.0], depth='auto', far=True)
def _(): fret('lattice', 3.0, 3.0, (512, 512), 5, 5, .12, .22, lattice)


@tile('spandrel', size=[1.1, 1.6], depth='auto')
def _():
    # a tall plain panel with fine flutes along its edges, closed by shallow scallops
    c = Canvas(1.1, 1.6, (220, 320)); c.z[:] = .02
    def edge(y, g):
        xs = np.linspace(.16, .94, 25)
        return [(x, y + g * .05 * abs(math.sin((x - .16) / .78 * 3 * math.pi))) for x in xs]
    out = edge(.12, 1) + edge(1.48, -1)[::-1]
    c.raise_(poly(c, out), .045, .02)
    c.cut(lines(c, [((x, .24), (x, 1.36)) for x in (.27, .83)], .035), .018, .015)
    c.cut(lines(c, [((x, .06), (x, 1.54)) for x in (.08, 1.02)], .04), .02, .015)
    sculpt('spandrel', c, ao_dist=.1, ao_k=1.1)


@tile('panel', size=[1.1, 4.2], depth='auto')
def _():
    c = Canvas(1.1, 4.2, (160, 610)); c.z[:] = .04
    c.cut(poly(c, notched(.05, .05, 1.05, 4.15, .16)), .04, .02)
    c.raise_(poly(c, notched(.17, .17, .93, 4.03, .14)), .035, .025)
    for x, y, sx, sy in ((.1, 4.1, 1, -1), (1.0, 4.1, -1, -1), (.1, .1, 1, 1), (1.0, .1, -1, 1)):
        c.raise_(poly(c, circ(x + sx * .06, y + sy * .06, .035, 16)), .045, .015)
    sculpt('panel', c, ao_dist=.12, ao_k=1.6)


@tile('balcony', size=[1.6, .7], depth='auto')
def _():
    c = Canvas(1.6, .7, (320, 140)); c.z[:] = .03
    c.cut(poly(c, notched(.12, .14, 1.48, .56, .08)), .025, .015)
    c.raise_(poly(c, circ(.8, .35, .13)), .03, .03)
    sculpt('balcony', c, ao_dist=.1, ao_k=1.2)


# ---------- lettering baked for distant signs ----------
def text_mask(text, font, W, H, pad=.06, track=0., bold=0, weight=None):
    f = ImageFont.truetype(os.path.join(FONTS, font), 400)
    if weight: f.set_variation_by_axes([weight])
    im = Image.new('L', (int(500 * len(text)) + 400, 800), 0); d = ImageDraw.Draw(im); x = 100
    for ch in text:
        d.text((x, 100), ch, font=f, fill=255, stroke_width=bold, stroke_fill=255); x += f.getlength(ch) + track * 400
    im = im.crop(im.getbbox())
    out = Image.new('L', (W, H), 0); iw, ih = int(W * (1 - 2 * pad * H / W)), int(H * (1 - 2 * pad))
    out.paste(im.resize((iw, ih), Image.LANCZOS), ((W - iw) // 2, (H - ih) // 2))
    return np.asarray(out, np.float32) / 255


def lettering(name, w, h, px, m, ink=(.008, .008, .01)):
    c = Canvas(w, h, px); c.raise_(m, h * .06, h * .02)
    # soft contact shadow under the letters
    sh = ndimage.gaussian_filter(ndimage.shift(m, (px[1] * .04, px[1] * .015), order=0), px[1] * .025)
    B.reset(); hi = grid(c.z, w, h, np.repeat(m[..., None], 3, 2), pad=16)
    r = B.bake_relief(hi, w, h, px, 0, h * .06, h * .15, 12)
    k = np.clip(r['color'][..., 0] * 1.3, 0, 1)[..., None]
    col = .5 * (1 - .3 * sh[..., None]) * (1 - k) + np.array(ink) / .9 * .5 * k
    save_tile(OUT, name, col, k[..., 0], r['normal'] * .4, np.clip(r['ao'] * (1 - .35 * sh * (1 - k[..., 0])), 0, 1), r['height'])


@tile('zh', size=[4.4, 1.1], depth=.06, glowMask=True, rough=.5, far=True)
def _(): lettering('zh', 4.4, 1.1, (768, 192), text_mask('中國銀行', 'bakudai.ttf', 768, 192, .06, .02, 14))
@tile('en', size=[4.4, .55], depth=.03, glowMask=True, rough=.5, far=True)
def _(): lettering('en', 4.4, .55, (768, 96), text_mask('BANK OF CHINA', 'libre.ttf', 768, 96, .08, .05, 11, 700))
@tile('boc', size=[4.5, 2.0], depth=.1, glowMask=True, rough=.5, far=True)
def _(): lettering('boc', 4.5, 2.0, (432, 192), text_mask('BOC', 'libre.ttf', 432, 192, .08, .02, 8, 700))

META['lion'] = dict(size=[1, 1])

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    mf = f'{OUT}/tiles.json'; old = json.load(open(mf)) if os.path.exists(mf) else {}
    for k, fn in REG.items():
        if ONLY and k not in ONLY: continue
        fn(); old[k] = META[k]; print('baked', k, flush=True)
        json.dump(old, open(mf, 'w'), indent=1)
    old = {k: v for k, v in old.items() if k in META}
    if os.path.exists(f'{OUT}/lion.npz'): old['lion'] = META['lion']
    json.dump(old, open(mf, 'w'), indent=1)
