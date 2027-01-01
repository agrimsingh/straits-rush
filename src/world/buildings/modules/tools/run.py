"""Bakes the shared module library.
  modules.sh count
  modules.sh preview <out.jpg> [--only=a,b] [--night]
  modules.sh bake <workdir> [--size=2048] [--lsize=1024] [--q=1] [--fast]
  modules.sh export <workdir> [same sizes] [--fast]
Writes the assets to public/__cursor/assets/buildings/modules/ and the catalogue to ../catalog.json."""
import sys, os, json, math, argparse, struct, zlib, subprocess, hashlib, time
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import numpy as np
import cv2
import scene as S, bake, library
from kit import Kit, atlas_uv
from library import MODULES, NEUTRAL

ap = argparse.ArgumentParser(); ap.add_argument('cmd'); ap.add_argument('args', nargs='*')
ap.add_argument('--only', default=''); ap.add_argument('--night', action='store_true'); ap.add_argument('--samples', type=int, default=24)
ap.add_argument('--size', type=int, default=2048); ap.add_argument('--lsize', type=int, default=1024); ap.add_argument('--q', type=float, default=1)
ap.add_argument('--fast', action='store_true')
ap.add_argument('--out', default=os.path.join(HERE, '../../../../../public/__cursor/assets/buildings/modules'))
A = ap.parse_args()
LIGHT_MAX = 6.


def build():
    k = Kit(7); library.materials(k)
    only = A.only.split(',') if A.only else None
    mods = [m for m in MODULES.values() if not only or m.id in only]
    x = 0.
    for m in mods:
        gap = 4 if A.cmd == 'preview' else 40
        m.x0 = x; x += m.w + gap
        with k.wall((m.x0, 0), (m.x0 + 1, 0)), k._set(mod=m.id), k.density(m.dens):
            m.k = k; m.panes = []; m.signs = []
            m.fn(m)
            with k.context():
                m.surround()
                # neighbours give edges the occlusion and light they have in a run
                for dx, dy in m.around:
                    with k.at(dx * m.w, dy * m.h): m.fn(m)
    return k, mods


def preview(k, mods):
    S.reset(); lib = S.Lib(k.mats)
    for g in k.groups: S.hi_object(k, lib, g)
    L = S.add_lights(k); bake.show(L, A.night); lib.lights(1 if A.night else 0)
    if A.night: S.sky((.25, .3, .45), .1)
    else: S.sky((.75, .85, 1.), 1.); S.sun((.5, -.6, .6), 3.)
    x1 = mods[-1].x0 + mods[-1].w; W = x1 + 4
    S.camera((x1 / 2 - 12, -60, 2.5), (12, 60, 1), math.degrees(2 * math.atan(W / 2 / 61)), 2400, max(400, int(2400 * 12 / W)))
    S.render(os.path.abspath(A.args[0]), A.samples, 1. if A.night else 0)


def compose(k, R, size, lsize):
    cov = R['col'][..., 3] > .5
    alb = bake.fill(R['col'][..., :3], cov); rough = bake.fill(R['rough'][..., :3], cov); nrm = bake.fill(R['nrm'][..., :3], cov)
    lc = R['ao'][..., 3] > .5
    ao = bake.denoise(R['ao'][..., :3], lc, 1)[..., 0]
    sky = bake.denoise(R['sky'][..., :3], lc, 2)[..., 0]
    night = bake.denoise(R['night'][..., :3], lc, 2)
    emit = bake.fill(R['emit'][..., :3], R['emit'][..., 3] > .5)
    down = lambda a: cv2.resize(a.astype(np.float32), (lsize, lsize), interpolation=cv2.INTER_AREA)
    slot = bake.chart_map(k, size, lambda c: [c.mat.kw.get('slot', 0)], 1)[..., 0]
    mask = down(np.where((slot > 0) & (np.abs(rough[..., 2] * 2 - slot) < .5), 1., 0.))
    light = down(alb) * night * library.NIGHT + emit
    h = LIGHT_MAX / 2
    light = np.where(light > h, h + h * (1 - np.exp(-(light - h) / h)), light)
    enc = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    return {'albedo': enc(S.to_srgb(alb)), 'surface': enc(np.dstack([nrm[..., 0], nrm[..., 1], rough[..., 0]])),
            'ambient': enc(np.dstack([ao, np.clip(sky / .5, 0, 1), mask])), 'light': enc(np.sqrt(light / LIGHT_MAX))}


def ktx(work, key, a):
    png = f'{work}/{key}.png'; cv2.imwrite(png, a[..., ::-1])
    if A.fast: return png
    args = {'albedo': ['-srgb', '-mip_srgb', '-q', '220'], 'surface': ['-linear', '-mip_linear', '-uastc', '-uastc_level', '1', '-uastc_rdo_l', '3']}.get(key, ['-linear', '-mip_linear', '-q', '220'])
    out = f'{work}/{key}.ktx2'
    subprocess.run(['basisu', '-ktx2', '-mipmap', '-no_alpha', '-mip_clamp', *args, '-file', png, '-output_file', out], check=True, capture_output=True)
    return out


def meshes(k, mods, size):
    """All modules in one buffer, in frame coordinates (s, h, d)."""
    P, N, U, X, I = [], [], [], [], []; nv = ni = 0; table = {}
    frame = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    for m in mods:
        rec = dict(lo=[1e9] * 3, hi=[-1e9] * 3, lods=[])
        for mask in (1, 2):
            i0 = ni
            for c in k.charts:
                if c.mod != m.id: continue
                for lm, p, n, uv, t, _ in c.parts:
                    if not lm & mask: continue
                    q = frame(p - (m.x0, 0, 0)); u = atlas_uv(c, uv, size); u[:, 1] = 1 - u[:, 1]
                    P.append(q); N.append(frame(n)); U.append(u)
                    X.append(np.tile((c.mat.metal, c.mat.kw.get('slot', 0) / 2, c.mat.day, c.mat.kw.get('fill', 0)), (len(p), 1)))
                    I.append(np.asarray(t).ravel() + nv); nv += len(p); ni += t.size
                    rec['lo'] = np.minimum(rec['lo'], q.min(0)).round(3).tolist(); rec['hi'] = np.maximum(rec['hi'], q.max(0)).round(3).tolist()
            rec['lods'].append([i0, ni - i0])
        i0 = ni
        for lm, p, n, t, _, mod in k.clear:
            if mod != m.id: continue
            q = frame(p - (m.x0, 0, 0)); P.append(q); N.append(frame(n)); U.append(np.zeros((len(p), 2))); X.append(np.zeros((len(p), 4)))
            I.append(np.asarray(t).ravel() + nv); nv += len(p); ni += t.size
        if ni > i0: rec['clear'] = [i0, ni - i0]
        table[m.id] = rec
    P, N, U, X, I = map(np.concatenate, (P, N, U, X, I))
    v = np.zeros(nv, [('p', '<f4', 3), ('n', 'i1', 4), ('uv', '<u2', 2), ('a', 'u1', 4)])
    v['p'] = P; v['n'][:, :3] = np.round(N * 127); v['uv'] = np.round(np.clip(U, 0, 1) * 65535); v['a'] = np.round(np.clip(X, 0, 1) * 255)
    h = json.dumps(dict(nv=nv, ni=ni, modules=table)).encode(); h += b' ' * (-len(h) % 4)
    return zlib.compress(b'MODS' + struct.pack('<I', len(h)) + h + v.tobytes() + I.astype('<u4').tobytes(), 9), table


def export(k, mods, maps, work):
    out = os.path.abspath(A.out); os.makedirs(out, exist_ok=True)
    for f in os.listdir(out): os.remove(f'{out}/{f}')
    def put(stem, ext, data):
        f = f'{stem}-{hashlib.sha1(data).hexdigest()[:8]}.{ext}'; open(f'{out}/{f}', 'wb').write(data); return f
    with ThreadPoolExecutor(4) as ex: done = list(ex.map(lambda key: ktx(work, key, maps[key]), maps))
    tex, tb = {}, 0
    for key, f in zip(maps, done):
        data = open(f, 'rb').read(); tb += len(data); tex[key] = put(key, f.rsplit('.', 1)[1], data)
    data, table = meshes(k, mods, A.size)
    json.dump(dict(version=1, maps=tex, mesh=put('mesh', 'bin', data), lightMax=LIGHT_MAX, neutral=NEUTRAL, bytes=tb + len(data)), open(f'{out}/modules.json', 'w'))
    r = lambda a: [round(float(v), 3) for v in a]
    cat = {m.id: dict(kind=m.kind, w=m.w, h=m.h, back=round(-table[m.id]['lo'][2], 2), out=round(table[m.id]['hi'][2], 2),
                      tris=[l[1] // 3 for l in table[m.id]['lods']], panes=[r(p) for p in m.panes], signs=[r(p) for p in m.signs], about=m.about) for m in mods}
    json.dump(cat, open(os.path.join(HERE, '..', 'catalog.json'), 'w'), indent=1)
    print(f'[modules] wrote {len(mods)} modules to {out}: {(tb + len(data)) / 1e6:.1f} MB')


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k, mods = build()
    if A.cmd == 'preview': return preview(k, mods)
    area = 0
    for m in mods:
        cs = [c for c in k.charts if c.mod == m.id]; a = sum(c.w * c.h * c.dens ** 2 for c in cs); area += a
        t = [sum(len(p[4]) for c in cs for p in c.parts if p[0] & b) + sum(len(c[3]) for c in k.clear if c[5] == m.id) for b in (1, 2)]
        print(f'{m.id:18s} {m.w:5.1f} x {m.h:4.1f}  tris {t[0]:5d} {t[1]:4d}  charts {len(cs):4d}  area {a:6.1f}')
    print('area', round(area), 'lights', len(k.lights))
    if A.cmd == 'count': return
    work = A.args[0]
    if A.cmd == 'export': os.environ['BAKED_REUSE'] = '1'
    R = bake.Baker(k, A.size, A.lsize, work, A.q).all(ao_dist=1.0)
    export(k, mods, compose(k, R, A.size, A.lsize), work)
    json.dump([S.fetch.info(i) for i in sorted(S.USED)], open(f'{work}/sources.json', 'w'), indent=1)


main()
