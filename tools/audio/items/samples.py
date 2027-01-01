"""Openly licensed recordings: CC0 samples from the Versilian Community Sample Library (VCSL),
fetched on first use from a pinned commit, and public-domain foley excerpts. Cache: .cache/items-audio/"""
import json
import os
import shutil
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from functools import lru_cache
from urllib.parse import quote

import numpy as np
from scipy import signal

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'common'))
import aud  # noqa: E402

REPO, COMMIT = 'sgossner/VCSL', '7f9e4b50cf48d03092cbcb8091c77bc67cd81409'
AUTHOR, LICENSE = 'Versilian Studios (Sam Gossner and contributors)', 'CC0 1.0'
CACHE = os.environ.get('ITEMS_AUDIO_CACHE', os.path.join(aud.ROOT, '.cache', 'items-audio'))
ST = 'Idiophones/Struck Idiophones/'
SM_ = 'Membranophones/Struck Membranophones/'


def _g(folder, *names):
    return [f'{folder}/{n}.wav' for n in names]


KIT = {
    'clap': _g(ST + 'Claps', *[f'Clap_rr{i}' for i in range(1, 7)]),
    'clap1': _g(ST + 'Claps', *[f'SoloClap_vl{i}' for i in range(1, 5)]),
    'frame_lo': _g(SM_ + 'Frame Drum', 'HDrumL_Hit_v3_rr1_Sum', 'HDrumL_Hit_v3_rr2_Sum'),
    'frame_hi': _g(SM_ + 'Frame Drum', 'HDrumS_Hit_v3_rr1_Sum', 'HDrumS_Hit_v3_rr2_Sum'),
    'frame_mute': _g(SM_ + 'Frame Drum', 'HDrumS_HitMuted_v3_rr1_Sum', 'HDrumS_HitMuted_v3_rr2_Sum'),
    'shaker': _g(ST + 'Shaker, Small', 'Mid_ShakerHighFaster_Down_rr1', 'Mid_ShakerHighFaster_Up_rr1',
                 'Mid_ShakerHighFaster_Down_rr2', 'Mid_ShakerHighFaster_Up_rr2'),
    'block': _g(ST + 'Woodblock', 'wood_click_mp', 'wood_click_f_rr1', 'wood_click_f_rr2', 'wood_click3_vl2'),
    'log_hi': _g(ST + 'Slit Drum', 'LogDrumHi_MedM_v3_rr1_Sum', 'LogDrumHi_MedM_v2_rr1_Sum'),
    'clave': _g(ST + 'Claves', 'Claves1_Hit_v3_rr1_Mid', 'Claves2_Hit_v2_rr1_Mid', 'Claves1_Hit_v1_rr1_Mid'),
    'brake': _g(ST + 'Brake Drum', 'BrakeDrum1_Hammer_v2_rr1_Mid', 'BrakeDrum2_Hammer1_v2_rr1_Mid', 'BrakeDrum2_Hammer3_v2_rr1_Mid'),
    'slap': _g(ST + 'Slapstick', 'slapstick_rr1', 'slapstick_rr2', 'slapstick_quiet_rr1'),
}
TONAL = {
    # VCSL names sit an octave below concert pitch.
    'marimba': {n: f'{ST}Marimba/Marimba_hit_Outrigger_{n}_med_01.wav' for n in ['G2', 'F3', 'C4', 'G4', 'B4', 'F5']},
    'chime': {n: f'{ST}Hand Chimes/sus_{n}_r01_main.wav' for n in ['C4', 'E4', 'C5', 'F#5']},
    'glock': {n: f'{ST}Glockenspiel/glock_medium_{n}_01.wav' for n in ['C5', 'G5', 'C6']},
}


def url(path):
    return f'https://raw.githubusercontent.com/{REPO}/{COMMIT}/{quote(path)}'


def local(path):
    return os.path.join(CACHE, path.replace('/', '__'))


def _fetch(path):
    dst = local(path)
    if os.path.exists(dst):
        return
    tmp = dst + '.part'
    r = subprocess.run(['curl', '-fsSL', '--retry', '4', '--max-time', '120', '-o', tmp, url(path)], capture_output=True)
    if r.returncode:
        raise RuntimeError(f'{url(path)}: {r.stderr.decode()}')
    os.replace(tmp, dst)


def all_paths():
    return [p for v in KIT.values() for p in v] + [p for v in TONAL.values() for p in v.values()]


def fetch_all():
    os.makedirs(CACHE, exist_ok=True)
    with ThreadPoolExecutor(8) as ex:
        list(ex.map(_fetch, all_paths()))


@lru_cache(None)
def raw(path, maxdur=2.5):
    _fetch(path)
    x = aud.load(local(path), 1).astype(float)
    x = signal.sosfilt(signal.butter(2, 60, 'high', fs=aud.SR, output='sos'), x)
    a = np.abs(x)
    i = max(0, np.argmax(a > a.max() * 0.02) - 24)
    x = x[i:i + int(maxdur * aud.SR)]
    return x / (np.abs(x).max() + 1e-9)


def shift(x, semis):
    if abs(semis) < 0.01:
        return x
    fr = Fraction(2 ** (-semis / 12)).limit_denominator(200)
    return signal.resample_poly(x, fr.numerator, fr.denominator)


def cut(x, dur=None, tau=None):
    """Trim and optionally damp a recording."""
    if dur:
        x = x[:int(dur * aud.SR)]
    x = x.copy()
    if tau:
        x *= np.exp(-np.arange(len(x)) / (tau * aud.SR))
    k = min(len(x), max(96, len(x) * 2 // 5 if dur else 960))
    x[-k:] *= np.linspace(1, 0, k) ** 2
    return x


def hit(name, i=0, semis=0.0, dur=0.8, tau=None):
    v = KIT[name]
    x = raw(v[i % len(v)])
    if dur:
        x = x[:int((dur * 2 ** (semis / 12) + 0.02) * aud.SR)]
    return cut(shift(x, semis), dur, tau)


def midi(n):
    m = re.fullmatch(r'([A-G])(#?)(\d)', n)
    return 24 + 'C D EF G A B'.index(m[1]) + (1 if m[2] else 0) + 12 * int(m[3])


@lru_cache(None)
def _note(inst, m):
    table = {midi(n): p for n, p in TONAL[inst].items()}
    root = min(table, key=lambda r: abs(r - m))
    x = shift(raw(table[root]), m - root - (0.12 if inst == 'glock' else 0))
    f0 = 440 * 2 ** ((m - 69) / 12)
    return signal.sosfilt(signal.butter(3, f0 * 0.7, 'high', fs=aud.SR, output='sos'), x)


def note(inst, m, dur=None, tau=None):
    return cut(_note(inst, m), dur, tau)


# ---------- public-domain foley (PDSounds via Wikimedia Commons) ----------
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'foley.json')) as _f:
    FOLEY = json.load(_f)
UA = 'StraitsAudioFetcher/1.0 (studio@example.invalid) curl/8'
STORE = '.cache/studio/internal/audio/sources/items'


def foley_path(name):
    return os.path.join(CACHE, 'foley_' + FOLEY[name]['file'])


def fetch_foley():
    os.makedirs(CACHE, exist_ok=True)
    for name, e in FOLEY.items():
        dst = foley_path(name)
        if os.path.exists(dst):
            continue
        cached = os.path.join(os.environ.get('ITEMS_FOLEY', STORE), e['file'])
        if os.path.exists(cached):
            shutil.copyfile(cached, dst)
            continue
        src = os.path.join(CACHE, 'src_' + os.path.basename(e['download']))
        if not os.path.exists(src):
            subprocess.run(['curl', '-fsSL', '--retry', '5', '--retry-delay', '5', '-A', UA, '-o', src, e['download']], check=True)
        af = f"highpass=f={e['hpf']},highpass=f={e['hpf']}"
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-ss', str(e['start']), '-t', str(e['dur']), '-af', af,
                        '-ac', '1', '-ar', '48000', '-sample_fmt', 's16', '-map_metadata', '-1', '-fflags', '+bitexact', dst], check=True)


@lru_cache(None)
def _fol(name):
    x = aud.load(foley_path(name), 1).astype(float)
    return x / (np.abs(x).max() + 1e-9)


def fol(name, dur=None, at=0.0, semis=0.0, tau=None, fade=0.004):
    """One excerpt of recorded foley."""
    x = _fol(name)[int(at * aud.SR):]
    if dur:
        x = x[:int((dur * 2 ** (semis / 12) + 0.02) * aud.SR)]
    x = shift(x, semis)
    x = cut(x, dur or len(x) / aud.SR, tau)
    k = max(1, int(fade * aud.SR))
    x[:k] *= np.linspace(0, 1, k)
    return x
