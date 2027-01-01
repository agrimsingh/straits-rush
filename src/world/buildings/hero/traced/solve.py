"""Camera solving and measurement for the `traced` method.

All geometry lives in a right-handed site frame: x along the front (left to right seen from outside),
y up from the ground, z outward. `Frame` maps it to world metres.

Cameras are pinhole (`kind: pinhole`) or equirectangular (`kind: pano`). Observations are rays, so both
kinds share one least-squares solver that fits camera poses together with unknown 3D coordinates.
"""
import json, math
import numpy as np
import cv2
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation


class Frame:
    """Site frame on the world ground plane. `o` is (x, z); `t` is the unit direction of site x."""
    def __init__(self, o, t, ground=0.0):
        self.o = np.array(o, float); t = np.array(t, float); self.t = t / np.linalg.norm(t)
        self.n = np.array([-self.t[1], self.t[0]]); self.g = ground

    def world(self, p):
        p = np.asarray(p, float); x, y, z = p[..., 0], p[..., 1], p[..., 2]
        return np.stack([self.o[0] + self.t[0] * x + self.n[0] * z, y + self.g, self.o[1] + self.t[1] * x + self.n[1] * z], -1)

    def dir(self, v):
        v = np.asarray(v, float); x, y, z = v[..., 0], v[..., 1], v[..., 2]
        return np.stack([self.t[0] * x + self.n[0] * z, y, self.t[1] * x + self.n[1] * z], -1)

    def site(self, p):
        p = np.asarray(p, float); dx, dz = p[..., 0] - self.o[0], p[..., 2] - self.o[1]
        return np.stack([dx * self.t[0] + dz * self.t[1], p[..., 1] - self.g, dx * self.n[0] + dz * self.n[1]], -1)


def look(c, target, roll=0.0):
    """Rows right, down, forward of a camera at c looking at target."""
    f = np.asarray(target, float) - c; f /= np.linalg.norm(f)
    r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r); d = np.cross(f, r)
    a = math.radians(roll); ca, sa = math.cos(a), math.sin(a)
    return np.stack([r * ca + d * sa, d * ca - r * sa, f])


class Cam:
    def __init__(self, name, kind, w, h, c=(0, 1.6, 20), R=None, f=1000.0, **meta):
        self.name, self.kind, self.w, self.h = name, kind, w, h
        self.c = np.array(c, float); self.R = np.eye(3) if R is None else np.array(R, float); self.f = float(f); self.meta = meta

    @property
    def fov(self): return math.degrees(2 * math.atan(self.w / 2 / self.f))

    def ray(self, px):
        """Unit rays in camera space."""
        px = np.asarray(px, float)
        if self.kind == 'pano':
            lon = (px[..., 0] / self.w - .5) * 2 * np.pi; lat = (.5 - px[..., 1] / self.h) * np.pi
            return np.stack([np.sin(lon) * np.cos(lat), -np.sin(lat), np.cos(lon) * np.cos(lat)], -1)
        v = np.stack([(px[..., 0] - self.w / 2) / self.f, (px[..., 1] - self.h / 2) / self.f, np.ones(px.shape[:-1])], -1)
        return v / np.linalg.norm(v, axis=-1, keepdims=True)

    def world_ray(self, px): return self.ray(px) @ self.R

    def pix(self, v):
        """Camera-space directions to pixels."""
        if self.kind == 'pano':
            lon = np.arctan2(v[..., 0], v[..., 2]); lat = np.arctan2(-v[..., 1], np.hypot(v[..., 0], v[..., 2]))
            return np.stack([(lon / (2 * np.pi) + .5) * self.w, (.5 - lat / np.pi) * self.h], -1)
        z = np.maximum(v[..., 2], 1e-6)
        return np.stack([v[..., 0] / z * self.f + self.w / 2, v[..., 1] / z * self.f + self.h / 2], -1)

    def project(self, p): return self.pix((np.asarray(p, float) - self.c) @ self.R.T)

    def scale(self): return self.w / (2 * np.pi) if self.kind == 'pano' else self.f

    def hit(self, px, o, n):
        """Intersect pixel rays with the plane through o with normal n."""
        d = self.world_ray(px); o, n = np.asarray(o, float), np.asarray(n, float)
        t = ((o - self.c) @ n) / (d @ n); return self.c + d * t[..., None]

    def json(self): return dict(name=self.name, kind=self.kind, w=self.w, h=self.h, c=self.c.round(4).tolist(), R=self.R.round(7).tolist(), f=round(self.f, 3), **self.meta)

    @staticmethod
    def load(j): j = dict(j); return Cam(**j)

    def view(self, fr, name, target=None, w=1280, h=720, fov=None, time=12, **k):
        """Zero-roll game view (cap.mjs format) from this camera."""
        d = self.R[2] if target is None else np.asarray(target, float) - self.c
        p, v = fr.world(self.c), fr.dir(d)
        return dict(name=name, pos=[round(float(a), 2) for a in p], b=round(math.degrees(math.atan2(v[0], -v[2])) % 360, 2),
                    p=round(math.degrees(math.atan2(v[1], math.hypot(v[0], v[2]))), 2), fov=round(float(fov or self.fov), 2), w=w, h=h, time=time, **k)


def sub_view(cam, target, fov, w, h):
    """A zero-roll pinhole camera sharing `cam`'s centre."""
    return Cam(cam.name + ':view', 'pinhole', w, h, cam.c, look(cam.c, target), w / 2 / math.tan(math.radians(fov) / 2))


def grid_px(w, h):
    u, v = np.meshgrid(np.arange(w) + .5, np.arange(h) + .5); return np.stack([u, v], -1)


def sample(img, cam, pts):
    px = cam.project(pts).astype(np.float32)
    return cv2.remap(img, px[..., 0] - .5, px[..., 1] - .5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP if cam.kind == 'pano' else cv2.BORDER_CONSTANT)


def resample(img, cam, view):
    """Re-render a photo through another camera at the same centre."""
    return sample(img, cam, cam.c + view.world_ray(grid_px(view.w, view.h)) * 10)


def rectify(img, cam, o, u, v, size, ppm):
    """Orthographic image of a plane. o is the bottom-left corner, u right, v up; size in metres."""
    W, H = int(round(size[0] * ppm)), int(round(size[1] * ppm))
    a = (np.arange(W) + .5) / ppm; b = size[1] - (np.arange(H) + .5) / ppm
    A, B = np.meshgrid(a, b)
    return sample(img, cam, np.asarray(o, float) + A[..., None] * np.asarray(u, float) + B[..., None] * np.asarray(v, float))


def solve(cams, points, obs, free_f=(), priors=None, ties=(), loss=8.0, fixed=()):
    """Joint least squares over camera poses and unknown point coordinates.

    points: {id: [x|None, y|None, z|None]} with optional initial guesses in `points[id]` as (value, guess) via dict.
    obs: [(cam, id, (px, py))].
    priors: {cam: (centre, sigma)} soft position priors; ('h', cam): (height, sigma).
    ties: [(axis, [ids])] coordinates constrained equal.
    """
    C = {c.name: c for c in cams}; priors = priors or {}
    P, guess = {}, {}
    for k, v in points.items():
        g = v.get('g', [0, 5, 0]) if isinstance(v, dict) else [0, 5, 0]; v = v['p'] if isinstance(v, dict) else v
        P[k] = np.array([np.nan if a is None else a for a in v], float); guess[k] = np.array(g, float)
    # union of tied coordinates
    var = {}
    for k, v in P.items():
        for a in range(3):
            if np.isnan(v[a]): var[(k, a)] = (k, a)
    for a, ids in ties:
        known = [P[i][a] for i in ids if not np.isnan(P[i][a])]
        if known:
            for i in ids: P[i][a] = known[0]; var.pop((i, a), None)
        else:
            r = var[(ids[0], a)]; old = {var[(i, a)] for i in ids}
            for q in var:
                if var[q] in old: var[q] = r
    roots = sorted(set(var.values())); ri = {r: i for i, r in enumerate(roots)}
    x0, slots = [], {}
    for c in cams:
        if c.name in fixed: continue
        slots[c.name] = len(x0); x0 += list(c.c) + list(Rotation.from_matrix(c.R).as_rotvec()) + ([math.log(c.f)] if c.name in free_f else [])
    base = len(x0); x0 += [guess[k][a] for k, a in roots]
    O = {}
    for cn, k, px in obs: O.setdefault(cn, []).append((k, px))
    O = {cn: ([k for k, _ in l], np.array([p for _, p in l], float)) for cn, l in O.items()}
    rays0 = {cn: C[cn].ray(px) for cn, (_, px) in O.items()}

    def unpack(x):
        Q = {k: v.copy() for k, v in P.items()}
        for (k, a), r in var.items(): Q[k][a] = x[base + ri[r]]
        for cn, s in slots.items():
            c = C[cn]; c.c = x[s:s + 3].copy(); c.R = Rotation.from_rotvec(x[s + 3:s + 6]).as_matrix()
            if cn in free_f: c.f = math.exp(x[s + 6])
        return Q

    def res(x):
        Q = unpack(x); out = []
        for cn, (ks, px) in O.items():
            c = C[cn]; v = (np.array([Q[k] for k in ks]) - c.c) @ c.R.T
            if c.kind == 'pano':
                v /= np.linalg.norm(v, axis=1, keepdims=True); out.append(((v - rays0[cn]) * c.scale()).ravel())
            else: out.append((c.pix(v) - px).ravel())
        for key, (val, sig) in priors.items():
            if isinstance(key, tuple): out.append(np.array([(C[key[1]].c[1] - val) / sig]))
            else: out.append((C[key].c - np.asarray(val)) / sig)
        return np.concatenate(out)

    r = least_squares(res, np.array(x0, float), loss='soft_l1', f_scale=loss, x_scale='jac', max_nfev=3000)
    Q = unpack(r.x); err = {}
    for cn, (ks, px) in O.items():
        c = C[cn]; v = (np.array([Q[k] for k in ks]) - c.c) @ c.R.T; v /= np.linalg.norm(v, axis=1, keepdims=True)
        e = np.linalg.norm(v - c.ray(px), axis=1) * c.scale(); err[cn] = float(np.sqrt((e ** 2).mean())); c.meta['rms'] = round(err[cn], 2)
    return Q, err


def init_pose(cam, pts, px):
    """Rough pose from known correspondences."""
    pts, px = np.asarray(pts, float), np.asarray(px, float)
    if cam.kind == 'pinhole':
        K = np.array([[cam.f, 0, cam.w / 2], [0, cam.f, cam.h / 2], [0, 0, 1]])
        ok, rv, tv = cv2.solvePnP(pts, px, K, None, flags=cv2.SOLVEPNP_SQPNP)
        cam.R = cv2.Rodrigues(rv)[0]; cam.c = (-cam.R.T @ tv).ravel(); return cam
    d = cam.ray(px); best = None
    for yaw in range(0, 360, 15):
        a = math.radians(yaw); R0 = look(cam.c, cam.c + [math.sin(a), 0, math.cos(a)])
        def f(x):
            v = (pts - x[:3]) @ Rotation.from_rotvec(x[3:]).as_matrix().T; return (v / np.linalg.norm(v, axis=1, keepdims=True) - d).ravel()
        r = least_squares(f, np.r_[cam.c, Rotation.from_matrix(R0).as_rotvec()])
        if best is None or r.cost < best.cost: best = r
    cam.c = best.x[:3]; cam.R = Rotation.from_rotvec(best.x[3:]).as_matrix(); return cam


def save_cams(path, cams, points=None):
    json.dump(dict(cams=[c.json() for c in cams], points={k: np.round(v, 3).tolist() for k, v in (points or {}).items()}), open(path, 'w'), indent=1)


def load_cams(path):
    j = json.load(open(path)); return {c['name']: Cam.load(c) for c in j['cams']}, {k: np.array(v) for k, v in j['points'].items()}


# ---------- colour ----------
def to_lin(a):
    a = np.asarray(a, np.float32); return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


def to_srgb(a):
    a = np.clip(np.asarray(a, np.float32), 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def hexof(lin): return '#' + ''.join(f'{int(round(v * 255)):02x}' for v in to_srgb(lin))


def patch(img, box):
    """Median linear RGB of a BGR uint8 image patch."""
    x0, y0, x1, y1 = [int(v) for v in box]; return to_lin(np.median(img[y0:y1, x0:x1].reshape(-1, 3), 0)[::-1] / 255.)


def calibrate(samples, anchor, albedo, neutral=0.6):
    """Turn measured linear colours into albedo. The `anchor` sample is scaled to luminance `albedo`
    and `neutral` of its colour cast is removed from every sample of that photo."""
    a = np.asarray(samples[anchor]); L = np.array([.2126, .7152, .0722]); l = a @ L
    gain = (l / a) ** neutral * (albedo / l)
    return {k: np.clip(np.asarray(v) * gain, .01, .9) for k, v in samples.items()}, gain


def delight(lin, mask, sigma, strength=0.8):
    """Remove low-frequency illumination from a linear image inside `mask`."""
    L = lin @ np.array([.2126, .7152, .0722], np.float32); m = mask.astype(np.float32)
    num = cv2.GaussianBlur(L * m, (0, 0), sigma); den = cv2.GaussianBlur(m, (0, 0), sigma)
    low = num / np.maximum(den, 1e-3); ref = np.median(L[mask > 0]) if (mask > 0).any() else 1
    g = np.clip((ref / np.maximum(low, 1e-3)) ** strength, .5, 2.5)
    return lin * g[..., None]
