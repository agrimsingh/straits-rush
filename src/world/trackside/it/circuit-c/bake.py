# Packs generated material photographs into one stack of 512 px layers.
# python bake.py SRC_DIR OUT.webp
# Layers: 0 concrete, 1 parapet, 2 galvanised steel, 3 moulded plastic, 4 hedge, 5 fabric,
# 6-9 sponsor boards (two per layer), 10 race cues (two chevron boards, three braking boards),
# 11-12 more sponsor boards, 13-14 photographed faces of whole barrier units (four per layer).
import sys, cv2, numpy as np
src, out = sys.argv[1:3]
N = 512
def load(n): return cv2.imread(f'{src}/cc-{n}.jpg').astype(np.float32)
def fit(a, w=N, h=N): return cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
def wrap(a):
    a = fit(a); r = np.roll(a, (N // 2, N // 2), (0, 1))
    t = np.abs(np.linspace(-1, 1, N)); e = np.maximum(t[:, None], t[None, :])
    w = np.clip((0.97 - e) / 0.3, 0, 1)[..., None]
    return a * w + r * (1 - w)
def level(a, mean, k=1.0):
    g = a.mean(2, keepdims=True); m = g.mean()
    return np.clip(mean * (1 + k * (a / m - 1)), 0, 255)

def mute(a):
    a = fit(np.tile(a, (2, 2, 1))); g = a.mean(2, keepdims=True); return (g + (a - g) * 0.7) * 1.5

L = [level(wrap(load('concrete')), 170, 1.0), level(wrap(load('parapet')), 190, 0.8), level(wrap(load('galv')), 160, 1.0),
     level(wrap(load('foam')), 185, 0.8), mute(wrap(load('hedge'))), level(wrap(load('fabric')), 150, 1.2)]

def boards(n):
    a = load(n); H, W = a.shape[:2]; o = []
    for i in range(4):
        b = a[int(H * (i / 4 + 0.012)):int(H * ((i + 1) / 4 - 0.012)), int(W * 0.01):int(W * 0.99)]
        o.append(fit(b, N, N // 2))
    return o
B = boards('boards1') + boards('boards2')
# Pale grounds are held down so they sit in the floodlight.
for i, k in ((4, 0.72), (6, 0.82), (7, 0.72)): B[i] = B[i] * k
L += [np.vstack(B[i:i + 2]) for i in range(0, 8, 2)]

# Race cues drawn over the plastic grain.
grain = fit(load('foam')).mean(2, keepdims=True); grain = 0.9 + 0.1 * grain / grain.mean()
def chev(flip):
    c = np.full((256, 1024, 3), (30, 30, 200), np.float32)
    for i in range(5):
        x = 60 + i * 190
        pts = np.array([[x, 30], [x + 80, 30], [x + 170, 128], [x + 80, 226], [x, 226], [x + 90, 128]], np.int32)
        cv2.fillPoly(c, [pts], (235, 235, 235), cv2.LINE_AA)
    if flip: c = c[:, ::-1].copy()
    return c
cue = np.zeros((N, N, 3), np.float32)
cue[:128] = fit(chev(False), N, 128); cue[128:256] = fit(chev(True), N, 128)
for i, t in enumerate(['150', '100', '50']):
    c = np.full((256, 256, 3), 225, np.uint8)
    (tw, th), _ = cv2.getTextSize(t, cv2.FONT_HERSHEY_DUPLEX, 3.2, 12)
    cv2.putText(c, t, ((256 - tw) // 2, (256 + th) // 2), cv2.FONT_HERSHEY_DUPLEX, 3.2, (20, 20, 20), 12, cv2.LINE_AA)
    cue[256:, i * 170:(i + 1) * 170] = fit(c, 170, 256)
L.append(cue * grain)

def strips(n, cuts):
    a = load(n); H, W = a.shape[:2]; c = [int(H * x / 1024) for x in [0, *cuts, 1024]]
    return [a[c[i] + 6:c[i + 1] - 6, 8:W - 8] for i in range(4)]
B2 = [fit(b, N, N // 2) for b in strips('boards3', (257, 520, 770))]
L += [np.vstack(B2[i:i + 2]) for i in (0, 2)]
F = [level(fit(f, N, N // 4), 170, 1.1) for f in strips('faces', (252, 506, 769))]
G = strips('faces2', (260, 521, 770))
F += [level(fit(f, N, N // 4), 170, k) for f, k in zip(G[:3], (1.3, 1.3, 0.7))] + [fit(G[3], N, N // 4)]
L += [np.vstack(F[i:i + 4]) for i in (0, 4)]
cv2.imwrite(out, np.clip(np.vstack(L), 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 90])
