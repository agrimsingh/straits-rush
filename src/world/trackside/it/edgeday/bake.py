# Packs generated photographs of barrier faces and boards into one atlas for the daytime race edges.
# python bake.py SRC_DIR OUT.webp
# Grid of 4 x 12 cells, 512 x 170 px each (stored for 4:1 faces), read row by row:
#  0-7   muted sponsor boards
#  8-14  precast faces (pale, pale scuffed, warm grey, grey, pale streaked, grey, grey)
#  17-18 belting (off-white, muted red)   23 tyre tread
#  24-25 chevrons (right, left)   26 braking boards 150, 100, 50
#  27    single chevrons (right, left)
# Below row 10 sit the wear masks the shared kit shader reads.
import sys, cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont
src, out = sys.argv[1:3]
W, H, CW, CH = 2048, 2048, 512, 170

def load(n): return cv2.imread(f'{src}/{n}.jpg').astype(np.float32)
def fit(a, w=CW, h=CH): return cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
def strips(n, cuts, m=6):
    a = load(n); h, w = a.shape[:2]; c = [int(h * x / 1024) for x in [0, *cuts, 1024]]
    return [a[c[i] + m:c[i + 1] - m, 8:w - 8] for i in range(4)]
def grade(a, k=1.0, sat=1.0, con=1.0):
    m = a.reshape(-1, 3).mean(0); a = m + (a - m) * con; g = a.mean(2, keepdims=True)
    return (g + (a - g) * sat) * k
def level(a, mean, con=1.0):
    return grade(a, mean / a.mean(), 0.6, con)

C = [None] * 48
b1 = strips('ed-boards1', (255, 511, 761)); b2 = strips('ed-boards2', (255, 515, 761))
b4 = strips('ed-boards4', (256, 514, 765)); b6 = strips('cc-boards6', (260, 522, 770), 8)
# Held-down colour so the boards sit quietly against the street.
for i, (f, k) in enumerate([(b1[1], .88), (b1[0], 1.0), (b2[3], .95), (b1[2], 1.1), (b4[0], .86), (b2[2], 1.0), (b6[0], .88), (b1[3], 1.0)]):
    C[i] = grade(fit(f), k, .65)

w = strips('ed-walls2', (254, 511, 769)); w1 = strips('ed-walls', (256, 514, 769))
f1 = strips('cc-faces', (252, 506, 769)); f2 = strips('cc-faces2', (260, 521, 770))
for i, (f, m, c) in enumerate([(w[0], 190, 1.6), (w[1], 186, .9), (w[3], 180, 1.6), (w1[2], 172, 1.3), (f1[3], 186, .8), (f1[2], 176, 1.1), (f2[1], 174, 1.2)]):
    C[8 + i] = level(fit(f), m, c)

belt = strips('ed-belts', (255, 512, 767), 3)
C[17] = grade(fit(belt[1]), .93, 1, .85); C[18] = grade(fit(belt[2]), 1.05, .7, .85)
f4 = strips('cc-faces4', (239, 511, 767))
C[23] = grade(fit(f4[0]), 1.3, 1.0)

foam = fit(load('cc-foam')).mean(2, keepdims=True); grain = 0.88 + 0.12 * foam / foam.mean()
AMBER, INK = (40, 160, 205), (26, 26, 26)
def chev(flip):
    c = np.full((340, 1020, 3), AMBER, np.float32)
    cv2.rectangle(c, (12, 12), (1008, 328), INK, 8)
    for i in range(3):
        x = 70 + i * 310
        pts = np.array([[x, 50], [x + 110, 50], [x + 230, 170], [x + 110, 290], [x, 290], [x + 120, 170]], np.int32)
        cv2.fillPoly(c, [pts], INK, cv2.LINE_AA)
    if flip: c = c[:, ::-1].copy()
    return fit(c) * grain
C[24] = chev(False); C[25] = chev(True)

def square(t, bg, fg, size=150):
    im = Image.new('RGB', (340, 340), bg); d = ImageDraw.Draw(im)
    d.rectangle((10, 10, 330, 330), outline=fg, width=12)
    font = ImageFont.truetype('/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf', size)
    x0, y0, x1, y1 = d.textbbox((0, 0), t, font=font)
    d.text(((340 - x1 - x0) / 2, (340 - y1 - y0) / 2), t, font=font, fill=fg)
    return np.asarray(im)[..., ::-1].astype(np.float32)
sq = [square(t, (220, 220, 216), (20, 20, 22), 190) for t in ('150', '100', '50')] + [np.full((340, 340, 3), 90, np.float32)]
C[26] = np.hstack([fit(q, 128, CH) for q in sq]) * grain

def one(bg, fg, flip):
    c = np.full((340, 340, 3), bg, np.float32)
    cv2.rectangle(c, (8, 8), (332, 332), fg, 8)
    pts = np.array([[70, 30], [180, 30], [290, 170], [180, 310], [70, 310], [180, 170]], np.int32)
    cv2.fillPoly(c, [pts], fg, cv2.LINE_AA)
    return c[:, ::-1].copy() if flip else c
C[27] = np.hstack([fit(one(AMBER, INK, fl), 128, CH) for fl in (False, True, False, True)]) * grain

A = np.full((H, W, 3), 90, np.float32)
for i, c in enumerate(C):
    if c is None: continue
    x, y = (i % 4) * CW, (i // 4) * CH
    A[y:y + CH, x:x + CW] = c

# Wear masks for the shared kit shader, taken from the concrete photograph: R grime, G scuffs, B grain.
g = cv2.cvtColor(load('cc-concrete').astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
g = fit(g, 256, 256)
def tile(a):
    r = np.roll(a, (128, 128), (0, 1)); t = np.abs(np.linspace(-1, 1, 256)); e = np.maximum(t[:, None], t[None, :])
    m = np.clip((0.97 - e) / 0.35, 0, 1); return a * m + r * (1 - m)
def norm(a, k): return np.clip((a - a.mean()) / (a.std() + 1e-3) * k + 0.5, 0, 1)
g = tile(g)
lo = cv2.GaussianBlur(np.tile(g, (3, 3)), (0, 0), 14)[256:512, 256:512]
hi = g - cv2.GaussianBlur(np.tile(g, (3, 3)), (0, 0), 5)[256:512, 256:512]
sc = tile(fit(cv2.cvtColor(load('cc-foam').astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), 256, 256))
sc = np.clip((sc.mean() - sc - 6) / 40, 0, 1)
M = np.stack([norm(hi, .18), sc, norm(lo, .2)], 2) * 255  # BGR
P = 32
A[1700:1700 + 320, 0:320] = np.pad(M, ((P, P), (P, P), (0, 0)), mode='wrap')
cv2.imwrite(out, np.clip(A, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 90])
