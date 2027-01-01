"""Mirror of src/vehicles/core/fit.ts plus automatic skin weights."""
import re
import numpy as np
from .mesh import adjacency, smooth_field

SEAT = (0, 0.3, 0.15)
WHEEL_CENTER = (0, 0.62, -0.25)
WHEEL_GRIP_RADIUS = 0.17
WHEEL_AXIS = (0, 0.5, 0.8660254)
GRIP_R = (0.17, 0.62, -0.25)
MAX_Y = 1.4
TAIL_PATH = [(0, 0.39, 0.28), (0, 0.45, 0.44), (0, 0.58, 0.64), (0, 0.58, 0.8), (0, 0.56, 1.0), (0, 0.56, 1.18)]
# FIT.tailPort: half width, low, high; tails crossing z in TAIL_PORT_Z must fit inside.
TAIL_PORT = (0.12, 0.32, 0.56)
TAIL_PORT_Z = (0.3, 0.46)
SEAT_BACK = ((0, 0.34, 0.33), (0, 0.8, 0.42))


def _side(s, k):
    f = lambda x, y, z: (x * k, y, z)
    return [('clavicle' + s, 'chest', f(0.05, 0.78, 0.18)), ('upperArm' + s, 'clavicle' + s, f(0.185, 0.77, 0.18)),
            ('foreArm' + s, 'upperArm' + s, f(0.263, 0.5567, 0.0534)), ('hand' + s, 'foreArm' + s, f(0.192, 0.582, -0.19)),
            ('thigh' + s, 'hips', f(0.1, 0.39, 0.14)), ('shin' + s, 'thigh' + s, f(0.1468, 0.4482, -0.253)),
            ('foot' + s, 'shin' + s, f(0.13, 0.25, -0.6))]


SKELETON = [('root', None, SEAT), ('hips', 'root', (0, 0.4, 0.16)), ('spine', 'hips', (0, 0.53, 0.2)),
            ('chest', 'spine', (0, 0.67, 0.21)), ('neck', 'chest', (0, 0.82, 0.19)), ('head', 'neck', (0, 0.91, 0.17)),
            *_side('L', -1), *_side('R', 1)]
B = {n: np.array(p, float) for n, _, p in SKELETON}


def mirror_name(n):
    m = re.fullmatch(r'(.*?)R(\d*)', n)
    return m.group(1) + 'L' + m.group(2) if m else n


class Skeleton:
    def __init__(self, keep_joints=False):
        self.bones = list(SKELETON)
        self.moved = {}
        if not keep_joints:
            for n, _, p in SKELETON:     # B always describes the skeleton being built
                B[n][:] = p
        self.tips = {'head': np.array([0, 1.06, 0.12]), 'handR': np.array(GRIP_R), 'handL': np.array(GRIP_R) * [-1, 1, 1],
                     'footR': np.array([0.13, 0.32, -0.74]), 'footL': np.array([-0.13, 0.32, -0.74])}

    @property
    def names(self):
        return [b[0] for b in self.bones]

    def index(self, n):
        try:
            return self.names.index(n)
        except ValueError:
            raise KeyError(f'unknown bone {n!r}; add it with creature.bone() or creature.chain()')

    def pos(self, n):
        return np.array(self.bones[self.index(n)][2], float)

    def move(self, name, pos, mirror=True):
        """Override one standard joint (and its left twin)."""
        i = self.index(name)
        if i >= len(SKELETON) or name == 'root' or name.startswith('hand'):
            raise ValueError(f'cannot move {name!r}: only standard joints off the wheel can move')
        pos = np.array(pos, float)
        old = B[name].copy()
        self.bones[i] = (name, self.bones[i][1], tuple(float(c) for c in pos))
        self.moved[name] = [round(float(c), 5) for c in pos]
        B[name][:] = pos
        if name in self.tips:
            self.tips[name] = self.tips[name] + pos - old
        if mirror and mirror_name(name) != name:
            self.move(mirror_name(name), pos * [-1, 1, 1], False)

    def add(self, name, parent, pos, tip=None, mirror=False):
        self.index(parent)
        self.bones.append((name, parent, tuple(float(c) for c in pos)))
        if tip is not None:
            self.tips[name] = np.array(tip, float)
        if mirror:
            self.add(mirror_name(name), mirror_name(parent), np.asarray(pos) * [-1, 1, 1],
                     None if tip is None else np.asarray(tip) * [-1, 1, 1])
        return name

    def chain(self, prefix, parent, points, tip=None, mirror=False):
        out = []
        for i, p in enumerate(points):
            out.append(self.add(f'{prefix}{i}', prefix_parent(out, parent), p, tip if i == len(points) - 1 else None, mirror))
        return out

    def tail(self, name):
        """End point of a bone for weighting."""
        if name in self.tips:
            return self.tips[name]
        p = self.pos(name)
        if name == 'hips':
            return self.pos('spine')
        for n, par, q in self.bones:
            if par == name and (n != 'clavicleL'):
                return np.array(q)
        par = self.bones[self.index(name)][1]
        return p + (p - self.pos(par)) * 0.6

    def extras(self):
        return [dict(name=n, parent=p, pos=[round(c, 5) for c in q]) for n, p, q in self.bones[len(SKELETON):]]


def prefix_parent(out, parent):
    return out[-1] if out else parent


def seg_param(P, a, b):
    ab = b - a
    t = ((P - a) @ ab) / max(ab @ ab, 1e-12)
    tc = np.clip(t, 0, 1)
    return t, np.linalg.norm(P - (a + tc[:, None] * ab), axis=1)


def chain_weights(skel, P, bones, blend=0.35):
    """Split points between bones of a chain by smoothed segment distance."""
    D = []
    for bn in bones:
        a, b = skel.pos(bn), skel.tail(bn)
        _, d = seg_param(P, a, b)
        L = np.linalg.norm(b - a)
        D.append(d ** 2 / max(L, 0.03))
    D = np.stack(D, 1)
    D -= D.min(1, keepdims=True)
    W = np.exp(-D / (blend * 0.05))
    return W / W.sum(1, keepdims=True)


def auto_weights(skel, sc, mesh, soft=0.012, iters=12, fallback='hips'):
    """Dense (n, nbones) weights from the bone bindings of the sculpt's shapes."""
    shapes = [s for s in sc.shapes if s.additive and s.bone is not None]
    nb = len(skel.bones)
    W = np.zeros((len(mesh.v), nb))
    if not shapes:
        names = [n for n in skel.names if n != 'root']
        cw = chain_weights(skel, mesh.v, names, 0.3)
        for j, n in enumerate(names):
            W[:, skel.index(n)] = cw[:, j]
    else:
        _, D, _ = sc.owner_fields(mesh.v, shapes, margin=0.08)
        D = D - D.min(1, keepdims=True)
        A = np.exp(-D / soft)
        left = mesh.v[:, 0] < 0
        for j, s in enumerate(shapes):
            bones = [s.bone] if isinstance(s.bone, str) else list(s.bone)
            for sel, names in (((~left) if s.mirror else np.ones(len(left), bool), bones),
                               ((left & s.mirror), [mirror_name(b) for b in bones])):
                sel = sel & (A[:, j] > 1e-3)
                if not sel.any():
                    continue
                idx = np.nonzero(sel)[0]
                if len(names) == 1:
                    W[idx, skel.index(names[0])] += A[idx, j]
                else:
                    cw = chain_weights(skel, mesh.v[idx], names)
                    for c, n in enumerate(names):
                        W[idx, skel.index(n)] += A[idx, j] * cw[:, c]
    W[W.sum(1) == 0, skel.index(fallback)] = 1
    W /= W.sum(1, keepdims=True)
    used = np.nonzero(W.max(0) > 0)[0]
    if iters and len(used) > 1:
        W[:, used] = smooth_field(W[:, used], adjacency(len(mesh.v), mesh.f), iters, 0.6)
    return W


def top4(W):
    """Dense weights -> (joint u8 [n,4], weight f32 [n,4])."""
    k = min(4, W.shape[1])
    j = np.argsort(-W, 1)[:, :k]
    w = np.take_along_axis(W, j, 1)
    w[w < 0.02] = 0
    w /= w.sum(1, keepdims=True)
    j[w == 0] = 0
    if k < 4:
        j = np.pad(j, ((0, 0), (0, 4 - k))); w = np.pad(w, ((0, 0), (0, 4 - k)))
    return j.astype(np.uint8), w
