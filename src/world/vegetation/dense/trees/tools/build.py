"""Cut out, de-light and analyse whole-tree photographs for the photographic tree kit.
python build.py <srcdir> <outdir> [previewdir]
Writes <outdir>/kit.pack.bin, one archive holding albedo.ktx2 (colour, coverage in alpha), shape.ktx2 (normal xy, occlusion, and in alpha 0 for wood, 0.4 to 1 for leaves from dark crease to bright clump) trees.json and grain.jpg. Needs basisu 2.x."""
import base64, glob, json, os, re, struct, subprocess, sys, tempfile
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi

SRC, DEST = sys.argv[1:3]
OUT = tempfile.mkdtemp()
PRE = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(DEST, exist_ok=True)
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
blur = lambda x, s: cv2.GaussianBlur(x.astype(np.float32), (0, 0), s)
nblur = lambda x, w, s: blur(x * w, s) / np.maximum(blur(w, s), 1e-4)

PALMS = ('coco', 'kelapa', 'alex', 'adon', 'royal', 'palmyra', 'fan', 'cane', 'travel', 'dracaena')
# Leaf hue in CIELAB and relative brightness per kind; the rest share the default.
LOOK = {'coco': (114, 1.15), 'kelapa': (118, 1.1), 'grove': (124, 1.0), 'avenue': (126, 1.0), 'tall': (126, 1.0), 'gold': (130, 0.92), 'alex': (122, 1.1), 'adon': (122, 1.1), 'penda': (130, 0.85), 'bread': (124, 1.05), 'royal': (124, 1.1), 'cane': (120, 1.1), 'bamboo': (122, 1.0), 'full': (125, 1.0), 'fine': (125, 1.0), 'travel': (126, 1.1), 'ashoka': (130, 0.85),
        'mango': (128, 0.9), 'banyan': (128, 0.92), 'pistache': (122, 1.1), 'frangi': (126, 1.05), 'bodhi': (126, 1.05)}
ALBEDO = 0.075  # median linear luminance of leaves
CELL = 560      # longest side of a minor tree in the atlas
ATLAS = 4096
PAD = 8
# The four main broadleaf forms keep more resolution.
MINOR = {'khaya4', 'khaya3', 'small1', 'frangi3', 'full5', 'full10', 'gold1', 'mahogany1'}


def fill(img, w):
    dist, idx = ndi.distance_transform_edt(w < 0.5, return_indices=True)
    near = img[idx[0], idx[1]]
    d = blur(w, 10)
    far = np.dstack([blur(img[..., c] * w, 10) for c in range(img.shape[2])]) / np.maximum(d, 1e-3)[..., None]
    mean = img[w > 0.5].mean(0)
    k = np.clip(d * 8, 0, 1)[..., None]
    t = np.clip(dist / 6, 0, 1)[..., None]
    return near * (1 - t) + (far * k + mean * (1 - k)) * t


def key(im):
    edge = np.concatenate([im[:8].reshape(-1, 3), im[:, :8].reshape(-1, 3), im[:, -8:].reshape(-1, 3)])
    bg = np.median(edge, 0)
    k = im[..., 2] - np.maximum(im[..., 0], im[..., 1])
    kb = bg[2] - max(bg[0], bg[1])
    a = np.clip((kb * 0.72 - k) / (kb * 0.6), 0, 1).astype(np.float32)
    # Unmix the background, then clamp what blue is left.
    fg = np.clip((im - (1 - a[..., None]) * bg) / np.maximum(a, 0.3)[..., None], 0, 1)
    fg[..., 2] = np.minimum(fg[..., 2], np.maximum(fg[..., 1] * 0.8, np.minimum(fg[..., 0], fg[..., 1]) * 0.95))
    lab, n = ndi.label(a > 0.5)
    if n:
        size = ndi.sum(a > 0.5, lab, range(1, n + 1))
        a[np.isin(lab, 1 + np.nonzero(size < 12)[0])] = 0
    return fg.astype(np.float32), a


def slim(a, col, want=0.027):
    """Narrow a palm's bare trunk toward `want` of the tree's height."""
    H, W = a.shape
    m = a > 0.5
    width = m.sum(1).astype(float)
    mid = np.median(width[int(H * 0.75):int(H * 0.9)])
    k = want * H / max(mid, 1)
    if k >= 0.95: return a, col
    k = max(k, 0.6 if want < 0.03 else 0.75)
    start = int(H * 0.8)
    while start > H * 0.3 and width[start] < mid * 1.6: start -= 1
    xs = np.arange(W, dtype=np.float32)
    mx = np.tile(xs, (H, 1)); my = np.repeat(np.arange(H, dtype=np.float32)[:, None], W, 1)
    c = None
    for y in range(start, H):
        idx = np.nonzero(m[y])[0]
        if not len(idx): continue
        c = idx.mean() if c is None else 0.8 * c + 0.2 * idx.mean()
        t = min(1.0, (y - start) / (0.06 * H))
        mx[y] = c + (xs - c) / (1 + (k - 1) * t)
    return cv2.remap(a, mx, my, cv2.INTER_LINEAR), cv2.remap(col, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def process(path):
    name = os.path.basename(path)[:-4]
    kind = name.rstrip('0123456789')
    palm = kind in PALMS
    im = np.asarray(Image.open(path).convert('RGB'), np.float32) / 255
    fg, a = key(im)
    ys, xs = np.nonzero(a > 0.5)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    s = ((CELL if name in MINOR else 880) - 2 * PAD) / max(y1 - y0, x1 - x0)
    s = min(s, 1.0)
    W, H = int(round((x1 - x0) * s)), int(round((y1 - y0) * s))
    # Edge pixels borrow colour from the interior, which keeps fringes out.
    solid = ndi.binary_erosion(a > 0.97, iterations=1)
    thin = (a > 0.97) & ~ndi.binary_dilation(solid, iterations=3)
    col = fill(lin(fg), (solid | thin).astype(np.float32))[y0:y1, x0:x1]
    a = a[y0:y1, x0:x1]
    if kind in ('avenue', 'tall', 'full', 'fine'):
        a, col = slim(a, col, 0.036)
    if kind == 'fine':
        # Fine leaflets must survive the alpha test.
        a = np.clip(a * 1.2, 0, 1)
    if kind == 'kelapa':
        a, col = slim(a, col)
        # Fine leaflets must survive the alpha test.
        a = np.clip(a * 1.35, 0, 1)
    col = np.pad(cv2.resize(col, (W, H), interpolation=cv2.INTER_AREA), ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
    a = np.pad(cv2.resize(a, (W, H), interpolation=cv2.INTER_AREA), PAD)
    H, W = a.shape
    m = (a > 0.5).astype(np.float32)
    D = max(H, W)

    # Leaves against wood, flowers and pods.
    lab = cv2.cvtColor(enc(col).astype(np.float32), cv2.COLOR_RGB2LAB)
    ch = np.hypot(lab[..., 1], lab[..., 2])
    hue = np.degrees(np.arctan2(lab[..., 2], lab[..., 1]))
    leaf = ((hue > (84 if kind == 'kelapa' else 92)) & (hue < 175) & (ch > (5 if kind == 'kelapa' else 7))).astype(np.float32) * m
    leafS = np.clip(nblur(leaf, m, 1.5) * 1.3 - 0.1, 0, 1)
    if kind not in ('frangi', 'coco', 'kelapa', 'bamboo', 'cane', 'palmyra', 'fan', 'royal'):
        # Grey glints scattered through the crown belong to the leaves.
        around = nblur(leaf, m, D * 0.012)
        leafS = np.maximum(leafS, np.clip((around - 0.45) * 4, 0, 1))

    # Crown extent: rows where foliage is wide.
    rows = np.nonzero(m.sum(1) > 0)[0]
    top, bot = rows.min(), rows.max()
    foot = m[bot - int(0.04 * H):bot - 2]
    bx = float((foot.sum(0) * np.arange(W)).sum() / max(foot.sum(), 1))
    width = ndi.uniform_filter1d((leaf > 0.5).sum(1).astype(float), 9)
    crown_rows = np.nonzero(width > width.max() * (0.12 if palm else 0.18))[0]
    ctop, cbot = crown_rows.min(), crown_rows.max()
    cy_, cx_ = np.nonzero((leaf > 0.5) & (np.arange(H)[:, None] <= cbot))
    ccx, ccy = cx_.mean(), cy_.mean()
    rx = max(np.percentile(np.abs(cx_ - ccx), 97), 10)
    ry = max((cbot - ctop) / 2, 10)
    ccy = (ctop + cbot) / 2

    # De-light: take out most of the broad shading, keep clump and leaf contrast.
    L = col @ LUM
    lw = leaf
    broad = nblur(L, lw, D * 0.11)
    med = float(np.median(L[lw > 0.5]))
    gain = np.clip((med / np.maximum(broad, 1e-4)) ** 0.75, 0.55, 1.9)
    target_hue, bright = LOOK.get(kind, (127, 1.0))
    colL = col * (gain * ALBEDO * bright / med)[..., None]
    wood = m * (1 - leafS) > 0.6
    wmed = float(np.median(L[wood])) if wood.sum() > 50 else med
    wtarget = 0.13 if kind in ('royal', 'pistache', 'frangi', 'adon') or name in ('grove2', 'grove8') else 0.1 if kind == 'kelapa' else 0.09 if kind in ('alex', 'coco', 'bamboo', 'cane') else 0.06
    colW = col * np.clip(wtarget / wmed, 0.5, 2.5)
    out = colW * (1 - leafS[..., None]) + colL * leafS[..., None]

    # Bring leaf hue and chroma toward the reference photographs.
    lab2 = cv2.cvtColor(enc(out).astype(np.float32), cv2.COLOR_RGB2LAB)
    sel = lw > 0.5
    h2 = np.degrees(np.arctan2(lab2[..., 2], lab2[..., 1]))
    c2 = np.hypot(lab2[..., 1], lab2[..., 2])
    hm, cm = np.median(h2[sel]), np.median(c2[sel])
    nh = np.radians(target_hue + np.clip((h2 - hm + 180) % 360 - 180, -20, 20) * 0.6)
    nc = np.clip(c2 * np.clip(24 / cm, 0.6, 1.5), 12, 40)
    lab2[..., 1] = lab2[..., 1] * (1 - leafS) + nc * np.cos(nh) * leafS
    lab2[..., 2] = lab2[..., 2] * (1 - leafS) + nc * np.sin(nh) * leafS
    lab2[..., 0] = np.clip(lab2[..., 0] + (0.9 if kind in ('grove', 'avenue', 'tall', 'gold', 'full') else 0.9 if kind == 'fine' else 0.5) * (lab2[..., 0] - blur(lab2[..., 0], 1.2)), 0, 100)
    out = lin(np.clip(cv2.cvtColor(lab2, cv2.COLOR_LAB2RGB), 0, 1))

    # Form: an inflated crown carrying clump relief read from the photograph's mid-scale shading.
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    ex, ey = (xx - ccx) / rx, (yy - ccy) / ry
    dome = np.sqrt(np.clip(1 - ex ** 2 - ey ** 2, 0, 1))
    cover = blur(leaf, D * 0.03)
    dens = np.clip(cover / max(np.percentile(cover, 98), 1e-3), 0, 1)
    mid = nblur(np.log(L + 0.01), lw, D * 0.018)
    relief = mid - nblur(np.log(L + 0.01), lw, D * 0.07)
    relief = np.clip(relief / (relief[sel].std() + 1e-4), -2, 2) * np.clip(dens * 1.5, 0, 1)
    depth = blur(dome * (0.55 + 0.45 * dens) + 0.12 * relief * dome, D * 0.012)
    depth = np.clip(depth, 0, 1.2)

    # Normals from the inflated form plus finer relief.
    fine = nblur(np.log(L + 0.01), lw, D * 0.006)
    fine = (fine - nblur(np.log(L + 0.01), lw, D * 0.03)) / (fine[sel].std() + 1e-4)
    hgt = depth * rx * 0.8 + fine * D * 0.008
    gy, gx = np.gradient(hgt)
    nx = -gx * 0.5 + ex * 0.9
    ny = gy * 0.5 - ey * 0.9 + 0.15
    nz = np.full_like(nx, 0.75)
    # Trunks shade as cylinders.
    trunk = (yy > cbot) & (m > 0)
    if trunk.any() and kind not in ('bamboo', 'cane'):
        for r in range(cbot + 1, bot + 1):
            c = np.nonzero(m[r])[0]
            if len(c) > 2:
                u = np.clip((np.arange(W) - c.mean()) / max(len(c) / 2, 2), -1, 1)
                nx[r] = u; ny[r] = 0.1; nz[r] = np.sqrt(1 - u ** 2) + 0.3
    n = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
    nx, ny = nx / n, ny / n

    occ = np.clip(0.62 + 0.22 * relief + 0.25 * (0.5 - ey) * 0.6 + 0.15 * np.clip(ex ** 2 + ey ** 2, 0, 1), 0.25, 1)
    occ = np.where(yy > cbot, np.clip(0.55 + (yy - cbot) / (0.25 * H) * 0.45, 0, 1), occ)

    form = np.dstack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, occ, leafS]).astype(np.float32)

    # Creases between clumps guide where loose lobes are cut. Alpha: 0 wood, 0.4 to 1 leaf from crease to clump.
    crease = nblur(np.log(L + 0.01), lw, D * 0.01)
    crease = crease - nblur(np.log(L + 0.01), lw, D * 0.05)
    crease = np.clip(crease / (crease[sel].std() + 1e-4), -1.5, 1.5) / 1.5
    form[..., 3] = leafS * (0.7 + 0.3 * crease)

    # Coarse grid for building the mesh.
    G = 24
    gw, gh = (G, max(8, round(G * H / W))) if W >= H else (max(8, round(G * W / H)), G)
    small = lambda x: cv2.resize(x.astype(np.float32), (gw, gh), interpolation=cv2.INTER_AREA)
    cov = small(m)
    grid = np.dstack([np.clip(cov * 4, 0, 1), small(depth) / 1.2, small(dens), small(occ)])
    info = dict(name=name, kind=kind, palm=palm, w=W, h=H, base=bx / W, top=top / H, bottom=(bot + 1) / H,
                crown=[float(ccx / W), float(ccy / H), float(rx / W), float(ry / H)], clear=float(cbot / H),
                gw=gw, gh=gh, grid=(np.clip(grid, 0, 1) * 255).astype(np.uint8).ravel().tolist())
    rgba = np.dstack([enc(out), a])
    return info, rgba.astype(np.float32), form


# Only the photographs the layout uses.
used = set(re.findall(r"'([a-z]+\d+)'", open(os.path.join(os.path.dirname(__file__), '..', 'cast.ts')).read()))
items = [process(p) for p in sorted(glob.glob(f'{SRC}/*.jpg')) if os.path.basename(p)[:-4] in used]
items.sort(key=lambda t: -t[0]['h'] * t[0]['w'])

# Pack on a coarse occupancy grid, shrinking every tree a little until all fit one page.
Q = 16
def pack(items):
    occ_, placed, n = np.zeros((ATLAS // Q, ATLAS // Q), np.int32), [], ATLAS // Q
    for it in items:
        w, h = -(-it[0]['w'] // Q), -(-it[0]['h'] // Q)
        ii = np.pad(occ_.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        tot = ii[h:, w:] - ii[:-h, w:] - ii[h:, :-w] + ii[:-h, :-w]
        free = np.argwhere(tot == 0)
        if not len(free): return None
        gy_, gx_ = free[0]
        occ_[gy_:gy_ + h, gx_:gx_ + w] = 1
        placed.append((int(gx_ * Q), int(gy_ * Q), it))
    return placed

src_items, k = items, 1.0
while (placed := pack(items)) is None:
    k *= 0.97
    items = []
    for i, c, f in src_items:
        w, h = int(i['w'] * k), int(i['h'] * k)
        items.append((dict(i, w=w, h=h), cv2.resize(c, (w, h), interpolation=cv2.INTER_AREA), cv2.resize(f, (w, h), interpolation=cv2.INTER_AREA)))
for x, y, (i, _, _) in placed:
    i['page'] = 0
    i['rect'] = [x / ATLAS, y / ATLAS, i['w'] / ATLAS, i['h'] / ATLAS]
pages = [(None, placed)]


def mips(img, keep):
    """Halving chain; coverage is rescaled so crowns keep their density with distance."""
    chain, cur = [img], img
    target = (img[..., 3] > 0.5).mean()
    while cur.shape[0] > 1:
        n = cur.shape[0] // 2
        cur = cur.reshape(n, 2, n, 2, 4).mean((1, 3))
        o = cur.copy()
        if keep and n >= 4:
            lo, hi = 1.0, 3.0
            for _ in range(10):
                k = (lo + hi) / 2
                if (cur[..., 3] * k > 0.5).mean() < target: lo = k
                else: hi = k
            o[..., 3] = np.clip(cur[..., 3] * k, 0, 1)
        chain.append(o)
    return chain


def ktx(chain, dest, flags):
    n = chain[0].shape[0]
    hd = bytearray(128); hd[:4] = b'DDS '
    struct.pack_into('<7I', hd, 4, 124, 0x2100f, n, n, n * 4, 0, len(chain))
    struct.pack_into('<8I', hd, 76, 32, 0x41, 0, 32, 0xff, 0xff00, 0xff0000, 0xff000000)
    struct.pack_into('<I', hd, 108, 0x401008)
    with tempfile.TemporaryDirectory() as d:
        f = f'{d}/in.dds'
        open(f, 'wb').write(bytes(hd) + b''.join((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes() for c in chain))
        subprocess.run(['basisu', '-ktx2', '-quiet', '-no_stats', *flags, '-file', f, '-output_file', dest], check=True, stdout=subprocess.DEVNULL)


for p, (_, pg) in enumerate(pages):
    A = np.zeros((ATLAS, ATLAS, 4), np.float32); F = np.zeros((ATLAS, ATLAS, 4), np.float32)
    A[..., :3] = (0.25, 0.32, 0.18); F[...] = (0.5, 0.5, 0.7, 0.7)
    for x, y, (i, c, f) in pg:
        A[y:y + i['h'], x:x + i['w']] = c; F[y:y + i['h'], x:x + i['w']] = f
    ktx(mips(A, True), f'{OUT}/albedo.ktx2', ['-uastc', '-uastc_level', '0', '-uastc_rdo_l', '6.0'])
    ktx(mips(F, False)[1:], f'{OUT}/shape.ktx2', ['-uastc', '-uastc_level', '1', '-uastc_rdo_l', '5.0', '-linear'])
    if PRE:
        os.makedirs(PRE, exist_ok=True)
        k = (A[..., 3:] > 0.5).astype(np.float32)
        comp = A[..., :3] * k + np.array([0.78, 0.84, 0.9]) * (1 - k)
        Image.fromarray((np.clip(comp, 0, 1) * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(f'{PRE}/page{p}.jpg', quality=88)

for i, _, _ in items:
    i['grid'] = base64.b64encode(bytes(i['grid'])).decode()
json.dump(dict(pages=len(pages), size=ATLAS, trees=[i for i, _, _ in items]), open(f'{OUT}/trees.json', 'w'))
# Tileable close-up leaf grain for near crowns: luminance around mid grey.
det = f'{SRC}/detail/leaves2.jpg'
if os.path.exists(det):
    g = (lin(np.asarray(Image.open(det).convert('RGB'), np.float32) / 255) @ LUM)
    g = np.log(g + 0.01); g = g - blur(g, 60)
    n = 768; g = cv2.resize(g, (n, n), interpolation=cv2.INTER_AREA)
    w = np.minimum(np.arange(n), n - 1 - np.arange(n)) / (n * 0.2); w = np.clip(w, 0, 1); w = np.minimum(w[:, None], w[None])
    g = g * w + np.roll(g, (n // 2, n // 2), (0, 1)) * (1 - w)
    g = np.clip(0.5 + g / g.std() * 0.18, 0, 1)
    Image.fromarray((g * 255).astype(np.uint8)).save(f'{OUT}/grain.jpg', quality=88)
print(len(items), 'trees on', len(pages), 'pages')
root = os.path.abspath(os.path.join(os.path.dirname(__file__), *['..'] * 6))
subprocess.run(['node', f'{root}/scripts/assets/pack.mjs', 'create', OUT, f'{os.path.abspath(DEST)}/kit.pack.bin', '--mount=none', '--mode=whole', '--max-mb=32'], check=True)
