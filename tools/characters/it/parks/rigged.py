"""Bakes the joggers and tai chi players as rigged bodies with the baker of the fitted pedestrians.

python3 tools/characters/it/parks/rigged.py <cast dir> <out dir> [--poses joints.json] [--cache DIR] [--jobs 4]
Writes pedfit.json, pedfit.bin, pedfit.webp and mask.webp, which pack.mjs adds to the set.
"""
import argparse, json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
import cast  # noqa: E402

KIND = {'jog': 'kit', 'chi': 'senior'}
GROUP = {'Malay': 'my', 'Chinese': 'cn', 'Indian': 'in', 'European': 'visit'}


def extras(who):
    return [e for word, e in (('tudung', 'scarf'), ('braid', 'long')) if word in who]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out')
    ap.add_argument('--poses', default='/tmp/parks-pose.json'); ap.add_argument('--cache'); ap.add_argument('--jobs', default='4')
    ap.add_argument('--tris', default='3000,1100,350'); ap.add_argument('--tpm', default='170')
    a = ap.parse_args()
    who = {f'park{i:02d}': w[4] for i, w in enumerate(cast.WHO)}
    with tempfile.TemporaryDirectory() as d:
        P = []
        for p in json.load(open(os.path.join(a.src, 'people.json'))):
            if p['role'] not in KIND: continue
            w = who.get(p['id'], p['prompt'])
            os.symlink(os.path.abspath(os.path.join(a.src, p['file'])), os.path.join(d, p['file']))
            P.append(dict(p, kind=KIND[p['role']], group=next((g for k, g in GROUP.items() if k in w), 'other'), extras=extras(w)))
        json.dump(P, open(os.path.join(d, 'people.json'), 'w'))
        cmd = [sys.executable, os.path.join(HERE, '..', 'pedfit', 'bake.py'), d, a.out, '--poses', a.poses, '--jobs', a.jobs, '--tris', a.tris, '--tpm', a.tpm]
        subprocess.run(cmd + (['--cache', a.cache] if a.cache else []), check=True)


if __name__ == '__main__':
    main()
