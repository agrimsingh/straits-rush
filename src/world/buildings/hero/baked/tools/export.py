"""Composes baked passes into game textures and writes the meshes read by ../runtime.ts."""
from concurrent.futures import ThreadPoolExecutor
import json, os, struct, zlib, subprocess, hashlib, math
import numpy as np
import cv2
from kit import atlas_uv
from scene import to_srgb
from bake import fill, denoise, chart_map

LIGHT_MAX = 8.


def is_cut(m): return bool(m.kw.get('alpha') or m.kw.get('cut'))


def down(a, n): return cv2.resize(a, (n, n), interpolation=cv2.INTER_AREA)


def compose(k, R, size, lsize, gain=None):
    g = dict(night=1., emit=1., bounce=1., ao=1., alb=1., surface=size, ambient=lsize); g.update(gain or {})
    cov = R['col'][..., 3] > .5
    alb = fill(R['col'][..., :3], cov) * g['alb']
    # per-material corrections applied after the bake: {name: (albedo rgb gain, light gain)}
    grade = g.get('grade', {})
    if grade:
        one = ((1, 1, 1), 1)
        alb = alb * chart_map(k, size, lambda c: grade.get(c.mat.name, one)[0], 3)
    rough = fill(R['rough'][..., :2], cov)
    nrm = fill(R['nrm'][..., :3], cov)
    cut = chart_map(k, size, lambda c: [is_cut(c.mat)])[..., 0] > .5
    alpha = np.ones((size, size), np.float32)
    if 'alpha' in R: alpha = np.where(cut, np.where(cov, R['alpha'][..., 0], 0), 1).astype(np.float32)
    else: alpha = np.where(cut & ~cov, 0, 1).astype(np.float32)

    lc = R['ao'][..., 3] > .5
    cls = chart_map(k, lsize, lambda c: [c.mat.indoor, c.mat.glass > 0 and c.group == 0, is_cut(c.mat), len(c.parts) > c.own], 4, packed=size)
    ind, gl, ct, sh = cls[..., 0], cls[..., 1], cls[..., 2], cls[..., 3] > .5
    ao = denoise(R['ao'][..., :3], lc, 1)[..., 0]
    sky = denoise(R['sky'][..., :3], lc, 2)[..., 0]
    bnc = denoise(R['bounce'][..., :3], lc, 3)
    night = denoise(R['night'][..., :3], lc, 2)
    emit = fill(R['emit'][..., :3], R['emit'][..., 3] > .5)
    small = down(alb, lsize)
    # shared texels stand for many copies: keep their light within a typical range
    night = np.where((sh & (ind > .5))[..., None], np.clip(night, np.array([.10, .07, .045]), .6), night)
    night = np.where((sh & (ind < .5))[..., None], np.clip(night, np.array([.02, .015, .01]), .25), night)
    # outgoing radiance = albedo * irradiance + emission
    light = (small * night * g['night'] + emit * g['emit'])
    if grade: light = light * chart_map(k, lsize, lambda c: [grade.get(c.mat.name, one)[1]], 1, packed=size)
    light = np.where(light > LIGHT_MAX * .5, LIGHT_MAX * .5 + LIGHT_MAX * .5 * (1 - np.exp(-(light - LIGHT_MAX * .5) / (LIGHT_MAX * .5))), light)
    # sky openness relative to an unobstructed wall, and bounced sky light; indoors all daylight goes in the bounce channel
    open_ = np.clip(sky / .5, 0, 1)
    bounce = np.clip((bnc.mean(2) + sky * ind) * g['bounce'] / .5, 0, 1)
    ao = 1 - (1 - ao) * g['ao']
    ao = np.where(ct > .5, np.maximum(ao, .7), ao); open_ = np.where(ct > .5, np.maximum(open_, .6), open_)
    ao = np.where(gl > .5, 1, ao)
    ao = np.where(sh, np.maximum(ao, .75), ao); open_ = np.where(sh & (ind < .5), np.maximum(open_, .6), open_)
    bounce = np.where(sh & (ind > .5), np.clip(bounce, .1, .4), bounce)
    enc = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    fit = lambda a, n: a if a.shape[0] == n else down(a.astype(np.float32), n)
    return {
        'albedo': enc(np.dstack([to_srgb(alb), alpha])),
        'surface': enc(fit(np.dstack([nrm[..., 0], nrm[..., 1], rough[..., 0]]), g['surface'])),
        'light': enc(np.sqrt(light / LIGHT_MAX)),
        'ambient': enc(fit(np.dstack([ao, open_, bounce]), g['ambient'])),
    }


def write_png(path, a):
    cv2.imwrite(path, a[..., [2, 1, 0, 3]] if a.shape[2] == 4 else a[..., ::-1])


def ktx(png, out, kind, fast=False):
    if fast:
        out = out[:-5] + '.png'; cv2.imwrite(out, cv2.imread(png, cv2.IMREAD_UNCHANGED)); return out
    args = {'color': ['-srgb', '-mip_srgb', '-q', '200', '-mip_clamp'], 'linear': ['-linear', '-mip_linear', '-uastc', '-uastc_level', '1', '-uastc_rdo_l', '3', '-mip_clamp'],
            'light': ['-linear', '-mip_linear', '-q', '220', '-no_alpha', '-mip_clamp'], 'env': ['-linear', '-mip_linear', '-q', '200', '-no_alpha']}[kind]
    subprocess.run(['basisu', '-ktx2', '-mipmap', *args, '-file', png, '-output_file', out], check=True, capture_output=True)
    return out


def to_game(P, site):
    """Blender site axes to game world axes."""
    (ox, oz), (ux, uz), gy = site['origin'], site['axis'], site['ground']
    u, v = P[:, 0], -P[:, 1]
    return np.stack([ox + ux * u - uz * v, gy + P[:, 2], oz + uz * u + ux * v], 1)


def dir_game(N, site):
    ux, uz = site['axis']; u, v = N[:, 0], -N[:, 1]
    return np.stack([ux * u - uz * v, N[:, 2], uz * u + ux * v], 1)


def lod_arrays(k, size, mask, site, origin):
    P, N, U, A, I = [], [], [], [], {0: [], 1: [], 2: []}; o = 0
    def add(p, n, uv, aux, t, layer):
        nonlocal o
        P.append(p); N.append(n); U.append(uv); A.append(np.tile(aux, (len(p), 1))); I[layer].append(np.asarray(t) + o); o += len(p)
    for c in k.charts:
        m = c.mat
        for lm, p, n, uv, t, _ in c.parts:
            if lm & mask:
                q = atlas_uv(c, uv, size); q[:, 1] = 1 - q[:, 1]
                add(p, n, q, (m.metal, m.glass, m.indoor, m.day), t, 1 if is_cut(m) else 0)
    for lm, p, n, t, m in k.clear:
        if lm & mask: add(p, n, np.zeros((len(p), 2)), (m.clear, *m.color), t, 2)
    P = to_game(np.concatenate(P), site) - origin; N = dir_game(np.concatenate(N), site)
    idx = [np.concatenate(I[i]).ravel() if I[i] else np.zeros(0, int) for i in range(3)]
    return P, N, np.concatenate(U), np.concatenate(A), idx


def pack_lod(P, N, U, A, idx, shadow=None):
    lo, ext = P.min(0), np.maximum(P.max(0) - P.min(0), 1e-3)
    nv = len(P); v = np.zeros(nv, [('p', '<u2', 4), ('n', 'i1', 4), ('uv', '<u2', 2), ('a', 'u1', 4)])
    v['p'][:, :3] = np.round((P - lo) / ext * 65535); v['n'][:, :3] = np.round(N * 127)
    v['uv'] = np.round(np.clip(U, 0, 1) * 65535); v['a'] = np.round(np.clip(A, 0, 1) * 255)
    wide = nv > 65535; I = np.concatenate(idx).astype('<u4' if wide else '<u2')
    tail = I.tobytes(); tail += b'\0' * (-len(tail) % 4); sh = [0, 0]
    if shadow is not None:
        sp, si = shadow; sh = [len(sp), si.size]; tail += sp.astype('<f4').tobytes() + si.astype('<u4').tobytes()
    h = json.dumps(dict(nv=nv, counts=[len(i) for i in idx], lo=lo.tolist(), ext=ext.tolist(), wide=wide, shadow=sh)).encode()
    h += b' ' * (-len(h) % 4)
    return zlib.compress(b'BAKE' + struct.pack('<I', len(h)) + h + v.tobytes() + tail, 9)


def write_site(k, site, maps, work, out, fast=False, tune=None, env=None):
    """Writes local/<site>/ under the hero asset folder `out`."""
    name = site['id']; d = f'{out}/local/{name}'; os.makedirs(d, exist_ok=True)
    for f in os.listdir(d): os.remove(f'{d}/{f}')
    def put(stem, ext, data):
        f = f'{stem}-{hashlib.sha1(data).hexdigest()[:8]}.{ext}'; open(f'{d}/{f}', 'wb').write(data); return f'local/{name}/{f}'
    size = maps['albedo'].shape[0]; tex = {}; tb = 0
    if env: maps = dict(maps, env=cv2.imread(env)[..., ::-1])
    def enc(key):
        png = f'{work}/{key}.png'; write_png(png, maps[key])
        return ktx(png, f'{work}/{key}.ktx2', {'albedo': 'color', 'surface': 'linear', 'env': 'env'}.get(key, 'light'), fast)
    with ThreadPoolExecutor(3) as ex: done = list(ex.map(enc, maps))
    for key, f in zip(maps, done):
        data = open(f, 'rb').read(); tb += len(data); tex[key] = put(key, f.rsplit('.', 1)[1], data)
    allp = to_game(np.concatenate([p[1] for c in k.charts for p in c.parts]), site); mn, mx = allp.min(0), allp.max(0)
    origin = np.array([round((mn[0] + mx[0]) / 2), 0, round((mn[2] + mx[2]) / 2)], float)
    lods = []; shadow = None
    if k.shadow:
        off = np.cumsum([0] + [len(p) for p, _ in k.shadow])
        shadow = (to_game(np.concatenate([p for p, _ in k.shadow]), site), np.concatenate([t + o for (_, t), o in zip(k.shadow, off)]))
    for i, mask in enumerate((1, 2, 4)):
        if not k.tris(mask): continue
        arr = lod_arrays(k, size, mask, site, origin); data = pack_lod(*arr, shadow if i == 0 else None)
        lods.append(dict(file=put(f'lod{i}', 'bin', data), tris=int(sum(len(x) for x in arr[4]) // 3), bytes=len(data)))
    lights = []
    for L in k.lights:
        if L['spill']:
            q = dict(pos=to_game(np.array([L['p']]), site)[0].round(2).tolist(), color=L['hex'], intensity=L['spill'][0], range=L['spill'][1])
            if len(L['spill']) > 2: q['live'] = True
            lights.append(q)
    e = dict(id=name, site=name, replaces=site['replaces'], min=mn.round(2).tolist(), max=mx.round(2).tolist(), ground=site['ground'], lods=lods, lights=lights[:24],
             baked=dict(maps=tex, origin=origin.tolist(), lightMax=LIGHT_MAX, bytes=tb, **(tune or {})))
    if 'range' in site: e['range'] = site['range']
    if 'collision' in site:
        e['collision'] = dict(replace=True, solids=[dict(ring=to_game(np.array([(x, y, 0) for x, y in r]), site)[:, [0, 2]].round(2).tolist(), minY=site['ground'] + a, maxY=site['ground'] + b) for r, a, b in site['collision']])
    json.dump(dict(version=1, site=name, buildings=[e]), open(f'{d}/site.json', 'w'))
    print(f'[baked] wrote {d}: tris {[l["tris"] for l in lods]}, textures {tb / 1e6:.1f} MB, meshes {sum(l["bytes"] for l in lods) / 1e6:.1f} MB')
    return e
