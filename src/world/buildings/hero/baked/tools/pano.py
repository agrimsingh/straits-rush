"""Stitches perspective captures of the surroundings into the equirectangular panorama read by ../runtime.ts.
  python pano.py views.json capdir out.png [width=1024] [gain=2.2]
Views need b, p, fov (horizontal degrees). Output stores sqrt(radiance / 4)."""
import sys, json, math
import numpy as np
import cv2


def stitch(views, capdir, W=1024, gain=2.2):
    H = W // 2
    az = ((np.arange(W) + .5) / W - .5) * 2 * math.pi; el = (.5 - (np.arange(H) + .5) / H) * math.pi
    az, el = np.meshgrid(az, el)
    D = np.stack([np.cos(el) * np.cos(az), np.sin(el), np.cos(el) * np.sin(az)], -1)
    acc = np.zeros((H, W, 3)); wt = np.zeros((H, W, 1))
    for v in views:
        im = cv2.imread(f"{capdir}/{v['name']}.jpg")
        if im is None: continue
        im = im[..., ::-1].astype(np.float32) / 255; h, w = im.shape[:2]
        b, p = math.radians(v['b']), math.radians(v['p']); t = math.tan(math.radians(v['fov']) / 2)
        f = np.array([math.sin(b) * math.cos(p), math.sin(p), -math.cos(b) * math.cos(p)]); r = np.array([math.cos(b), 0, math.sin(b)]); u = np.cross(r, f)
        z = D @ f; zz = np.maximum(z, 1e-3); x = (D @ r) / zz / t; y = (D @ u) / zz / (t * h / w)
        k = np.clip(1 - np.maximum(abs(x), abs(y)), 0, 1) * (z > 0); k = (k ** 2)[..., None]
        s = cv2.remap(im, ((x * .5 + .5) * w).astype(np.float32), ((.5 - y * .5) * h).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        acc += s * k; wt += k
    img = acc / np.maximum(wt, 1e-6); ok = wt[..., 0] > 1e-4
    rows = np.where(ok.mean(1) > .98)[0]; a, b = rows[0], rows[-1]
    for r0, r1, src in ((0, a, img[a:a + 6]), (b + 1, H, img[b - 6:b])):
        edge = cv2.GaussianBlur(src.mean(0, keepdims=True), (0, 0), sigmaX=20, sigmaY=.1)[0]
        img[r0:r1] = edge * .5 + edge.mean(0) * .5
    lin = np.where(img <= .04045, img / 12.92, ((img + .055) / 1.055) ** 2.4) * gain
    lin = lin / (1 + np.maximum(lin - 1.5, 0) * .5)
    return (np.sqrt(np.clip(lin / 4, 0, 1)) * 255 + .5).astype(np.uint8)


if __name__ == '__main__':
    a = sys.argv; o = stitch(json.load(open(a[1])), a[2], *( [int(a[4])] if len(a) > 4 else []))
    cv2.imwrite(a[3], o[..., ::-1])
