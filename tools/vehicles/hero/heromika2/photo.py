"""De-lighting and multi-view projection of generated photographs onto the sculpt."""
import os
from common import *
from PIL import Image
from scipy import ndimage
import pipeline as pl
from geo import norm, smooth

LUM = np.array([0.2126, 0.7152, 0.0722])


def read(name):
    c = np.asarray(Image.open(os.path.join(SRC, name + '.jpg')).convert('RGB').resize((PX, PX), Image.LANCZOS), np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def look(img, xy):
    """Bilinear lookup at pixel coordinates."""
    co = (xy[:, ::-1] - 0.5).T
    if img.ndim == 2:
        return ndimage.map_coordinates(img, co, order=1, mode='nearest')
    return np.stack([ndimage.map_coordinates(img[..., i], co, order=1, mode='nearest') for i in range(img.shape[2])], 1)


def blur(a, mask, s):
    """Gaussian blur that only averages inside `mask`."""
    m = mask.astype(np.float32)
    d = ndimage.gaussian_filter(m, s) + 1e-5
    if a.ndim == 2:
        return ndimage.gaussian_filter(a * m, s) / d
    return np.stack([ndimage.gaussian_filter(a[..., i] * m, s) / d for i in range(a.shape[2])], -1)


def fill(a, mask):
    i = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return a[i[0], i[1]]


def zbuffer(meshes, name):
    """Nearest surface per pixel: position, normal and coverage."""
    V, N, F, off = [], [], [], 0
    for m in meshes:
        V.append(m.v); N.append(m.n); F.append(m.f + off); off += len(m.v)
    V, N, F = np.concatenate(V), np.concatenate(N), np.concatenate(F)
    xy, z = project(V, name)
    _, az, el = next(v for v in VIEWS if v[0] == name)
    b = camera(az, el)[2]
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    F = F[(fn @ b > 0) & shown(name, V[F].mean(1))]
    attr = np.c_[V, N, z].astype(np.float32)
    # Painter's order in depth slices is close enough for visibility.
    order = np.argsort(z[F].mean(1))
    out = np.zeros((PX, PX, 7), np.float32); out[..., 6] = -9
    for part in np.array_split(order, 32):
        o, c = pl.raster(xy / PX, F[part], attr, PX)
        k = c & (o[..., 6] > out[..., 6])
        out[k] = o[k]
    cov = out[..., 6] > -9
    return out[..., :3], norm(out[..., 3:6]), out[..., 6], cov


def tileable(a, band=0.18):
    """Cross-fade opposite borders into a seamless tile."""
    n = a.shape[0]
    for ax in (0, 1):
        a = np.moveaxis(a, ax, 0)
        w = int(n * band)
        t = np.linspace(0, 1, w).reshape(-1, *[1] * (a.ndim - 1))
        head = a[:w] * t + a[n - w:] * (1 - t)
        a = np.moveaxis(np.concatenate([head, a[w:n - w]]), 0, ax)
    return a


class Tile:
    """A generated swatch as a relative-luminance field with mean 1."""

    def __init__(self, name, size, crop=None, flat=60):
        c = read(name)
        if crop:
            x0, y0, x1, y1 = crop
            c = np.stack([ndimage.zoom(c[y0:y1, x0:x1, i], (PX / (y1 - y0), PX / (x1 - x0)), order=1) for i in range(3)], -1)
        l = c @ LUM.astype(np.float32)
        r = l / (ndimage.gaussian_filter(l, flat, mode='reflect') + 1e-4)
        self.r = tileable(r).astype(np.float32)
        self.r /= self.r.mean()
        self.size = size

    def at(self, u, v, scale=1.0):
        n = self.r.shape[0]
        return ndimage.map_coordinates(self.r, np.stack([v, u]) / (self.size * scale) * n, order=1, mode='grid-wrap')

    def tri(self, p, n, scale=1.0):
        w = np.abs(n) ** 6
        w /= w.sum(1, keepdims=True) + 1e-9
        out = np.zeros(len(p))
        for ax, (i, j) in enumerate([(2, 1), (0, 2), (0, 1)]):
            m = w[:, ax] > 0.03
            if m.any():
                out[m] += (self.at(p[m, i] + ax * 0.31, -p[m, j], scale) - 1) * w[m, ax]
        # Restore the contrast that blending takes away.
        return 1 + out / np.sqrt((w ** 2).sum(1))


def delight(c, N, mask, amount=0.85):
    """Divide out the low-order lighting that the surface normals explain."""
    l = np.log(c @ LUM + 0.005)
    X = np.c_[np.ones(mask.sum()), N[mask], N[mask][:, [0, 1, 2]] * N[mask][:, [1, 2, 0]]]
    y = blur(l, mask, 12)[mask]
    k = np.linalg.lstsq(X, y, rcond=None)[0]
    shade = np.zeros(l.shape)
    shade[mask] = X[:, 1:] @ k[1:]
    shade -= shade[mask].mean()
    shade = fill(blur(shade, mask, 16), mask)
    return c * np.exp(-np.clip(shade, -0.8, 0.8) * amount)[..., None]


class View:
    def __init__(self, name, meshes):
        self.name = name
        _, az, el = next(v for v in VIEWS if v[0] == name)
        self.b = camera(az, el)[2]
        path = os.path.join(WORK, f'z-{name}.npz')
        if os.path.exists(path):
            d = np.load(path); self.P, self.N, self.Z, self.cov = d['P'], d['N'], d['Z'], d['cov']
        else:
            self.P, self.N, self.Z, self.cov = zbuffer(meshes, name)
            np.savez(path, P=self.P, N=self.N, Z=self.Z, cov=self.cov)
        self.c = read('head-' + name)
        # Foreground of the photo: anything darker or more coloured than the backdrop.
        s = pl.srgb(self.c)
        fg = (s.min(-1) < 0.72) | (s.max(-1) - s.min(-1) > 0.08)
        fg = ndimage.binary_opening(ndimage.binary_fill_holes(fg), iterations=2)
        self.fg = fg & ndimage.binary_erosion(self.cov, iterations=6)
        self.fg = ndimage.binary_erosion(self.fg, iterations=4)

    def weight(self, P, N, tol=0.006):
        xy, z = project(P, self.name)
        inside = (xy > 4).all(1) & (xy < PX - 4).all(1)
        w = np.zeros(len(P))
        i = np.flatnonzero(inside & (N @ self.b > 0.15))
        if len(i):
            q = xy[i]
            vis = 1 - smooth(tol, tol * 2, look(self.Z, q) - z[i])
            w[i] = vis * look(self.valid, q) * (N[i] @ self.b)
        return xy, w


def blend(samples, sharp=8):
    """samples: [(values (n,k), facing weights)]. Narrow transitions keep strands crisp."""
    W = np.stack([w for _, w in samples])
    cover = W.max(0)
    W = W ** sharp
    W /= W.sum(0) + 1e-30
    return sum(v * w[:, None] for (v, _), w in zip(samples, W)), cover
