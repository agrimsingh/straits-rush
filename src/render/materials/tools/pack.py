#!/usr/bin/env python3
"""Build the material texture bundles from CC0 Poly Haven scans.

  python3 pack.py --out public/__cursor/assets/render/materials --cache /tmp/ph-cache

Needs pillow and numpy. Each bundle is b'SRMT', three little-endian uint32 lengths, then
three WebP images: albedo (sRGB), normal (OpenGL tangent space) and data (R=AO G=roughness B=height).
Writes ../baked.ts with the measured average albedo, roughness and tile size.
Sets rebuilt by synth.py are written as <name>-v2.bin, leaving round 1 files untouched.
Use --only v2 to skip unchanged sets.
"""
import argparse, io, json, os, struct, sys, urllib.request, zlib, concurrent.futures as cf
import numpy as np
from PIL import Image

# name: source, res, target sRGB albedo, roughness, options
SETS = {
 'asphalt':       ('asphalt_07', 1024, '#4b4b4c', .86, dict(flat=.9, con=1.3, sat=0, nrm=1.3, rstd=.05)),
 'asphalt-worn':  ('asphalt_02', 1024, '#5f5d5a', .88, dict(flat=.3, con=1.2, sat=.3, rstd=.06)),
 'concrete':      ('concrete_wall_008', 1024, '#a09c94', .85, dict(sat=.4, flat=.5, con=1.6, rstd=.05)),
 'concrete-board':('concrete_wall_007', 1024, '#98948c', .86, dict(flat=.3, con=1.3, rstd=.05)),
 'kerb':          ('brushed_concrete', 512, '#8d8a85', .82, dict(flat=.5, con=1.3)),
 'concrete-floor':('brushed_concrete_03', 512, '#8f8c86', .85, dict(flat=.6)),
 'paving':        ('concrete_pavers_02', 1024, '#8a8580', .84, dict(flat=.6, con=1.1)),
 'paving-brick':  ('brick_pavement', 512, '#7c5a4e', .85, dict(flat=.6)),
 'granite':       ('granite_tile', 1024, '#8e8d8a', .72, dict(sat=.4, flat=.6, con=1.3)),
 'granite-polished':(None, 1024, '#8a8380', .12, dict(gen='speckle', m=.8)),
 'granite-sett':  ('square_cobblestone', 1024, '#77756f', .7, dict(flat=.5, con=1.1, rstd=.08)),
 'terracotta-roof':('clay_roof_tiles_02', 1024, '#94543a', .72, dict(rot=1, flat=.6, con=.85, rstd=.08)),
 'brick':         ('red_brick', 512, '#85503f', .86, dict(flat=.6, rstd=.05)),
 'stone':         ('sandstone_blocks_08', 512, '#b9b1a1', .8, dict(flat=.6)),
 'plaster':       ('painted_plaster_wall', 512, '#cfcdc6', .88, dict(flat=.5, con=1.2, rstd=.04)),
 'plaster-weathered':('grey_plaster', 1024, '#b7b2a6', .92, dict(sat=.6, flat=.2, con=1.0, m=2.5, rstd=.04)),
 'timber':        ('sapele_veneer', 512, '#7a5236', .5, dict(flat=.4, con=1.6, m=.8, rstd=.05)),
 'timber-deck':   ('weathered_brown_planks', 1024, '#75604d', .7, dict(flat=.6, rstd=.08)),
 'painted-metal': ('blue_metal_plate', 512, '#b4b6b8', .42, dict(flat=.9, con=.5, sat=0, nrm=.6, rstd=.04)),
 'cast-iron':     ('granular_concrete', 512, '#3b3b3c', .58, dict(flat=.9, con=.8, sat=0, nrm=.7, rstd=.07, m=.6)),
 'roof-membrane': ('concrete_wall_009', 512, '#9d9c98', .78, dict(flat=.6, con=1.0, sat=0, nrm=.6, m=4.0, gen='seams')),
 'roof-metal':    ('corrugated_iron_02', 512, '#9aa0a3', .45, dict(sat=.2, flat=.7, con=.8, rstd=.06)),
 'grass':         ('leafy_grass', 1024, '#5a6634', .9, dict(sat=.8, flat=.7, con=1.1, rstd=.04)),
 'soil':          ('farm_soil', 512, '#5a4636', .95, dict(flat=.6)),
 'sand':          ('coast_sand_03', 512, '#b8a888', .92, dict(flat=.6)),
 'rubber':        ('rubberized_track', 512, '#2e2e2f', .85, dict(flat=.8, m=1.0, rstd=.05)),
 'ceramic-tile':  ('long_white_tiles', 512, '#c9c6bd', .25, dict(flat=.6, rstd=.12)),
 'terrazzo':      ('terrazzo_tiles', 512, '#a8a194', .3, dict(flat=.6, con=1.4, rstd=.05)),
 'marble':        ('marble_01', 512, '#c4bba9', .18, dict(flat=.5, rstd=.03)),
 'fabric':        ('rough_linen', 512, '#808080', .95, dict(flat=.8, sat=0, m=.5, rstd=.03)),
 'bark':          ('bark_brown_02', 512, '#5c5044', .95, dict(flat=.6)),
 'brushed-metal': (None, 512, '#b4b4b2', .34, dict(gen='brushed', m=.6, amp=.05)),
 'stainless':     (None, 256, '#c6c7c8', .16, dict(gen='smudge', m=1.0)),
 'aluminium':     (None, 256, '#b9bcbe', .42, dict(gen='grain', m=.5)),
 'carbon':        (None, 256, '#2b2c2f', .3, dict(gen='carbon', m=.05)),
}
UA = {'User-Agent': 'straits-rush-materials/1.0'}

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()

def fetch(src, cache):
    d = os.path.join(cache, src); os.makedirs(d, exist_ok=True)
    idx = os.path.join(d, 'files.json')
    if not os.path.exists(idx):
        open(idx, 'wb').write(get(f'https://api.polyhaven.com/files/{src}'))
    f = json.load(open(idx))
    out = {}
    for k in ('Diffuse', 'nor_gl', 'Rough', 'AO', 'Displacement'):
        if k not in f or 'jpg' not in f[k].get('1k', {}): continue
        p = os.path.join(d, k + '.jpg')
        if not os.path.exists(p):
            open(p, 'wb').write(get(f[k]['1k']['jpg']['url']))
        out[k] = p
    return out

def load(p, res, mode='RGB'):
    return np.asarray(Image.open(p).convert(mode).resize((res, res), Image.LANCZOS), np.float32) / 255

lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - .055)
lum = lambda c: c[..., 0] * .2126 + c[..., 1] * .7152 + c[..., 2] * .0722
hexc = lambda h: lin(np.array([int(h[i:i+2], 16) / 255 for i in (1, 3, 5)], np.float32))

def blur(a, sigma):
    """Tileable gaussian blur (sigma in fraction of tile)."""
    n = a.shape[0]; f = np.fft.fftfreq(n) * n
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.fft.ifft2(np.fft.fft2(a) * g).real.astype(np.float32)

def noise(n, sx, sy, seed):
    r = np.random.default_rng(seed).standard_normal((n, n))
    f = np.fft.fftfreq(n) * n
    g = np.exp(-(f[None, :] / sx) ** 2 - (f[:, None] / sy) ** 2)
    a = np.fft.ifft2(np.fft.fft2(r) * g).real
    return (a / a.std()).astype(np.float32)

def h2n(h, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * k  # image rows go down, +Y goes up
    v = np.stack([-dx, -dy, np.ones_like(h)], -1)
    return v / np.linalg.norm(v, axis=-1, keepdims=True)

def calibrate(c, target):
    for _ in range(4):
        c = np.clip(c * (target / np.maximum(c.reshape(-1, 3).mean(0), 1e-4)), 0, .92)
    return c

def norm_map(a):
    return (a - a.mean()) / (a.std() + 1e-5)

def build(name, cache):
    src, res, col, rough, o = SETS[name]
    if src and res == 512 and name in ('brick', 'stone', 'plaster', 'timber', 'terrazzo', 'kerb', 'paving-brick', 'soil'): res = 768
    tgt = hexc(col); gen = o.get('gen')
    yy, xx = np.mgrid[0:res, 0:res].astype(np.float32) / res
    if src:
        f = fetch(src, cache)
        c = lin(load(f['Diffuse'], res))
        n = load(f['nor_gl'], res) * 2 - 1
        r = load(f['Rough'], res, 'L')
        h = load(f['Displacement'], res, 'L') if 'Displacement' in f else lum(c)
        ao = load(f['AO'], res, 'L') if 'AO' in f else 1 - np.clip(blur(norm_map(h), .01) - norm_map(h), 0, 3) * .12
        if o.get('rot'):
            k = o['rot']
            c, n, r, h, ao = (np.rot90(a, k).copy() for a in (c, n, r, h, ao))
            n = np.stack([-n[..., 1], n[..., 0], n[..., 2]], -1)  # 90 deg CCW
        L = lum(c) + 1e-4
        low = np.maximum(blur(L, .12), 1e-4)
        c = c * ((L.mean() / low) ** o.get('flat', .5))[..., None]
        c = c / c.reshape(-1, 3).mean(0)
        c = np.maximum(c, 0) ** o.get('con', 1.0)
        g = lum(c)[..., None]; c = g + (c - g) * o.get('sat', 1.0)
        r = rough + np.clip(norm_map(r), -3, 3) * o.get('rstd', .05)
        lo, hi = np.percentile(h, [1, 99])
        h = np.clip((h - lo) / (hi - lo + 1e-4), 0, 1)
        h = np.clip(h - h.mean() + .5, 0, 1)
        s = o.get('ao', .8)
        ao = 1 - (1 - ao) * s
        n[..., :2] *= o.get('nrm', 1.0)
        if gen == 'seams':
            d = np.minimum(np.abs((xx * 2) % 1 - .5), 1) * res / 2
            seam = np.exp(-(d / 3) ** 2)
            c = c * (1 - .18 * seam)[..., None] * (1 + .04 * noise(res, 6, 6, 1))[..., None]
            h = np.clip(h * .6 + .2 + seam * .3, 0, 1)
    else:
        ao = np.ones((res, res), np.float32)
        if gen == 'carbon':
            N = 8; gx, gy = xx * N, yy * N
            cx, cy = gx.astype(int), gy.astype(int); fx, fy = gx % 1, gy % 1
            along = ((cx + cy) % 4) < 2
            t = np.where(along, fy, fx)
            bulge = np.sin(t * np.pi) ** .7
            fib = np.sin((t * 6) * 2 * np.pi) * .04
            v = (.55 + .7 * bulge + fib * 3) * np.where(along, 1.25, .8)
            c = np.repeat(v[..., None], 3, -1)
            r = rough + np.where(along, -.06, .06)
            h = bulge; ao = .8 + .2 * bulge
            n = h2n(h, .6)
        elif gen == 'speckle':
            a, b, w = noise(res, 70, 70, 8), noise(res, 45, 45, 9), noise(res, 160, 160, 10)
            c = np.ones((res, res, 3), np.float32) * (1 + .12 * w)[..., None]
            dark = np.clip((a - .6) * 2, 0, 1)[..., None]
            feld = np.clip((b - .3) * 1.5, 0, 1)[..., None]
            c = c * (1 - .4 * feld) + feld * .4 * np.array([.95, .78, .74], np.float32)
            c = c * (1 - .8 * dark)
            r = rough + w * .01; h = np.clip(.5 + w * .05, 0, 1); n = h2n(h, .02)
        else:
            if gen == 'brushed':
                v = noise(res, 3, 160, 2) * .8 + noise(res, 8, 60, 3) * .6
                r = rough + v * .045
            elif gen == 'smudge':
                v = noise(res, 5, 5, 4) + noise(res, 20, 20, 5) * .4
                r = rough + np.maximum(v, -.5) * .05
            else:
                v = noise(res, 90, 90, 6) + noise(res, 5, 5, 7) * .5
                r = rough + v * .03
            amp = o.get('amp', .015)
            c = np.repeat((1 + v * amp)[..., None], 3, -1)
            h = np.clip(.5 + v * .15, 0, 1)
            n = h2n(h, .25 if gen == 'brushed' else .1)
    c = calibrate(c * tgt, tgt)
    data = np.stack([ao, np.clip(r, .04, 1), h], -1)

    return encode(c, n, data, res)


def encode(c, n, data, res):
    n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)
    def enc(a, size, q, method=5):
        im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
        if im.size[0] != size: im = im.resize((size, size), Image.LANCZOS)
        b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=method)
        return b.getvalue()
    blobs = [enc(srgb(c), res, 78), enc(n * .5 + .5, res, 80), enc(data, min(res, 512), 75)]
    dec = lin(np.asarray(Image.open(io.BytesIO(blobs[0])).convert('RGB'), np.float32) / 255).reshape(-1, 3).mean(0)
    ddec = np.asarray(Image.open(io.BytesIO(blobs[2])).convert('RGB'), np.float32) / 255
    return b'SRMT' + struct.pack('<3I', *map(len, blobs)) + b''.join(blobs), dec, float(ddec[..., 1].mean())


def build_v2(name, cache):
    import synth
    col, n, data, m = synth.BUILDERS[name][0](cache, np.random.default_rng(zlib.crc32(name.encode())))
    n = n.astype(np.float32) / np.maximum(1, np.linalg.norm(n, axis=-1, keepdims=True) / .95)
    n = np.concatenate([n, np.sqrt(np.maximum(1 - (n ** 2).sum(-1, keepdims=True), .05))], -1)
    data = data.astype(np.float32); data[..., 1] = np.clip(data[..., 1], .04, 1)
    return (*encode(col.astype(np.float32), n, data, col.shape[0]), m)


def main():
    import synth
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True); ap.add_argument('--cache', default='/tmp/ph-cache')
    ap.add_argument('--only', help='comma-separated v2 set names, or "v2" for all rebuilt sets')
    ap.add_argument('--meta', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'baked.ts'))
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    cat = json.loads(get('https://api.polyhaven.com/assets?t=textures'))
    only = set(synth.BUILDERS) if a.only == 'v2' else set(a.only.split(',')) if a.only else None
    names = [k for k in SETS if only is None or k in only]
    job = lambda k: build_v2(k, a.cache) if k in synth.BUILDERS else (*build(k, a.cache), None)
    srcs = sorted({s for k in names if k in synth.BUILDERS for s in synth.BUILDERS[k][2]})
    with cf.ThreadPoolExecutor(6) as ex:
        list(ex.map(lambda s: fetch(s, a.cache), srcs))
        res = list(ex.map(job, names))
    old = {}
    if os.path.exists(a.meta):
        for l in open(a.meta):
            if l.startswith("  '"): old[l.split("'")[1]] = l.rstrip('\n')
    total = 0
    for k, (blob, avg, rr, m) in zip(names, res):
        src, _, _, _, o = SETS[k]
        f = k
        if k in synth.BUILDERS:
            f = k + '-v2'; src = (synth.BUILDERS[k][2] or [None])[0]
        m = m or o.get('m') or cat[src]['dimensions'][0] / 1000
        open(os.path.join(a.out, f + '.bin'), 'wb').write(blob); total += len(blob)
        old[k] = (f"  '{k}': {{ file: '{f}', metres: {m:.2f}, albedo: [{avg[0]:.4f}, {avg[1]:.4f}, {avg[2]:.4f}], roughness: {rr:.3f}, "
                  f"source: {repr(src) if src else 'null'} }},")
        print(f'{f:24s} {len(blob)//1024:5d} KB')
    print('total MB', total / 1e6)
    open(a.meta, 'w').write('// Generated by tools/pack.py.\nexport interface BakedSet { file?: string; metres: number; albedo: [number, number, number]; roughness: number; source: string | null }\n'
                            'export const BAKED: Record<string, BakedSet> = {\n' + '\n'.join(old[k] for k in SETS) + '\n};\n')

if __name__ == '__main__':
    sys.modules.setdefault('pack', sys.modules[__name__])
    main()
