#!/usr/bin/env python3
"""Check that cues stay audible over engine and music, using the real mixer.

    python3 tools/audio/items/mixcheck.py [pack_dir_with_vehicle_and_music] [repo_with_mixer]

Renders a driving bed (engine, tyres, wind, race music) and every non-UI cue through
tools/audio/mixdown, then reports for each cue how far its strongest third-octave band
rises above the bed over the loudest 200 ms, and how much a laptop-speaker filter costs.
Writes out/audio/items/mixcheck.json and a demo, out/audio/items/mixcheck.mp3.
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy import signal

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'common'))
import aud  # noqa: E402

OUT = os.path.join(aud.ROOT, 'out', 'audio', 'items')
EDGES = 250 * 2 ** (np.arange(17) / 3)
DEMO = ['guli.get', 'pickup.get', 'pickup.granted', 'race.overtake', 'homing_kite.warn', 'threat.warn', 'takraw_ball.use',
        'durian_trap.hit', 'sky_toll.windup', 'race.lap']


def render(repo, name, sheet, packs):
    p = os.path.join(OUT, name + '.json')
    with open(p, 'w') as f:
        json.dump(dict(sheet, format='audio-cuesheet', seed=1), f)
    cmd = ['npm', 'run', '-s', 'headless', '--', 'tools/audio/mixdown/render.ts', '--sheet', p, '--no-builtin',
           '--out', os.path.join(OUT, name + '.wav'), '--stems']
    for k in packs:
        cmd += ['--pack', k]
    r = subprocess.run(cmd, cwd=repo, capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stdout + r.stderr)
    print(r.stdout.strip().splitlines()[-1])
    return lambda stem='': aud.load(os.path.join(OUT, f'{name}{stem}.wav')).astype(float)


def bed(d):
    return {'duration': d,
            'music': [{'t': 0, 'id': 'marina-night', 'fade': 0.1}],
            'engines': [{'t': 0, 'end': d, 'kart': 'quayside', 'keys': [
                {'t': 0, 'rpm': 0.62, 'load': 1}, {'t': d / 2, 'rpm': 0.7, 'load': 1}, {'t': d, 'rpm': 0.62, 'load': 1}]}],
            'loops': [{'t': 0, 'end': d, 'cue': 'drive.tyre', 'level': 0.9, 'fade': 0.1},
                      {'t': 0, 'end': d, 'cue': 'drive.wind', 'level': 0.8, 'fade': 0.1}]}


def bands(x):
    f, _, Z = signal.stft(x.mean(1), aud.SR, nperseg=4096, noverlap=3072)
    P = np.abs(Z) ** 2
    return np.array([P[(f >= a) & (f < b)].sum(0) for a, b in zip(EDGES[:-1], EDGES[1:])]) + 1e-16


def main():
    packs = [sys.argv[1]] if len(sys.argv) > 1 else []
    repo = sys.argv[2] if len(sys.argv) > 2 else aud.ROOT
    with open(os.path.join(aud.ROOT, 'src', 'audio', 'banks', 'items.json')) as f:
        bank = json.load(f)
    pack = os.path.join(OUT, 'pack')
    os.makedirs(pack, exist_ok=True)
    with open(os.path.join(pack, 'bank.json'), 'w') as f:
        json.dump(bank, f)
    if not os.path.islink(os.path.join(pack, 'assets')):
        os.symlink(aud.ASSETS, os.path.join(pack, 'assets'))

    b = render(repo, 'bed', bed(24), packs)
    trim = 10 ** (-2.5 / 20)  # the driver trims race music by 2.5 dB
    music = b('.music')[2 * aud.SR:] * trim
    drive = (b('.engine') + b('.sfx'))[2 * aud.SR:]
    Bm, Bd = np.median(bands(music), 1), np.median(bands(drive), 1)

    t, plan = 0.5, []
    for k, c in bank['cues'].items():
        if k.startswith('ui.'):
            continue
        e = c['samples'][0]
        n = min(e['dur'], 2.0)
        plan.append((k, t, n, 'loopStart' in e))
        t += n + 0.3
    sheet = {'duration': t + 0.5, 'cues': [{'t': a, 'cue': k} for k, a, _, L in plan if not L],
             'loops': [{'t': a, 'end': a + n, 'cue': k, 'fade': 0.02} for k, a, n, L in plan if L]}
    x = render(repo, 'solo', sheet, [pack])('.sfx')
    lap = signal.butter(2, 250, 'high', fs=aud.SR, output='sos')
    res = {}
    for k, a, n, _ in plan:
        seg = x[int(a * aud.SR):int((a + n) * aud.SR)]
        S = bands(np.pad(seg, ((0, aud.SR // 4), (0, 0))))
        w = 9  # ~200 ms
        i = np.convolve(S.sum(0), np.ones(w), 'valid').argmax()
        S = S[:, i:i + w].mean(1)
        duck = 10 ** (-bank['cues'][k].get('duck', 0) / 10)
        r = 10 * np.log10(S / (Bd + Bm * duck))
        cost = aud.lufs_max(seg) - aud.lufs_max(signal.sosfilt(lap, seg, axis=0))
        res[k] = {'overBedDb': round(float(np.sort(r)[-2:].mean()), 1), 'atHz': round(float(EDGES[r.argmax()] * 1.12)),
                  'laptopLossDb': round(float(cost), 1), 'lufs': round(aud.lufs_max(seg), 1),
                  'peakDb': round(float(20 * np.log10(np.abs(seg).max() + 1e-9)), 1)}
    with open(os.path.join(OUT, 'mixcheck.json'), 'w') as f:
        json.dump(res, f, indent=1)
    for k, v in sorted(res.items(), key=lambda kv: kv[1]['overBedDb']):
        print(f"{k:18s} {v['overBedDb']:6.1f} dB @{v['atHz']:5d} Hz  laptop -{v['laptopLossDb']:.1f}  {v['lufs']} LUFS  pk {v['peakDb']}")

    t, cues = 1.5, []
    for k in DEMO:
        cues.append({'t': t, 'cue': k})
        t += max(1.3, bank['cues'][k]['samples'][0]['dur'] + 0.3)
    sh = bed(t + 1)
    sh['cues'] = cues
    sh['volumes'] = {'music': 0.87}
    demo = render(repo, 'demo', sh, packs + [pack])()
    y = aud._f32(demo)
    aud._ff(aud._raw(y) + ['-c:a', 'libmp3lame', '-b:a', '160k', '-id3v2_version', '0', os.path.join(OUT, 'mixcheck.mp3')], y.tobytes())
    for fn in os.listdir(OUT):
        if fn.endswith('.wav') or (fn.endswith('.json') and fn != 'mixcheck.json' and fn != 'metrics.json'):
            os.remove(os.path.join(OUT, fn))


if __name__ == '__main__':
    main()
