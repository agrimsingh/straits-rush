"""Compiled signed-distance interpreter.

A sculpt compiles to a flat program: `ops` (n, OPW) and `nodes` (m, NODEW).
Everything in the program is in kart space, metres.
"""
import math
import numpy as np
from numba import njit, prange

OPW = 40
NODEW = 22

# shape kinds
K_ELLIPSOID, K_BOX, K_SWEEP, K_PLANE, K_PUSH, K_POP, K_CYL = range(7)
# combine modes
M_UNION, M_SUB, M_ISECT, M_OFFSET, M_SHELL = range(5)
# op layout
# 0 kind, 1 mode, 2 blend k, 3 mirror(x), 4..6 centre, 7..15 rotation (rows = local axes),
# 16..21 params, 22..27 aabb, 28 inflate. mirror=2 marks a mirrored shape crossing x=0

# node layout: 0..2 p, 3..5 side, 6..8 up, 9 w, 10 hu, 11 hd, 12 e, 13 ridge, 14 arclen, 15 pinch


@njit(cache=True, fastmath=True, inline='always')
def smin(a, b, k):
    if k <= 1e-9:
        return min(a, b)
    h = max(k - abs(a - b), 0.0) / k
    return min(a, b) - h * h * h * k * (1.0 / 6.0)


@njit(cache=True, fastmath=True, inline='always')
def smax(a, b, k):
    return -smin(-a, -b, k)


@njit(cache=True, fastmath=True)
def super2(a, b, ra, rb, e):
    """Approximate signed distance to a superellipse."""
    ra = max(ra, 1e-6)
    rb = max(rb, 1e-6)
    u = abs(a) / ra
    v = abs(b) / rb
    rmin = min(ra, rb)
    if abs(e - 2.0) < 0.02:
        k0 = math.sqrt(u * u + v * v)
        k1 = math.sqrt((u / ra) ** 2 + (v / rb) ** 2)
    else:
        m = max(u, v)
        if m < 1e-9:
            return -rmin
        k0 = m * ((u / m) ** e + (v / m) ** e) ** (1.0 / e)
        k1 = math.sqrt((u / ra) ** 2 + (v / rb) ** 2) * k0 / math.sqrt(u * u + v * v)
    if k0 < 1e-9:
        return -rmin
    d = k0 * (k0 - 1.0) / k1
    # keep the far exterior and deep interior bounded consistently
    return max(d, -rmin) if d < 0 else min(d, (k0 - 1.0) * max(ra, rb))


@njit(cache=True, fastmath=True)
def section(a, b, w, hu, hd, e, ridge, pinch):
    """Cross-section distance."""
    hv = hu if b >= 0 else hd
    if pinch != 0.0:
        s = b / max(hv, 1e-6)
        if pinch > 0 and s > 0:
            w = w * (1.0 - pinch * min(s, 1.3) * 0.6)
        elif pinch < 0 and s < 0:
            w = w * (1.0 + pinch * min(-s, 1.3) * 0.6)
    if ridge > 0.0 and b > 0:
        q = a / max(w * 0.4, 1e-6)
        hv = hv + ridge * math.exp(-q * q)
    return super2(a, b, w, hv, e)


@njit(cache=True, fastmath=True)
def capd(N, i, x, y, z, t, length):
    """Ellipsoidal end cap at node i; t >= 0 is distance past the end."""
    qx, qy, qz = x - N[i, 0], y - N[i, 1], z - N[i, 2]
    a = qx * N[i, 3] + qy * N[i, 4] + qz * N[i, 5]
    b = qx * N[i, 6] + qy * N[i, 7] + qz * N[i, 8]
    w, hu, hd, e, ridge, pinch = N[i, 9], N[i, 10], N[i, 11], N[i, 12], N[i, 13], N[i, 15]
    hv = max(hu if b >= 0 else hd, 1e-6)
    L = max(min(w, max(hu, hd)) * length, 1e-6)
    # normalised radial coordinate of the section
    if pinch != 0.0:
        sp = b / hv
        if pinch > 0 and sp > 0:
            w = w * (1.0 - pinch * min(sp, 1.3) * 0.6)
        elif pinch < 0 and sp < 0:
            w = w * (1.0 + pinch * min(-sp, 1.3) * 0.6)
    if ridge > 0.0 and b > 0:
        hv2 = hv + ridge * math.exp(-(a / max(w * 0.4, 1e-6)) ** 2)
    else:
        hv2 = hv
    w = max(w, 1e-6)
    u, v = abs(a) / w, abs(b) / hv2
    if abs(e - 2.0) < 0.02:
        f = math.sqrt(u * u + v * v)
    else:
        m = max(u, v)
        f = 0.0 if m < 1e-9 else m * ((u / m) ** e + (v / m) ** e) ** (1.0 / e)
    fr = t / L
    rho = math.sqrt(f * f + fr * fr)
    if rho < 1e-9:
        return -min(w, min(hv2, L))
    # radial length scale in this direction
    planar = math.sqrt(a * a + b * b)
    # Use the same estimator as section() so the join at t = 0 is continuous.
    G = max(1.0 - min(fr, 1.0) ** 2, 0.0)
    sc_ = math.sqrt(max(G, 0.04))
    dsec = super2(a / sc_, b / sc_, w, hv2, e) * sc_
    rp = planar / f if f > 1e-6 else min(w, hv2)
    dg = (rho - 1.0) / (math.sqrt((f / rp) ** 2 + (fr / L) ** 2) / rho)
    wgt = min(fr * 1.6, 1.0)
    wgt = wgt * wgt * (3 - 2 * wgt)
    if fr >= 0.98:
        return dg
    return dsec * (1 - wgt) + dg * wgt


@njit(cache=True, fastmath=True)
def plane_t(N, i, x, y, z, pmode):
    """Parameter in segment i defined by the two node planes, which removes kinks at joints."""
    j = i + 1
    d0 = (x - N[i, 0]) * N[i, 18] + (y - N[i, 1]) * N[i, 19] + (z - N[i, 2]) * N[i, 20]
    d1 = (x - N[j, 0]) * N[j, 18] + (y - N[j, 1]) * N[j, 19] + (z - N[j, 2]) * N[j, 20]
    return d0, d1


@njit(cache=True, fastmath=True)
def seg_eval(N, i, x, y, z, cap0, cap1):
    j = i + 1
    d0, d1 = plane_t(N, i, x, y, z, 0)
    if d0 < 0.0:
        return capd(N, i, x, y, z, -d0, cap0), i * 1.0
    if d1 > 0.0:
        return capd(N, j, x, y, z, d1, cap1), j * 1.0
    t = d0 / max(d0 - d1, 1e-12)
    s = 1.0 - t
    qx = x - (N[i, 0] * s + N[j, 0] * t)
    qy = y - (N[i, 1] * s + N[j, 1] * t)
    qz = z - (N[i, 2] * s + N[j, 2] * t)
    sx = N[i, 3] * s + N[j, 3] * t
    sy = N[i, 4] * s + N[j, 4] * t
    sz = N[i, 5] * s + N[j, 5] * t
    ux = N[i, 6] * s + N[j, 6] * t
    uy = N[i, 7] * s + N[j, 7] * t
    uz = N[i, 8] * s + N[j, 8] * t
    a = qx * sx + qy * sy + qz * sz
    b = qx * ux + qy * uy + qz * uz
    d = section(a, b, N[i, 9] * s + N[j, 9] * t, N[i, 10] * s + N[j, 10] * t, N[i, 11] * s + N[j, 11] * t,
                N[i, 12] * s + N[j, 12] * t, N[i, 13] * s + N[j, 13] * t, N[i, 15] * s + N[j, 15] * t)
    return d * (N[i, 21] * s + N[j, 21] * t), i + t


@njit(cache=True, fastmath=True)
def sweep_eval(N, s0, n, cap0, cap1, x, y, z):
    best = 1e9
    bi = s0
    last = s0 + n - 2
    stride = 4 if n > 16 else 1
    for i in range(s0, last + 1, stride):
        j = min(i + stride, last + 1)
        ax, ay, az = N[i, 0], N[i, 1], N[i, 2]
        bx, by, bz = N[j, 0] - ax, N[j, 1] - ay, N[j, 2] - az
        px, py, pz = x - ax, y - ay, z - az
        L2 = max(bx * bx + by * by + bz * bz, 1e-14)
        t = min(max((px * bx + py * by + pz * bz) / L2, 0.0), 1.0)
        qx, qy, qz = px - bx * t, py - by * t, pz - bz * t
        d = qx * qx + qy * qy + qz * qz
        if d < best:
            best = d
            bi = i + int(t * (j - i - 0.001))
    if stride > 1:
        c0 = max(s0, bi - stride)
        best = 1e9
        for i in range(c0, min(last, bi + stride) + 1):
            ax, ay, az = N[i, 0], N[i, 1], N[i, 2]
            bx, by, bz = N[i + 1, 0] - ax, N[i + 1, 1] - ay, N[i + 1, 2] - az
            px, py, pz = x - ax, y - ay, z - az
            L2 = max(bx * bx + by * by + bz * bz, 1e-14)
            t = min(max((px * bx + py * by + pz * bz) / L2, 0.0), 1.0)
            qx, qy, qz = px - bx * t, py - by * t, pz - bz * t
            d = qx * qx + qy * qy + qz * qz
            if d < best:
                best = d
                bi = i
    # walk to the segment whose wedge contains the point
    for _ in range(12):
        d0, d1 = plane_t(N, bi, x, y, z, 0)
        if d1 > 0.0 and bi < last and d0 >= -d1:
            bi += 1
        elif d0 < 0.0 and bi > s0:
            bi -= 1
        else:
            break
    d, par = seg_eval(N, bi, x, y, z, cap0 if bi == s0 else 1.0, cap1 if bi == last else 1.0)
    reach = int(N[s0, 16])
    if n - 1 > reach:
        for i in range(s0, last + 1, 2 * stride):
            if abs(i - bi) > reach:
                cdx, cdy, cdz = x - N[i, 0], y - N[i, 1], z - N[i, 2]
                lim = N[i, 17] + max(d, 0.0) + 0.01
                if cdx * cdx + cdy * cdy + cdz * cdz < lim * lim:
                    for k in range(i, min(i + 2 * stride, last + 1), stride):
                        e2, p2 = seg_eval(N, k, x, y, z, cap0 if k == s0 else 1.0, cap1 if k == last else 1.0)
                        if e2 < d:
                            d = e2
                            par = p2
    return d, par


@njit(cache=True, fastmath=True)
def shape_eval(O, N, o, x, y, z):
    if O[o, 3] > 1.5:
        a, pa = shape_raw(O, N, o, x, y, z)
        b, pb = shape_raw(O, N, o, -x, y, z)
        if a <= b:
            return a, pa
        return b, pb
    return shape_raw(O, N, o, abs(x) if O[o, 3] > 0.5 else x, y, z)


@njit(cache=True, fastmath=True)
def shape_raw(O, N, o, x, y, z):
    kind = int(O[o, 0])
    par = 0.0
    d = 1e3
    if kind == 2:
        d, par = sweep_eval(N, int(O[o, 16]), int(O[o, 17]), O[o, 18], O[o, 19], x, y, z)
    else:
        dx, dy, dz = x - O[o, 4], y - O[o, 5], z - O[o, 6]
        lx = O[o, 7] * dx + O[o, 8] * dy + O[o, 9] * dz
        ly = O[o, 10] * dx + O[o, 11] * dy + O[o, 12] * dz
        lz = O[o, 13] * dx + O[o, 14] * dy + O[o, 15] * dz
        rx, ry, rz = O[o, 16], O[o, 17], O[o, 18]
        if kind == 0:
            rx = max(rx, 1e-6); ry = max(ry, 1e-6); rz = max(rz, 1e-6)
            e = O[o, 19]
            if abs(e - 2.0) < 0.02:
                u, v, w = lx / rx, ly / ry, lz / rz
                k0 = math.sqrt(u * u + v * v + w * w)
                k1 = math.sqrt((u / rx) ** 2 + (v / ry) ** 2 + (w / rz) ** 2)
                rmin = min(rx, min(ry, rz))
                if k1 < 1e-9:
                    d = -rmin
                else:
                    d = max(k0 * (k0 - 1.0) / k1, -rmin)
            else:
                u, v, w = abs(lx) / rx, abs(ly) / ry, abs(lz) / rz
                m = max(u, max(v, w))
                rmin = min(rx, min(ry, rz))
                if m < 1e-9:
                    d = -rmin
                else:
                    k0 = m * ((u / m) ** e + (v / m) ** e + (w / m) ** e) ** (1.0 / e)
                    g = math.sqrt(((u / k0) ** (e - 1) / rx) ** 2 + ((v / k0) ** (e - 1) / ry) ** 2 + ((w / k0) ** (e - 1) / rz) ** 2)
                    d = max((k0 - 1.0) / g, -rmin)
        elif kind == 1:
            r = O[o, 19]
            qx, qy, qz = abs(lx) - rx + r, abs(ly) - ry + r, abs(lz) - rz + r
            ox, oy, oz = max(qx, 0.0), max(qy, 0.0), max(qz, 0.0)
            d = math.sqrt(ox * ox + oy * oy + oz * oz) + min(max(qx, max(qy, qz)), 0.0) - r
        elif kind == 3:
            d = ly
        elif kind == 6:
            # rounded elliptic cylinder along local y; rx, rz radii, ry half height, r bevel
            r = O[o, 19]
            d2 = super2(lx, lz, rx, rz, O[o, 20]) + r
            qy = abs(ly) - ry + r
            ox, oy = max(d2, 0.0), max(qy, 0.0)
            d = math.sqrt(ox * ox + oy * oy) + min(max(d2, qy), 0.0) - r
    return d - O[o, 28], par


@njit(cache=True, fastmath=True, inline='always')
def combine(d, s, mode, k):
    if mode == 0:
        return smin(d, s, k)
    elif mode == 1:
        return smax(d, -s, k)
    elif mode == 2:
        return smax(d, s, k)
    elif mode == 3:
        return d - s
    return abs(d - k) - s


@njit(cache=True, fastmath=True, inline='always')
def outside(O, o, x, y, z, m):
    if O[o, 3] > 0.5:
        x = abs(x)
    return (x < O[o, 22] - m or y < O[o, 23] - m or z < O[o, 24] - m or
            x > O[o, 25] + m or y > O[o, 26] + m or z > O[o, 27] + m)


@njit(cache=True, fastmath=True)
def prog_eval(O, N, nops, x, y, z, margin, stack):
    sp = 0
    d = 1e3
    o = 0
    while o < nops:
        kind = int(O[o, 0])
        mode = int(O[o, 1])
        k = O[o, 2]
        if kind == 4:
            if (mode == 0 or mode == 1) and outside(O, o, x, y, z, margin + k):
                o = int(O[o, 16]) + 1
                continue
            stack[sp] = d
            sp += 1
            d = 1e3
        elif kind == 5:
            sp -= 1
            d = combine(stack[sp], d - O[o, 28], mode, k)
        elif mode >= 3:
            d = combine(d, O[o, 16], mode, k)
        elif (mode == 0 or mode == 1) and outside(O, o, x, y, z, margin + k):
            pass
        else:
            if O[o, 3] > 1.5:
                # mirrored shape that crosses the centre plane: evaluate both copies
                s1, _ = shape_raw(O, N, o, x, y, z)
                s2, _ = shape_raw(O, N, o, -x, y, z)
                d = combine(combine(d, s1, mode, k), s2, mode, k)
                o += 1
                continue
            s, _ = shape_raw(O, N, o, abs(x) if O[o, 3] > 0.5 else x, y, z)
            d = combine(d, s, mode, k)
        o += 1
    return d


@njit(cache=True, fastmath=True, parallel=True)
def eval_points(O, N, nops, P, margin):
    out = np.empty(P.shape[0])
    nc = 64
    for c in prange(nc):
        st = np.empty(10)
        for i in range(c * P.shape[0] // nc, (c + 1) * P.shape[0] // nc):
            out[i] = prog_eval(O, N, nops, P[i, 0], P[i, 1], P[i, 2], margin, st)
    return out


@njit(cache=True, fastmath=True, parallel=True)
def eval_grad(O, N, nops, P, h, margin):
    out = np.empty((P.shape[0], 3))
    nc = 64
    for c8 in prange(nc):
      st = np.empty(10)
      for i in range(c8 * P.shape[0] // nc, (c8 + 1) * P.shape[0] // nc):
        x, y, z = P[i, 0], P[i, 1], P[i, 2]
        a = prog_eval(O, N, nops, x + h, y - h, z - h, margin, st)
        b = prog_eval(O, N, nops, x - h, y - h, z + h, margin, st)
        c = prog_eval(O, N, nops, x - h, y + h, z - h, margin, st)
        d = prog_eval(O, N, nops, x + h, y + h, z + h, margin, st)
        gx, gy, gz = a - b - c + d, -a - b + c + d, -a + b - c + d
        L = math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-20
        out[i, 0], out[i, 1], out[i, 2] = gx / L, gy / L, gz / L
    return out


@njit(cache=True, fastmath=True, parallel=True)
def eval_shapes(O, N, ids, grp, P, margin):
    out = np.full((P.shape[0], ids.shape[0]), 1e3, np.float32)
    par = np.zeros((P.shape[0], ids.shape[0]), np.float32)
    for c in prange(64):
      for i in range(c * P.shape[0] // 64, (c + 1) * P.shape[0] // 64):
        x, y, z = P[i, 0], P[i, 1], P[i, 2]
        for j in range(ids.shape[0]):
            o = ids[j]
            if not outside(O, o, x, y, z, margin):
                d, p = shape_eval(O, N, o, x, y, z)
                if grp[j] >= 0:
                    g = grp[j]
                    e = int(O[g, 16])
                    for q in range(g + 1, e):
                        if q > o and int(O[q, 1]) == 2 and int(O[q, 0]) != 4 and int(O[q, 0]) != 5:
                            d = max(d, shape_eval(O, N, q, x, y, z)[0])
                    d -= O[e, 28]
                out[i, j] = d
                par[i, j] = p
    return out, par


@njit(cache=True, fastmath=True, parallel=True)
def eval_grid(O, N, nops, xs, ys, zs, margin, B):
    """Two-level evaluation: coarse blocks far from the surface are filled with the block value."""
    nx, ny, nz = xs.shape[0], ys.shape[0], zs.shape[0]
    out = np.empty((nx, ny, nz), np.float32)
    nbx = (nx + B - 1) // B
    nby = (ny + B - 1) // B
    for bi in prange(nbx * nby):
        st = np.empty(10)
        i0 = (bi // nby) * B
        j0 = (bi % nby) * B
        i1 = min(i0 + B, nx) - 1
        j1 = min(j0 + B, ny) - 1
        for k0 in range(0, nz, B):
            k1 = min(k0 + B, nz) - 1
            cx, cy, cz = 0.5 * (xs[i0] + xs[i1]), 0.5 * (ys[j0] + ys[j1]), 0.5 * (zs[k0] + zs[k1])
            r = 0.5 * math.sqrt((xs[i1] - xs[i0]) ** 2 + (ys[j1] - ys[j0]) ** 2 + (zs[k1] - zs[k0]) ** 2)
            dc = prog_eval(O, N, nops, cx, cy, cz, margin, st)
            far = abs(dc) > 2.2 * r + 0.004
            for i in range(i0, i1 + 1):
                for j in range(j0, j1 + 1):
                    for k in range(k0, k1 + 1):
                        if far:
                            out[i, j, k] = dc
                        else:
                            out[i, j, k] = prog_eval(O, N, nops, xs[i], ys[j], zs[k], margin, st)
    return out


@njit(cache=True, fastmath=True, parallel=True)
def march(O, N, nops, A, D, tmax):
    out = np.full(A.shape[0], tmax)
    nc = 64
    for c in prange(nc):
        st = np.empty(10)
        for i in range(c * A.shape[0] // nc, (c + 1) * A.shape[0] // nc):
            t = 0.0
            for _ in range(600):
                d = prog_eval(O, N, nops, A[i, 0] + D[i, 0] * t, A[i, 1] + D[i, 1] * t, A[i, 2] + D[i, 2] * t, 0.03, st)
                if d < 2e-5:
                    out[i] = t
                    break
                t += min(d * 0.8, 0.02)
                if t > tmax:
                    break
    return out
