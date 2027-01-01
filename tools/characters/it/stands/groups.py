"""Builds 3D spectators from generated photographs of groups sitting shoulder to shoulder.

python groups.py SHEET_DIR OUT_DIR
Each group is levelled, cut into one piece per person along the edges between them, and every piece
becomes a closed shell. The part of a person hidden behind the neighbour in front is filled in.
groups.json lists per sheet the energy of each person left to right in the source (cls), flip and skip.
"""
import json, os, sys, zlib
import numpy as np, cv2
from PIL import Image
from scipy import ndimage

TPM = 160
W3 = np.array([0.2126, 0.7152, 0.0722], np.float32)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def key(img):
    f = img.astype(np.float32) / 255
    bg = np.median(np.concatenate([f[:20].reshape(-1, 3), f[-20:].reshape(-1, 3)]), 0)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    mag = (np.minimum(r, b * 1.6) - g) / (np.maximum(r, b) + 0.05)
    bm = (min(bg[0], bg[2] * 1.6) - bg[1]) / (max(bg[0], bg[2]) + 0.05)
    hue = (b - g) / (r - g + 0.05)
    bh = (bg[2] - bg[1]) / (bg[0] - bg[1] + 0.05)
    m = sm(bm * 0.4, bm * 0.7, mag) * sm(bh * 0.4, bh * 0.7, hue) < 0.5
    m = ndimage.binary_opening(m, iterations=1)
    lab, n = ndimage.label(m)
    sz = ndimage.sum(m, lab, range(1, n + 1))
    return np.isin(lab, 1 + np.nonzero(sz > 400)[0])


def measure(m, n, seated):
    H, W = m.shape
    ys, xs = np.nonzero(m)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    bot = np.where(m.any(0), H - 1 - np.argmax(m[::-1], 0), -1).astype(float)
    cols = np.arange(x0, x1 + 1); b = bot[cols]
    env = ndimage.maximum_filter1d(b, (x1 - x0) // n)
    sel = b > env - 15
    A = np.polyfit(cols[sel], b[sel], 1)
    A[0] = np.clip(A[0], -0.16, 0.16); A[1] = np.median(b[sel] - A[0] * cols[sel])
    X = np.arange(W); base = A[0] * X + A[1]
    r = int((base[(x0 + x1) // 2] - y0) * (0.045 if seated else 0.035))
    op = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) > 0
    hh = np.where(op.any(0), base - np.argmax(op, 0), 0)
    est = np.percentile(hh[hh > 0], 80)
    Y = base[None] - np.arange(H)[:, None]
    bx = np.nonzero((m & (Y > est * 0.5) & (Y < est * 0.72)).sum(0) > est * 0.08)[0]
    pitch = (bx.max() - bx.min()) / (n + 0.1)
    s = ndimage.gaussian_filter1d(hh, pitch * 0.08)
    cx, ht = [], []
    for i in range(n):
        c = bx.min() + pitch * (i + 0.55)
        lo, hi = int(c - pitch * 0.35), int(c + pitch * 0.35)
        j = lo + np.argmax(s[lo:hi] - 0.3 * np.abs(np.arange(lo, hi) - c))
        cx.append(j); ht.append(hh[j])
    cx, ht = np.array(cx, float), np.array(ht, float)
    # perspective shrinks the far end; fit a gentle trend and ignore outliers
    k = np.polyfit(cx, ht, 1)
    res = ht - np.polyval(k, cx)
    ok = np.abs(res) < 0.06 * ht.mean() + 1
    if ok.sum() >= 3: k = np.polyfit(cx[ok], ht[ok], 1)
    mid = cx.mean(); h = np.polyval(k, mid)
    k[0] = np.clip(k[0], -0.3 * h / (cx[-1] - cx[0]), 0.05 * h / (cx[-1] - cx[0]))
    return A, k[0], mid, h


def level(img, m, A, trend, mid, h):
    """Puts every foot on one line and every head at one scale."""
    H, W = m.shape
    X = np.arange(W, dtype=np.float32)
    base = A[0] * X + A[1]
    s = np.clip((h + trend * (X - mid)) / h, 0.8, 1.2)
    foot = int(h * 1.45) + 20
    OH = foot + 20
    up = (foot - np.arange(OH, dtype=np.float32))[:, None]
    my = (base[None] - up * s[None]).astype(np.float32)
    mx = np.repeat(X[None], OH, 0)
    img2 = cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    m2 = cv2.remap(m.astype(np.float32), mx, my, cv2.INTER_LINEAR, borderValue=0) > 0.5
    return img2, m2, foot


def centres(img, m, n, foot, ppm, seated):
    """Finds n evenly spread centres along the torso band, pulled toward heads."""
    H, W = m.shape
    Y = (foot - np.arange(H)) / ppm
    lo, hi = (0.65, 1.0) if seated else (1.05, 1.4)
    band = m[(Y > lo) & (Y < hi)]
    col = band.mean(0)
    bx = np.nonzero(col > 0.4)[0]
    x0, x1 = bx.min(), bx.max()
    pitch = (x1 - x0) / (n + 0.15)
    c0 = x0 + pitch * (np.arange(n) + 0.575)
    # heads: mass in the head band
    hl, hh = (1.08, 1.26) if seated else (1.5, 1.68)
    r = int(ppm * 0.05)
    op = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
    head = ndimage.gaussian_filter1d(op[(Y > hl) & (Y < hh)].mean(0), ppm * 0.04)
    out = []
    for c in c0:
        a, b = int(c - pitch * 0.3), int(c + pitch * 0.3)
        xs = np.arange(a, b)
        sc = head[a:b] - 1.2 * ((xs - c) / pitch) ** 2
        out.append(0.5 * c + 0.5 * xs[sc.argmax()])
    return np.array(out), pitch


def seams(img, m, cx, pitch, ppm, foot, seated):
    """Cuts between neighbours along strong edges and gaps."""
    H, W = m.shape
    lab = cv2.cvtColor(cv2.GaussianBlur(img, (5, 5), 0), cv2.COLOR_RGB2LAB).astype(np.float32)
    g = sum(np.abs(cv2.Sobel(lab[..., i], cv2.CV_32F, 1, 0, ksize=3)) + 0.5 * np.abs(cv2.Sobel(lab[..., i], cv2.CV_32F, 0, 1, ksize=3)) for i in range(3))
    g = np.clip(g / 120, 0, 1)
    Y = (foot - np.arange(H)) / ppm
    # knees reach forward, so the cut leans right low down
    lean = (1 - sm(0.5, 0.75, Y)) * 0.06 * ppm if seated else np.zeros(H)
    cost = np.where(m, 1.0 - 0.85 * g, 0.0).astype(np.float32)
    out = np.zeros((H, W), int)
    X = np.arange(W)[None]
    cuts = []
    for i in range(len(cx) - 1):
        c = (cx[i] + cx[i + 1]) / 2
        lo, hi = int(max(0, c - pitch * 0.4)), int(min(W, c + pitch * 0.45))
        w = hi - lo
        d = (np.arange(lo, hi)[None] - (c + lean[:, None])) / pitch
        C = cost[:, lo:hi] + 6 * d ** 2
        acc = C.copy(); back = np.zeros(C.shape, np.int8); ar = np.arange(w)
        for y in range(1, H):
            p = acc[y - 1]
            st = np.stack([np.r_[np.inf, p[:-1]] + 0.15, p, np.r_[p[1:], np.inf] + 0.15])
            a = st.argmin(0); acc[y] += st[a, ar]; back[y] = a - 1
        x = int(acc[-1].argmin()); path = np.zeros(H, int)
        for y in range(H - 1, -1, -1):
            path[y] = x + lo; x += int(back[y, x])
        cuts.append(path); out += X > path[:, None]
    return out, cuts


def clean(img, m):
    f = img.astype(np.float32)
    spill = np.maximum(np.minimum(f[..., 0], f[..., 2]) - f[..., 1], 0)
    near = 1 - sm(2, 10, ndimage.distance_transform_edt(m))
    cut = spill * np.maximum(near, 0.6)
    f[..., 0] -= cut; f[..., 2] -= cut
    img = np.clip(f, 0, 255).astype(np.uint8)
    inner = ndimage.binary_erosion(m, iterations=3)
    _, idx = ndimage.distance_transform_edt(~inner, return_indices=True)
    return img[idx[0], idx[1]]


def cloth(L, m, Y, X, seated):
    lo, hi = (0.62, 1.03) if seated else (0.98, 1.43)
    core = m & (Y > lo + 0.1) & (Y < hi - 0.08) & (np.abs(X + 0.03) < 0.1)
    if core.sum() < 30: return np.zeros(m.shape, np.float32), 0.1
    med = np.median(L[core], 0)
    y = max(float(med @ W3), 0.01)
    B = cv2.GaussianBlur(L, (5, 5), 0)
    yy = B @ W3
    cc = B / (B.sum(-1, keepdims=True) + 0.01); ch = med / (med.sum() + 0.01)
    dist = np.abs(cc - ch).sum(-1) + 0.06 * np.abs(np.log2((yy + 0.02) / (y + 0.02)))
    reg = m & (Y > lo - 0.04) & (Y < hi + 0.04)
    k = (1 - sm(0.09, 0.18, dist)) * reg
    return cv2.GaussianBlur(k.astype(np.float32), (5, 5), 0), y


def relief(m, Y, X, ppm, seated):
    d = ndimage.distance_transform_edt(m) / ppm
    R = np.clip(ndimage.gaussian_filter(ndimage.maximum_filter(d, size=max(3, int(ppm * 0.2))), ppm * 0.03), 0.03, 0.2)
    if seated:
        low = 1 - sm(0.55, 0.8, Y)
        c = np.clip(X, -0.15, 0.4) * (0.2 + 0.5 * low) + 0.12 * low
        cap = np.where(Y > 1.08, 0.11, np.where(Y > 0.62, 0.16, 0.12))
    else:
        c = np.clip(X, -0.2, 0.3) * 0.3
        cap = np.where(Y > 1.5, 0.11, np.where(Y > 0.9, 0.15, 0.12))
    c = ndimage.gaussian_filter(c, ppm * 0.05)
    rr = np.minimum(R, cap)
    t = np.sqrt(np.clip(1 - (1 - np.clip(d / rr, 0, 1)) ** 2, 0, 1)) * rr
    return c, ndimage.gaussian_filter(t, ppm * 0.012)


def shell(m, c, t, cell, back):
    H, W = m.shape
    gh, gw = int(np.ceil(H / cell)) + 1, int(np.ceil(W / cell)) + 1
    pad = np.zeros((gh * cell, gw * cell), bool); pad[:H, :W] = m
    on = pad.reshape(gh, cell, gw, cell).mean((1, 3)) > 0.02
    onp = np.pad(on, 1)
    cnt = onp[:-1, :-1].astype(int) + onp[1:, :-1] + onp[:-1, 1:] + onp[1:, 1:]
    vy, vx = np.nonzero(cnt)
    vid = -np.ones(cnt.shape, int); vid[vy, vx] = np.arange(len(vy))
    rim = cnt[vy, vx] < 4
    py, px = (vy * cell).astype(float), (vx * cell).astype(float)
    sy, sx = np.minimum(py, H - 1).astype(int), np.minimum(px, W - 1).astype(int)
    _, (my, mx) = ndimage.distance_transform_edt(~m, return_indices=True)
    uy, ux = my[sy, sx], mx[sy, sx]
    C = c[uy, ux]
    T = np.where(m[sy, sx] & ~rim, np.maximum(t[sy, sx], 0.02), 0.0)
    nv = len(vy)
    cy, cx = np.nonzero(on)
    a, b, cc, dd = vid[cy, cx], vid[cy, cx + 1], vid[cy + 1, cx + 1], vid[cy + 1, cx]
    F = np.concatenate([np.stack([a, dd, cc], 1), np.stack([a, cc, b], 1)])
    UV = np.stack([px, py], 1)
    def nrm(z, s):
        gy, gx = np.gradient(ndimage.gaussian_filter(z, 6) * 300)
        n = np.stack([-gx[uy, ux] * s, gy[uy, ux] * s, np.full(nv, s)], 1)
        return n / np.linalg.norm(n, axis=1, keepdims=True)
    if not back: return UV, C + T, nrm(c + t, 1.0), F, np.zeros(nv)
    F2 = np.concatenate([F, np.stack([a, cc, dd], 1) + nv, np.stack([a, b, cc], 1) + nv])
    return np.concatenate([UV, UV]), np.r_[C + T, C - T], np.concatenate([nrm(c + t, 1.0), nrm(c - t, -1.0)]), F2, np.r_[np.zeros(nv), np.ones(nv)]


def main():
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    cf = src + '/groups.json' if os.path.exists(src + '/groups.json') else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'groups.json')
    conf = json.load(open(cf))
    people = []
    for name, G in sorted(conf.items()):
        if G.get('skip'): continue
        img = np.asarray(Image.open(f'{src}/{name}.jpg').convert('RGB'))
        cls = G['cls']
        if G.get('flip'): img = img[:, ::-1].copy(); cls = cls[::-1]
        S = 'up' not in name
        n = len(cls)
        m = key(img)
        A, trend, mid, h = measure(m, n, S)
        img, m, foot = level(img, m, A, trend, mid, h)
        ppm = h / (1.28 if S else 1.7)
        cx, pitch = centres(img, m, n, foot, ppm, S)
        img = clean(img, m)
        lab, cuts = seams(img, m, cx, pitch, ppm, foot, S)
        H, W = m.shape
        Yg = ((foot - np.arange(H)) / ppm)[:, None] * np.ones((1, W))
        for i in range(n):
            pm = m & (lab == i)
            l2, k2 = ndimage.label(pm)
            sz = ndimage.sum(pm, l2, range(1, k2 + 1))
            pm = np.isin(l2, 1 + np.nonzero(sz > sz.max() * 0.08)[0])
            Xg = (np.arange(W)[None] - cx[i]) / ppm * np.ones((H, 1))
            ext = np.zeros_like(pm)
            if i < n - 1:
                # a little of the body carries on behind the next neighbour
                hid2 = m & (lab == i + 1)
                grow2 = ndimage.binary_dilation(pm, structure=np.array([[0, 0, 0], [1, 1, 0], [0, 0, 0]]), iterations=int(ppm * 0.05))
                ext = ndimage.binary_opening(grow2 & hid2 & (Yg > (0.6 if S else 0.95)) & (Yg < (0.98 if S else 1.4)), iterations=3) & hid2
            if i > 0:
                # fill in what the neighbour in front hides
                e = int(ppm * 0.09)
                hid = m & (lab == i - 1)
                grow = ndimage.binary_dilation(pm, structure=np.array([[0, 0, 0], [0, 1, 1], [0, 0, 0]]), iterations=e)
                body = (Yg > (0.35 if S else 0.5)) & (Yg < (1.02 if S else 1.42))
                ext = ext | (ndimage.binary_opening(grow & hid & body, iterations=3) & hid)
            full = pm | ext
            ys, xs = np.nonzero(full)
            y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
            P = 14
            sl = (slice(y0, y1 + 1), slice(x0, x1 + 1))
            pad = lambda a: np.pad(a, P)
            fm, vm, em = pad(full[sl]), pad(pm[sl]), pad(ext[sl])
            im = np.pad(img[sl], ((P, P), (P, P), (0, 0)))
            inner = ndimage.binary_erosion(vm, iterations=2)
            dist, idx = ndimage.distance_transform_edt(~inner, return_indices=True)
            fill = im[idx[0], idx[1]].astype(np.float32)
            soft = cv2.GaussianBlur(fill, (0, 0), ppm * 0.02)
            col = np.where(vm[..., None], im.astype(np.float32), soft * 0.75)
            far = sm(5, 20, dist)[..., None] * 0.7
            col = np.where(fm[..., None], col, fill * (1 - far) + np.array([50, 46, 44], np.float32) * far)
            Y = ((foot - (np.arange(fm.shape[0]) + y0 - P)) / ppm)[:, None] * np.ones((1, fm.shape[1]))
            X = ((np.arange(fm.shape[1]) + x0 - P - cx[i]) / ppm)[None] * np.ones((fm.shape[0], 1))
            people.append(dict(o=pad(m[sl]) | fm, id=f'{name}-{i}', g=name, i=i, n=n, S=S, cls=int(cls[i]), m=fm, v=vm, img=col, Y=Y, X=X, ppm=ppm,
                               u=(cx[i] - cx[0]) / ppm, q=(cx[-1] - cx[0]) / (n - 1) / ppm))

    AW = 2048
    x = y = rowh = 0
    for p in sorted(people, key=lambda p: -p['m'].shape[0] / p['ppm']):
        k = TPM / p['ppm']; h, w = p['m'].shape
        p['tw'], p['th'] = int(w * k) + 1, int(h * k) + 1
        if x + p['tw'] + 8 > AW: x, y, rowh = 0, y + rowh + 8, 0
        p['ax'], p['ay'] = x + 4, y + 4
        x += p['tw'] + 8; rowh = max(rowh, p['th'])
    AH = (y + rowh + 8 + 3) // 4 * 4
    atlas = np.zeros((AH, AW, 3), np.uint8)
    cl = np.zeros((AH, AW, 3), np.uint8); cl[..., 1] = int(2.5 / 4 * 255)
    verts, idx, meta = [], [], []
    nv = ni = 0
    for p in people:
        m, v, ppm, S, Y, X = p['m'], p['v'], p['ppm'], p['S'], p['Y'], p['X']
        f = p['img'] / 255
        L = (f ** 2.2).astype(np.float32)
        k, ref = cloth(L, v, Y, X, S)
        c, t = relief(m, Y, X, ppm, S)
        r, g, b = f[..., 0], f[..., 1], f[..., 2]
        warm = sm(0.03, 0.12, r - b) * sm(-0.02, 0.06, r - g)
        skin = warm * (1 - sm(0.45, 0.6, (r - b) / (r + 0.05))) * (1 - k)
        loudc = warm * (1 - skin) * sm(0.15, 0.4, r - b)
        lum0 = L @ W3
        # faces keep their colour; bare arms and legs are held back
        limb = 1 - sm(0.98 if S else 1.4, 1.1 if S else 1.52, Y)
        chroma = (f.max(-1) - f.min(-1))
        vivid = sm(0.25, 0.5, chroma) * (1 - skin)
        L = lum0[..., None] + (L - lum0[..., None]) * np.maximum(1 - (0.22 + 0.2 * limb) * skin - 0.2 * vivid - 0.3 * loudc, 0.3)[..., None]
        L = L * (1 + skin[..., None] * np.array([-0.04, 0.03, -0.02])) * (1 - (0.12 + 0.22 * limb) * skin - 0.1 * vivid - 0.15 * loudc)[..., None]
        lo, hi = (0.35, 0.85) if S else (0.45, 1.2)
        low = sm(lo, hi, Y)
        yy = (L @ W3)[..., None]
        L = yy + (L - yy) * (0.7 + 0.3 * low)[..., None]
        z = ndimage.gaussian_filter(c + t, ppm * 0.025) * ppm
        gy, gx = np.gradient(z)
        nrm = np.stack([-gx, gy, np.ones_like(z)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
        d = np.array([0.35, 0.8, 0.5]); d /= np.linalg.norm(d)
        form = np.clip(nrm @ d * 0.8 + 0.6, 0.55, 1.35)
        inner = ndimage.distance_transform_edt(v) / ppm
        outer = ndimage.distance_transform_edt(p['o']) / ppm
        rim = (0.85 + 0.15 * sm(0.0, 0.05, outer)) * (0.88 + 0.12 * sm(0.0, 0.05, inner))
        side = 0.8 + 0.2 * sm(-0.2, 0.1, X)
        s = ndimage.gaussian_filter(((0.35 + 0.65 * low) * form * rim * side).astype(np.float32), 1.5)
        yl = L @ W3
        lum = ndimage.gaussian_filter(yl, ppm * 0.05)
        s = s * np.clip(((yl + 0.03) / (lum + 0.03)) ** 0.3, 0.75, 1.35)
        det = np.clip(np.log2((lum0 + 0.02) / (ref + 0.02)) * 0.9 + np.log2(s / 0.9), -2.5, 1.5)
        img8 = (np.clip(L * s[..., None] * 1.05, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)
        tw, th, ax, ay = p['tw'], p['th'], p['ax'], p['ay']
        small = cv2.resize(img8, (tw, th), interpolation=cv2.INTER_AREA).astype(np.float32)
        small = np.clip(small * 1.6 - cv2.GaussianBlur(small, (0, 0), 1.2) * 0.6, 0, 255).astype(np.uint8)
        atlas[ay - 4:ay + th + 4, ax - 4:ax + tw + 4] = cv2.copyMakeBorder(small, 4, 4, 4, 4, cv2.BORDER_REPLICATE)
        al = cv2.GaussianBlur(ndimage.binary_erosion(m).astype(np.float32), (5, 5), 0)
        cs = np.stack([k * 255, (det + 2.5) / 4 * 255, al * 255], -1).astype(np.uint8)
        cl[ay:ay + th, ax:ax + tw] = cv2.resize(cs, (tw, th), interpolation=cv2.INTER_AREA)
        h, w = m.shape
        area = m.sum() / ppm ** 2
        hipy, necky = (0.55, 1.05) if S else (0.95, 1.45)
        lods = []
        for li, (tris, back) in enumerate(((360, True), (100, True), (45, False))):
            cell = max(3, int(round(np.sqrt(area / (tris / (5.0 if back else 2.5))) * ppm)))
            UV, Z, N, F, bk = shell(m, c, t, cell, back)
            px = (UV[:, 0] - w / 2) / ppm + X[0, w // 2] - (w / 2 - w // 2) / ppm
            py = Y[0, 0] - UV[:, 1] / ppm
            uv = np.stack([(ax + UV[:, 0] / w * tw) / AW, (ay + UV[:, 1] / h * th) / AH], 1)
            ao = (0.55 + 0.45 * sm(0.25 if S else 0.4, 0.95 if S else 1.35, py)) * np.where(bk > 0, 0.6, 1.0)
            rec = np.zeros(len(UV), dtype=[('p', '<f2', 4), ('uv', '<u2', 2), ('n', 'i1', 4), ('w', 'u1', 4)])
            rec['p'] = np.stack([px, py, Z, ao], 1)
            rec['uv'] = np.round(np.clip(uv, 0, 1) * 65535)
            rec['n'][:, :3] = np.round(N * 127)
            reach = np.maximum(sm(0.14, 0.28, px) * sm(hipy + 0.1, hipy + 0.25, py), sm(necky + 0.2, necky + 0.35, py))
            rec['n'][:, 3] = np.round(reach * 127)
            rec['w'][:, 0] = np.round(sm(hipy - 0.05, hipy + 0.25, py) * 255)
            rec['w'][:, 1] = np.round(sm(necky - 0.03, necky + 0.08, py) * (1 - sm(0.12, 0.2, np.abs(px))) * 255)
            verts.append(rec); idx.append((F + nv).astype('<u4').ravel()); lods.append([ni, len(F)])
            nv += len(UV); ni += F.size
        top = float(Y[v].max())
        meta.append(dict(id=p['id'], who=p['g'], i=p['i'], n=p['n'], u=round(float(p['u']), 3), q=round(float(p['q']), 3), sit=int(S), cls=p['cls'], kind='grp',
                         mo={0: 0, 1: 6, 2: 7}[p['cls']], h=round(min(top, 1.35 if S else 1.8), 3),
                         hip=[0, hipy, 0], neck=[0, necky, 0], piv=[[0.1, hipy + 0.35, 0], [0.1, hipy + 0.35, 0]], lods=lods, old=0))
    Image.fromarray(atlas).save(out + '/colour.jpg', quality=90)
    Image.fromarray(cl).save(out + '/cloth.png')
    zc = zlib.compressobj(9, zlib.DEFLATED, -15)
    open(out + '/stands.bin', 'wb').write(zc.compress(np.concatenate(verts).tobytes() + np.concatenate(idx).tobytes()) + zc.flush())
    json.dump(dict(v=2, nv=nv, ni=ni, size=[AW, AH], view=0.7, bodies=meta), open(out + '/stands.json', 'w'), separators=(',', ':'))
    print(len(meta), 'bodies', nv, 'verts', [int(np.mean([b['lods'][i][1] for b in meta])) for i in range(3)], 'atlas', AW, AH)


if __name__ == '__main__':
    main()
