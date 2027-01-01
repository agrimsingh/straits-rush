"""Write the single-file creature asset read by src/vehicles/racers/_creature/format.ts."""
import io, json, os, struct
import numpy as np
from PIL import Image
from .mesh import node_call


def webp(a, q, alpha_q=60):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    b = io.BytesIO()
    im.save(b, 'WEBP', quality=q, alpha_quality=alpha_q, method=6, exact=True)
    return b.getvalue()


def write(cr, lods, path, debug_dir=None):
    blob = bytearray()

    def add(b):
        while len(blob) % 4:
            blob.append(0)
        o = len(blob)
        blob.extend(bytes(b))
        return [o, len(b)]

    allv = np.concatenate([m.v for m in lods])
    lo, hi = allv.min(0) - 1e-3, allv.max(0) + 1e-3
    ext = float((hi - lo).max())
    L = []
    for i, m in enumerate(lods):
        n = len(m.v)
        pos = np.zeros((n, 4), np.uint16)
        pos[:, :3] = np.round((m.v - lo) / ext * 32767)
        nrm = np.zeros((n, 4), np.int8)
        nrm[:, :3] = np.round(m.n * 127)
        uv = np.round(np.clip(m.uv, 0, 1) * 65535).astype(np.uint16)
        w = np.round(m.attrs['w'] * 255).astype(np.int32)
        w[:, 0] += 255 - w.sum(1)
        surf = np.round(m.attrs['surf'] * 255).astype(np.uint8)
        streams = dict(pos=pos, nrm=nrm, uv=uv, jnt=m.attrs['j'].astype(np.uint8), wgt=w.astype(np.uint8), surf=surf)
        arrs = {k: np.ascontiguousarray(v) for k, v in streams.items()}
        arrs['idx'] = m.f.astype(np.uint32).ravel()
        o = node_call('encode', arrs, streams={k: v.shape[1] * v.itemsize for k, v in streams.items()})
        L.append(dict(count=int(o['count'][0]), indices=int(m.f.size), idx=add(o['idx'].tobytes()),
                      **{k: add(o[k].tobytes()) for k in streams}))
    geo_bytes = len(blob)
    ta = add(webp(cr.texA, cr.meta.get('q0', 86), 50))
    tb = add(webp(cr.texB, cr.meta.get('q1', 80), 50))
    head = dict(version=1, id=cr.id, origin=lo.tolist(), scale=ext / 32767, bones=cr.skel.extras(),
                boneCount=len(cr.skel.bones), lods=L, tex=[ta, tb], res=cr.res, rig=cr.rigopts,
                material=cr.material)
    if cr.skel.moved:
        head['overrides'] = cr.skel.moved
    js = json.dumps(head, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(b'CRT1' + struct.pack('<I', len(js)) + js + bytes(blob))
    if debug_dir:
        os.makedirs(debug_dir, exist_ok=True)
        for nm, a in (('a', cr.texA), ('b', cr.texB)):
            Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(debug_dir, nm + '.png'))
    stats = dict(triangles=[len(m.f) for m in lods], vertices=[l['count'] for l in L], geoKB=geo_bytes // 1024,
                 colorKB=ta[1] // 1024, dataKB=tb[1] // 1024, totalKB=os.path.getsize(path) // 1024, texture=cr.res)
    stats['boundsMin'] = allv.min(0).round(3).tolist(); stats['boundsMax'] = allv.max(0).round(3).tolist()
    return stats
