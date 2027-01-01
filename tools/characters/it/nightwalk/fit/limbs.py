"""Arms as closed shells of their own, so they can swing clear of the trunk and of each other."""
import numpy as np
from body3d import SIDES, SG, row, PPM, FOOT

unit = lambda v: v / max(np.linalg.norm(v), 1e-9)


def tube(C, A, W, across, seg):
    """Closed tube through centres C with half sizes A (along `across`) and W (perpendicular)."""
    C = np.asarray(C, float)
    ang = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    V = [C[0] - unit(C[1] - C[0]) * 0.004]
    for i, c in enumerate(C):
        d = unit(C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)])
        u = across - d * (across @ d)
        if np.linalg.norm(u) < 0.2: u = np.cross(d, [0, 0, 1.0])
        u = unit(u); v = np.cross(d, u)
        V += list(c + np.cos(ang)[:, None] * A[i] * u + np.sin(ang)[:, None] * W[i] * v)
    V.append(C[-1] + unit(C[-1] - C[-2]) * 0.004)
    V = np.array(V); T = []
    at = lambda i, j: 1 + i * seg + j % seg
    for j in range(seg):
        T += [[0, at(0, j + 1), at(0, j)], [len(V) - 1, at(len(C) - 1, j), at(len(C) - 1, j + 1)]]
        for i in range(len(C) - 1): T += [[at(i, j), at(i, j + 1), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i + 1, j)]]
    T = np.array(T); o = C.mean(0)
    vol = np.einsum('ij,ij->i', V[T[:, 0]] - o, np.cross(V[T[:, 1]] - o, V[T[:, 2]] - o)).sum()
    return V, T if vol > 0 else T[:, ::-1]


def arrange(b):
    """Nudge the fitted joints so forearms and hands clear the trunk and each other. Keeps the observed chains."""
    b.seen = {k: b.chain(k).copy() for k in SIDES}
    J = b.J
    for k in SIDES:
        sh, el, wr = J['sh' + k], J['el' + k], J['wr' + k]
        rad, K, sg = min(b.rad[k], 0.045), b.k, SG[k]
        if wr[1] > sh[1] + 0.05 and b.act != 'film':
            # Raised arms go up, with the elbow under the hand.
            el[0] = sh[0] + sg * np.clip((el[0] - sh[0]) * sg, 0.05 * K, 0.13 * K)
            el[1] = max(el[1], sh[1] + 0.06 * K)
            wr[0] = sh[0] + sg * np.clip((wr[0] - sh[0]) * sg, 0.06 * K, 0.15 * K)
            wr[1] = max(wr[1], el[1] + 0.2 * K)
        for p, gap in ((el, 0.0), (wr, 0.004)):
            r = row(p[1])
            if p[1] > b.shy - 0.05: continue
            xs = np.nonzero(b.core[r])[0]
            if not len(xs): continue
            edge = ((xs.min() if SG[k] < 0 else xs.max()) - b.core.shape[1] / 2) / PPM
            out = (p[0] - edge) * SG[k]
            if out > -0.06 and p[2] < b.zf[r] and wr[1] < el[1]:
                # A hanging arm stays close beside the trunk.
                p[0] = edge + SG[k] * np.clip(out, rad * 0.8 + gap, rad * 0.8 + gap + 0.02)
            elif out <= -0.06:
                p[2] = max(p[2], b.zf[r] + (rad + 0.03 if p is wr else -0.02))
    b.phone = None
    if b.act == 'film':
        # Find the photographed phone, the darkest patch between the hands.
        c = (b.seen['R'][2] + b.seen['L'][2]) / 2
        lum = b.F.C[..., :3].mean(2)
        yy, xx = np.mgrid[0:lum.shape[0], 0:lum.shape[1]]
        X, Y = (xx - lum.shape[1] / 2) / PPM, (lum.shape[0] - FOOT - yy) / PPM
        near = (np.abs(X - c[0]) < 0.1) & (Y > c[1] - 0.05) & (Y < c[1] + 0.2)
        dark = near & (lum < min(0.16, np.percentile(lum[near], 25) + 0.03))
        b.phone = np.array([X[dark].mean(), Y[dark].mean()]) if dark.sum() > 60 else c[:2] + [0, 0.07]
        b.phone[1] = np.clip(b.phone[1], c[1], c[1] + 0.12)
    if b.act in ('clap', 'film'):
        R_, L_ = J['wrR'], J['wrL']
        mid = (R_ + L_) / 2
        if b.phone is not None: mid[:2] = b.phone - [0, 0.07]
        half = 0.055 if b.act == 'clap' else 0.055
        mid[0] = b.cx_sh + np.clip(mid[0] - b.cx_sh, -0.04, 0.04)
        chest = b.zf[row(min(mid[1], b.shy - 0.05))]
        if b.act == 'film': mid[1] = np.clip(mid[1], b.shy - 0.06 * b.k, b.nose[1] - 0.1 * b.k)
        mid[2] = np.clip(mid[2], chest + 0.1, chest + (0.16 if b.act == 'clap' else 0.2))
        for k in SIDES:
            J['wr' + k][:] = [mid[0] + SG[k] * half, mid[1], mid[2]]
            # Elbows hang below the shoulders, tucked in toward the ribs.
            el, sh = J['el' + k], J['sh' + k]
            el[0] = b.cx_sh + SG[k] * np.clip((el[0] - b.cx_sh) * SG[k], half + 0.06, max(b.half_sh + 0.02, half + 0.07))
            el[1] = min(el[1], mid[1] - 0.08, sh[1] - 0.18 * b.k)
            el[2] = np.clip(el[2], sh[2] + 0.08, mid[2] - 0.1)
            w_ = J['wr' + k]; d = w_ - el; n_ = np.linalg.norm(d)
            if n_ > 0.27 * b.k: el[:] = w_ - d / n_ * 0.27 * b.k


def arm(b, k, seg=10, fine=True):
    K, sg = b.k, SG[k]
    sh, el, wr = b.J['sh' + k], b.J['el' + k], b.J['wr' + k]
    rad = float(np.clip(b.rad[k] * 1.05, (0.038 if b.sex == 'f' else 0.042) * K, 0.05 * K))
    up, fo = unit(el - sh), unit(wr - el)
    root = sh + [-sg * 0.035, -0.02, 0]
    C, A, W = [], [], []
    def ring(c, a, w=None): C.append(np.asarray(c)); A.append(a); W.append(a if w is None else w)
    ring(root - up * rad * 0.6, rad * 0.45)
    for t, r in (((0, 0.95), (0.15, 1.08), (0.4, 1.02), (0.7, 0.92)) if fine else ((0.05, 1.05), (0.5, 1.05))):
        ring(root + (el - root) * t, rad * r)
    ring(el, rad * 0.84)
    for t, r in (((0.25, 0.86), (0.6, 0.72), (1.0, 0.58)) if fine else ((1.0, 0.62),)):
        ring(el + (wr - el) * t, rad * r)
    raised = wr[1] > sh[1]
    if b.act == 'clap':
        g = (b.J['wrR'] + b.J['wrL']) / 2 - (b.J['elR'] + b.J['elL']) / 2
        y = np.clip(g[1] / max(np.hypot(g[1], g[2]), 1e-3), 0.5, 0.85); hd = np.array([0, y, np.sqrt(1 - y * y)])
    else: hd = fo
    # Palms face sideways when hanging or clapping, forward when raised.
    across = np.array([0, 0, 1.0]) if raised or b.act == 'film' else np.array([1.0, 0, 0])
    fist = b.act == 'cheer' or (b.act == 'fist' and raised)
    H = (0.09 if fist else 0.13 if b.act == 'clap' else 0.15) * K
    prof = ((0.3, 0.03, 0.04), (0.75, 0.03, 0.038), (1.0, 0.018, 0.025)) if fist else ((0.2, 0.018, 0.036), (0.5, 0.016, 0.041), (0.8, 0.013, 0.035), (1.0, 0.008, 0.02))
    if not fine: prof = prof[1::2] if len(prof) == 4 else prof[1:]
    for t, a, w in prof: ring(wr + hd * H * t, a * K, w * K)
    return tube(C, A, W, across, seg)


def phone(b):
    mid = (b.J['wrR'] + b.J['wrL']) / 2 + [0, 0.07, 0.05]
    x, y, z = 0.037, 0.072, 0.008
    V = np.array([[i * x, j * y, k * z] for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]) + mid
    T = np.array([[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]])
    return V, T


def build(b, seg=10, fine=True):
    """Both arms (and a phone) as one mesh, with the part of each vertex: 1 right, 2 left, 3 phone."""
    V, T, P, o = [], [], [], 0
    shells = [(arm(b, k, seg, fine), i + 1) for i, k in enumerate(SIDES)]
    if b.act == 'film': shells.append((phone(b), 3))
    for (v, t), p in shells:
        V.append(v); T.append(t + o); P.append(np.full(len(v), p)); o += len(v)
    return np.concatenate(V), np.concatenate(T), np.concatenate(P)


def weights(b, V, part):
    """Signed arm weight in the cast-volume convention."""
    w = np.zeros(len(V))
    for i, k in enumerate(SIDES):
        m = part == i + 1
        d = np.linalg.norm(V[m] - b.J['sh' + k], axis=1)
        w[m] = SG[k] * np.clip((d - 0.02) / 0.16, 0.05, 1)
    w[part == 3] = -1
    return w
