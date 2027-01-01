"""Joint least-squares solve of road heights over the whole graph."""
from collections import defaultdict
import heapq, math, os
import numpy as np
import shapely
from scipy import sparse
from scipy.sparse.csgraph import dijkstra
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from shapely.strtree import STRtree

from ..common import read_json, r2
from ..frame import to_xz
from .base import kind, road_class

STEP = 15.0
GRADE = {"motorway": 0.06, "trunk": 0.07, "primary": 0.09, "secondary": 0.10, "tertiary": 0.11,
         "unclassified": 0.15, "residential": 0.14, "road": 0.14, "living_street": 0.16, "service": 0.18}
RANK = {"motorway": 6, "trunk": 5, "primary": 4, "secondary": 3, "tertiary": 2, "unclassified": 1, "residential": 1, "road": 1}
CLEAR = 7.0  # deck to road: 5.4 m headroom plus structure depth
WATER_LIFT = {"river": 4.5, "reservoir": 5.5, "sea": 6.0}
RAMP_REACH = 350.0
CHORD_TOL = 0.15
CURATED = os.path.join(os.path.dirname(__file__), "structures.json")


def limit(e):
    g = GRADE.get(road_class(e), 0.13)
    return round(g + 0.01, 3) if e.get("link") and g < 0.1 else g


def rank(e):
    return RANK.get(road_class(e), 0)


def level(e):
    k, v = kind(e), e.get("layer") or 0
    return max(v, 1) if k == "bridge" else min(v, -1) if k == "tunnel" else 0


def _expressway(e):
    return road_class(e) in ("motorway", "trunk")


def _approach(edges):
    """Ground edges that may ramp off the terrain: walk away from each portal of a sizeable structure,
    staying on comparable roads and stopping at the first junction shared with ordinary streets."""
    adj, by_portal = defaultdict(list), defaultdict(list)
    for i, e in enumerate(edges):
        if kind(e) == "ground":
            adj[e["from"]].append((e["to"], i)); adj[e["to"]].append((e["from"], i))
        elif rank(e) >= 3:
            by_portal[e["from"]].append(i); by_portal[e["to"]].append(i)
    out = {}
    for p, srcs in sorted(by_portal.items()):
        src = edges[max(srcs, key=lambda i: rank(edges[i]))]
        if p not in adj:
            continue
        # a portal that is itself an ordinary junction stays on the ground
        fast = _expressway(src) or src.get("link")
        main = rank(src)
        best = {p: 0.0}
        h = [(0.0, p)]
        reach = RAMP_REACH if fast else 180.0
        while h:
            d, n = heapq.heappop(h)
            if d > best[n] or d > reach:
                continue
            outs = adj[n]
            usable = [(m, i) for m, i in outs if _expressway(edges[i]) or (rank(edges[i]) >= max(2, main - 1) and (not fast or edges[i].get("way") == src.get("way") or rank(edges[i]) >= 4))]
            # carry on through minor side accesses; stop at real junctions
            major = [1 for _, i in outs if rank(edges[i]) >= 1]
            if not fast and len(major) > (1 if n == p else 2):
                continue
            if fast and any(rank(edges[i]) >= 3 and (m2, i) not in usable for m2, i in outs):
                continue
            for m, i in usable:
                out[i] = max(out.get(i, 0), 1 - d / reach)
                nd = d + edges[i]["length"]
                if nd < best.get(m, 1e18):
                    best[m] = nd; heapq.heappush(h, (nd, m))
    return out, by_portal


class Net:
    """Solver graph. Ground edges keep their own vertices (thinned where crowded) so the output
    `y` is the exact solved profile; structures and approaches get extra stations."""

    def __init__(self, base):
        self.edges = base.edges
        nid = {n["id"]: i for i, n in enumerate(base.nodes)}
        pos = [(n["x"], n["z"]) for n in base.nodes]
        self.approach, _ = _approach(self.edges)
        dense = self.approach
        self.chains, self.orig, self.param = [], [], []
        a, b, L, owner = [], [], [], []
        for ei, e in enumerate(self.edges):
            p = np.asarray(e["points"], float)
            s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
            total = s[-1]
            fine = ei in dense or kind(e) != "ground"
            st = [0.0]
            for k in range(1, len(s)):
                gap = s[k] - st[-1]
                step = STEP if fine else 60.0
                if gap > step * 1.4:
                    m = int(math.ceil(gap / step))
                    st += [st[-1] + gap * j / m for j in range(1, m)]
                    gap = s[k] - st[-1]
                if k < len(s) - 1 and gap >= 6 and total - s[k] >= 6:
                    st.append(s[k])
            st.append(total)
            st = np.array(st)
            idx = [nid[e["from"]]]
            for t in st[1:-1]:
                idx.append(len(pos))
                pos.append((np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])))
            idx.append(nid[e["to"]])
            idx = np.array(idx)
            self.chains.append(idx); self.param.append(st); self.orig.append(s)
            a.append(idx[:-1]); b.append(idx[1:]); L.append(np.maximum(np.diff(st), 0.25))
            owner.append(np.full(len(idx) - 1, ei))
        self.pos = np.array(pos)
        self.a, self.b, self.L, self.owner = map(np.concatenate, (a, b, L, owner))
        self.n = len(pos)
        self.ekind = np.array([kind(e) for e in self.edges])
        self.seg_kind = self.ekind[self.owner]
        self.lim = np.array([limit(e) for e in self.edges])[self.owner]
        self.inc = defaultdict(list)
        for ei, c in enumerate(self.chains):
            self.inc[int(c[0])].append((int(c[1]), ei))
            self.inc[int(c[-1])].append((int(c[-2]), ei))


def _rows(c, v, n):
    m = len(c)
    if m == 0:
        return sparse.csr_matrix((0, n))
    return sparse.csr_matrix((v.ravel(), (np.repeat(np.arange(m), c.shape[1]), c.ravel())), shape=(m, n))


def _gram(A, w=1.0):
    if np.ndim(w):
        A = sparse.diags(np.sqrt(w)) @ A
    return A.T @ A if np.ndim(w) else w * (A.T @ A)


def _bending(net):
    P, Q, S, la, lb, wts = [], [], [], [], [], []
    for ei, (c, st) in enumerate(zip(net.chains, net.param)):
        e = net.edges[ei]
        w = (1 + 0.5 * rank(e)) * (3.0 if net.ekind[ei] != "ground" else 1.0)
        for k in range(1, len(c) - 1):
            P.append(c[k - 1]); Q.append(c[k]); S.append(c[k + 1]); la.append(st[k] - st[k - 1]); lb.append(st[k + 1] - st[k]); wts.append(w)
    for node, inc in net.inc.items():
        if len(inc) < 2:
            continue
        d = net.pos[[i for i, _ in inc]] - net.pos[node]
        ln = np.linalg.norm(d, axis=1)
        d = d / np.maximum(ln, 1e-6)[:, None]
        for i in range(len(inc)):
            for j in range(i + 1, len(inc)):
                if len(inc) == 2 or d[i] @ d[j] < -0.6:
                    r = min(rank(net.edges[inc[i][1]]), rank(net.edges[inc[j][1]]))
                    P.append(inc[i][0]); Q.append(node); S.append(inc[j][0]); la.append(ln[i]); lb.append(ln[j]); wts.append(1 + 0.5 * r)
    P, Q, S = (np.array(v, int) for v in (P, Q, S))
    l1, l2 = np.maximum(la, 8.0), np.maximum(lb, 8.0)
    # penalise change in grade; the span weight keeps long segments from dominating less
    v = np.column_stack((STEP / l1, -STEP / l1 - STEP / l2, STEP / l2))
    return _rows(np.column_stack((P, Q, S)), v, net.n), np.array(wts)


def crossings(net):
    geoms = [e["geom"] for e in net.edges]
    tree = STRtree(geoms)
    off = np.nonzero(net.ekind != "ground")[0]
    res, seen = [], set()
    if not len(off):
        return res
    ii, jj = tree.query([geoms[i] for i in off], predicate="intersects")
    for i, j in zip(off[ii], jj):
        i, j = int(i), int(j)
        key = (min(i, j), max(i, j))
        if i == j or key in seen:
            continue
        seen.add(key)
        A, B = net.edges[i], net.edges[j]
        if {A["from"], A["to"]} & {B["from"], B["to"]} or level(A) == level(B):
            continue
        u, l = (i, j) if level(A) > level(B) else (j, i)
        for pt in shapely.get_parts(geoms[u].intersection(geoms[l])):
            c = pt.centroid
            res.append((_near(net, u, c), _near(net, l, c), u, l))
    return res


def _near(net, ei, pt):
    t = net.edges[ei]["geom"].project(pt)
    return int(net.chains[ei][int(np.argmin(np.abs(net.param[ei] - t)))])


def _components(net, k):
    seen, out = set(), []
    for i in range(len(net.edges)):
        if net.ekind[i] != k or i in seen:
            continue
        seen.add(i); stack, comp = [i], []
        while stack:
            j = stack.pop(); comp.append(j)
            c = net.chains[j]
            for s in (int(c[0]), int(c[-1])):
                for _, o in net.inc[s]:
                    if net.ekind[o] == k and o not in seen:
                        seen.add(o); stack.append(o)
        out.append(comp)
    return out


def _graph(net, mask):
    return sparse.coo_matrix((net.L[mask], (net.a[mask], net.b[mask])), shape=(net.n, net.n)).tocsr()


def _ties(net):
    pr = cKDTree(net.pos).query_pairs(30.0, output_type="ndarray")
    own = np.zeros(net.n, int); own[net.a] = net.owner; own[net.b] = net.owner
    dirs = np.zeros((net.n, 2))
    d = (net.pos[net.b] - net.pos[net.a]) / np.maximum(net.L, 1e-6)[:, None]
    dirs[net.b] = d; dirs[net.a] = d
    lvl = np.array([level(e) for e in net.edges])[own]
    wid = np.array([e["width"] for e in net.edges])[own]
    i, j = pr[:, 0], pr[:, 1]
    dist = np.hypot(*(net.pos[i] - net.pos[j]).T)
    gap = dist - 0.5 * (wid[i] + wid[j])
    f = np.array([c[0] for c in net.chains]); t = np.array([c[-1] for c in net.chains])
    ei, ej = own[i], own[j]
    share = (f[ei] == f[ej]) | (f[ei] == t[ej]) | (t[ei] == f[ej]) | (t[ei] == t[ej])
    sel = (ei != ej) & ~share & (lvl[i] == lvl[j]) & (gap < 10) & (dist > 1) & (np.abs((dirs[i] * dirs[j]).sum(1)) > 0.8)
    w = np.where(lvl[i[sel]] == 0, 0.2, 0.3) * np.clip(1.2 - gap[sel] / 10, 0.1, 1)
    # normalise by how many ties each sample has
    i, j = i[sel], j[sel]
    cnt = np.bincount(np.concatenate([i, j]), minlength=net.n)
    w = w * 2 / np.maximum(np.maximum(cnt[i], cnt[j]), 2)
    return _rows(np.column_stack((i, j)), np.tile([1.0, -1.0], (len(i), 1)), net.n), w


def _curated(base, net):
    out = {}
    for r in read_json(CURATED)["structures"]:
        x, z = to_xz(r["lon"], r["lat"])
        for i, e in enumerate(net.edges):
            if net.ekind[i] != r["kind"] or road_class(e) not in r["classes"]:
                continue
            if base.bridge_names.get(e["id"]) in r["names"] or e.get("name") in r["names"]:
                if np.min(np.hypot(net.pos[net.chains[i], 0] - x, net.pos[net.chains[i], 1] - z)) < r["radius"]:
                    out[i] = {**r, "c": (x, z)}
    return out


def solve(base, terrain_at, water_at, min_ground):
    """terrain_at(x,z): continuous land surface. water_at(x,z): (level or nan, kind)."""
    net = Net(base)
    X, Z = net.pos.T
    n = net.n
    g = terrain_at(X, Z).astype(float)
    wl, wk = water_at(X, Z)
    wet = np.isfinite(wl)

    gm = net.seg_kind == "ground"
    on_ground = np.zeros(n, bool); on_ground[net.a[gm]] = True; on_ground[net.b[gm]] = True
    ranks = np.array([rank(e) for e in net.edges])
    tgt = g.copy()
    tw = np.zeros(n)
    lo = np.full(n, -np.inf); hi = np.full(n, np.inf)
    cur = _curated(base, net)
    net.curated = cur
    flat = on_ground & (g <= min_ground + 1e-6)
    portal_dist = np.full(n, np.inf)
    slack = np.zeros(n)  # offset a portal may carry onto the approach

    is_app = np.array([i in net.approach for i in range(len(net.edges))])
    am = is_app[net.owner]
    minor = gm & ~am & (ranks[net.owner] < 1)
    stop = gm & ~am & ~minor
    ends = lambda m: np.concatenate([net.a[m], net.b[m]])
    anchored = np.zeros(n, bool); anchored[ends(stop)] = True
    free = np.zeros(n, bool); free[ends(am)] = True; free &= ~anchored
    anchors = np.nonzero(anchored & np.isin(np.arange(n), ends(am)))[0]
    room = dijkstra(_graph(net, am), directed=False, indices=anchors, min_only=True, limit=RAMP_REACH) if len(anchors) else np.full(n, np.inf)
    room = np.where(free, np.minimum(room, 250.0), 0.0)

    up_zone = np.zeros(n, bool); down_zone = np.zeros(n, bool)
    GA = _graph(net, am)
    for k in ("bridge", "tunnel"):
        for comp in _components(net, k):
            top = max(comp, key=lambda i: (ranks[i], net.edges[i]["length"]))
            cls = road_class(net.edges[top])
            total = sum(net.edges[i]["length"] for i in comp)
            samples = np.unique(np.concatenate([net.chains[i] for i in comp]))
            portals = samples[on_ground[samples]]
            rate = limit(net.edges[top]) * 0.8
            if len(portals):
                mask = np.zeros(n, bool); mask[samples] = True
                G = _graph(net, mask[net.a] & mask[net.b] & ~gm)
                dist, _, src = dijkstra(G, directed=False, indices=portals, min_only=True, return_predecessors=True)
                portal_dist[samples] = dist[samples]
                source = np.where(src >= 0, src, portals[0])
                base_g, extra = g[source], np.minimum(room[source], 220.0)
                dm = dijkstra(GA, directed=False, indices=portals, min_only=True, limit=RAMP_REACH)
                zone = np.isfinite(dm) & free
                if k == "bridge":
                    up_zone |= zone
                else:
                    down_zone |= zone
            else:
                dist = np.full(n, 1e4); base_g = np.full(n, float(np.median(g[samples]))); extra = np.zeros(n)
            extent = float(dist[samples].max())
            comp_lift = ranks[top] >= 4 and total > 300
            for i in comp:
                e, c = net.edges[i], net.chains[i]
                c = c[~on_ground[c]]
                if not len(c):
                    continue
                slack[c] = dist[c] + extra[c]
                reach = rate * slack[c]
                if k == "bridge":
                    w_ = wet[c]; wc = c[w_]
                    if len(wc):
                        lift = np.array([WATER_LIFT.get(v, 3.0) for v in wk[wc]])
                        lo[wc] = np.maximum(np.minimum(wl[wc] + lift, base_g[wc] + reach[w_]), min_ground)
                    tgt[c] = g[c]; tw[c] = 0.0
                    if comp_lift:
                        off = CLEAR + 1.0 + 6 * (level(e) - 1)
                        tgt[c] = g[c] + np.minimum(off, 0.7 * reach + 1)
                        tw[c] = 0.01 if e.get("link") else 0.06
                    lo[c] = np.maximum(lo[c], min_ground)
                    if i in cur:
                        r = cur[i]
                        dc = np.hypot(X[c] - r["c"][0], Z[c] - r["c"][1])
                        tgt[c] = np.minimum(r["peakY"] - 0.035 * np.maximum(dc - 60, 0), base_g[c] + reach)
                        tw[c] = 0.5
                else:
                    lvl = -level(e)
                    if cls in ("motorway", "trunk"):
                        depth, w = (10.0 if cls == "motorway" else 8.0) + 6 * (lvl - 1), 0.08
                    elif ranks[top] >= 2:
                        depth, w = (0.0, 0.0) if extent < 300 else (8.0 + 6 * (lvl - 1), 0.06)
                    else:
                        depth, w = (0.0, 0.0) if total < 80 else (4.0 + 3.5 * min(lvl - 1, 2), 0.05)
                    tgt[c] = np.minimum(g[c], np.maximum(g[c] - depth, base_g[c] - 0.8 * reach)) if depth else g[c]
                    tw[c] = w
                    w_ = wet[c]; wc = c[w_]
                    if len(wc):
                        want = cur[i]["y"] if i in cur else None
                        hi[wc] = np.maximum(want if want is not None else wl[wc] - 12, base_g[wc] - reach[w_])
                        if want is not None:
                            tgt[wc] = hi[wc]; tw[wc] = 0.5

    cons = []
    for u, l, eu, el in crossings(net):
        ku, kl = net.ekind[eu], net.ekind[el]
        if u == l:
            continue
        if ku == "bridge":
            need = min(CLEAR, slack[u] * limit(net.edges[eu]) * 0.9 + max(g[u] - g[l] - 3, 0))
        else:
            bore = 2 <= ranks[el] <= 4
            need = 3.5 if ranks[el] < 2 else 5.5 if bore else CLEAR
            if not bore:
                need = min(need, slack[l] * limit(net.edges[el]) * 0.9)
            elif slack[l] < 40 or g[u] < 1:
                continue
        if need > 1.5:
            cons.append((u, l, need))
    net.cons = cons

    span = np.zeros(n); np.add.at(span, net.a, net.L / 2); np.add.at(span, net.b, net.L / 2)
    span = np.clip(span / STEP, 0.3, 6)
    wr = np.zeros(n); np.maximum.at(wr, net.a, ranks[net.owner]); np.maximum.at(wr, net.b, ranks[net.owner])
    gw = 0.1 * (1 + 0.3 * wr)
    near = np.where(free, np.clip(room / 60, 0, 1), 0.0)
    gw = gw * (1 - 0.95 * near)
    gw = np.where(wet, 1e-3, gw)
    weight = np.where(on_ground, gw, tw) * span + 1e-4
    target = np.where(on_ground, np.maximum(g, min_ground), tgt)
    lo = np.where(on_ground, np.maximum(lo, np.where(down_zone, g - 8, min_ground)), lo)
    lo = np.where(free & up_zone & ~down_zone, np.maximum(g - 0.5, min_ground), lo)
    hi = np.where(free & down_zone & ~up_zone, np.maximum(g + 0.5, min_ground + 0.5), hi)
    hi = np.where(free & up_zone, g + 7, hi)

    Ls = np.maximum(net.L, 4.0)
    S = _rows(np.column_stack((net.a, net.b)), np.column_stack((STEP / Ls, -STEP / Ls)), n)
    B, bw = _bending(net)
    T, tww = _ties(net)
    K = _gram(S, np.where(gm, 0.1, 0.3) * np.clip(net.L / STEP, 0.3, 6)) + _gram(B, bw * 8) + _gram(T, tww)
    # ramps carry structure heights out onto their approaches; all other plain roads are pinned
    ramp = free & (up_zone | down_zone)
    rm = minor
    dmin = dijkstra(_graph(net, rm), directed=False, indices=np.nonzero(ramp)[0], min_only=True, limit=80) if ramp.any() else np.full(n, np.inf)
    side = np.isfinite(dmin) & ~anchored & ~ramp & on_ground
    weight = np.where(side, weight * 0.1, weight)
    dn = ramp & down_zone
    near_down = np.isfinite(dijkstra(_graph(net, rm), directed=False, indices=np.nonzero(dn)[0], min_only=True, limit=80)) if dn.any() else np.zeros(n, bool)
    lo = np.where(side, np.where(near_down, g - 4, np.maximum(g - 0.5, min_ground)), lo)
    pin = flat & ~ramp & ~side
    # remember how much each sample may be shaped into the terrain
    dramp = dijkstra(_graph(net, gm), directed=False, indices=np.nonzero(ramp)[0], min_only=True, limit=200) if ramp.any() else np.full(n, np.inf)
    net.embed = np.where(ramp | side, 0.0, np.clip((dramp - 60) / 100, 0, 1))
    net.ground, net.on_ground, net.near, net.wet, net.pin = g, on_ground, near, wet, pin
    net.floor = min_ground
    net.y = _fit(K.tocsc(), weight, target, lo, hi, cons, net, pin, min_ground)
    return net


def project_pinned(net, y, pin, floor):
    """Keep pinned samples fixed and pull everything into the range reachable within grade limits."""
    n = net.n
    if not pin.any():
        return project_grade(net, y)
    y = np.where(pin, floor, y)
    y = np.where(pin, floor, project_grade(net, y, fixed=pin))
    step = net.lim * 0.98 * net.L
    G = sparse.coo_matrix((step, (net.a, net.b)), shape=(n, n)).tocsr()
    reach = dijkstra(G, directed=False, indices=np.nonzero(pin)[0], min_only=True)
    y = np.clip(y, floor - reach, floor + reach)
    # upper envelope of y: raising never violates the clamp above
    base = y.min()
    src = sparse.coo_matrix((np.concatenate([step, base + 1e5 - y]), (np.concatenate([net.a, np.full(n, n)]), np.concatenate([net.b, np.arange(n)]))), shape=(n + 1, n + 1)).tocsr()
    up = base + 1e5 - dijkstra(src, directed=False, indices=n)[:n]
    return np.where(pin, floor, up)


def _fit(K, w, t, lo, hi, cons, net, pin, floor, iters=16):
    n = net.n
    mean = float(np.average(t, weights=w))
    t, lo, hi = t - mean, lo - mean, hi - mean
    run = lambda M, rhs: spsolve(M.tocsc(), rhs, permc_spec="MMD_AT_PLUS_A")
    w = np.where(pin, 1e4, w); t = np.where(pin, floor - mean, t)
    lo = np.where(pin, -np.inf, lo); hi = np.where(pin, np.inf, hi)
    M0 = (K + sparse.diags(w)).tocsc()
    rhs0 = w * t
    y = run(M0, rhs0)
    maxd = net.lim * 0.93 * net.L
    on = np.zeros(len(net.a), bool); sign = np.ones(len(net.a))
    lo_on = np.zeros(n, bool); hi_on = np.zeros(n, bool)
    cu = np.array([c[0] for c in cons], int); cl = np.array([c[1] for c in cons], int); cc = np.array([c[2] for c in cons], float)
    con_on = np.zeros(len(cons), bool)
    for it in range(iters):
        P = 1.0 * 1.5 ** it
        dy = y[net.b] - y[net.a]
        on &= sign * dy > maxd * 0.98
        new = (np.abs(dy) > maxd) & ~on
        sign[new] = np.sign(dy[new]); on |= new
        lo_on = (y < lo) | (lo_on & (y < lo + 0.05))
        hi_on = (y > hi) | (hi_on & (y > hi - 0.05)) & ~lo_on
        sep = y[cu] - y[cl]
        con_on = (sep < cc) | (con_on & (sep < cc * 1.05))
        i = np.nonzero(on)[0]; j = np.nonzero(con_on)[0]
        q = np.sqrt(np.concatenate([P * np.clip(STEP / np.maximum(net.L[i], 5), 0.5, 3) ** 2, np.full(len(j), 5 + 3 * it)]))
        goal = np.concatenate([sign[i] * maxd[i], cc[j] * 1.04])
        A = _rows(np.column_stack((np.concatenate([net.a[i], cl[j]]), np.concatenate([net.b[i], cu[j]]))), np.column_stack((-q, q)), n)
        bw = (lo_on | hi_on).astype(float) * (2 + 2 * it)
        bt = np.where(lo_on, lo, np.where(hi_on, hi, 0.0))
        y = run(M0 + A.T @ A + sparse.diags(bw), rhs0 + A.T @ (q * goal) + bw * bt)
    return project_pinned(net, y + mean, pin, floor)


def project_grade(net, y, iters=2000, fixed=None):
    """Pull any remaining over-grade segments back inside their limits."""
    y = y.copy()
    maxd = net.lim * 0.99 * net.L
    for _ in range(iters):
        dy = y[net.b] - y[net.a]
        ex = np.abs(dy) - maxd
        v = np.nonzero(ex > 2e-3)[0]
        if not len(v):
            break
        c = np.sign(dy[v]) * ex[v] * 0.55
        fa = np.ones(len(v)); fb = np.ones(len(v))
        if fixed is not None:
            pa, pb = fixed[net.a[v]], fixed[net.b[v]]
            fa, fb = np.where(pa, 0, np.where(pb, 1.8, 1.0)), np.where(pb, 0, np.where(pa, 1.8, 1.0))
        acc = np.zeros(net.n)
        np.add.at(acc, net.a[v], c * fa); np.add.at(acc, net.b[v], -c * fb)
        y += acc
    return y


def records(net):
    out = []
    net.final = []
    for i, e in enumerate(net.edges):
        c, st, s = net.chains[i], net.param[i], net.orig[i]
        yc = net.y[c]
        y = np.round(np.interp(s, st, yc), 2)
        k = str(net.ekind[i])
        rec = {"id": e["id"], "edge": e["id"], "y": y.tolist(), "kind": k}
        chord = np.interp(st, s, y)
        pts = np.asarray(e["points"], float)
        if np.max(np.abs(chord - yc)) > CHORD_TOL:
            ss = np.unique(np.concatenate([s, st[1:-1]]))
            yy = np.round(np.interp(ss, st, yc), 2)
            prof = np.column_stack((np.interp(ss, s, pts[:, 0]), np.interp(ss, s, pts[:, 1]), yy))
            rec["profile"] = [[r2(a), float(h), r2(b)] for a, b, h in prof]
        else:
            prof = np.column_stack((pts, y))
        net.final.append(prof)
        rec["maxGrade"] = round(float(np.max(np.abs(np.diff(yc)) / np.maximum(np.diff(st), 0.25))), 4)
        if k != "ground":
            rel = yc - net.ground[c]
            rec["offset"] = r2(rel[np.argmax(np.abs(rel))])
            rec["estimated"] = True
            rec["heightSource"] = "curated" if i in net.curated else "estimated"
        else:
            rec["heightSource"] = "terrain"
            rel = yc - net.ground[c]
            off = rel[np.argmax(np.abs(rel))]
            if net.embed[c].min() < 0.5 and (abs(off) > 0.3 or (abs(off) >= 0.005 and net.ground[c].max() <= net.floor + 1e-6)):
                rec["ramp"] = True
                rec["estimated"] = True
                rec["heightSource"] = "estimated"
                rec["offset"] = r2(off)
        out.append(rec)
    return out


def cut_under(net):
    """Lower the roads beneath curated short decks. Runs after terrain shaping, so the grid is unaffected."""
    index = {e["id"]: i for i, e in enumerate(net.edges)}
    step = net.lim * 0.97 * net.L
    G = sparse.coo_matrix((step, (net.a, net.b)), shape=(net.n, net.n)).tocsr()
    pinned = dijkstra(G, directed=False, indices=np.nonzero(net.pin)[0], min_only=True) if net.pin.any() else np.full(net.n, np.inf)
    changed = False
    for r in read_json(CURATED).get("cuttings", []):
        if r["upper"] not in index:
            continue
        u = index[r["upper"]]
        for lid in r["lower"]:
            l = index.get(lid)
            if l is None:
                continue
            hit = net.edges[u]["geom"].intersection(net.edges[l]["geom"])
            if hit.is_empty:
                continue
            p = hit.centroid
            t = net.edges[l]["geom"].project(p)
            deck = np.interp(net.edges[u]["geom"].project(p), net.param[u], net.y[net.chains[u]])
            k = int(np.clip(np.searchsorted(net.param[l], t), 1, len(net.param[l]) - 1))
            cap = deck - r["clearance"]
            d = dijkstra(G, directed=False, indices=net.chains[l][k - 1:k + 1], min_only=True)
            limit_ = np.maximum(cap + d, net.floor - pinned)
            low = net.y > limit_ + 1e-6
            net.y = np.where(low, limit_, net.y)
            net.embed = np.where(low, 0.0, net.embed)
            net.curated[u] = r
            changed = True
    return changed
