"""Lightmap atlas packing and flattening of modules into vertex arrays."""
import math
import numpy as np
from materials import NAMES

PAD = 3


def pack(charts, size):
    """Skyline-free shelf packing at the highest density that fits. Returns texels per metre."""
    charts = list(charts)
    area = sum(c.w * c.h * c.density ** 2 for c in charts)
    longest = max(max(c.w, c.h) * c.density for c in charts)
    dens = min(math.sqrt(size * size * 0.9 / area), (size - 2 * PAD) / longest)

    def attempt(d):
        rects = []
        for c in charts:
            w, h = max(4, math.ceil(c.w * c.density * d)), max(4, math.ceil(c.h * c.density * d))
            rot = h > w
            if rot: w, h = h, w
            rects.append((h, w, rot, c))
        rects.sort(key=lambda r: (-r[0], -r[1]))
        shelves, top, out = [], 0, []
        for h, w, rot, c in rects:
            W, H = w + 2 * PAD, h + 2 * PAD
            for s in shelves:
                if s[1] + W <= size and H <= s[2] and H > s[2] * 0.5:
                    break
            else:
                if top + H > size or W > size: return None
                s = [top, 0, H]; shelves.append(s); top += H
            out.append((c, (s[1] + PAD, s[0] + PAD, w, h, rot)))
            s[1] += W
        return out

    while True:
        res = attempt(dens)
        if res: break
        dens *= 0.97
    for c, at in res: c.at = at
    return dens


def chart_uv(c, lm, size):
    x, y, w, h, rot = c.at
    f = np.clip((lm - c.lo) / (c.w, c.h), 0, 1)
    if rot: f = f[:, ::-1]
    # inset half a texel so filtering stays inside the chart
    px = np.stack([x + 0.5 + f[:, 0] * (w - 1), y + 0.5 + f[:, 1] * (h - 1)], 1)
    return px / size


def flatten(patches, size):
    """Concatenate patches. Returns arrays and the vertex range of each patch."""
    pos, nrm, uv, lm, info, tri, spans = [], [], [], [], [], [], []
    n = 0
    for p in patches:
        k = len(p.pos)
        pos.append(p.pos); nrm.append(p.nrm); uv.append(p.uv)
        mapped = p.mode == 'map'
        lm.append(chart_uv(p.chart, p.lm, size) if mapped else np.zeros((k, 2)))
        info.append(np.tile([NAMES.index(p.mat), int(p.var * 255), p.slot, 0 if mapped else 255], (k, 1)))
        tri.append(p.tri + n); spans.append((n, n + k)); n += k
    cat = np.concatenate
    return dict(pos=cat(pos), nrm=cat(nrm), uv=cat(uv), lm=cat(lm), info=cat(info).astype(np.uint8), tri=cat(tri), spans=spans)


def _keep(lines, tol, most):
    """Indices along one grid axis that hold the shape within `tol`. lines[k] is the k-th cross-section."""
    n = len(lines)
    if n <= 2: return list(range(n))
    keep, todo = {0, n - 1}, [(0, n - 1)]
    while todo and len(keep) < most:
        best = None
        for a, b in todo:
            if b - a < 2: continue
            t = (np.arange(a + 1, b) - a) / (b - a)
            d = np.linalg.norm(lines[a + 1:b] - (lines[a] + (lines[b] - lines[a]) * t[:, None, None]), axis=2).max(1)
            i = int(d.argmax())
            if d[i] > tol and (best is None or d[i] > best[0]): best = (d[i], a, b, a + 1 + i)
        if best is None: break
        _, a, b, k = best
        todo.remove((a, b)); todo += [(a, k), (k, b)]; keep.add(k)
    return sorted(keep)


def reduce(patches, spans, tol=0.012, small=0.09):
    """Triangles of a coarser mesh over the same vertices, so it shares the baked light."""
    out = []
    for p, (a, _) in zip(patches, spans):
        if p.far is False: continue
        if p.far is None:
            ext = np.sort(np.ptp(p.pos, axis=0))
            if p.mode != 'map' and ext[2] < small: continue
            if p.tag == 'decal' and not p.slot and ext[2] < 0.2: continue
            if p.shape is not None and len(p.tri) > 2:
                ni, nj = p.shape
                G = p.pos.reshape(ni, nj, 3)
                ring = np.linalg.norm(G[0, 0] - G[0, -1]) < 1e-6 and nj > 4
                if ring:
                    # tubes keep a four-sided section
                    cols = sorted({int(round(k * (nj - 1) / 4)) for k in range(5)}) if np.ptp(G[0], axis=0).max() < 0.15 else _keep(G.transpose(1, 0, 2), tol, 12)
                    rows = _keep(G, tol * 1.5, 8)
                else:
                    rows, cols = _keep(G, tol, 10), _keep(G.transpose(1, 0, 2), tol, 10)
                I = np.array(rows)[:, None] * nj + np.array(cols)[None]
                q0, q1, q2, q3 = I[:-1, :-1].ravel(), I[1:, :-1].ravel(), I[1:, 1:].ravel(), I[:-1, 1:].ravel()
                t = np.concatenate([np.stack([q0, q1, q2], 1), np.stack([q0, q2, q3], 1)])
                fn = np.cross(p.pos[t[:, 1]] - p.pos[t[:, 0]], p.pos[t[:, 2]] - p.pos[t[:, 0]])
                t = t[np.linalg.norm(fn, axis=1) > 1e-10]
                fn = fn[np.linalg.norm(fn, axis=1) > 1e-10]
                flip = (fn * p.nrm[t].sum(1)).sum(1) < 0
                t[flip] = t[flip][:, [0, 2, 1]]
                out.append(t + a); continue
        out.append(p.tri + a)
    return np.concatenate(out)
