"""Shared setup for the hero Mika: paths and projection cameras."""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.join(os.path.dirname(HERE), 'heroa')
CACHE = os.environ.get('HEROA_CACHE') or os.path.expanduser('~/.cache/heroa')
WORK = os.path.join(CACHE, 'work', 'trialmika')
SRC = os.environ.get('TRIAL_SRC') or os.path.expanduser('~/.cache/trialmika/src')
sys.path[:0] = [HERE, BASE]
if 'bpy' in sys.modules:
    sys.path.append(os.path.join(CACHE, 'bpy-site'))
os.environ.setdefault('NUMBA_CACHE_DIR', os.path.expanduser('~/.cache/straits-creatures-venv/numba'))
os.makedirs(WORK, exist_ok=True)
os.makedirs(SRC, exist_ok=True)

import numpy as np

# Orthographic views of the bare head: name, azimuth (0 front, 90 right), elevation.
VIEWS = [('front', 0, 5), ('q34', 45, 8), ('side', 90, 5), ('back', 180, 20), ('top', 180, 70),
         ('rear', 180, 25), ('tail', 180, 65), ('flank', 100, 15), ('chest', 35, 12)]
CENTRE, HALF, PX = np.array([0, 0.99, 0.12]), 0.19, 1024
KEEP = ('skin', 'eye', 'lid', 'nose')
# Wider frames for the suit and tail: centre and half size in metres.
FRAMES = {'rear': ((0, 0.68, 0.25), 0.45), 'tail': ((0.02, 0.52, 0.69), 0.37),
          'flank': ((0, 0.66, 0.12), 0.48), 'chest': ((0, 0.68, 0.12), 0.46)}


def camera(az, el):
    """Right, up and backward axes of a view."""
    a, e = np.radians(az), np.radians(el)
    back = np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])
    right = np.cross([0, 1, 0], back); right /= np.linalg.norm(right)
    return right, np.cross(back, right), back


def frame_of(name):
    c, h = FRAMES.get(name, (CENTRE, HALF))
    return np.array(c, float), h


def project(P, name):
    """Pixel coordinates (x right, y down) and depth toward the camera."""
    _, az, el = next(v for v in VIEWS if v[0] == name)
    c, h = frame_of(name)
    r, u, b = camera(az, el)
    q = P - c
    return np.c_[(q @ r / h * 0.5 + 0.5) * PX, (0.5 - q @ u / h * 0.5) * PX], q @ b


def shown(name, c):
    """Which triangles (by centre) a view's guide and depth buffer include."""
    return np.ones(len(c), bool) if name in FRAMES else c[:, 1] > 0.78
