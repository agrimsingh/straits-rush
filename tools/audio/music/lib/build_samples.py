"""Rebuild lib/samples.json from the pinned CC0 libraries. Only needed when adding instruments.

python3 -m lib.build_samples   (from tools/audio/music)
Detects each set's octave convention from the audio and measures per-sample tuning.
"""
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from . import samples
from .core import CACHE, SR

LIBS = {
    'vsco': dict(repo='sgossner/VSCO-2-CE', commit='52ceb8232052f43e60090dbdccc6eff7d0252ac2',
                 name='VSCO 2 Community Edition', author='Versilian Studios (Sam Gossner), Ivy Audio (Simon Dalzell)',
                 license='CC0 1.0', url='https://github.com/sgossner/VSCO-2-CE'),
    'vcsl': dict(repo='sgossner/VCSL', commit='7f9e4b50cf48d03092cbcb8091c77bc67cd81409',
                 name='Versilian Community Sample Library (VCSL)', author='Versilian Studios (Sam Gossner and contributors)',
                 license='CC0 1.0', url='https://github.com/sgossner/VCSL'),
    'sax': dict(repo='sfzinstruments/karoryfer.weresax', commit='a4d756b21d2a573aca0d840cce7e71ba5effd4c6',
                name='Weresax', author='Karoryfer Samples', license='CC0 1.0',
                url='https://github.com/sfzinstruments/karoryfer.weresax'),
    'gtr': dict(repo='sfzinstruments/karoryfer.emilyguitar', commit='b4920dc662fd9cad6dcaccdeecffdd91c8725d8c',
                name='Emilyguitar', author='Karoryfer Samples', license='CC0 1.0',
                url='https://github.com/sfzinstruments/karoryfer.emilyguitar'),
    'agtr': dict(repo='sfzinstruments/karoryfer.shinyguitar', commit='57243cca85277dbcc120ce17c6178032f93c80f3',
                 name='Shinyguitar', author='Karoryfer Samples', license='CC0 1.0',
                 url='https://github.com/sfzinstruments/karoryfer.shinyguitar'),
    'bass': dict(repo='sfzinstruments/karoryfer.growlybass', commit='4f483268fc66b5a6d5781d421c0d11b8d08d3fc6',
                 name='Growlybass', author='Karoryfer Samples', license='CC0 1.0',
                 url='https://github.com/sfzinstruments/karoryfer.growlybass'),
    'kit': dict(repo='sfzinstruments/karoryfer.big-rusty-drums', commit='f07ce00df34a46b6b08375be56fe116cf15782bc',
                name='Big Rusty Drums', author='Karoryfer Samples', license='CC0 1.0',
                url='https://github.com/sfzinstruments/karoryfer.big-rusty-drums'),
}

IDIO = 'Idiophones/Struck Idiophones/'
MEMB = 'Membranophones/Struck Membranophones/'
SAX = 'Aerophones/Reed Aerophones/Tenor Saxophone/'
ZITH = 'Chordophones/Zithers/Dan Tranh/'

# name: (lib, dir, options)
#  hold s, ch, layers (how many loudest layers to keep), rr, spacing (min semitones between roots),
#  keep regex, lo/hi written-note filter, oct (fixed offset), notune, mode 'h' harmonic or 'p' strongest partial
PITCHED = {
    'tpt_sus': ('vsco', 'Brass/Trumpet/sus', dict(hold=3.5, layers=2)),
    'tpt_stac': ('vsco', 'Brass/Trumpet/stac', dict(hold=0.7, layers=2, rr=2)),
    'tbn_sus': ('vsco', 'Brass/Tenor Trombone/sus', dict(hold=3.0, layers=1, lo=29)),
    'tbn_stac': ('vsco', 'Brass/Tenor Trombone/stac', dict(hold=0.7, layers=1, rr=2, lo=29)),
    'hrn_sus': ('vsco', 'Brass/F Horn/sus', dict(hold=4.0, layers=1, lo=29, ch=2)),
    'hrn_stac': ('vsco', 'Brass/F Horn/stac', dict(hold=0.8, layers=1, rr=2, lo=29, ch=2)),
    'vln_sus': ('vsco', 'Strings/Violin Section/susVib', dict(hold=5.0, layers=1, ch=2, oct=12, trim=0.08)),
    'vln_spic': ('vsco', 'Strings/Violin Section/Spic', dict(hold=0.6, layers=1, rr=2, ch=2, oct=12)),
    'vc_sus': ('vsco', 'Strings/Cello Section/susvib', dict(hold=5.0, layers=1, ch=2, oct=12, trim=0.08)),
    'vc_spic': ('vsco', 'Strings/Cello Section/spic', dict(hold=0.6, layers=1, rr=2, ch=2, oct=12)),
    'flt_sus': ('vsco', 'Woodwinds/Flute/susvib', dict(hold=4.0, layers=1, rr=2)),
    'flt_stac': ('vsco', 'Woodwinds/Flute/stac', dict(hold=0.5, keep='v[1-3]', layers=1, rr=2)),
    'asx_sus': ('sax', 'Samples/alto', dict(hold=3.5, layers=2, keep=r'rr1_cnd', spacing=3)),
    'tsx_sus': ('vcsl', SAX + 'Vibrato', dict(notune=1, hold=3.5, layers=1, rr=1)),
    'tsx_nv': ('vcsl', SAX + 'Non-Vibrato', dict(hold=3.0, layers=1, spacing=2)),
    'tsx_stac': ('vcsl', SAX + 'Staccato', dict(hold=0.6, layers=1)),
    'bass': ('bass', 'sustain', dict(hold=2.0, layers=2, rr=2, keep=r'_(p|f)_', lo=40, hi=70, notune=1)),
    'gtr': ('gtr', 'notes', dict(hold=2.5, layers=1, rr=3, keep='_f_', lo=40, hi=85)),
    'agtr': ('agtr', 'Samples/acoustic', dict(hold=2.5, layers=1, rr=2, keep='vl3', lo=40, hi=80)),
    'zither': ('vcsl', ZITH + 'Normal', dict(hold=2.5, layers=2, keep='_(f|mf)_', wide=1)),
    'zither_vib': ('vcsl', ZITH + 'Vibrato', dict(hold=3.0, layers=1, keep='_mf_', wide=1)),
    'marimba': ('vcsl', IDIO + 'Marimba', dict(hold=1.6, layers=2, mode='p')),
    'vibes': ('vcsl', IDIO + 'Vibraphone/Hard Mallets', dict(hold=3.0, layers=1, mode='p')),
    'xylo': ('vcsl', IDIO + 'Xylophone/Medium Mallets', dict(hold=0.9, layers=1, mode='p')),
    'glock': ('vcsl', IDIO + 'Glockenspiel', dict(hold=2.5, layers=1, keep='medium', mode='p')),
    'fmpiano': ('vcsl', 'Electrophones/TX81Z/FM Piano', dict(hold=3.0, layers=2, lo=40, hi=84)),
    'piano': ('vcsl', 'Chordophones/Zithers/Grand Piano, Kawai/Sustains', dict(hold=3.5, layers=1, lo=24, hi=80, ch=2, spacing=3)),
    'cl_sus': ('vsco', 'Woodwinds/Clarinet/susLong', dict(hold=3.0, layers=1, oct=12)),
    'cl_stac': ('vsco', 'Woodwinds/Clarinet/stac', dict(hold=0.5, layers=1, rr=2, oct=12)),
    'harmonica': ('vcsl', 'Aerophones/Free Aerophones/Harmonica-Hohner-Super64/Sustains/Vib', dict(hold=3.0, lo=48, hi=88)),
    'harmonica_acc': ('vcsl', 'Aerophones/Free Aerophones/Harmonica-Hohner-Super64/Sustains/Accented', dict(hold=0.8, lo=48, hi=84, oct=12)),
    'vln_pizz': ('vsco', 'Strings/Violin Section/Pizz', dict(hold=1.0, layers=1, rr=2, oct=12)),
    'vc_pizz': ('vsco', 'Strings/Cello Section/pizzT', dict(hold=1.2, layers=1, rr=2, oct=12)),
    'solo_vln': ('vsco', 'Strings/Solo Violin/Arco Vib', dict(hold=3.5, layers=1, keep='_f\\.', oct=0, notune=1, trim=0.06)),
    'upright': ('vsco', 'Strings/Solo Contrabass/Pizz', dict(hold=1.5, layers=1, rr=2, oct=12, hi=40, notune=1)),
    'harp': ('vcsl', 'Chordophones/Composite Chordophones/Concert Harp', dict(hold=2.5, keep='mf', lo=40, hi=90, spacing=3)),
    'zither_trem': ('vcsl', ZITH + 'Tremolo', dict(hold=2.5, wide=1, lo=40, spacing=2)),
    'balafon': ('vcsl', IDIO + 'Balafon/Hard Mallet', dict(hold=1.2, keep='vl3', mode='p', wide=1)),
    'chimes': ('vcsl', IDIO + 'Hand Chimes', dict(hold=2.5, spacing=3, mode='p', lo=50, hi=84)),
    'recorder': ('vcsl', 'Aerophones/Edge-blown Aerophones/Baroque Tenor Recorder/SusVib', dict(hold=3.0, spacing=2)),
    'recorder_stac': ('vcsl', 'Aerophones/Edge-blown Aerophones/Baroque Tenor Recorder/Staccato', dict(hold=0.5, spacing=2)),
}

D = 'Samples/'
# name: (lib, dir, regex, hold, ch)
HITS = {
    'kick': ('kit', D + 'kick_24/kick/kick', r'vl(10|13)_rr[12]', 0.6, 1),
    'snare': ('vcsl', MEMB + 'Snare Drum, Modern 1', r'HitSN_v[3579]', 0.6, 1),
    'rimshot': ('kit', D + 'snare_14/rimshot/oh', r'vl[56]_rr[123]', 0.6, 1),
    'stick': ('kit', D + 'snare_14/sidestick/top', r'vl[34]_rr[12]', 0.4, 1),
    'hat': ('kit', D + 'hihat_14/cl/oh', r'vl[246]_rr[123]', 0.3, 1),
    'ohat': ('kit', D + 'hihat_14/ho/oh', r'vl[34]_rr[12]', 0.8, 1),
    'ride': ('kit', D + 'ride_22/rd/oh', r'vl[58]_rr[123]', 1.6, 1),
    'bell': ('kit', D + 'ride_22/bl/cl', r'vl4_rr[12]', 1.5, 1),
    'crash': ('kit', D + 'crash_17/cr/oh', r'vl[45]_rr[12]', 3.5, 2),
    'crash2': ('kit', D + 'crash_sizzle_17/cr/oh', r'vl[56]_rr[12]', 3.5, 2),
    'tom_hi': ('kit', D + 'tom_14/center/cl', r'vl[46]_rr[12]', 0.9, 1),
    'tom_mid': ('kit', D + 'tom_15/center/cl', r'vl[57]_rr[12]', 0.9, 1),
    'tom_lo': ('kit', D + 'tom_18/center/cl', r'vl[68]_rr[12]', 1.1, 1),
    'clap': ('vcsl', IDIO + 'Claps', r'^Clap_rr', 0.5, 1),
    'shaker': ('vcsl', IDIO + 'Shaker, Small', r'HighFaster', 0.25, 1),
    'tamb': ('vcsl', IDIO + 'Tambourine 1', r'Hit_v', 0.5, 1),
    'wood': ('vcsl', IDIO + 'Woodblock', r'wood_click_(m?f|ff)', 0.3, 1),
    'log_hi': ('vcsl', IDIO + 'Slit Drum', r'Hi_MedM_v[23]', 0.5, 1),
    'log_lo': ('vcsl', IDIO + 'Slit Drum', r'Lo_MedM_v[23]', 0.6, 1),
    'cowbell': ('vcsl', IDIO + 'Cowbells', r'Cowbell1_Normal', 0.5, 1),
    'frame_lo': ('vcsl', MEMB + 'Frame Drum', r'HDrumL_Hit_v', 0.6, 1),
    'frame_hi': ('vcsl', MEMB + 'Frame Drum', r'HDrumS_Hit_v', 0.5, 1),
    'frame_mute': ('vcsl', MEMB + 'Frame Drum', r'HDrumS_HitMuted_v', 0.35, 1),
    'bongo_hi': ('vcsl', MEMB + 'Bongos', r'BongoH_Hit1_v[23]', 0.4, 1),
    'bongo_lo': ('vcsl', MEMB + 'Bongos', r'BongoL_Hit1_v[23]', 0.5, 1),
    'gong_hit': ('vcsl', IDIO + 'Gong 1', r'gong_(mf|f)\.', 7.0, 2),
    'gong_tuned': ('vcsl', IDIO + 'Gong 1', r'gong_(mf|f)\.', 6.0, 2),
    'mute': ('gtr', 'noises', r'muted[1-5]_rr1', 0.15, 1),
    'clave': ('vcsl', IDIO + 'Claves', r'Claves1_Hit_v[23]', 0.25, 1),
    'tri': ('vcsl', IDIO + 'Triangles', r'Triangle1_HitM_', 0.3, 1),
    'conga': ('vcsl', MEMB + 'Conga', r'^Conga_HitN_v[23]', 0.5, 1),
    'tumba': ('vcsl', MEMB + 'Conga', r'^Tumba_HitN_v[34]', 0.6, 1),
    'slap': ('vcsl', MEMB + 'Conga', r'^Quinto_HitFM1_v2', 0.35, 1),
    'cajon': ('vcsl', IDIO + 'Cajon', r'hit1_(f|fff)_', 0.4, 1),
    'cajon_slap': ('vcsl', IDIO + 'Cajon', r'hit3_(f|mp)_', 0.35, 1),
    'taiko': ('vsco', 'VSCO 1 Percussion/drums/other/ethnic/giant/mallet', r'_ff?_', 1.6, 1),
    'gran': ('vcsl', MEMB + 'Bass Drum 1', r'_v[57]_', 2.0, 1),
    'cabasa': ('vcsl', IDIO + 'Cabasa', r'Hit_rr[12]', 0.25, 1),
    'timp': ('vcsl', MEMB + 'Timpani 1/Hit', r'Timpani[23]_Hit_v[34]', 3.0, 1),
}

TUNED = {'gong_tuned': 49.5}  # measured fundamental of an otherwise unpitched hit

PC = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}
DYN = {'ppp': 0, 'pp': 1, 'soft': 2, 'p': 2, 'mp': 3, 'mf': 4, 'med': 4, 'medium': 4, 'f': 5, 'loud': 6, 'ff': 6, 'fff': 7}


def tree(lib):
    l = LIBS[lib]
    d = os.path.join(CACHE, 'trees', l['commit'][:10])
    if not os.path.isdir(d):
        subprocess.run(['git', 'clone', '-q', '--filter=blob:none', '--no-checkout', f"https://github.com/{l['repo']}.git", d], check=True)
    out = subprocess.run(['git', '-C', d, 'ls-tree', '-r', '--name-only', l['commit']], capture_output=True, text=True, check=True)
    return out.stdout.splitlines()


def parse(fn):
    stem = fn.rsplit('.', 1)[0]
    note, dyn = None, 0
    for tok in stem.split('_'):
        t = tok.lower()
        m = re.fullmatch(r'([a-g])([#b]?)(-?\d)', t)
        if m and note is None:
            note = 12 * (int(m[3]) + 1) + PC[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]]
            continue
        m = re.fullmatch(r'vl?(\d+)', t)
        if m:
            dyn = int(m[1])
        elif t in DYN:
            dyn = DYN[t]
    return note, dyn


def spectrum(x):
    m = x.mean(1).astype(np.float64)
    a = int((0.3 if len(m) > 1.2 * SR else 0.06) * SR)
    seg = m[a:a + int(min(0.8, (len(m) - a) / SR * 0.7) * SR)]
    n = 1 << 18
    s = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), n))
    return n, s


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def at(n, s, f, tol=0.6):
    lo, hi = int(f * 2 ** (-tol / 12) * n / SR), int(f * 2 ** (tol / 12) * n / SR) + 1
    if hi >= len(s):
        return 0.0, f
    k = lo + int(np.argmax(s[lo:hi]))
    return s[k], k * SR / n


def octave_votes(n, s, note, mode):
    top = s.max()
    if mode == 'p':
        f = np.argmax(s[int(60 * n / SR):]) * SR / n + 60
        return round((12 * np.log2(f / hz(note))) )
    return [sum(at(n, s, hz(note + o) * k)[0] / top for k in (1, 3, 5)) for o in (-24, -12, 0, 12, 24)]


def tuning(n, s, root, mode, tol=0.5):
    f0 = hz(root)
    top = s.max()
    est = []
    for k in ((1,) if mode == 'p' else (1, 2, 3, 4)):
        if f0 * k > 8000:
            break
        a, f = at(n, s, f0 * k, tol)
        if a > top * 0.08:
            est.append((a, 1200 * np.log2(f / (f0 * k))))
    if not est:
        return 0
    return int(round(sum(a * c for a, c in est) / sum(a for a, _ in est)))


def build_pitched(name, lib, d, o, files):
    cand = {}
    for fn in files:
        if 'keep' in o and not re.search(o['keep'], fn):
            continue
        note, dyn = parse(fn)
        if note is None or note < o.get('lo', 0) or note > o.get('hi', 200):
            continue
        cand.setdefault(note, {}).setdefault(dyn, []).append(fn)
    chosen, last = [], -99
    for note in sorted(cand):
        if note - last < o.get('spacing', 1):
            continue
        last = note
        for layer, dyn in enumerate(sorted(cand[note])[-o.get('layers', 1):]):
            for fn in sorted(cand[note][dyn])[:o.get('rr', 1)]:
                chosen.append([fn, note, layer, 0])
    spec = dict(lib=lib, dir=d, hold=o['hold'], ch=o.get('ch', 1), trim=o.get('trim', 0.05), s=chosen)
    samples.prepare(name, spec, LIBS[lib])
    with ThreadPoolExecutor(8) as ex:
        specs = list(ex.map(lambda i: spectrum(np.load(samples.prep_path(name, spec, i))), range(len(chosen))))
    mode = o.get('mode', 'h')
    votes = [octave_votes(n, s, c[1], mode) for (n, s), c in zip(specs, chosen)]
    if mode == 'p':
        guess = int(round(np.median(votes) / 12) * 12)
        detail = sorted(set(votes))
    else:
        v = np.mean(votes, 0)
        best = max(v)
        # Lowest candidate whose odd harmonics are clearly present.
        guess = (-24, -12, 0, 12, 24)[int(np.argmax(v > best * 0.6))]
        detail = np.round(v, 2).tolist()
    off = o.get('oct', guess)
    for (n, s), c in zip(specs, chosen):
        c[1] += off
        c[3] = tuning(n, s, c[1], mode, 0.95 if o.get('wide') else 0.5)
    cents = np.array([c[3] for c in chosen])
    roots = [c[1] for c in chosen]
    print(f'{name:11s} n={len(chosen):3d} range={min(roots)}-{max(roots)} oct={off:+d} (guess {guess:+d}) {detail} '
          f'cents med={np.median(cents):.0f} min={cents.min()} max={cents.max()}', flush=True)
    short = o['hold'] < 1 and mode == 'h'
    for c in chosen:
        # Ensembles, vibrato and very short notes give unreliable single-peak estimates.
        if o.get('notune') or name.startswith(('vln', 'vc')) or abs(c[3]) > (70 if o.get('wide') else 30):
            c[3] = 0
        elif short:
            c[3] = int(c[3] / 2)
    return spec


def main():
    trees = {k: tree(k) for k in LIBS}
    by_dir = {}
    for k, t in trees.items():
        for p in t:
            d, fn = os.path.split(p)
            if fn.lower().endswith(('.wav', '.flac')):
                by_dir.setdefault((k, d), []).append(fn)
    only = sys.argv[1:]
    sets = json.load(open(samples.MANIFEST))['sets'] if only and os.path.exists(samples.MANIFEST) else {}
    for name, (lib, d, o) in PITCHED.items():
        if not only or name in only:
            sets[name] = build_pitched(name, lib, d, o, by_dir[(lib, d)])
    for name, (lib, d, rx, hold, ch) in HITS.items():
        if only and name not in only:
            continue
        fs = [f for f in by_dir[(lib, d)] if re.search(rx, f)]
        assert fs, name
        ranks = sorted({parse(f)[1] for f in fs})
        spec = dict(lib=lib, dir=d, hold=hold, ch=ch, hit=1, fade=min(hold * 0.4, 1.5), trim=0.02,
                    s=sorted([[f, 0, ranks.index(parse(f)[1]), 0] for f in fs], key=lambda c: (c[2], c[0])))
        if name in TUNED:
            root = TUNED[name]
            for c in spec['s']:
                c[1], c[3] = int(round(root)), int(round((root - round(root)) * 100))
        samples.prepare(name, spec, LIBS[lib])
        lens = [len(np.load(samples.prep_path(name, spec, i))) / SR for i in range(len(fs))]
        print(f'{name:11s} n={len(fs)} len={np.mean(lens):.2f}', flush=True)
        sets[name] = spec
    with open(samples.MANIFEST, 'w') as f:
        f.write('{"libs": ' + json.dumps(LIBS) + ',\n"sets": {\n')
        f.write(',\n'.join(f'"{k}": ' + json.dumps(v, separators=(',', ':')) for k, v in sets.items()))
        f.write('\n}}\n')


if __name__ == '__main__':
    main()
