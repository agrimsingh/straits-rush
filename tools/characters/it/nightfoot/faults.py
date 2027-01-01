"""Counts footing faults in what measure.mjs recorded, before and after.

python3 tools/characters/it/nightfoot/faults.py SHOW_DIR MEASURE_DIR [--json FILE] [--worst N] [--reach 50]
SHOW_DIR is the --show folder of ground.py. Faults are those of ../footing/score.py. Only people within `reach` of the camera count.
"""
import argparse, json, os, sys
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ground import AREAS  # noqa: E402
import score as F  # noqa: E402


def judge(show, place, S):
    """Per row: whether it lies on measured ground, and its faults."""
    ok = np.zeros(len(S), bool); out = {k: np.zeros(len(S), bool) for k in ('sunk', 'afloat', 'inside')}
    for A in AREAS:
        f = os.path.join(show, A['id'] + '.npz')
        if A['place'] != place or not os.path.exists(f): continue
        x0, z0, x1, z1 = A['box']
        m = np.nonzero((S[:, 3] >= x0) & (S[:, 3] < x1) & (S[:, 5] >= z0) & (S[:, 5] < z1))[0]
        if not len(m): continue
        M = dict(np.load(f)); Q = S[m]
        i = np.minimum(((Q[:, 3] - x0) / .2).astype(int), M['G'].shape[1] - 1); j = np.minimum(((Q[:, 5] - z0) / .2).astype(int), M['G'].shape[0] - 1)
        r = Q[:, 4] - M['R'][j, i]
        # People on another storey are left out.
        k, faults = F.faults(M, Q[:, 3], Q[:, 4], Q[:, 5], A['box'])
        k = k & (r > -1.2) & (r < 1.4)
        ok[m] = k
        for n, v in faults.items(): out[n][m] = v & k
    out['any'] = out['sunk'] | out['afloat'] | out['inside']
    return ok, out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('show'); ap.add_argument('dir'); ap.add_argument('--json'); ap.add_argument('--worst', type=int, default=0); ap.add_argument('--reach', type=float, default=50); a = ap.parse_args()
    res, tot = {}, {}
    print(f"{'place':12s} {'samples':>15s} {'sunk':>13s} {'afloat':>13s} {'inside':>13s} {'all %':>13s} {'jumps':>13s} {'overlap':>13s}")
    for place in dict.fromkeys(A['place'] for A in AREAS):
        f = os.path.join(a.dir, place + '.bin')
        if not os.path.exists(f): continue
        S = np.fromfile(f, np.float32).reshape(-1, 8).astype(np.float64); C = np.array(json.load(open(f[:-4] + '.json'))).reshape(-1, 3)
        if not len(S): continue
        c = C[S[:, 6].astype(int)]; S = S[np.hypot(S[:, 3] - c[:, 0], S[:, 5] - c[:, 2]) < a.reach]
        row = {}
        for side, name in ((0, 'before'), (1, 'after')):
            Q = S[S[:, 7] == side]
            ok, E = judge(a.show, place, Q)
            row['n_' + name] = int(ok.sum())
            for k, v in E.items(): row[f'{k}_{name}'] = int(v.sum())
            row['walk_' + name] = int((E['any'] & (Q[:, 2] > 0)).sum())
            W = np.zeros((len(Q), 13)); W[:, 0], W[:, 1], W[:, 3:6], W[:, 12] = Q[:, 0], Q[:, 1], Q[:, 3:6], Q[:, 6]
            row['overlap_' + name] = F.overlaps(W, 3)
            W = W[np.lexsort((W[:, 0], W[:, 1], W[:, 12]))]
            # Two people drawn with the same id can't be told apart.
            twin = (W[1:, 1] == W[:-1, 1]) & (W[1:, 12] == W[:-1, 12]) & (W[1:, 0] == W[:-1, 0])
            for cam, i in np.unique(W[1:][twin][:, [12, 1]], axis=0): W = W[(W[:, 12] != cam) | (W[:, 1] != i)]
            same = (W[1:, 1] == W[:-1, 1]) & (W[1:, 12] == W[:-1, 12]) & (np.abs(W[1:, 0] - W[:-1, 0] - 0.2) < 0.01)
            row['jumps_' + name] = int((np.hypot(W[1:, 3] - W[:-1, 3], W[1:, 5] - W[:-1, 5])[same] > 1.2).sum())
            for k in ('sunk', 'afloat', 'inside') if a.worst else ():
                P = Q[E[k]]
                if not len(P): continue
                _, inv, cnt = np.unique(np.round(P[:, [3, 5]] / 6), axis=0, return_inverse=True, return_counts=True)
                for q in np.argsort(-cnt)[:a.worst]:
                    e = P[inv.ravel() == q]; m = e[len(e) // 2]; cam = C[int(m[6])]
                    print(f"   {name} {k} {cnt[q]} at {m[3]:.1f},{m[4]:.2f},{m[5]:.1f} walking {e[:, 2].mean():.1f} people {len(np.unique(e[:, 1]))} cam {cam[0]:.1f},{cam[1]:.2f},{cam[2]:.1f}")
        for k, v in row.items(): tot[k] = tot.get(k, 0) + v
        line(place, row); res[place] = row
    line('total', tot); res['total'] = tot
    if a.json: json.dump(res, open(a.json, 'w'), indent=1)


def line(name, r):
    pair = lambda k: f"{r[k + '_before']:5d} > {r[k + '_after']:5d}"
    pc = lambda s: 100 * r['any_' + s] / max(r['n_' + s], 1)
    print(f"{name:12s} {r['n_before']:6d} > {r['n_after']:6d} {pair('sunk')} {pair('afloat')} {pair('inside')} {pc('before'):5.1f} > {pc('after'):5.1f} {pair('jumps')} {pair('overlap')}")


if __name__ == '__main__':
    main()
