"""Openly licensed recordings used as layers. rec.json lists each excerpt with its source,
author and licence. Excerpts are read from the shared cache or re-cut from the original URL."""
import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from functools import lru_cache

import numpy as np
from scipy import signal
from scipy.ndimage import uniform_filter1d

import dsp as d
from dsp import SR, N, aud

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rec.json')) as _f:
    REC = json.load(_f)
CACHE = os.environ.get('VEH_AUDIO_CACHE', os.path.join(aud.ROOT, '.cache', 'vehicle-audio'))
STORE = '.cache/studio/internal/audio/sources/vehicle'
UA = 'StraitsAudioFetcher/1.0 (studio@example.invalid) curl/8'


def path(name):
    return os.path.join(CACHE, REC[name]['file'])


def cut_file(src, dst, e):
    af = f"highpass=f={e['hpf']}" if e.get('hpf') else 'anull'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-ss', str(e['start']), '-t', str(e['dur']), '-af', af,
                    '-ac', '1', '-ar', '48000', '-sample_fmt', 's16', '-map_metadata', '-1', '-fflags', '+bitexact', dst], check=True)


def _fetch(name):
    e, dst = REC[name], path(name)
    if os.path.exists(dst):
        return
    cached = os.path.join(os.environ.get('VEH_SOURCES', STORE), e['file'])
    if os.path.exists(cached):
        with open(cached, 'rb') as a, open(dst, 'wb') as b:
            b.write(a.read())
        return
    src = os.path.join(CACHE, 'src_' + os.path.basename(e['download']))
    if not os.path.exists(src):
        tmp = f'{src}.{name}'
        subprocess.run(['curl', '-fsSL', '--retry', '5', '--retry-delay', '5', '-A', UA, '-o', tmp, e['download']], check=True)
        os.replace(tmp, src)
    cut_file(src, dst, e)


def fetch_all():
    os.makedirs(CACHE, exist_ok=True)
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(_fetch, REC))


@lru_cache(None)
def raw(name):
    _fetch(name)
    x = aud.load(path(name), 1).astype(float)
    return x / (np.abs(x).max() + 1e-9)


def shift(x, semis):
    if abs(semis) < 0.01:
        return x
    fr = Fraction(2 ** (-semis / 12)).limit_denominator(200)
    return signal.resample_poly(x, fr.numerator, fr.denominator)


def hit(name, semis=0.0, dur=None, tau=None, at=0.0):
    """Peak-normalised one-shot excerpt, optionally damped with time constant tau."""
    x = raw(name)[N(at):]
    if dur:
        x = x[:N(dur * 2 ** (semis / 12)) + 64]
    x = shift(x, semis)
    if dur:
        x = x[:N(dur)]
    x = x.copy()
    if tau:
        x *= np.exp(-d.T(len(x)) / tau)
    return d.pk(d.fade(x, 0.001, min(0.15, len(x) / SR / 3)))


def level(x, win=0.25, amount=0.8):
    """Even out slow level changes."""
    e = np.sqrt(np.maximum(uniform_filter1d(x * x, N(win)), 1e-10))
    return x * (np.median(e) / np.maximum(e, np.median(e) * 0.2)) ** amount


def bed(name, n, semis=0.0, at=0.0, flat=0.7):
    """Seamless unit-RMS loop of n samples from a recording."""
    x = shift(raw(name), semis)
    f = min(N(0.5), len(x) // 4)
    need = n + f
    if len(x) < need:
        y = x.copy()
        while len(y) < need:
            t = np.linspace(0, np.pi / 2, f)
            seg = x[::-1] if (len(y) // len(x)) % 2 == 0 else x
            y = np.concatenate([y[:-f], y[-f:] * np.cos(t) + seg[:f] * np.sin(t), seg[f:]])
        x = y
    i = min(N(at), len(x) - need)
    x = x[i:i + need]
    if flat:
        x = level(x, 0.3, flat)
    return d.un(aud.crossfade_loop(x, f / SR))[:n]


def cloud(r, name, n, grain=0.25, density=3.0, semis=0.0, var=1.0, loop=True):
    """Overlap-add random grains of a recording into a continuous texture."""
    x = level(raw(name), 0.15, 0.9)
    g = N(grain)
    w = np.hanning(g)
    k = int(n / g * density)
    out = np.zeros(n if loop else n + g)
    for i in range(k):
        s = semis + r.uniform(-var, var)
        m = int(g * 2 ** (s / 12)) + 8
        a = r.integers(0, max(1, len(x) - m))
        seg = d.fit(shift(x[a:a + m], s), g) * w
        p = int((i + r.uniform(-0.3, 0.3)) * n / k) % n if loop else max(0, int((i + r.uniform(-0.3, 0.3)) * n / k))
        if loop:
            idx = (p + np.arange(g)) % n
            out[idx] += seg
        else:
            out[p:p + g] += seg
    return d.un(out[:n])


def note(inst, m, dur=1.2, tau=None):
    """Pitched sample from the nearest recorded root."""
    roots = {e['midi']: k for k, e in REC.items() if e.get('inst') == inst}
    root = min(roots, key=lambda q: abs(q - m))
    return d.pk(d.hp(hit(roots[root], m - root, dur, tau), d.midi(m) * 0.7))


def residual(x):
    """Strip steady tonal lines from a recording, leaving its broadband mechanical texture."""
    _, _, Z = signal.stft(x, SR, nperseg=2048)
    A = np.abs(Z)
    sm = uniform_filter1d(A, 31, axis=0)
    G = np.minimum(1, (sm * 0.8) / (A + 1e-9))
    _, y = signal.istft(Z * G, SR, nperseg=2048)
    return d.un(y[:len(x)])


@lru_cache(None)
def cycles(name, f0):
    """Sample positions of successive engine cycles in a steady recording."""
    x = d.lp(d.hp(raw(name), f0 * 0.7), f0 * 6)
    per = SR / f0
    # refine the period by autocorrelation
    seg = x[:N(2)]
    ac = signal.fftconvolve(seg, seg[::-1])[len(seg) - 1:]
    a, b = int(per * 0.85), int(per * 1.15)
    per = a + int(np.argmax(ac[a:b]))
    i = per + int(np.argmax(x[per:2 * per]))
    marks = [i]
    w = per // 2
    while i + 2 * per < len(x):
        ref = x[i - w:i + w]
        c = i + per
        s = int(per * 0.12)
        win = x[c - s - w:c + s + w]
        cc = signal.correlate(win, ref, 'valid')
        i = c - s + int(np.argmax(cc))
        marks.append(i)
    return np.array(marks), per


def psola(r, name, f0, n, count):
    """Re-time recorded engine cycles onto `count` evenly spaced slots in a loop of n samples."""
    x = level(raw(name), 0.3, 0.9)
    marks, per = cycles(name, f0)
    step = n / count
    half = int(min(per - 1, max(step, per * 0.5)))
    win = np.hanning(2 * half)
    out = np.zeros(n + 2 * half)
    j = int(r.integers(0, len(marks)))
    for k in range(count):
        m = marks[j % len(marks)]
        j += 1
        if j % len(marks) == 0:
            j = int(r.integers(0, len(marks) // 2))
        p = int(round(k * step))
        out[p:p + 2 * half] += x[m - half:m + half] * win
    return d.un(aud.wrap_tail(out, n))
