"""Counts footing faults in what measure.mjs recorded, before and after.

python3 tools/characters/it/footing/score.py PROBE_DIR MEASURE_DIR [--json FILE] [--worst N]
A sample is one person at one moment. `sunk` and `afloat`: feet more than 10 cm under or over the drawn ground.
`inside`: standing in a planter, hedge, trunk, wall or piece of furniture. `jumps`: sudden sideways shifts, counted over everyone recorded.
`overlap`: within 0.35 m of someone else.
"""
import argparse, json, os, sys
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import relief as R  # noqa: E402

TOL = 0.1


def faults(M, x, y, z, box):
    x0, z0 = box[:2]; D, W = M['G'].shape
    i, j = np.floor((x - x0) / R.S).astype(int), np.floor((z - z0) / R.S).astype(int)
    ok = (i >= 0) & (j >= 0) & (i < W) & (j < D)
    i, j = i.clip(0, W - 1), j.clip(0, D - 1)
    ok &= M['keep'][j, i]
    d = M['G'][j, i] - y
    inside = ok & M['core'][j, i]
    free = ok & ~inside
    return ok, dict(sunk=free & (d > TOL), afloat=free & (d < -TOL), inside=inside)


def overlaps(S, o):
    key = S[:, 12] * 10000 + np.round(S[:, 0] * 5)
    order = np.argsort(key, kind='stable')
    n = 0
    for Q in np.split(S[order], np.nonzero(np.diff(key[order]))[0] + 1):
        if len(Q) < 2: continue
        D = np.hypot(Q[:, o, None] - Q[:, o], Q[:, o + 2, None] - Q[:, o + 2]) + 9 * (np.abs(Q[:, o + 1, None] - Q[:, o + 1]) > 1.5)
        np.fill_diagonal(D, 9)
        n += int((D.min(1) < 0.35).sum())
    return n


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('probe'); ap.add_argument('dir'); ap.add_argument('--json'); ap.add_argument('--worst', type=int, default=0); a = ap.parse_args()
    out, tot = {}, {}
    print(f"{'place':11s} {'samples':>8s} {'sunk':>13s} {'afloat':>13s} {'inside':>13s} {'all %':>13s} {'moved %':>8s} {'jumps':>13s} {'overlap':>13s}")
    for A in R.AREAS:
        f = os.path.join(a.dir, A['id'] + '.bin')
        if not os.path.exists(f): continue
        S = np.fromfile(f, np.float32).reshape(-1, 13).astype(np.float64)
        X = R.load(a.probe, A)
        Q = S[np.lexsort((S[:, 0], S[:, 1], S[:, 12]))]
        G, shut, keep, core, _ = R.classify(A, X)
        M = dict(G=G, shut=shut & keep, core=core & keep, keep=keep)
        # Only people on the level that was measured, or sunk in its deck.
        x0, z0 = A['box'][:2]
        i, j = np.floor((S[:, 3] - x0) / R.S).astype(int), np.floor((S[:, 5] - z0) / R.S).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < G.shape[1]) & (j < G.shape[0])
        S, i, j = S[ok], i[ok], j[ok]
        r = S[:, 4] - X['R'][j, i]
        S = S[keep[j, i] & (r > -1.2) & (r < 0.5)]
        row = dict(n=len(S))
        for name, o in (('before', 6), ('after', 9)):
            _, F = faults(M, S[:, o], S[:, o + 1], S[:, o + 2], A['box'])
            for k, v in F.items(): row[f'{k}_{name}'] = int(v.sum())
            row['any_' + name] = int((F['sunk'] | F['afloat'] | F['inside']).sum())
            row[name] = F
            row['overlap_' + name] = overlaps(S, o)
        row['moved'] = int((np.hypot(S[:, 9] - S[:, 6], S[:, 11] - S[:, 8]) > 0.1).sum())
        same = (Q[1:, 1] == Q[:-1, 1]) & (Q[1:, 12] == Q[:-1, 12]) & (np.abs(Q[1:, 0] - Q[:-1, 0] - 0.2) < 0.01)
        for name, o in (('before', 6), ('after', 9)):
            O = Q[:, [o, o + 2]] - Q[:, [3, 5]]
            # Sideways shifts of more than 0.8 m within 0.2 s.
            row['jumps_' + name] = int((np.hypot(*(O[1:] - O[:-1]).T)[same] > 0.8).sum())
        for k, v in row.items():
            if isinstance(v, int): tot[k] = tot.get(k, 0) + v
        line(A['id'], row)
        if a.worst:
            for name, o in (('before', 6), ('after', 9)):
                for k, v in row[name].items():
                    if not v.any(): continue
                    P = S[v]; cells, inv, cnt = np.unique(np.round(P[:, [o, o + 2]] / 6), axis=0, return_inverse=True, return_counts=True)
                    for c in np.argsort(-cnt)[:a.worst]:
                        q = P[inv.ravel() == c]; e = q[len(q) // 2]
                        print(f"   {name} {k} {cnt[c]} at {e[o]:.1f},{e[o+1]:.2f},{e[o+2]:.1f} clip {int(e[2])} crowd y {e[4]:.2f} people {len(np.unique(q[:, 1]))}")
        del row['before'], row['after']
        out[A['id']] = row
    line('total', tot)
    out['total'] = tot
    if a.json: json.dump(out, open(a.json, 'w'), indent=1)


def line(name, r):
    n = max(r['n'], 1)
    pair = lambda k: f"{r[k + '_before']:5d} > {r[k + '_after']:5d}"
    print(f"{name:11s} {r['n']:8d} {pair('sunk')} {pair('afloat')} {pair('inside')} {100 * r['any_before'] / n:5.1f} > {100 * r['any_after'] / n:5.1f} {100 * r['moved'] / n:8.1f} {pair('jumps')} {pair('overlap')}")


if __name__ == '__main__':
    main()
