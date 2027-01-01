"""Log-frequency spectrogram (40 Hz to 16 kHz) over a waveform, with no text.
Faint gridlines at 100 Hz, 1 kHz and 10 kHz. usage: python3 spectro.py in.mp3 out.jpg"""
import sys

import numpy as np
from scipy import signal

import aud

STOPS = np.array([[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [252, 195, 70], [252, 255, 164]], float)


def render(src, dst, w=1600, h=700):
    x = aud.load(src, 1).astype(float)
    sh = h - 160
    hop = max(1, len(x) // w)
    win = max(4096, hop + 1)
    win = 1 << int(np.ceil(np.log2(win)))
    x2 = np.pad(x, win // 2)
    f, _, Z = signal.stft(x2, aud.SR, nperseg=win, noverlap=win - hop, boundary=None, padded=False)
    P = np.abs(Z) ** 2
    cols = np.minimum((np.arange(w) * P.shape[1] / w).astype(int), P.shape[1] - 1)
    rows = 40 * (16000 / 40) ** (np.arange(sh) / (sh - 1))
    b = rows * win / aud.SR
    i0 = np.floor(b).astype(int)
    fr = (b - i0)[:, None]
    up = np.minimum(np.ceil(b * 1.008).astype(int), len(f) - 1)
    S = P[i0] * (1 - fr) + P[i0 + 1] * fr
    S = np.maximum(S, P[(i0 + up) // 2])[::-1][:, cols]
    dbv = 10 * np.log10(S + 1e-14)
    top = np.percentile(dbv, 99.7)
    v = np.clip((dbv - top + 75) / 75, 0, 1) * (len(STOPS) - 1)
    k = np.minimum(v.astype(int), len(STOPS) - 2)
    img = STOPS[k] * (1 - (v - k))[..., None] + STOPS[k + 1] * (v - k)[..., None]
    for g in (100, 1000, 10000):
        r = sh - 1 - int(np.searchsorted(rows, g))
        img[r, ::6] = 200
    wav = np.full((160, w, 3), [12, 27, 33], float)
    edges = np.linspace(0, len(x), w + 1).astype(int)
    for c in range(w):
        a = np.abs(x[edges[c]:max(edges[c] + 1, edges[c + 1])]).max()
        e = int(min(1, a) * 78)
        wav[80 - e:81 + e, c] = [159, 179, 181]
    out = np.concatenate([img, wav]).astype(np.uint8)
    aud._ff(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-i', 'pipe:0', '-q:v', '3', dst], out.tobytes())


if __name__ == '__main__':
    render(sys.argv[1], sys.argv[2])
