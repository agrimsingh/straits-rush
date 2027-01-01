"""Pinned download and loading of the curated CC0 sample set described in samples.json.

samples.json:
  libs: {id: {repo, commit, name, author, license, url}}
  sets: {name: {lib, dir, hold, ch, s: [[file, root, layer, cents], ...]}}
`root` is the sounding MIDI note (0 for unpitched), `layer` ranks velocity layers from 0,
`cents` corrects residual tuning. `hold` is the number of seconds kept.
"""
import json
import os
import subprocess
import time
import zlib
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

import numpy as np

from .core import CACHE, HERE, SR

MANIFEST = os.path.join(HERE, 'samples.json')
RAW = os.path.join(CACHE, 'raw')
PREP = os.path.join(CACHE, 'prep2')
_manifest = None


def manifest():
    global _manifest
    if _manifest is None:
        with open(MANIFEST) as f:
            _manifest = json.load(f)
    return _manifest


def url(lib, path):
    return f"https://raw.githubusercontent.com/{lib['repo']}/{lib['commit']}/{quote(path)}"


def fetch(lib, path):
    dst = os.path.join(RAW, lib['commit'][:10], path)
    if os.path.exists(dst):
        return dst
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    for attempt in range(5):
        tmp = f'{dst}.{os.getpid()}.part'
        r = subprocess.run(['curl', '-fsSL', '--max-time', '120', '-o', tmp, url(lib, path)], capture_output=True)
        if r.returncode == 0:
            os.replace(tmp, dst)
            return dst
        time.sleep(1 + attempt * 2)
    raise RuntimeError(f'cannot fetch {path}: {r.stderr.decode(errors="replace")}')


def fetch_all(jobs):
    with ThreadPoolExecutor(24) as ex:
        return list(ex.map(lambda j: fetch(*j), jobs))


def decode(path, ch):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), 'pipe:1'],
                       capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).reshape(-1, ch).copy()


def envelope(x, hop=96):
    a = np.abs(x).max(1)
    n = len(a) // hop
    return a[:n * hop].reshape(n, hop).max(1)


def onset(x, thresh=0.03):
    """Sample index just before the attack."""
    e = envelope(x)
    i = int(np.argmax(e > e.max() * thresh))
    return max(0, i * 96 - 96)


def prep_path(name, spec, i):
    key = json.dumps([spec['dir'], spec['hold'], spec['ch'], spec.get('trim'), spec.get('fade'), [c[0] for c in spec['s']]])
    return os.path.join(PREP, f'{name}-{zlib.crc32(key.encode()):08x}', f'{i}.npy')


def prepare(name, spec=None, lib=None):
    m = manifest() if spec is None else None
    spec = spec or m['sets'][name]
    lib = lib or m['libs'][spec['lib']]
    todo = [i for i in range(len(spec['s'])) if not os.path.exists(prep_path(name, spec, i))]
    if not todo:
        return
    os.makedirs(os.path.dirname(prep_path(name, spec, 0)), exist_ok=True)
    raws = fetch_all([(lib, f"{spec['dir']}/{spec['s'][i][0]}") for i in todo])
    hold = int(spec['hold'] * SR)
    thresh = spec.get('trim', 0.03)

    def one(k):
        x = decode(raws[k], spec['ch'])
        x = x[onset(x, thresh):][:hold]
        if len(x) > SR // 4:
            x = x - x.mean(0)
        if spec['ch'] == 2:  # tame very wide spaced-pair recordings so they survive a mono fold-down
            mid, side = x.mean(1), (x[:, 0] - x[:, 1]) / 2
            ms, ss = (mid ** 2).mean(), (side ** 2).mean() + 1e-12
            side = side * min(1.0, np.sqrt(0.5 * ms / ss))
            x = np.stack([mid + side, mid - side], 1)
        n_in = min(len(x), 48)
        x[:n_in] *= np.linspace(0, 1, n_in)[:, None]
        n_out = max(1, min(len(x) // 4, int(spec.get('fade', 0.25) * SR)))
        x[-n_out:] *= np.linspace(1, 0, n_out)[:, None] ** 2
        # Level every sample to the same short-term loudness; velocity sets level at playback.
        e = x[:int(0.4 * SR)]
        body = np.sqrt((e ** 2).mean()) + 1e-9
        peak = np.abs(x).max() + 1e-9
        g = min(0.12 / body, 1.2 / peak) if not spec.get('hit') else 0.7 / peak
        tmp = prep_path(name, spec, todo[k]) + f'.{os.getpid()}.npy'
        np.save(tmp, (x * g).astype(np.float32))
        os.replace(tmp, prep_path(name, spec, todo[k]))

    with ThreadPoolExecutor(12) as ex:
        list(ex.map(one, range(len(todo))))


_loaded = {}


def load_set(name):
    """[(root, layer, cents, audio (n, ch)), ...]"""
    if name not in _loaded:
        prepare(name)
        spec = manifest()['sets'][name]
        _loaded[name] = [(s[1], s[2], s[3], np.load(prep_path(name, spec, i))) for i, s in enumerate(spec['s'])]
    return _loaded[name]


def sets_used_files(names):
    m = manifest()
    for n in sorted(names):
        spec = m['sets'][n]
        for i, s in enumerate(spec['s']):
            yield n, i, m['libs'][spec['lib']], f"{spec['dir']}/{s[0]}"
