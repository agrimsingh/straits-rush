"""Sculpts the guardian lion of the entrance as a signed distance field, then bakes it in Blender.
Coordinates: x right, y forward (toward the street), z up; origin at the centre of the pedestal top."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../../../sculpt'))
import bpy, bmesh
import numpy as np
from skimage import measure
import blender as B
from pack import save_tile

OUT, TILES = sys.argv[-2], sys.argv[-1]
STEP = .006
lo_, hi_ = np.array([-.46, -.66, -.03]), np.array([.46, .72, 1.56])
n = np.ceil((hi_ - lo_) / STEP).astype(int)
ax = [lo_[i] + np.arange(n[i], dtype=np.float32) * STEP for i in range(3)]
X, Y, Z = np.meshgrid(*ax, indexing='ij', sparse=True)
D = np.full(n, 1., np.float32)


def region(c, r):
    s = []
    for i in range(3):
        a = max(0, int((c[i] - r[i] - lo_[i]) / STEP)); b = min(n[i], int((c[i] + r[i] - lo_[i]) / STEP) + 2); s.append(slice(a, max(a, b)))
    return tuple(s)


def put(c, r, f, k=.03, cut=False):
    s = region(c, np.asarray(r) + k * 2 + .02)
    d = f(X[s[0]], Y[:, s[1]], Z[:, :, s[2]]); o = D[s]
    if cut: d = -d
    h = np.clip(.5 + .5 * (o - d) / k, 0, 1) if k > 0 else (d < o).astype(np.float32)
    if cut:
        h = np.clip(.5 - .5 * (o - d) / k, 0, 1); D[s] = o * (1 - h) + d * h + k * h * (1 - h)
    else: D[s] = o * (1 - h) + d * h - k * h * (1 - h)


def ell(c, r, k=.04, cut=False, pitch=0., yaw=0.):
    cp, sp, cy, sy = math.cos(pitch), math.sin(pitch), math.cos(yaw), math.sin(yaw)
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        x, y = x * cy + y * sy, -x * sy + y * cy
        y, z = y * cp + z * sp, -y * sp + z * cp
        q = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
        q2 = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2)
        return q * (q - 1) / np.maximum(q2, 1e-6)
    put(c, [max(r)] * 3, f, k, cut)


def cap(a, b, ra, rb, k=.03, cut=False):
    a, b = np.array(a, np.float32), np.array(b, np.float32); e = b - a; L2 = float(e @ e) + 1e-9
    def f(x, y, z):
        x, y, z = x - a[0], y - a[1], z - a[2]
        t = np.clip((x * e[0] + y * e[1] + z * e[2]) / L2, 0, 1)
        return np.sqrt((x - e[0] * t) ** 2 + (y - e[1] * t) ** 2 + (z - e[2] * t) ** 2) - (ra + (rb - ra) * t)
    put((a + b) / 2, np.abs(e) / 2 + max(ra, rb), f, k, cut)


def path(pts, r0, r1, k=.02, cut=False, m=8):
    """Catmull-Rom tube."""
    P = np.array([pts[0], *pts, pts[-1]], float); S = []
    for i in range(1, len(P) - 2):
        for t in np.linspace(0, 1, m, endpoint=False):
            p0, p1, p2, p3 = P[i - 1:i + 3]
            S.append(.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    S.append(P[-2])
    for i in range(len(S) - 1):
        cap(S[i], S[i + 1], r0 + (r1 - r0) * i / len(S), r0 + (r1 - r0) * (i + 1) / len(S), k, cut)


def box(c, r, rnd=.02, k=.01, cut=False):
    def f(x, y, z):
        q = [np.abs(v - c[i]) - (r[i] - rnd) for i, v in enumerate((x, y, z))]
        return np.sqrt(sum(np.maximum(v, 0) ** 2 for v in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - rnd
    put(c, r, f, k, cut)


# body
ell((0, -.30, .30), (.27, .28, .30), .06)
ell((0, -.08, .50), (.25, .30, .34), .08, pitch=.9)
ell((0, .15, .68), (.28, .26, .32), .08)            # chest
cap((0, .12, .78), (0, .16, 1.12), .24, .21, .08)   # neck
ell((0, .20, .62), (.17, .20, .24), .06)
for g in (-1, 1):
    ell((g * .22, -.24, .27), (.12, .25, .25), .05, pitch=.5)       # haunch
    ell((g * .25, -.10, .08), (.09, .17, .08), .03)                 # hind foot
    for t in (-1, 0, 1): ell((g * .25 + t * .05, .06, .05), (.032, .05, .045), .012)
    ell((g * .19, .14, .66), (.12, .17, .22), .05)                  # shoulder
    cap((g * .20, .20, .60), (g * .19, .30, .12), .13, .095, .04)  # foreleg
    ell((g * .18, .36, .07), (.115, .14, .075), .03)                # paw
    for t in (-1.5, -.5, .5, 1.5): ell((g * .18 + t * .052, .47 - abs(t) * .015, .05), (.03, .06, .05), .01)
    # carved wing scrolls on haunch and shoulder
    for (cx, cy, cz, R) in ((.335, -.24, .30, .15), (.305, .13, .66, .10)):
        pts = [(g * (cx - .01), cy + R * (1 - i / 14) * math.cos(i * .7), cz + R * (1 - i / 14) * math.sin(i * .7)) for i in range(11)]
        path(pts, .016, .01, .012, m=3)
# tail
path([(0, -.52, .12), (0, -.60, .30), (0, -.56, .52), (0, -.46, .66), (0, -.40, .62)], .07, .04, .03)

# mane: smooth hood with flowing locks
ell((0, .10, 1.16), (.27, .24, .30), .06)
ell((0, .04, .98), (.27, .22, .22), .06)
for i in range(-5, 6):
    a = i * .42
    dx, dy = math.sin(a), -math.cos(a)
    path([(dx * .12, .12 + dy * .12, 1.42), (dx * .25, .10 + dy * .22, 1.22), (dx * .27, .06 + dy * .22, 1.0), (dx * .25, .02 + dy * .22, .80 + .03 * (i % 2))], .04, .025, .035, m=5)

# head
ell((0, .24, 1.24), (.22, .22, .20), .05)
ell((0, .44, 1.22), (.17, .17, .10), .04)            # muzzle
ell((0, .40, 1.30), (.08, .14, .08), .04, pitch=-.3)  # bridge
ell((0, .59, 1.27), (.075, .05, .05), .02)           # nose
ell((0, .36, .98), (.15, .17, .06), .04)             # lower jaw
for g in (-1, 1):
    ell((g * .13, .40, 1.17), (.09, .12, .08), .03)
    ell((g * .17, .30, 1.10), (.07, .12, .14), .04)  # cheek
    ell((g * .17, .14, 1.40), (.06, .035, .07), .02, yaw=g * .5)  # ear
    ell((g * .175, .17, 1.405), (.03, .03, .04), .01, cut=True)
# mouth
ell((0, .50, 1.075), (.14, .20, .075), .015, cut=True)
box((0, .52, 1.08), (.12, .15, .06), .03, .01, cut=True)
# lips
path([(-.19, .36, 1.10), (-.15, .50, 1.15), (0, .60, 1.17), (.15, .50, 1.15), (.19, .36, 1.10)], .028, .028, .015)
path([(-.17, .36, 1.07), (-.12, .48, 1.0), (0, .52, .99), (.12, .48, 1.0), (.17, .36, 1.07)], .024, .024, .015)
for g in (-1, 1):
    cap((g * .09, .52, 1.16), (g * .09, .53, 1.11), .022, .01, .005)
    cap((g * .10, .46, 1.0), (g * .10, .47, 1.05), .018, .008, .005)
for t in (-1, 0, 1): box((t * .035, .555, 1.14), (.014, .012, .018), .006, .004)
# tongue
ell((0, .46, 1.02), (.09, .12, .03), .01)
ell((0, .55, .95), (.095, .035, .11), .02, pitch=.2)
cap((0, .60, 1.0), (0, .585, .90), .008, .006, .008, cut=True)
# eyes and brows
for g in (-1, 1):
    ell((g * .10, .43, 1.32), (.06, .05, .045), .015, cut=True)
    ell((g * .10, .415, 1.315), (.042, .04, .036), .006)
    ell((g * .105, .455, 1.318), (.01, .01, .01), .004, cut=True)
    path([(g * .03, .47, 1.33), (g * .09, .46, 1.385), (g * .17, .40, 1.38), (g * .21, .32, 1.33)], .03, .022, .015)
    ell((g * .035, .635, 1.265), (.018, .02, .014), .006, cut=True)
    path([(g * .06, .60, 1.22), (g * .13, .55, 1.21), (g * .19, .46, 1.20)], .014, .01, .012)
# beard locks
for t in (-2, -1, 1, 2): path([(t * .06, .36, .95), (t * .08, .39, .87), (t * .07, .40, .80)], .03, .014, .015)
D = np.maximum(D, -Z - .01)

v, f, _, _ = measure.marching_cubes(D, 0, spacing=(STEP,) * 3)
v = v + lo_
# the real heads are broad and the bodies stocky
v[:, 0] *= 1.12 + .12 * np.clip((v[:, 2] - .8) / .3, 0, 1)
v[:, 2] *= .95
v[:, 1] *= -1  # Blender front is -y
f = f[:, ::-1]
B.reset()
hi = B.obj('hi', v, f, smooth=True)
bm = bmesh.new(); bm.from_mesh(hi.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(hi.data); bm.free()
hi.data.shade_smooth()
print('hi tris', len(f))
if os.environ.get('PREVIEW'):
    B.preview([hi], '/tmp/lion1.png', (2.2, -3.6, 1.6), (0, 0, .75))
    B.preview([hi], '/tmp/lion2.png', (0, -4.2, 1.0), (0, 0, .75))
    sys.exit()
lo = B.decimate(hi, 7000)
B.unwrap(lo, .006)
r = B.bake_mesh(hi, lo, 768, ext=.025, ao_dist=.35)
B.export_mesh(lo, f'{OUT}/lion.mesh')
ao = .25 + .75 * r['ao']
save_tile(TILES, 'lion', np.repeat((.5 * (.8 + .2 * r['ao']))[..., None], 3, 2), .55, r['normal'], ao, 1.)
