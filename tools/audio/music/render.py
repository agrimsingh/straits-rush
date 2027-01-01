#!/usr/bin/env python3
"""Render one or more songs into game assets, review material and the bank.

  python3 tools/audio/music/render.py list
  python3 tools/audio/music/render.py check marina-night
  python3 tools/audio/music/render.py marina-night [--only main|final|overlay|stingers] [--stems] [--preview DIR]
  python3 tools/audio/music/render.py package OUTDIR marina-night [...]
  python3 tools/audio/music/render.py sources FILE.json
"""
import os

os.environ.setdefault('OMP_NUM_THREADS', '2')
os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')

import argparse
import importlib
import json
import pkgutil
import shutil

import numpy as np

from lib import check, extras, mix, review, samples
from lib.core import MUSIC, OUT, SR, aud

META = os.path.join(MUSIC, 'meta')
BANK = os.path.join(aud.ROOT, 'src', 'audio', 'banks', 'music.json')


def modules():
    out = {}
    for m in pkgutil.iter_modules([os.path.join(MUSIC, 'songs')]):
        if not m.name.startswith('_'):
            mod = importlib.import_module(f'songs.{m.name}')
            out[mod.ID] = mod
    return out


def has_final(mod):
    return getattr(mod, 'FINAL', True)


def stingers_of(mod, main, final=None):
    if hasattr(mod, 'stingers'):
        return mod.stingers(main)
    return extras.stingers(main, final, **getattr(mod, 'PALETTE', {})) if has_final(mod) else {}


def overlay_of(mod, main):
    if hasattr(mod, 'overlay'):
        return mod.overlay(main)
    return extras.overlay(main) if has_final(mod) else None


def rebuild_bank():
    """The bank is the union of meta/<song>.json, so composers working in parallel never conflict."""
    bank = {'music': {}}
    for fn in sorted(os.listdir(META)):
        if fn.endswith('.json'):
            d = json.load(open(os.path.join(META, fn)))
            if 'def' in d:
                bank['music'][d['id']] = d['def']
            if 'stingers' in d:
                bank.setdefault('stingers', {}).update(d['stingers'])
    aud.write_bank('music', bank)
    return bank


def export(rel, x, loop, meta, used_sets):
    meas = aud.lufs if loop else aud.lufs_max
    target = meas(x)
    if loop and np.abs(x).max() < 0.75:  # MP3 encoding costs about 0.4 dB
        x = x * 10 ** (0.4 / 20)
    for _ in range(2):
        ref = aud.export(rel, x, loop=loop)
        dec = aud.load(os.path.join(aud.ASSETS, rel))
        err = target - meas(dec)
        if abs(err) < 0.2:
            break
        x = aud.norm(x, target + err, ceiling_db=-2.0, loop=loop, short=not loop)
    m = aud.metrics(dec, (ref['loopStart'], ref['loopEnd']) if loop else None)
    if m['truePeak'] > -1.0:
        raise RuntimeError(f"{rel}: true peak {m['truePeak']} after encoding")
    meta['metrics'][rel] = m
    meta['sets'] = sorted(set(meta.get('sets', [])) | set(used_sets))
    print(f"  {rel}: {ref['dur']:.2f}s {m['lufs']} LUFS tp {m['truePeak']} seam {m.get('seam', '-')}")
    return ref


def cycle(ref):
    x = aud.load(os.path.join(aud.ASSETS, ref['file']))
    if 'loopStart' not in ref:
        return x
    a = int(round(ref['loopStart'] * SR))
    return x[a:a + int(round(ref['dur'] * SR))]


def publish_preview(dst):
    os.makedirs(os.path.join(dst, 'assets'), exist_ok=True)
    _copy(os.path.join(aud.ASSETS, 'music'), os.path.join(dst, 'assets', 'music'))
    shutil.copyfile(BANK, os.path.join(dst, 'bank.json'))


def render(mod, only=None, stems=False, preview=None):
    id = mod.ID
    out = os.path.join(OUT, id)
    os.makedirs(os.path.join(out, 'review'), exist_ok=True)
    os.makedirs(META, exist_ok=True)
    mpath = os.path.join(META, f'{id}.json')
    meta = json.load(open(mpath)) if only and os.path.exists(mpath) else {'id': id, 'metrics': {}}
    want = lambda k: only is None or only == k

    def save():
        with open(mpath, 'w') as f:
            json.dump(meta, f, indent=1)
        rebuild_bank()
        if preview:
            publish_preview(preview)

    if hasattr(mod, 'global_stingers'):  # a module that only holds global stingers
        meta = {'id': id, 'metrics': {}, 'stingers': {}}
        for name, song in mod.global_stingers().items():
            x, _, used = mix.render(song)
            meta['stingers'][name] = export(f'music/stinger-{name}.mp3', x, False, meta, used)
            review.write_midi(song, os.path.join(out, 'review', f'stinger-{name}.mid'))
        return save()

    main = mod.build('main')
    d = meta.setdefault('def', {})
    d.update(bpm=main.bpm, beatsPerBar=main.bpb, key=main.key, scale=main.scale, gain=main.gain)
    if hasattr(mod, 'MOOD'):
        d['mood'] = mod.MOOD
    songs, reps = {'main': main}, {}
    rpath, xpath = os.path.join(out, 'stems.json'), os.path.join(out, 'balance.json')
    bal = {}
    if only and os.path.exists(rpath):
        reps = json.load(open(rpath))
    if only and os.path.exists(xpath):
        bal = json.load(open(xpath))
    keep = lambda v: os.path.join(out, 'stems', v) if stems else None

    if want('main'):
        print(f'{id} main')
        ex, solos = {}, {}
        x, reps['main'], used = mix.render(main, keep_stems=keep('main'), report_extra=ex, excerpts=solos)
        bal['main'] = ex.get('leadMargin', [])
        shutil.rmtree(_mk(os.path.join(out, 'solo')))
        for k, y in solos.items():
            aud.save_wav(os.path.join(out, 'solo', f'{k}.wav'), y)
        d['main'] = export(f'music/{id}.mp3', x, True, meta, used)
        save()
    if has_final(mod):
        songs['final'] = mod.build('final')
        if want('final'):
            print(f'{id} final')
            ex = {}
            x, reps['final'], used = mix.render(songs['final'], keep_stems=keep('final'), report_extra=ex)
            bal['final'] = ex.get('leadMargin', [])
            d['final'] = export(f'music/{id}-final.mp3', x, True, meta, used)
            d['finalBpm'] = songs['final'].bpm
            d.pop('finalKey', None)
            if songs['final'].key != main.key:
                d['finalKey'] = songs['final'].key
    ov = overlay_of(mod, main)
    if ov and want('overlay'):
        assert ov.bpm == main.bpm and abs(ov.length / ov.bpb - round(ov.length / ov.bpb)) < 1e-6
        x, _, used = mix.render(ov)
        d['overlay'] = export(f'music/{id}-overlay.mp3', x, True, meta, used)
    if want('stingers'):
        st = {}
        for name, song in stingers_of(mod, main, songs.get('final')).items():
            x, _, used = mix.render(song)
            st[name] = export(f'music/{id}-{name}.mp3', x, False, meta, used)
        if st:
            d['stingers'] = st
    order = ['main', 'final', 'overlay', 'bpm', 'finalBpm', 'beatsPerBar', 'key', 'finalKey', 'scale', 'gain', 'mood', 'stingers']
    meta['def'] = {k: d[k] for k in order if k in d}
    save()

    json.dump(reps, open(rpath, 'w'), indent=1)
    json.dump(bal, open(xpath, 'w'), indent=1)
    rv = os.path.join(out, 'review')
    fin = songs.get('final')
    same = fin is not None and [s.label for s in fin.sections] == [s.label for s in main.sections]
    review.plot(main, os.path.join(rv, f'{id}-arrangement.png'), fin if same else None)
    if fin is not None and not same:
        review.plot(fin, os.path.join(rv, f'{id}-final-arrangement.png'))
    review.write_chart(songs, reps, os.path.join(rv, f'{id}-chart.md'),
                       {v: (bal.get(v, []), check.report(s)) for v, s in songs.items()})
    review.write_midi(main, os.path.join(rv, f'{id}.mid'))
    if 'final' in songs:
        review.write_midi(songs['final'], os.path.join(rv, f'{id}-final.mid'))
    cdir = os.path.join(out, 'clips')
    shutil.rmtree(cdir, ignore_errors=True)
    top = max(main.sections, key=lambda s: s.energy)
    peak = top.start * main.spb - main.bpb * main.spb if (top.start + top.length / 2) * main.spb > 45 else None
    sdir = _mk(os.path.join(out, 'solo'))
    solos = {f[:-4]: aud.load(os.path.join(sdir, f)) for f in sorted(os.listdir(sdir))} if fin is not None else {}
    if 'main' in d:
        review.clips(cdir, id, cycle(d['main']), cycle(d['final']) if 'final' in d else None, peak, solos)


def package(dst, ids):
    """Assemble assets, clips, spectrograms, metrics and score material for a review package."""
    for sub in ('assets/music', 'clips', 'spec', 'score'):
        os.makedirs(os.path.join(dst, sub), exist_ok=True)
    metrics, total = {}, 0
    chart = review.spectrogram()
    for id in ids:
        meta = json.load(open(os.path.join(META, f'{id}.json')))
        metrics.update(meta['metrics'])
        for rel in meta['metrics']:
            shutil.copyfile(os.path.join(aud.ASSETS, rel), os.path.join(dst, 'assets', rel))
            total += os.path.getsize(os.path.join(aud.ASSETS, rel))
        src = os.path.join(OUT, id)
        d = meta.get('def', {})
        if 'overlay' in d:  # overlay heard on top of the main loop, as in game
            a, o = cycle(d['main']), cycle(d['overlay'])
            n = min(len(a), 2 * len(o))
            tmp, aud.ASSETS = aud.ASSETS, os.path.join(src, 'clips')
            try:
                aud.export(f'{id}-overlay.mp3', aud.norm(a[:n] + np.tile(o, (2, 1))[:n], -16))
            finally:
                aud.ASSETS = tmp
        for ref in list(d.get('stingers', {}).values()) + list(meta.get('stingers', {}).values()):
            shutil.copyfile(os.path.join(aud.ASSETS, ref['file']),
                            os.path.join(_mk(os.path.join(src, 'clips')), os.path.basename(ref['file'])))
        for fn in sorted(os.listdir(os.path.join(src, 'clips'))):
            shutil.copyfile(os.path.join(src, 'clips', fn), os.path.join(dst, 'clips', fn))
            chart(os.path.join(dst, 'clips', fn), os.path.join(dst, 'spec', fn[:-4] + '.jpg'))
        if os.path.isdir(os.path.join(src, 'review')):
            _copy(os.path.join(src, 'review'), os.path.join(dst, 'score'))
    json.dump(metrics, open(os.path.join(dst, 'metrics.json'), 'w'), indent=1)
    print(f'packaged {len(metrics)} assets, {total / 1e6:.2f} MB')


def _copy(src, dst):
    _mk(dst)
    for fn in os.listdir(src):
        shutil.copyfile(os.path.join(src, fn), os.path.join(dst, fn))


def _mk(p):
    os.makedirs(p, exist_ok=True)
    return p


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('args', nargs='+')
    ap.add_argument('--only', choices=['main', 'final', 'overlay', 'stingers'])
    ap.add_argument('--stems', action='store_true', help='also write stem WAVs under out/audio/music/')
    ap.add_argument('--preview', help='mirror bank.json and assets/music/ here as each renders')
    a = ap.parse_args()
    mods = modules()
    cmd = a.args[0]
    if cmd == 'list':
        for id, m in mods.items():
            print(id, '-', getattr(m, 'TITLE', ''))
    elif cmd == 'check':
        for id in a.args[1:]:
            mod = mods[id]
            if hasattr(mod, 'global_stingers'):
                for k, s in mod.global_stingers().items():
                    print(f'{k}: {s.length * s.spb + s.tail:.1f}s, {review.key_name(s)}')
                    for c in check.clashes(s) + check.ranges(s):
                        print('  ', c)
                continue
            for v in ('main', 'final') if has_final(mod) else ('main',):
                s = mod.build(v)
                print(f'{id} {v}: {s.length / s.bpb:g} bars, {s.length * s.spb:.1f}s, {review.key_name(s)}')
                for c in check.report(s):
                    print('  ', c)
    elif cmd == 'sources':
        used = {s for fn in os.listdir(META) for s in json.load(open(os.path.join(META, fn)))['sets']}
        rows = [{'file': None, 'set': n, 'url': samples.url(lib, path), 'author': lib['author'], 'license': lib['license']}
                for n, _, lib, path in samples.sets_used_files(used)]
        json.dump(rows, open(a.args[1], 'w'), indent=0)
        print(len(rows), 'pinned source files')
    elif cmd == 'bank':
        rebuild_bank()
    elif cmd == 'package':
        package(a.args[1], a.args[2:] or list(mods))
    else:
        for id in (list(mods) if cmd == 'all' else a.args):
            render(mods[id], a.only, a.stems, a.preview)


if __name__ == '__main__':
    main()
