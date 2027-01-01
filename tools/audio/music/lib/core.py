"""Paths and shared constants for the music toolchain."""
import importlib.util
import os
import zlib

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MUSIC = os.path.dirname(HERE)
# The shared helpers live beside this package in tools/audio/common.
_spec = importlib.util.spec_from_file_location('aud', os.path.join(MUSIC, '..', 'common', 'aud.py'))
aud = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(aud)

SR = aud.SR
OUT = os.path.join(aud.ROOT, 'out', 'audio', 'music')
CACHE = os.environ.get('MUSIC_CACHE', os.path.join(aud.ROOT, '.cache', 'music'))
os.makedirs(OUT, exist_ok=True)
os.makedirs(CACHE, exist_ok=True)


def rng(*key):
    """Deterministic generator derived from any printable key."""
    return np.random.default_rng(zlib.crc32(repr(key).encode()))


def db(x):
    return 10 ** (np.asarray(x) / 20)
