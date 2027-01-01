"""Night lighting of NTUC Centre fitted to photos from 2023-2026 (commons-204006557, -204006546, -143984608,
-204006942, -194956273, -146244452, -143514327). Light gathers in a few bands of one to three floors in the
middle and lower shaft, with short runs elsewhere and quiet floors under the sign. Lamps are near neutral
white; the spine and terrace columns are dimmed."""
import zlib
import numpy as np

# mix: 1 matches the photos, 0 returns toward the earlier even layout. 0.5 keeps about 30% of windows lit.
FIT = dict(mix=0.5, fit=1.0, gain=1.2, east=0.85, warm=0.19, spine=0.035, terrace=0.3, thin=0.4, gap=0.6, grid=1.2, body=0.014)
WAS = dict(gain=1.2, east=1.0, warm=0.19, spine=0.3, terrace=1.0, thin=0.1, gap=0.4, grid=1.0, body=0.0)


def val(k):
    return WAS[k] + (FIT[k] - WAS[k]) * FIT['mix'] if k in WAS else FIT[k]


# Lit share of each floor from the lobby up. Floors 10-13 hold the sky terrace on the bay face.
EAST = [0.3, 0.0, 0.2, 0.0, 0.45, 0.2, 0.0, 0.2, 0.75, 0.5,     # 0-9
        0.15, 0.0, 0.0, 0.15, 0.8, 0.6, 0.85, 0.15, 0.0, 0.15,  # 10-19
        0.25, 0.8, 0.6, 0.0, 0.15, 0.0, 0.35, 0.15, 0.0, 0.15,  # 20-29
        0.0, 0.12, 0.0]                                         # 30-32
# The faces toward Fullerton Road, where only the upper half shows above OUE Bayfront.
NORTH = [0.3, 0.0, 0.2, 0.0, 0.4, 0.2, 0.0, 0.2, 0.6, 0.3,
         0.0, 0.2, 0.0, 0.55, 0.25, 0.0, 0.2, 0.65, 0.35, 0.0,
         0.2, 0.0, 0.7, 0.45, 0.0, 0.2, 0.0, 0.55, 0.25, 0.0,
         0.35, 0.0, 0.2]


def share(side, k, was):
    p = NORTH if side == '-z' else EAST
    s = p[int(np.clip(k, 0, len(p) - 1))] * FIT['fit']
    # halfway keeps the bands and fills in part of the quiet floors, less on the bay face, which reads denser
    return min(1.0, s + (1 - FIT['mix']) * max(0.0, was - s) * (0.75 if side == '-z' else 0.5))


def row(name, side, k, width, scale=1.0, was=0.4):
    """Light along one floor of one face, as a function of position in metres, the floor's gain and its lamp warmth."""
    r = np.random.default_rng(zlib.crc32(f'{name}:{k}'.encode()))
    # neighbouring floors of a band share a zone and a lamp colour
    band = np.random.default_rng(zlib.crc32(f'{name}/{k // 3}'.encode()))
    zone, warm = band.random(), np.clip(band.normal(val('warm'), 0.1), 0, 0.8)
    level = min(1.0, share(side, k, was) * scale)
    n = max(1, round(width / 3.0)); cw = width / n
    on = np.zeros(n, np.float32)
    left = int(np.floor(level * n + r.uniform(0.15, 0.85)))
    b0 = r.uniform(0.85, 1.1)
    i = int(zone * n + r.integers(-1, 2)) % n
    busy = level > 0.4
    while left > 0:
        L = min(left, int(r.choice([3, 4, 5, 6]) if busy else r.choice([1, 2, 2, 3])))
        b = b0 * (r.uniform(0.85, 1.1) if busy else r.choice([0.75, 0.9, 1.0, 1.1]))
        for j in range(L):
            c = (i + j) % n
            if on[c] == 0 and left > 0: on[c] = b; left -= 1
        i = (i + L + int(r.integers(1, 3 if busy else max(3, n // 2)))) % n
    on *= r.choice([0.7, 0.9, 1.0, 1.05, 1.15], n).astype(np.float32)
    g = val('gain') * (1.0 if side == '-z' else val('east'))
    return (lambda x: on[np.minimum((x / cw).astype(int), n - 1)]), g, float(np.clip(warm + r.normal(0, 0.05), 0, 1))
