"""Tableware and food for the diners' tables, cut from the generated overhead sheets f0.jpg and f1.jpg."""
import numpy as np, cv2
from scipy import ndimage as ndi
from mesh import Mesh, lathe, slab, rod, blob

TILE = 128
# Which cells of the two sheets are bowls; the rest are plates.
BOWLS = {2, 3, 5, 9, 13, 15, 18}
# Menus by cell.
MENU = {
    'hawker': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 25],
    'satay': [11, 2, 4, 6, 11, 9, 13, 10, 1, 0, 3, 5, 7, 15, 14, 8],
    'share': [20, 22, 23, 26, 27, 31, 11],
    'dine': [28, 29, 30, 6, 2, 4, 9, 0],
    'feast': [21, 21, 23, 24, 20, 22, 31, 27],
    'street': [0, 1, 2, 3, 4, 5, 8, 9, 11, 12, 14, 15, 17, 26],
    'cafe': [25, 28, 29, 30, 4, 0, 2, 1, 9, 6],
}
SWATCH = dict(white=(0.84, 0.83, 0.8), cream=(0.82, 0.76, 0.62), blue=(0.55, 0.66, 0.76), red=(0.6, 0.18, 0.14), green=(0.36, 0.52, 0.42),
              dark=(0.16, 0.15, 0.15), brown=(0.36, 0.22, 0.16), teal=(0.2, 0.4, 0.4), maroon=(0.45, 0.16, 0.14), navy=(0.18, 0.26, 0.4),
              kopi=(0.42, 0.27, 0.16), teh=(0.58, 0.45, 0.33), lime=(0.7, 0.68, 0.48), orange=(0.74, 0.5, 0.24), cola=(0.2, 0.09, 0.06),
              beer=(0.8, 0.58, 0.18), foam=(0.9, 0.88, 0.82), bottle=(0.2, 0.3, 0.14), water=(0.62, 0.72, 0.78), chilli=(0.65, 0.14, 0.08),
              soy=(0.16, 0.08, 0.05), broth=(0.62, 0.5, 0.32), wood=(0.7, 0.56, 0.38), tissue=(0.7, 0.78, 0.84), pink=(0.82, 0.62, 0.64),
              bag=(0.72, 0.2, 0.2), bag2=(0.86, 0.85, 0.82), rice=(0.88, 0.86, 0.8), steel=(0.6, 0.6, 0.6), black=(0.1, 0.1, 0.11))
NAMES = list(SWATCH)
SW = 100  # chart id of the swatches; dishes use 101 + cell


def sw(name):
    i = NAMES.index(name); return (4 + 8 * (i % 16), 4 + 8 * (i // 16))


def cut(path):
    """Sixteen dishes from a 4 by 4 sheet, each cropped to its rim."""
    img = cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
    H, W = img.shape[:2]; out = []
    bg = np.median(np.concatenate([img[:6].reshape(-1, 3), img[:, :6].reshape(-1, 3)]), 0)
    for i in range(16):
        y0, x0 = (i // 4) * H // 4, (i % 4) * W // 4
        c = img[y0:y0 + H // 4, x0:x0 + W // 4]
        m = ndi.binary_fill_holes(ndi.binary_opening(np.abs(c - bg).max(-1) > 0.09, iterations=3))
        lab, n = ndi.label(m); m = lab == 1 + np.argmax(ndi.sum(m, lab, range(1, n + 1)))
        # Robust extent: rows and columns that are well filled ignore stray skewers.
        ys, xs = np.where(m.sum(1) > 0.25 * m.sum(1).max())[0], np.where(m.sum(0) > 0.25 * m.sum(0).max())[0]
        cy, cx, r = (ys[0] + ys[-1]) / 2, (xs[0] + xs[-1]) / 2, 0.25 * (ys[-1] - ys[0] + xs[-1] - xs[0])
        A = np.float32([[TILE / 2 / r, 0, TILE / 2 - cx * TILE / 2 / r], [0, TILE / 2 / r, TILE / 2 - cy * TILE / 2 / r]])
        t = cv2.warpAffine(c, A, (TILE, TILE), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
        yy, xx = np.mgrid[:TILE, :TILE] - TILE / 2 + 0.5; d = np.hypot(xx, yy) / (TILE / 2)
        rim = np.median(t[(d > 0.86) & (d < 0.95)], 0)
        t[d > 0.97] = rim
        l = (t @ np.float32([0.3, 0.59, 0.11]))[..., None]
        t = l + (t - l) * 0.92
        t = np.where(t > 0.75, 0.75 + (t - 0.75) * 0.6, t)
        out.append((np.clip(t, 0, 1).astype(np.float32), rim))
    return out


class Kit(Mesh):
    def put(s, g, col, at=(0, 0, 0), ao=1.0):
        s.add(g[0] + np.asarray(at, float), g[1], g[2], sw(col), SW, 0, ao)

    def turn(s, prof, n, col, at=(0, 0, 0), ao=1.0):
        V, T, N, _ = lathe(prof, n, at)
        s.add(V, T, N, sw(col), SW, 0, ao * (0.7 + 0.3 * np.clip((V[:, 1] - at[1]) / 0.03, 0, 1)))

    def top(s, cell, prof, n, R, at=(0, 0, 0), rot=0.0, bump=None):
        V, T, N, D = lathe(prof, n, at)
        if bump is not None:
            u = D / R; h = bump(u); V = V + np.c_[np.zeros(len(V)), h, np.zeros(len(V))]
            e = 0.08; gx = (bump(u + [e, 0]) - bump(u - [e, 0])) / (2 * e * R); gz = (bump(u + [0, e]) - bump(u - [0, e])) / (2 * e * R)
            N = N + np.c_[-gx, np.zeros(len(V)), -gz] * 0.6
        c, sn = np.cos(rot), np.sin(rot)
        u = (D @ np.array([[c, sn], [-sn, c]])) / R
        s.add(V, T, N, TILE / 2 + u * (TILE / 2 - 2), 101 + cell)


def relief(img):
    """Height of the food, guessed from how far it departs from the rim colour."""
    yy, xx = np.mgrid[:TILE, :TILE] - TILE / 2 + 0.5; d = np.hypot(xx, yy) / (TILE / 2)
    rim = np.median(img[(d > 0.86) & (d < 0.95)], 0)
    h = np.clip(np.abs(img - rim).max(-1) * 4, 0, 1) * np.clip((0.9 - d) / 0.3, 0, 1)
    h = cv2.GaussianBlur(h.astype(np.float32), (0, 0), 7)
    h = h / max(h.max(), 1e-3)
    return lambda u: ndi.map_coordinates(h, [(u[:, 1] * 0.5 + 0.5) * (TILE - 1), (u[:, 0] * 0.5 + 0.5) * (TILE - 1)], order=1, mode='nearest')


def dish(K, dishes, cell, lod, at=(0, 0, 0), R=None, rot=0.0):
    """Adds one serving and returns the height of its food."""
    img, rim = dishes[cell]; n = (14, 8, 6)[lod]
    side = 'white' if rim.mean() > 0.6 and np.ptp(rim) < 0.12 else 'red' if rim[0] > rim[2] + 0.25 and rim[1] < 0.5 else 'cream' if rim[0] > rim[2] + 0.12 else 'blue' if rim[2] > rim[0] + 0.05 else 'steel' if rim.mean() < 0.6 else 'white'
    if cell in BOWLS:
        R = R or 0.105; h = R * 0.75
        K.turn([(R * 0.5, 0), (R * 0.82, h * 0.45), (R, h)] if lod == 0 else [(R * 0.55, 0), (R, h)], n, side, at)
        K.top(cell, [(R, h), (R * 0.8, h * 0.86), (0, h * 0.95)] if lod == 0 else [(R, h), (0, h * 0.92)], n, R, at, rot)
        return h * 0.92
    R = R or 0.125; h = 0.026
    K.turn([(R * 0.7, 0), (R, h)], n, side, at)
    f = relief(img); amp = R * 0.45
    prof = [(R, h), (R * 0.72, h * 0.8), (R * 0.4, h * 0.8), (0, h * 0.8)] if lod == 0 else [(R, h), (R * 0.55, h), (0, h)] if lod == 1 else [(R, h), (0, h + amp * 0.8)]
    K.top(cell, prof, n, R, at, rot, (lambda u: amp * f(u)) if lod < 2 else None)
    return h + amp * 0.6


def drink(K, kind, lod, at):
    n = (8, 6, 4)[lod]
    if kind == 'mug':
        K.turn([(0.032, 0), (0.042, 0.085)], n, 'white', at); K.turn([(0.042, 0.085), (0, 0.075)], n, 'kopi', at)
        if lod == 0: K.put(slab((0.05, 0.02, 0), 0.02, 0.045, 0.012), 'white', at)
    elif kind == 'bottle':
        K.turn([(0.034, 0), (0.034, 0.14), (0.014, 0.19), (0.013, 0.24), (0, 0.24)] if lod == 0 else [(0.034, 0), (0.03, 0.15), (0, 0.24)], n, 'bottle', at)
    elif kind == 'water':
        K.turn([(0.033, 0), (0.033, 0.16), (0.015, 0.21), (0, 0.22)] if lod == 0 else [(0.033, 0), (0.02, 0.21), (0, 0.21)], n, 'water', at)
    else:
        K.turn([(0.027, 0), (0.036, 0.115)], n, kind, at); K.turn([(0.036, 0.115), (0, 0.11)], n, 'foam' if kind == 'beer' else kind, at)
        if lod == 0 and kind != 'beer': K.put(rod((0, 0.1, 0), (0.02, 0.17, 0.01), 0.004, 0.004, 3), 'white', at)


def small(K, col, lod, at, R=0.04, h=0.025):
    n = (8, 6, 4)[lod]
    K.turn([(R * 0.6, 0), (R, h)], n, 'white', at); K.turn([(R, h), (0, h * 0.8)], n, col, at)


def tray(K, col, lod):
    K.put(slab((0, 0, 0), 0.42, 0.018, 0.31, 0.04 if lod == 0 else 0), col, ao=0.9)
    return 0.018


DRINKS = ['kopi', 'teh', 'lime', 'orange', 'cola', 'mug', 'water', 'mug', 'mug', 'kopi']
TRAYS = ['dark', 'brown', 'teal', 'maroon', 'navy', 'green']


def build(folder):
    """Returns the charts and the props. A prop's origin is on the table under its main dish; -z faces the diner."""
    dishes = cut(folder + '/f0.jpg') + cut(folder + '/f1.jpg')
    pal = np.zeros((16, 128, 3), np.float32)
    for i, k in enumerate(NAMES): pal[(i // 16) * 8:(i // 16) * 8 + 8, (i % 16) * 8:(i % 16) * 8 + 8] = SWATCH[k]
    charts = {SW: pal, **{101 + i: d[0] for i, d in enumerate(dishes)}}
    rng = np.random.default_rng(7); props = []

    def prop(kind, make):
        levels = []
        for lod in range(3):
            K = Kit(); h = make(K, lod); levels.append(K.done())
        props.append(dict(kind=kind, h=round(float(h), 3), levels=levels))

    for menu, count in (('hawker', 20), ('satay', 16)):
        for i in range(count):
            cell = MENU[menu][i % len(MENU[menu])]
            # Lau Pa Sat lays its own trays.
            tc = TRAYS[rng.integers(6)] if rng.random() < 0.75 and menu == 'hawker' else None
            dk = DRINKS[rng.integers(len(DRINKS))]; side = rng.integers(3); rot = rng.uniform(0, 6.28)
            def make(K, lod, cell=cell, tc=tc, dk=dk, side=side, rot=rot):
                y = tray(K, tc, lod) if tc else 0.0
                h = dish(K, dishes, cell, lod, (-0.05, y, 0), rot=rot)
                if lod < 2: drink(K, dk, lod, (0.145, y, 0.07))
                if lod == 0:
                    if side == 0: small(K, 'chilli', lod, (0.14, y, -0.08))
                    elif side == 1: small(K, 'broth', lod, (0.14, y, -0.07), 0.055, 0.045)
                    else: K.put(slab((0.14, y, -0.08), 0.08, 0.025, 0.05), 'tissue')
                return y + h
            prop(menu, make)
    for i, cell in enumerate(MENU['dine']):
        dk = ['beer', 'lime', 'cola', 'orange', 'water', 'beer', 'teh', 'mug'][i]; rot = rng.uniform(0, 6.28)
        def make(K, lod, cell=cell, dk=dk, rot=rot, i=i):
            h = dish(K, dishes, cell, lod, (0, 0, 0), R=0.11 if cell in BOWLS else 0.135, rot=rot)
            if lod < 2: drink(K, dk, lod, (-0.19, 0, 0.1))
            if lod == 0 and i % 2: K.put(rod((0.16, 0.006, -0.1), (0.16, 0.006, 0.08), 0.007, 0.007, 3), 'steel')
            return h
        prop('dine', make)
    for cell in (0, 4, 7, 14, 16, 19, 1, 20):
        rot = rng.uniform(0, 6.28)
        prop('side', lambda K, lod, cell=cell, rot=rot: dish(K, dishes, cell, lod, R=0.115, rot=rot))
    for menu in ('share', 'feast'):
        for cell in MENU[menu]:
            rot = rng.uniform(0, 6.28)
            prop(menu, lambda K, lod, cell=cell, rot=rot: dish(K, dishes, cell, lod, R=0.13 if menu == 'share' else 0.16, rot=rot))
    for i, dk in enumerate(['beer', 'kopi', 'lime', 'mug', 'orange', 'teh']):
        def make(K, lod, dk=dk, i=i):
            drink(K, dk, lod, (0, 0, 0))
            if lod < 2 and i % 2 == 0: K.put(slab((0.1, 0, -0.02), 0.075, 0.01, 0.15), 'black')
            if lod < 2 and i == 1: small(K, 'rice', lod, (0.12, 0, 0.03), 0.07, 0.02)
            return 0.1
        prop('drink', make)
    # Things left between the dishes.
    extras = [lambda K, l: K.put(slab((0, 0, 0), 0.11, 0.07, 0.11), 'tissue'),
              lambda K, l: (drink(K, 'bottle', l, (0, 0, 0)), drink(K, 'bottle', l, (0.09, 0, 0.04))),
              lambda K, l: K.put(blob((0, 0.09, 0), (0.1, 0.1, 0.08), (8, 6, 4)[l], (4, 3, 2)[l], 0.8), 'bag'),
              lambda K, l: K.put(blob((0, 0.08, 0), (0.11, 0.09, 0.08), (8, 6, 4)[l], (4, 3, 2)[l], 0.8), 'bag2'),
              lambda K, l: [small(K, 'white', l, (0, 0.02 * j, 0), 0.07, 0.05) for j in range(3 if l == 0 else 1)],
              lambda K, l: (drink(K, 'water', l, (0, 0, 0)), K.put(slab((0.1, 0, 0), 0.08, 0.025, 0.05), 'pink'))]
    for f in extras: prop('extra', lambda K, lod, f=f: (f(K, lod), 0.1)[1])
    # Compact settings for small tables.
    for menu, drinks in (('street', ['kopi', 'teh', 'lime', 'beer', 'mug', 'cola']), ('cafe', ['mug', 'kopi', 'orange', 'mug', 'lime', 'teh'])):
        for i, cell in enumerate(MENU[menu]):
            dk = drinks[i % len(drinks)]; rot = rng.uniform(0, 6.28)
            def make(K, lod, cell=cell, dk=dk, rot=rot, i=i):
                h = dish(K, dishes, cell, lod, (-0.03, 0, 0), R=0.105 if cell in BOWLS else 0.125, rot=rot)
                if lod < 2: drink(K, dk, lod, (0.15, 0, 0.06))
                if lod == 0 and i % 2 == 0: small(K, 'chilli' if menu == 'street' else 'broth', lod, (0.14, 0, -0.05), 0.04, 0.03)
                return h
            prop(menu, make)
    return charts, props
