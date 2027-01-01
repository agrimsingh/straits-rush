"""Fuse the high-resolution canopy height model with older land cover and recent NDVI."""
import numpy as np
from scipy import ndimage as nd

from .grid import blocks
from .site import dist

MIN_H = 3.0          # metres: cells at or above this count as tree canopy
CELL = 4             # output raster cell size
NCS_CANOPY = (4, 6, 8, 10)
NCS_LOW = (5, 7, 9)


def up(a, k):
    return np.repeat(np.repeat(a, k, 0), k, 1)


class Canopy:
    """chm: uint8 at 1 m; ncs: class at 2 m; eth, ndvi at 8 m (either may be None)."""

    def __init__(self, site, chm, ncs, eth, ndvi):
        self.site = site
        g = site.g
        h = chm.astype(np.float32)
        has_ndvi = ndvi is not None
        v = np.where(np.isnan(ndvi), 0.45, ndvi).astype(np.float32) if has_ndvi else np.full(g.coarse(8).shape, 0.45, np.float32)
        bld = g.mask(site.bld_geoms)
        core_bld = nd.binary_erosion(bld, iterations=4)
        land = site.m_land
        cov8 = blocks(h >= MIN_H, 8).mean((1, 3)).astype(np.float32)
        land8 = blocks(land, 8).mean((1, 3)).astype(np.float32)
        nb = lambda a: nd.uniform_filter(a * land8, 3) / np.maximum(nd.uniform_filter(land8, 3), 1e-3)
        v_n, c_n = nb(v), nb(cov8)
        ncs1 = up(ncs, 2)
        ncs_c = np.isin(ncs1, NCS_CANOPY)
        self.ncs = ncs1
        self.mangrove = nd.binary_closing(ncs1 == 10, iterations=2)
        self.forest = ncs1 == 4
        self.forest |= ncs1 == 8
        raw = ((h >= MIN_H) & land).sum()
        stats = {"chmCoverRaw": raw / max(land.sum(), 1)}

        # 1. cleared since the source imagery: dense old canopy, no vegetation in recent NDVI
        gone = np.zeros(g.shape, bool)
        if has_ndvi:
            towers = site.g.coarse(8).mask([g for b, g in zip(site.buildings, site.outlines) if (b["height"] or 0) > 50], True)
            shade = nd.binary_dilation(towers, iterations=6)  # tower shadow depresses NDVI
            cleared = (v_n < 0.18) & (c_n > 0.35) & ~np.isnan(ndvi) & ~shade
            cleared = nd.binary_opening(cleared)
            gone = up(nd.binary_dilation(cleared) & (v < 0.25), 8)
        gone |= site.m_con
        h[gone] = 0
        # 2. canopy on rooftops and open water is dropped; overhang near edges stays
        h[core_bld] = 0
        near_land = nd.binary_dilation(land, iterations=6) | self.mangrove
        h[~near_land] = 0
        kept = (h >= MIN_H)

        # 3. refill from the ecosystem map where CHM missed trees and NDVI still agrees
        v1 = up(nd.gaussian_filter(v, 0.7), 8)
        fill = ncs_c & ~kept & ~gone & ~site.m_bld & (land | self.mangrove) & (v1 > (0.40 if has_ndvi else 0))
        fill = nd.binary_opening(fill, iterations=2)
        lab, n = nd.label(fill)
        if n:
            sz = np.bincount(lab.ravel())
            fill &= sz[lab] >= 40
        nat = up(eth.astype(np.float32), 8) if eth is not None else np.zeros(g.shape, np.float32)
        # height for refilled cells: nearby CHM, else ETH (which reads high), else default
        near = blocks(np.where(kept, h, 0), 16).sum((1, 3))
        cnt = blocks(kept, 16).sum((1, 3)).astype(np.float32)
        loc = nd.uniform_filter(near, 5) / np.maximum(nd.uniform_filter(cnt, 5), 1)
        locw = nd.uniform_filter(cnt, 5)
        loc, locw = up(loc, 16), up(locw, 16)
        est = np.where(ncs1 == 4, 13.0, 8.0).astype(np.float32)
        est = np.where(nat >= 6, 0.5 * est + 0.5 * np.clip(nat * 0.75, 5, 22), est)
        est = np.where(locw > 8, 0.7 * loc + 0.3 * est, est)
        edge = np.clip(dist(~fill, 1) / 4, 0, 1) if fill.any() else 0
        tex = texture(g)
        h = np.where(fill, np.maximum(MIN_H, est * (0.65 + 0.35 * edge) * (0.9 + 0.2 * tex)), h).astype(np.float32)
        self.h = h
        self.filled = fill
        self.gone = gone
        self.mask = h >= MIN_H

        # low vegetation (turf, shrubs) not under canopy
        low = np.isin(ncs1, NCS_LOW + NCS_CANOPY) & (v1 > 0.28)
        bare_ok = ~(bld | site.m_road | site.m_water | site.m_hard)
        if has_ndvi:
            strong = (v1 > 0.58) & ~site.m_plaza
            low |= strong
        self.low = low & bare_ok & ~self.mask
        self.ndvi = ndvi
        self.v1 = v1
        del low, loc, locw, est, edge
        L = max(land.sum(), 1)
        stats.update(clearedShare=float(((chm >= MIN_H) & gone & land).sum() / L),
                     refilledShare=float((fill & land).sum() / L),
                     ncsCover=float((ncs_c & land).sum() / L),
                     fusedCover=float((self.mask & (land | self.mangrove)).sum() / L))
        self.stats = {k: round(float(x), 4) for k, x in stats.items()}
        self.bld = bld

    def mean_ndvi(self, geom):
        x0, z0, x1, z1 = geom.bounds
        g = self.site.g
        c0, r0 = max(int(x0 - g.x0), 0), max(int(z0 - g.z0), 0)
        c1, r1 = min(int(x1 - g.x0) + 1, g.w), min(int(z1 - g.z0) + 1, g.h)
        if c1 <= c0 or r1 <= r0:
            return 1.0
        m = type(g)(g.x0 + c0, g.z0 + r0, 1, c1 - c0, r1 - r0).mask([geom], True)
        v = self.v1[r0:r1, c0:c1][m]
        return float(v.mean()) if v.size else 1.0

    def cover_in(self, geom):
        """(fraction under canopy, mean canopy height, fraction low vegetation)."""
        x0, z0, x1, z1 = geom.bounds
        g = self.site.g
        c0, r0 = max(int((x0 - g.x0) // 1), 0), max(int((z0 - g.z0) // 1), 0)
        c1, r1 = min(int((x1 - g.x0)) + 1, g.w), min(int((z1 - g.z0)) + 1, g.h)
        if c1 <= c0 or r1 <= r0:
            return 0.0, 0.0, 0.0
        sub = type(g)(g.x0 + c0, g.z0 + r0, 1, c1 - c0, r1 - r0)
        m = sub.mask([geom])
        if m.sum() < 4:
            m = sub.mask([geom], True)
        if not m.any():
            return 0.0, 0.0, 0.0
        k = self.mask[r0:r1, c0:c1][m]
        hh = self.h[r0:r1, c0:c1][m][k]
        return float(k.mean()), float(hh.mean()) if hh.size else 0.0, float(self.low[r0:r1, c0:c1][m].mean())


def texture(g):
    """Deterministic world-anchored value noise in [0, 1]."""
    rng_s = 12.0
    x0, z0 = np.floor(g.x0 / rng_s) - 2, np.floor(g.z0 / rng_s) - 2
    nx, nz = int(g.w / rng_s) + 6, int(g.h / rng_s) + 6
    X, Z = np.meshgrid(np.arange(nx) + x0, np.arange(nz) + z0)
    n = np.modf(np.abs(np.sin(X * 12.9898 + Z * 78.233) * 43758.5453))[0].astype(np.float32)
    n = nd.gaussian_filter(n, 0.7)
    n = np.clip((n - 0.5) * 2.2 + 0.5, 0, 1)
    ox, oz = (g.x0 - x0 * rng_s) / rng_s, (g.z0 - z0 * rng_s) / rng_s
    return nd.affine_transform(n, [1 / rng_s] * 2, offset=(oz, ox), output_shape=g.shape, order=1, mode="nearest")


def raster_bands(can, trees, eth):
    """4 m bands combining observed canopy with the crowns of placed trees."""
    site, g = can.site, can.site.g
    th = stamp(g, [t for t in trees if t["source"] == "verge-fill" or not t["estimated"]])
    th[site.m_bld] = 0
    h = np.maximum(np.where(can.mask, can.h, 0), th)
    m = h >= 2.0
    k = CELL
    cnt = blocks(m, k).sum((1, 3)).astype(np.float32)
    cover = cnt / (k * k)
    height = blocks(h, k).sum((1, 3)) / np.maximum(cnt, 1)
    low = blocks(can.low & ~m, k).mean((1, 3))
    bands = [("height", np.clip(height * 4, 0, 255).round(), 0.25, "m",
              "Mean canopy height of covered sub-cells; 0 = no canopy"),
             ("cover", (cover * 255).round(), 1 / 255, "fraction", "Fraction of the cell under tree canopy"),
             ("groundVeg", (low * 255).round(), 1 / 255, "fraction", "Fraction of the cell under turf or shrubs outside canopy")]
    cls = can.ncs[k // 2::k, k // 2::k]
    if (cls > 0).any():
        bands.append(("ecosystem", cls, 1, "code", "Natural Capital Singapore land-cover class (to 2018); 0 = unknown"))
    if can.ndvi is not None:
        v = up(can.ndvi, 2)
        bands.append(("ndvi", np.where(np.isnan(v), 0, np.clip((v + 1) * 127, 1, 255)).round(), 1 / 127, "index",
                      "Sentinel-2 median NDVI 2025-2026, 10 m source; value = byte/127 - 1; byte 0 = no data"))
    if eth is not None:
        bands.append(("ethHeight", up(eth, 2), 1, "m", "ETH 10 m canopy height 2020, unmodified; reads high in cities"))
    return bands, cover, height


def stamp(g, trees):
    out = np.zeros(g.shape, np.float32)
    for t in trees:
        r = max(1.0, t["crown"] / 2)
        cx, cz = t["x"] - g.x0, t["z"] - g.z0
        ri = int(np.ceil(r))
        c0, c1, r0, r1 = max(int(cx) - ri, 0), min(int(cx) + ri + 1, g.w), max(int(cz) - ri, 0), min(int(cz) + ri + 1, g.h)
        if c1 <= c0 or r1 <= r0:
            continue
        zz, xx = np.ogrid[r0:r1, c0:c1]
        d2 = ((xx + 0.5 - cx) ** 2 + (zz + 0.5 - cz) ** 2) / (r * r)
        dome = np.where(d2 < 1, t["height"] * (1 - 0.25 * d2), 0).astype(np.float32)
        out[r0:r1, c0:c1] = np.maximum(out[r0:r1, c0:c1], dome)
    return out
