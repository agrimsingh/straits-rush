"""Read the views of each person from an r2 relief atlas and find their body joints."""
import json, os, subprocess, tempfile
import numpy as np, cv2
from scipy import ndimage as ndi
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
JOINTS = {'head_joint': 'nose', 'neck_1_joint': 'neck', 'root': 'root', 'left_eye_joint': 'eyeL', 'right_eye_joint': 'eyeR',
          'left_ear_joint': 'earL', 'right_ear_joint': 'earR'}
for _s, _k in (('left', 'L'), ('right', 'R')):
    for _n, _j in (('shoulder_1', 'sh'), ('forearm', 'el'), ('hand', 'wr'), ('upLeg', 'hip'), ('leg', 'kn'), ('foot', 'an')):
        JOINTS[f'{_s}_{_n}_joint'] = _j + _k


def fill(v, m):
    i = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
    return v[i[0], i[1]]


def from_atlas(d, stands=False):
    """Standing people of an r2 atlas as (person, {(row, col): view}).
    Each view carries C (rgb, detail normal xy, shirt mask), A and its ground point o in crop pixels."""
    man = json.load(open(os.path.join(d, 'figures.json')))
    alb = np.array(Image.open(os.path.join(d, 'albedo.webp')).convert('RGBA'))
    rel = np.array(Image.open(os.path.join(d, 'relief.webp')).convert('RGBA'))
    k = rel.shape[1] / alb.shape[1]
    out = []
    for p in man['people']:
        vs = man['views'][p['v']:p['v'] + 2 * p['n']]
        yaws = [v['yaw'] for v in vs[:p['n']]]
        if p['kind'] != 'stand' or not {0, 90} <= set(yaws) or (p.get('stands') and not stands): continue
        ppm = p.get('ppm', man['ppm'])
        cells = {}
        for i, v in enumerate(vs):
            x, y, w, h = v['r']
            a = alb[y:y + h, x:x + w].astype(np.float32) / 255
            r = cv2.resize(rel[int(y * k):int((y + h) * k), int(x * k):int((x + w) * k)], (w, h), interpolation=cv2.INTER_LINEAR).astype(np.float32) / 255
            A = a[..., 3]; m = (A > 0.5).astype(np.float32)
            n = r[..., :2] * 2 - 1
            # Keep folds and garment edges; the mesh supplies the broad form.
            s = 0.05 * ppm
            low = cv2.GaussianBlur(n * m[..., None], (0, 0), s) / np.maximum(cv2.GaussianBlur(m, (0, 0), s), 1e-3)[..., None]
            inner = cv2.GaussianBlur(cv2.erode(m, np.ones((7, 7), np.uint8)), (0, 0), 1.5)
            det = np.clip(n - low, -0.6, 0.6) * inner[..., None]
            C = np.dstack([a[..., :3], det, r[..., 3]]).astype(np.float32)
            cells[i // p['n'], i % p['n']] = dict(C=C, A=A.copy(), o=v['o'], h=v['h'], ppm=ppm)
        out.append((dict(p, yaws=yaws), cells))
    return out


def detect(views, cache):
    """views: {name: view}. Adds joints in crop pixels."""
    got = json.load(open(cache)) if os.path.exists(cache) else {}
    todo = [k for k in views if k not in got]
    if todo:
        exe = os.path.join(tempfile.gettempdir(), 'cast_pose'); src = os.path.join(HERE, 'pose.swift')
        if not os.path.exists(exe) or os.path.getmtime(exe) < os.path.getmtime(src):
            subprocess.run(['swiftc', '-O', src, '-o', exe], check=True)
        Z, pad = 2, 40
        with tempfile.TemporaryDirectory() as d:
            paths = []
            for k in todo:
                v = views[k]; a = v['A'][..., None]
                im = cv2.copyMakeBorder(v['C'][..., :3] * a + 0.75 * (1 - a), pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=(0.75,) * 3)
                im = cv2.resize(im, None, fx=Z, fy=Z, interpolation=cv2.INTER_CUBIC)
                p = os.path.join(d, k + '.png'); Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).save(p); paths.append(p)
            raw = json.loads(subprocess.run([exe] + paths, check=True, capture_output=True).stdout)
        cv = lambda p: [round(p[0] / Z - pad, 1), round(p[1] / Z - pad, 1)] + [round(q, 2) for q in p[2:]]
        for k in todo:
            r = raw.get(k + '.png', {})
            got[k] = dict(body={JOINTS[j]: cv(p) for j, p in r.get('body', {}).items() if j in JOINTS})
        json.dump(got, open(cache, 'w'), separators=(',', ':'))
    return got
