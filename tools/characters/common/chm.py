"""Writer for the character interchange format (src/characters/shared/format.ts). numpy only.

Game space: metres, +Y up, facing -Z, figure's left at -X, 1.70 m stature, arms straight down.
"""
import json, os, struct
import numpy as np

BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR',
         'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR', 'umbrella', 'bag', 'phone',
         'clavL', 'clavR', 'twistL', 'twistR', 'fingersL', 'fingersR', 'thumbL', 'thumbR',
         'jaw', 'eyeL', 'eyeR', 'lidL', 'lidR', 'hair']
B = {n: i for i, n in enumerate(BONES)}
PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 13, 0, 15, 16, 17]
BIND = np.array([
    [0, 0.95, 0], [0, 1.04, 0.005], [0, 1.2, 0.01], [0, 1.45, 0.018], [0, 1.535, 0.01],
    [-0.178, 1.385, 0.012], [-0.178, 1.1, 0.012], [-0.178, 0.85, 0.012],
    [0.178, 1.385, 0.012], [0.178, 1.1, 0.012], [0.178, 0.85, 0.012],
    [-0.09, 0.9, 0], [-0.09, 0.49, 0], [-0.09, 0.08, 0], [-0.09, 0.028, -0.13],
    [0.09, 0.9, 0], [0.09, 0.49, 0], [0.09, 0.08, 0], [0.09, 0.028, -0.13]], dtype=np.float64)
MAT = dict(skin=0, cloth=1, hair=2, eye=3, leather=4, hard=5, metal=6, mouth=7)
TINT = dict(none=0, skin=1, hair=2, top=3, bottom=4, accent=5, shoe=6, bag=7)
LANDMARKS = dict(crownY=1.7, chinY=1.475, eyeY=1.588, eyeX=0.031, eyeZ=-0.072, mouthY=1.523,
                 neckY=1.47, neckZ=0.012, neckRX=0.056, neckRZ=0.058)


def from_blender(p):
    """Blender (Z up, figure facing -Y) to game space."""
    p = np.asarray(p, dtype=np.float64)
    return np.stack([-p[..., 0], p[..., 2], p[..., 1]], -1)


def to_blender(p):
    p = np.asarray(p, dtype=np.float64)
    return np.stack([-p[..., 0], p[..., 2], p[..., 1]], -1)


def _col(v, n):
    return np.broadcast_to(np.asarray(v), (n,)).astype(np.uint8)


def write_mesh(path, pos, nrm, uv, tris, joints, weights, mat=1, tint=0, sway=0.0, aux=0):
    """uv origin is the TOP-left of the image. tris are counter-clockwise seen from outside.
    joints/weights: (n, k<=4) or (n,). sway in 0..1."""
    pos = np.asarray(pos, np.float32).reshape(-1, 3); n = len(pos)
    nrm = np.asarray(nrm, np.float64).reshape(n, 3)
    nrm = nrm / np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    nq = np.zeros((n, 4), np.int8); nq[:, :3] = np.round(nrm * 127)
    j = np.asarray(joints).reshape(n, -1)[:, :4]; w = np.asarray(weights, np.float64).reshape(n, -1)[:, :4]
    J = np.zeros((n, 4), np.uint8); J[:, :j.shape[1]] = j
    W = np.zeros((n, 4)); W[:, :w.shape[1]] = w
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    Wq = np.floor(W * 255 + 0.5).astype(np.int32)
    Wq[np.arange(n), Wq.argmax(1)] += 255 - Wq.sum(1)
    info = np.stack([_col(mat, n), _col(tint, n), _col(np.round(np.clip(sway, 0, 1) * 255), n), _col(aux, n)], 1)
    idx = np.asarray(tris, np.uint32).reshape(-1)
    assert idx.max() < n and np.isfinite(pos).all()
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(b'CHM1' + struct.pack('<III', n, len(idx), 0))
        for a in (pos, nq, np.asarray(uv, np.float32).reshape(n, 2), J, Wq.astype(np.uint8), info, idx):
            f.write(np.ascontiguousarray(a).tobytes())
    return len(idx) // 3


def write_set(folder, set_id, textures, parts, characters):
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, 'set.json'), 'w') as f:
        json.dump(dict(format='characters', version=1, id=set_id, textures=textures, parts=parts, characters=characters), f, indent=1)
