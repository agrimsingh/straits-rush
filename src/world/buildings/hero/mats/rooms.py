"""Grades rendered and photographed interiors into the square interior-mapping layers."""
import glob, os, json
import cv2
import numpy as np
import fetch, measure
from common import WORK, HIGH, lum, srgb, save, mean3, resize
from roomdefs import SHAPES, PHOTOS, RENDERED

R = int(os.environ.get('HERO_ROOM_RES', 1024 if HIGH else 512))
RAW = f'{WORK}/raw'


def read_hdr(p):
    a = cv2.imread(p, cv2.IMREAD_UNCHANGED)
    if a is None: raise RuntimeError(f'cannot read {p}')
    return np.nan_to_num(a[..., 2::-1].astype(np.float32))


def photo(i, yaw, shape):
    P = read_hdr(fetch.hdri(i, '4k')); PH, PW = P.shape[:2]
    W, H, D = shape
    n = R * 2
    c = (np.arange(n, dtype=np.float32) + .5) / n - .5
    x, y = np.meshgrid(c * W, -c * H)
    # hit point on the room box seen from one depth in front of the opening
    t = np.minimum(np.minimum(W / 2 / np.maximum(abs(x), 1e-6), H / 2 / np.maximum(abs(y), 1e-6)), 2.)
    hx, hy, hz = x * t, y * t, (t - 1) * D
    # the capture point sits inside the room, a little in front of its middle
    dz = hz - D * .25
    az = np.arctan2(hx, dz) / (2 * np.pi) + yaw / 360
    el = np.arctan2(hy, np.hypot(hx, dz))
    u = ((az % 1) * PW).astype(np.float32); v = ((.5 - el / np.pi) * PH).astype(np.float32)
    return cv2.remap(P, u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def tone(x):
    # linear below the knee, smooth shoulder above it; fixtures land near 1
    k = .6
    return np.where(x < k, x, k + (1 - k) * (1 - np.exp(-(x - k) / (1 - k))))


PHOTO = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'photostats.json')))
SHADER = 1.25  # contrast the hero shader adds on top of the layers


def expose(img, target):
    e = target / (lum(img).mean() + 1e-8)
    for _ in range(6): e *= target / (lum(tone(img * e)).mean() + 1e-8)
    return e


def seen(img):
    """Statistics of a layer as the hero shader shows it."""
    return measure.stats(srgb((np.maximum(img, 0) / .3) ** SHADER * .3))


def filmic(img, target, kind, v=None):
    """Grade a render so that, once shaded, its contrast and colour sit near those measured on photographs of such rooms in Singapore.
    With a variant index the target leans toward the one photograph that variant follows."""
    return filmic_fit(img, target, kind, v)[0]


def filmic_fit(img, target, kind, v=None):
    """filmic(), and the fitted grade as a function for other views of the same room."""
    ref = PHOTO[kind]
    if v is not None and 'each' in ref: ref = {k: ref[k] * (1 - t) + ref['each'][v][k] * t for k, t in (('contrast', .5), ('sat', .7))}
    top = np.percentile(lum(img), 99.9) * 4 + 1e-6
    img = np.minimum(img, top)
    m = img.reshape(-1, 3).mean(0) + 1e-6
    eps = 1e-5 * img.mean()

    def prep(img):
        img = img / (m / lum(m))  # the shader supplies colour temperature
        n = img.shape[0]
        l = lum(img) + eps
        g = np.log(l)
        # mid-scale contrast: contact shadows and the falloff around fittings
        mid = g - cv2.GaussianBlur(g, (0, 0), n / 40)
        fine = g - cv2.GaussianBlur(g, (0, 0), n / 300)
        return g + np.clip(mid, -1, 1) * .3 + np.clip(fine, -.5, .5) * .3, img / l[..., None]

    g, chroma = prep(img)
    n = img.shape[0]
    pivot = np.median(g)
    small = (slice(None, None, max(1, n // 256)),) * 2

    def make(c, sat, g, chroma):
        ch = np.maximum(1 + (chroma - 1) * sat, 0)
        return np.exp(pivot + (g - pivot) * c)[..., None] * ch

    c, sat = 1., 1.
    for _ in range(4):
        x = make(c, sat, g[small], chroma[small]); st = seen(tone(x * expose(x, target)))
        c = float(np.clip(c * (ref['contrast'] / (st['contrast'] + 1e-4)) ** .8, .75, 1.6))
        sat = float(np.clip(sat * (ref['sat'] / (st['sat'] + 1e-4)) ** .8, .6, 1.8))
    img = make(c, sat, g, chroma).astype(np.float32)
    bal = img.reshape(-1, 3).mean(0) / lum(img).mean()
    img = img / bal
    e = expose(img, target)

    def finish(img):
        glow = np.clip(img * e - 2, 0, 6)
        glow = cv2.GaussianBlur(glow, (0, 0), img.shape[0] / 90)
        return tone(img * e + glow * .12).astype(np.float32)
    return finish(img), lambda o: finish(make(c, sat, *prep(np.minimum(o, top))).astype(np.float32) / bal)


def grade(img, target):
    img = np.minimum(img, np.percentile(lum(img), 99.9) * 4 + 1e-6)
    m = img.reshape(-1, 3).mean(0) + 1e-6
    img = img / (m / lum(m)) ** .8  # the shader supplies colour temperature
    l = lum(img)
    # gentle local compression keeps deep corners readable by day
    g = np.log(l + 1e-4 * (l.mean() + 1e-6) + 1e-8)
    base = cv2.GaussianBlur(g, (0, 0), img.shape[0] / 12)
    img = img * np.exp((base.mean() - base) * .25)[..., None]
    l = lum(img)
    e = target / (l.mean() + 1e-8)
    for _ in range(6):
        out = tone(img * e)
        e *= target / (lum(out).mean() + 1e-8)
    glow = np.clip(img * e - 2, 0, 6)
    glow = cv2.GaussianBlur(glow, (0, 0), img.shape[0] / 90)
    return tone(img * e + glow * .12).astype(np.float32)


def main():
    os.makedirs(f'{WORK}/rooms', exist_ok=True)
    for f in glob.glob(f'{WORK}/rooms/*.png'): os.remove(f)
    missing = [f'{k}_{v}' for k in SHAPES for v in range(RENDERED[k]) if not os.path.exists(f'{RAW}/{k}_{v}.hdr')]
    if missing and not os.environ.get('HERO_PARTIAL'): raise SystemExit(f'missing renders: {missing}')
    fetch.pmap(lambda i: fetch.hdri(i, '4k'), sorted({p for l in PHOTOS.values() for p, _ in l}))
    sets, k = [], 0
    for kind, (W, H, D) in SHAPES.items():
        srcs = [f'{RAW}/{kind}_{v}.hdr' for v in range(RENDERED[kind])] + PHOTOS.get(kind, [])
        srcs = [q for q in srcs if not isinstance(q, str) or os.path.exists(q)]
        acc = np.zeros(3)
        for v, q in enumerate(srcs):
            img = read_hdr(q) if isinstance(q, str) else photo(*q, (W, H, D))
            img = filmic(img, .3, kind, v) if HIGH and kind in PHOTO else grade(img, .12 if kind == 'dark' else .3)
            img = resize(img, R)
            acc += img.reshape(-1, 3).mean(0) / len(srcs)
            save(srgb(img), f'{WORK}/rooms/{k:02}_{kind}.png'); k += 1
        sets.append(dict(name=kind, first=k - len(srcs), count=len(srcs), aspect=round(W / H, 3), depth=D,
                         avg=mean3(acc[None]), gain=1.0))
    json.dump(sets, open(f'{WORK}/rooms.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
