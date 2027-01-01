# Packs the extra generated photographs used around the rest of the lap. The layers follow those of kit.webp.
# python bake2.py SRC_DIR OUT.webp
# Layers: 0-3 sponsor boards (two per layer), 4-5 faces of whole units (four per layer), 6 race cues.
import sys, cv2, numpy as np
src, out = sys.argv[1:3]
N = 512
def load(n): return cv2.imread(f'{src}/cc-{n}.jpg').astype(np.float32)
def fit(a, w=N, h=N): return cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
def level(a, mean, k=1.0):
    g = a.mean(2, keepdims=True); m = g.mean()
    return np.clip(mean * (1 + k * (a / m - 1)), 0, 255)
def calm(a, k, sat=1.0):
    m = a.reshape(-1, 3).mean(0); a = m + (a - m) * k; g = a.mean(2, keepdims=True)
    return g + (a - g) * sat
def strips(n, cuts):
    a = load(n); H, W = a.shape[:2]; c = [int(H * x / 1024) for x in [0, *cuts, 1024]]
    return [a[c[i] + 8:c[i + 1] - 8, 8:W - 8] for i in range(4)]

B = [fit(b, N, N // 2) for b in strips('boards4', (255, 510, 764)) + strips('boards6', (260, 522, 770))]
for i, (k, s) in enumerate([(0.95, 0.9), (0.8, 1), (0.95, 0.9), (1.1, 0.9), (0.8, 1), (1.2, 1), (0.85, 0.8), (1.25, 1)]):
    g = B[i].mean(2, keepdims=True); B[i] = (g + (B[i] - g) * s) * k
L = [np.vstack(B[i:i + 2]) for i in range(0, 8, 2)]

F = [fit(f, N, N // 4) for f in strips('faces3', (255, 504, 753)) + strips('faces4', (239, 511, 767))]
F[0] = level(F[0], 170, 0.9)
F[1] = calm(F[1], 0.6) * 0.85
F[2] = calm(F[2], 0.35, 1.25) * np.array([0.7, 0.7, 1.05])
F[3] = level(F[3], 170, 0.9)
F[4] = F[4] * 0.8
F[5] = calm(F[5], 0.6, 0.9) * 1.1
F[6] = calm(F[6], 0.6) * 1.05
F[7] = calm(F[7], 0.5, 1.3) * np.array([0.65, 0.65, 1.1])
L += [np.vstack(F[i:i + 4]) for i in (0, 4)]

grain = fit(load('foam')).mean(2, keepdims=True); grain = 0.9 + 0.1 * grain / grain.mean()
def chev(flip):
    c = np.full((256, 1024, 3), (222, 222, 222), np.float32)
    for i in range(4):
        x = 50 + i * 240
        pts = np.array([[x, 28], [x + 105, 28], [x + 205, 128], [x + 105, 228], [x, 228], [x + 100, 128]], np.int32)
        cv2.fillPoly(c, [pts], (28, 28, 190), cv2.LINE_AA)
    return c[:, ::-1].copy() if flip else c
cue = np.zeros((N, N, 3), np.float32)
cue[:128] = fit(chev(False), N, 128); cue[128:256] = fit(chev(True), N, 128)
for i, t in enumerate(['150', '100', '50']):
    c = np.full((256, 256, 3), 225, np.uint8)
    cv2.rectangle(c, (8, 8), (247, 247), (30, 30, 180), 10)
    (tw, th), _ = cv2.getTextSize(t, cv2.FONT_HERSHEY_DUPLEX, 2.7, 11)
    cv2.putText(c, t, ((256 - tw) // 2, (256 + th) // 2), cv2.FONT_HERSHEY_DUPLEX, 2.7, (20, 20, 20), 11, cv2.LINE_AA)
    cue[256:, i * 170:(i + 1) * 170] = fit(c, 170, 256)
L.append(cue * grain)
cv2.imwrite(out, np.clip(np.vstack(L), 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 90])
