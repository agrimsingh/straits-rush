"""Orthographic views, rasterizing and image helpers for projection texturing. Runs outside Blender."""
import os, ctypes, subprocess, tempfile
import numpy as np, cv2
from scipy import ndimage as ndi
from lib import sm, mix, norm, g

HERE = os.path.dirname(os.path.abspath(__file__))
_lib = None


def _load():
    global _lib
    if _lib is None:
        so = os.path.join(tempfile.gettempdir(), 'cast_rast.so')
        src = os.path.join(HERE, 'rast.c')
        if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src):
            subprocess.run(['cc', '-O3', '-shared', '-fPIC', '-o', so, src, '-lm'], check=True)
        _lib = ctypes.CDLL(so)
        _lib.rast.argtypes = [ctypes.c_int] * 3 + [ctypes.c_void_p] * 5 + [ctypes.c_float]
    return _lib


def rast(P, T, W, H, eps=0.0):
    """P (n,3): pixel x, y and depth (smaller wins). Returns tri id (-1 empty), barycentrics (H,W,3), depth."""
    P = np.ascontiguousarray(P, np.float32); T = np.ascontiguousarray(T, np.int32)
    i = np.full((H, W), -1, np.int32); bc = np.zeros((H, W, 2), np.float32); z = np.full((H, W), 1e9, np.float32)
    _load().rast(W, H, len(T), P.ctypes.data, T.ctypes.data, i.ctypes.data, bc.ctypes.data, z.ctypes.data, eps)
    return i, np.concatenate([bc, 1 - bc.sum(-1, keepdims=True)], -1), z


def interp(A, T, i, bc):
    t = T[i]
    return (A[t] * bc[..., None]).sum(-2)


class View:
    """Orthographic camera looking at the figure from azimuth `az` (0 front, +90 from the figure's right, +X).
    `c` is the world centre, `h` the world height of the frame."""

    def __init__(self, az, c, h, W, H):
        self.az, self.c, self.h, self.W, self.H = az, np.asarray(c, float), h, W, H
        a = np.radians(az)
        self.d = np.array([np.sin(a), 0, -np.cos(a)])  # toward the camera
        self.r = np.array([-np.cos(a), 0, -np.sin(a)])  # image right
        self.s = H / h

    def px(self, p):
        q = np.asarray(p) - self.c
        return np.stack([q @ self.r * self.s + self.W / 2, self.H / 2 - q[..., 1] * self.s, -(q @ self.d)], -1)

    def world(self, x, y):
        """Horizontal offset along r and world height of a pixel."""
        return (np.asarray(x) - self.W / 2) / self.s, self.c[1] + (self.H / 2 - np.asarray(y)) / self.s

    def render(self, pos, T):
        return rast(self.px(pos), T, self.W, self.H)


def shade(view, pos, nrm, T, col, bg=0.5):
    i, bc, z = view.render(pos, T)
    m = i >= 0
    img = np.full((view.H, view.W, 3), bg, np.float32)
    N = norm(interp(nrm, T, i[m], bc[m]))
    L = norm(view.d + view.r * -0.4 + np.array([0, 0.5, 0]))
    k = 0.55 + 0.45 * np.clip(N @ L, 0, 1)
    img[m] = interp(col, T, i[m], bc[m]) * k[:, None]
    return img, m


def load(p):
    return cv2.cvtColor(cv2.imread(p, cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB).astype(np.float32) / 255


def save(p, a):
    a = np.clip(np.asarray(a) * 255 + 0.5, 0, 255).astype(np.uint8)
    cv2.imwrite(p, cv2.cvtColor(a, cv2.COLOR_RGB2BGR) if a.ndim == 3 else a)


def gauss(a, s):
    return cv2.GaussianBlur(np.asarray(a, np.float32), (0, 0), s)


def mblur(a, m, s):
    """Blur restricted to mask m, normalised."""
    m = np.asarray(m, np.float32)
    w = gauss(m, s)
    if a.ndim == 3:
        return gauss(a * m[..., None], s) / np.maximum(w, 1e-4)[..., None], w
    return gauss(a * m, s) / np.maximum(w, 1e-4), w


def fill(a, m):
    """Extend colours of mask m outward over the whole image."""
    if m.all() or not m.any(): return a
    idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
    return a[idx[0], idx[1]]


def pushpull(a, m):
    """Smooth fill of holes."""
    a = np.asarray(a, np.float32); w = np.asarray(m, np.float32)
    pyr = [(a * w[..., None], w)]
    while min(pyr[-1][1].shape) > 4:
        c, w_ = pyr[-1]
        sz = (max(1, w_.shape[1] // 2), max(1, w_.shape[0] // 2))
        pyr.append((cv2.resize(c, sz, interpolation=cv2.INTER_AREA).reshape(sz[1], sz[0], -1), cv2.resize(w_, sz, interpolation=cv2.INTER_AREA).reshape(sz[1], sz[0])))
    c, w_ = pyr[-1]
    mean = pyr[0][0].reshape(-1, a.shape[-1]).sum(0) / max(pyr[0][1].sum(), 1e-6)
    cur = np.where(w_[..., None] > 1e-6, c / np.maximum(w_, 1e-6)[..., None], mean)
    for c, w_ in pyr[-2::-1]:
        up = cv2.resize(cur, (w_.shape[1], w_.shape[0]), interpolation=cv2.INTER_LINEAR).reshape(c.shape)
        k = np.clip(w_ * 1.0, 0, 1)[..., None]
        cur = (c / np.maximum(w_, 1e-6)[..., None]) * k + up * (1 - k)
    return cur


def lookup(img, xy):
    """Bilinear samples of img at pixel coords xy (n,2)."""
    n = len(xy); w = 1024; h = (n + w - 1) // w
    q = np.zeros((h * w, 2), np.float32); q[:n] = np.asarray(xy)[:, :2] - 0.5
    q = q.reshape(h, w, 2)
    o = cv2.remap(np.asarray(img, np.float32), q[..., 0], q[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return o.reshape(h * w, -1)[:n] if img.ndim == 3 else o.reshape(-1)[:n]


def luma(a):
    return a @ np.array([0.299, 0.587, 0.114], np.float32)


def cutout(img, tol=0.06):
    """Foreground mask against a plain backdrop."""
    H, W, _ = img.shape
    b = np.concatenate([img[:8].reshape(-1, 3), img[:, :8].reshape(-1, 3), img[:, -8:].reshape(-1, 3)])
    bg = np.median(b, 0)
    d = np.abs(gauss(img, 1) - bg).max(-1)
    m = d > tol
    m = ndi.binary_opening(m, iterations=1)
    lab, n = ndi.label(m)
    if n > 1:
        m = lab == (1 + np.argmax(ndi.sum(m, lab, range(1, n + 1))))
    holes = ndi.binary_fill_holes(m) & ~m
    lab, n = ndi.label(holes)
    if n:
        sz = ndi.sum(holes, lab, range(1, n + 1))
        m |= np.isin(lab, 1 + np.nonzero(sz < H * W * 0.002)[0])
    return m
