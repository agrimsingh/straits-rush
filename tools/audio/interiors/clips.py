"""Review clips for the interiors bank. Every clip gets the same fixed gain."""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
import common  # noqa: E402,F401
from dsp import aud, N, buf, add, db, fade  # noqa: E402
import spectro  # noqa: E402

OUT = os.path.join(aud.ROOT, 'out', 'audio', 'interiors')
GAIN = 6.0
BANK = json.load(open(os.path.join(aud.ROOT, 'src/audio/banks/interiors.json')))['cues']


def get(cue, i=0, dur=None):
    c = BANK[cue]
    e = c['samples'][i % len(c['samples'])]
    x = aud.load(os.path.join(aud.ASSETS, e['file']), 2).astype(float) * db(c['gain'])
    if 'loopStart' in e:
        x = x[N(e['loopStart']):N(e['loopEnd'])]
        x = np.concatenate([x] * (N(dur) // len(x) + 1))[:N(dur)]
    return x


def tour(names, each=12):
    b = buf(each * len(names) + 1, 2)
    for k, n in enumerate(names):
        add(b, fade(get('amb.' + n, dur=each + 1), 0.8, 0.8), k * each, 0, False)
    return b


def walk(cue, count=8, pace=0.5):
    b = buf(count * pace + 0.6, 2)
    for k in range(count):
        add(b, get(cue, k), 0.2 + k * pace, -1.5 * (k % 2), False)
    return b


def seam(cue):
    d = BANK[cue]['samples'][0]['dur']
    return fade(get(cue, dur=2 * d), 0.5, 0.5)


JOBS = {
    'rooms': lambda: tour(['room.mall', 'room.museum', 'room.conservatory', 'room.cafe']),
    'rooms-large': lambda: tour(['room.worship', 'room.arena', 'room.waterfall']),
    'transit-rides': lambda: tour(['mrt.concourse', 'mrt.cabin', 'ride.flyer']),
    'loop-mall': lambda: seam('amb.room.mall'),
    'footsteps': lambda: np.concatenate([walk('step.' + s) for s in ('indoor', 'grass', 'wood', 'metal')]
                                        + [walk('step.land', 3, 0.9), walk('ui.interact', 2, 0.7)]),
}


def write(name):
    f = os.path.join(OUT, 'clips', name + '.mp3')
    y = np.asarray(JOBS[name]() * db(GAIN), np.float32)
    aud._ff(aud._raw(y) + ['-c:a', 'libmp3lame', '-b:a', '160k', '-id3v2_version', '0', '-map_metadata', '-1', f], y.tobytes())
    spectro.render(f, os.path.join(OUT, 'spec', name + '.jpg'))
    print(f'{name:16} {aud.lufs(y):6.1f} LUFS peak {20 * np.log10(np.abs(y).max()):5.1f}')


if __name__ == '__main__':
    for d in ('clips', 'spec'):
        os.makedirs(os.path.join(OUT, d), exist_ok=True)
    with ThreadPoolExecutor(5) as ex:
        list(ex.map(write, JOBS))
