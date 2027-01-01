"""terraces.py seats.json PACK_DIR
Groups found seats into terraces and tables and adds them to the pack's manifest."""
import json, sys
import numpy as np
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

src, pack = sys.argv[1], sys.argv[2]
out, tid = [], 0
for site, rows in json.load(open(src)).items():
    if len(rows) < 6: continue
    R = np.array(rows)
    # Lone seats away from any group are rarely dining chairs.
    R = R[[len(j) > 2 for j in cKDTree(R[:, [0, 2]]).query_ball_point(R[:, [0, 2]], 3.5)]]
    if len(R) < 6: continue
    fwd = np.c_[-np.sin(R[:, 3]), -np.cos(R[:, 3])]
    mid = R[:, [0, 2]] + fwd * (R[:, 5:6] + 0.35)
    n, lab = connected_components(cKDTree(mid).sparse_distance_matrix(cKDTree(mid), 0.6, output_type='coo_matrix'), directed=False)
    c = R[:, [0, 2]].mean(0)
    # Where each diner's plate goes: over the place setting laid on Boat Quay's tables, else just inside the edge.
    to = R[:, 8:10] - R[:, [0, 2]]; dist = np.linalg.norm(to, axis=1); half = R[:, 10]
    small = (dist < 1.2) & (half < 0.8)
    quay = 'boat-quay' in site
    off = np.where(dist > 0.78, 0.42, 0.24) if quay else np.maximum(half - 0.17, 0.2)
    reach = np.where(small, dist - off, R[:, 5] + 0.18)
    reach = np.clip(reach, 0.32, 0.55)
    # Room left in the middle for a shared dish.
    room = np.where(small, dist - reach, 0.3)
    S = np.c_[R[:, :7], lab + tid, reach, np.where(small, R[:, 8], mid[:, 0]), np.where(small, R[:, 9], mid[:, 1]), room]
    tid += n
    out.append(dict(id=site, x=round(float(c[0]), 1), z=round(float(c[1]), 1), r=round(float(np.linalg.norm(R[:, [0, 2]] - c, axis=1).max()), 1),
                    seats=[round(float(v), 3) for v in S.ravel()]))
    print(site, len(R), 'seats at', n, 'tables')
m = json.load(open(pack + '/diners.json')); m['terraces'] = out
json.dump(m, open(pack + '/diners.json', 'w'))
