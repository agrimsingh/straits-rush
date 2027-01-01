"""Fixed review clips. Family clips are assembled from the bank; walks and the course run go through
the runtime mixer (tools/audio/mixdown/render.ts). Ambience-only clips share one fixed gain; mix-* clips are full race mixes at game level."""
import json
import math
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from dsp import aud, N, SR, buf, add, db, fade, pan, st, shape, T  # noqa: E402
import spectro  # noqa: E402

OUT = os.path.join(aud.ROOT, 'out', 'audio', 'ambience')
GAIN = 6.0  # dB, shared by every ambience-only clip
BANK = json.load(open(os.path.join(aud.ROOT, 'src/audio/banks/ambience.json')))['cues']
MAP = json.load(open(os.path.join(aud.ROOT, 'src/audio/ambience/map.json')))
COURSES = {c['id']: c for c in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'courses.json')))}


def get(cue, i=0, dur=None, p=0.0):
    c = BANK[cue if cue in BANK else 'amb.' + cue]
    e = c['samples'][i % len(c['samples'])]
    x = aud.load(os.path.join(aud.ASSETS, e['file']), 2).astype(float) * db(c['gain'])
    if 'loopStart' in e:
        x = x[N(e['loopStart']):N(e['loopEnd'])]
        if dur:
            x = np.concatenate([x] * (N(dur) // len(x) + 1))[:N(dur)]
    return pan(x, p) * 1.41 if p else x


def L(cue):
    return BANK['amb.' + cue]['samples'][0]['dur']


def bed(b, cue, t, dur, g=0, f=0.5):
    add(b, fade(get(cue, dur=dur), f, f), t, g, False)


def one(b, cue, t, i=0, p=0.0, g=0):
    add(b, get(cue, i, p=p), t, g, False)


def crossing():
    b = buf(26, 2)
    bed(b, 'city.day', 0, 26, -6)
    bed(b, 'cross.wait', 0, 2 * L('cross.wait') + 3.2, 3, 0.05)
    one(b, 'cross.go', 9.6, g=0)
    bed(b, 'cross.walk', 16.8, 3 * L('cross.walk'), 3, 0.05)
    bed(b, 'cross.wait', 22.8, 3.2, 3, 0.05)
    return b


def mrt():
    b = buf(40, 2)
    bed(b, 'mrt.platform', 0, 40)
    bed(b, 'mrt.escalator', 0, 8, 0, 1.5)
    for k, t in enumerate((1, 2.6, 4.5)):
        one(b, 'mrt.gate', t, k, -0.4 + 0.4 * k)
    one(b, 'mrt.arrive', 7)
    one(b, 'mrt.chime', 12)
    one(b, 'mrt.doors', 16, 1)
    one(b, 'mrt.doors', 21, 0)
    one(b, 'mrt.depart', 25)
    bed(b, 'mobile.train', 31, 9, -4, 2)
    return b


def hawker():
    d = 2 * L('hawker.chatter')
    b = buf(d, 2)
    bed(b, 'hawker.chatter', 0, d, 0, 0.3)
    for k, (c, t) in enumerate([('wok', 2), ('dishes', 6), ('cleaver', 9), ('dishes', 13), ('wok', 17), ('dishes', 22),
                                ('cleaver', 27), ('wok', 32), ('dishes', 37), ('cleaver', 41)]):
        one(b, 'hawker.' + c, t, k, (-0.5, 0.5)[k % 2])
    return b


def traffic():
    b = buf(52, 2)
    bed(b, 'traffic.flow', 0, 30, -2, 1)
    for k, t in enumerate((1, 6, 11)):
        one(b, 'traffic.pass', t, k, (-0.4, 0.4, 0)[k])
    one(b, 'traffic.honk', 14.5, 1, 0.5)
    one(b, 'traffic.bus', 16)
    one(b, 'traffic.airbrake', 26)
    one(b, 'traffic.airbrake', 28, 1)
    for k, c in enumerate(('car', 'bus', 'bike', 'boat')):
        bed(b, 'mobile.' + c, 30 + 5.5 * k, 5.5, -3, 0.4)
    return b


def birds():
    b = buf(50, 2)
    bed(b, 'bird.canopy', 0, 36, -3, 1)
    t = 1.0
    for k, (c, i) in enumerate([('koel', 0), ('myna', 0), ('bulbul', 0), ('sunbird', 1), ('crow', 0), ('myna', 2),
                                ('bulbul', 2), ('sunbird', 2), ('crow', 2), ('koel', 1)]):
        x = get('bird.' + c, i, p=(-0.5, 0.5)[k % 2])
        add(b, x, t, 0, False)
        t += len(x) / SR - 0.6
    bed(b, 'nature.cicadas', 30, 6, 0, 1)
    bed(b, 'nature.night', 36, 14, 0, 1)
    bed(b, 'nature.frogs', 41, 8, 0, 1)
    return b


def rain():
    d = 50
    b = buf(d, 2)
    t = T(d)
    r = np.interp(t, [0, 8, 18, 28, 50], [0.05, 0.25, 0.6, 1, 1])
    cov = np.interp(t, [0, 38, 40, 50], [0, 0, 1, 1])
    for L_ in MAP['rain']:
        w = np.clip(1 - np.abs(r - L_['peakAt']) / L_['width'], 0, 1)
        top = not any(o['peakAt'] > L_['peakAt'] and o['zone'] == L_['zone'] for o in MAP['rain'])
        if top:
            w = np.where(r > L_['peakAt'], 1, w)
        w = w * (cov if L_['zone'] == 'covered' else 1 - 0.8 * cov)
        b += get(L_['cue'][4:], dur=d) * w[:, None]
    one(b, 'rain.thunder', 22)
    one(b, 'rain.thunder', 31, 1)
    return fade(b, 0.5, 1)


def crowds():
    b = buf(40, 2)
    bed(b, 'crowd.murmur', 0, 11, 0, 1)
    bed(b, 'crowd.night', 10, 11, 0, 1)
    bed(b, 'crowd.spectators', 20, 20, 0, 1)
    one(b, 'crowd.avoid', 5, 0, -0.4)
    one(b, 'crowd.avoid', 15, 1, 0.4)
    for k, t in enumerate((22, 26.5, 31, 34.5)):
        one(b, 'crowd.cheer', t, k, (-0.4, 0.4)[k % 2])
    return b


def water():
    b = buf(36, 2)
    bed(b, 'water.bay', 0, 14, 0, 1)
    bed(b, 'water.river', 13, 14, 0, 1)
    one(b, 'water.boat', 15)
    bed(b, 'water.fountain', 26, 10, 0, 1)
    return b


def steps():
    b = buf(12, 2)
    for k in range(12):
        one(b, 'step.default', 0.5 + 0.5 * k, k, g=-2 * (k % 2))
    for k in range(14):
        one(b, 'step.default', 7 + 0.32 * k, k * 3 + k // 4)
    return b


WALKS = {
    'walk-marina': (18.5, [(150, -470), (140, -400), (125, -330), (100, -250), (85, -160)]),
    'walk-river': (19.0, [(-900, -780), (-830, -800), (-740, -810), (-640, -790), (-560, -770)]),
    'walk-chinatown': (18.0, [(-1000, 250), (-960, 270), (-920, 290), (-880, 270), (-830, 220)]),
    'walk-gardens': (16.0, [(1150, 250), (1200, 180), (1230, 120), (1290, 150), (1330, 180)]),
}


def path(pts, dur):
    p = np.array(pts, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    keys = []
    for k in range(len(p)):
        a, b = p[min(k, len(p) - 2)], p[min(k, len(p) - 2) + 1]
        keys.append(dict(t=round(float(s[k] / s[-1] * dur), 2), pos=[round(float(v), 1) for v in p[k]],
                         heading=round(math.atan2(-(b[0] - a[0]), -(b[2] - a[2])), 3)))
    return keys


def mixdown(name, args, full=False):
    wav = os.path.join(OUT, 'tmp', name + '.wav')
    cmd = ['npm', 'run', '-s', 'headless', '--', 'tools/audio/mixdown/render.ts', '--pack', os.path.join(OUT, 'pack')] + (
        [] if full else ['--no-builtin']) + ['--out', wav, '--log', wav[:-4] + '.log', '--fade-in', '1', '--fade-out', '1.5'] + args
    r = subprocess.run(cmd, cwd=aud.ROOT, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr + r.stdout)
    print(name, r.stdout.strip().splitlines()[-1])
    return aud.load(wav, 2).astype(float)


def sheet(name, track, hour, pts, dur=40, **kw):
    f = os.path.join(OUT, 'tmp', name + '.json')
    json.dump(dict(format='audio-cuesheet', duration=dur, seed=3, track=track, hour=hour, listener=path(pts, dur), **kw), open(f, 'w'))
    return mixdown(name, ['--sheet', f])


def drive(cid, s0, s1, dur=40):
    c = COURSES[cid]
    pts = [(l[0], l[1] + 1.2, l[2]) for l in c['line'] if s0 <= l[3] <= s1]
    return sheet('drive-' + cid, cid, c['hour'], pts, dur)


def write(name, x):
    f = os.path.join(OUT, 'clips', name + '.mp3')
    y = np.asarray(x * db(0 if name.startswith('mix-') else GAIN), np.float32)  # full mixes stay at game level
    aud._ff(aud._raw(y) + ['-c:a', 'libmp3lame', '-b:a', '160k', '-id3v2_version', '0', '-map_metadata', '-1', f], y.tobytes())
    spectro.render(f, os.path.join(OUT, 'spec', name + '.jpg'))
    print(f'{name:26} {len(x) / SR:5.1f}s {aud.lufs(y):6.1f} LUFS peak {20 * np.log10(np.abs(y).max() + 1e-9):5.1f}')


def main():
    for d in ('clips', 'spec', 'tmp', 'pack'):
        os.makedirs(os.path.join(OUT, d), exist_ok=True)
    pk = os.path.join(OUT, 'pack')
    json.dump({'cues': BANK}, open(os.path.join(pk, 'bank.json'), 'w'))
    json.dump(MAP, open(os.path.join(pk, 'map.json'), 'w'))
    if not os.path.exists(os.path.join(pk, 'assets')):
        os.symlink(aud.ASSETS, os.path.join(pk, 'assets'))
    jobs = {f.__name__: f for f in (crossing, mrt, hawker, traffic, birds, rain, crowds, water, steps)}
    for n, (h, pts) in WALKS.items():
        jobs[n] = lambda n=n, h=h, pts=pts: sheet(n, 'roam', h, [(x, 5.7, z) for x, z in pts])
    jobs['race-river-run'] = lambda: mixdown('race-river-run', ['--track', 'river-run', '--seed', '1', '--start', '22', '--seconds', '40'])
    jobs['drive-chinatown-sprint'] = lambda: drive('chinatown-sprint', 1500, 2290)
    jobs['drive-marina-night'] = lambda: drive('marina-night', 1000, 2100)
    jobs['drive-supertree-loop'] = lambda: drive('supertree-loop', 300, 1300)
    jobs['drive-skyline-glide'] = lambda: drive('skyline-glide', 1700, 3300)
    for t in ('river-run', 'marina-night'):
        jobs['mix-' + t] = lambda t=t: mixdown('mix-' + t, ['--track', t, '--seed', '1', '--start', '10', '--seconds', '60', '--stems'], True)
    sel = [n for n in jobs if not sys.argv[1:] or n in sys.argv[1:]]
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(lambda n: write(n, jobs[n]()), sel))


if __name__ == '__main__':
    main()
