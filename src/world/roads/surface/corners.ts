// Junction geometry: rounded kerb returns, merge gores, hubs, cluster cores and verge aprons.
import { clamp, lerp, reverse2, wrapAngle } from '../kit/geom';
import type { Junction } from '../kit/types';
import { area2, convex, decompose, earcut, hull, pushQuad, widen, type Ring } from './clip';
import { isLayby } from '../kit/fullerton-layby';
import { isCrossover, stretchSide } from '../kit/fullerton-sections';
import { LEVEL, rankOf, newAt, stripAt, type Net, type Strip } from './net';
import { F_CORE, F_FRONT, F_MARGIN, F_MEDIAN, K_DECK, K_PAINT, kerb, nextGroup, piece, quadPiece, type Source } from './pieces';
import { cornerSite } from './sites';
import { baseOut, kerbStyle, roadFlags, roadMat } from './style';
import { DECKWALK, DIVIDER, M, MARGIN, MEDIAN, NONE, WALK, sideAt, type SideAt, type Verges } from './verge';

export const ROAD_BASE = 10000;

interface TP { x: number; y: number; z: number; ox: number; oz: number; t: number; id: number; s: number; sg: 1 | -1 }
/** `stop` is the distance to the first junction that branches off on this kerb's side. */
interface Trace { p: TP[]; len: number; h: number; st: Strip; stop: number }


const RADIUS = [1.2, 3.5, 6, 7.5, 9, 10, 14];

/** Walk the kerb line leaving a node along half-edge h. `sgH` is the side in the half-edge's own frame. */
function trace(net: Net, h: number, sgH: 1 | -1, maxLen: number): Trace {
  const p: TP[] = [];
  let t = 0, cur = h, guard = 0, stop = Infinity;
  const first = net.strip(h >> 1);
  while (guard++ < 8 && t < maxLen) {
    const st = net.strip(cur >> 1), rev = (cur & 1) === 1, sg = (rev ? -sgH : sgH) as 1 | -1;
    for (let k = 0; k < st.n; k++) {
      const i = rev ? st.n - 1 - k : k;
      const ox = st.lx[i] * sg, oz = st.lz[i] * sg, x = st.x[i] + ox * st.h[i], z = st.z[i] + oz * st.h[i];
      const q = p[p.length - 1];
      if (q) {
        const d = Math.hypot(x - q.x, z - q.z);
        if (d < 0.05) continue;
        t += d;
      }
      p.push({ x, y: st.y[i], z, ox, oz, t, id: st.id, s: st.s[i], sg });
      if (t > maxLen) break;
    }
    const node = rev ? st.e.a : st.e.b, back = cur ^ 1, o = net.out[node];
    if (o.length === 2) { cur = o[0] === back ? o[1] : o[0]; continue; }
    if (o.length < 2 || t >= maxLen) break;
    // continue around the boundary of the block, past side roads of the same or lower class
    const i = o.indexOf(back), m = o.length;
    let k = i, next = -1;
    for (let q = 1; q < m; q++) {
      k = (k + (sgH === -1 ? m - 1 : 1)) % m;
      if (rankOf(net.endEdge(o[k])) === 0 && first.rank > 0) continue;
      next = o[k]; break;
    }
    if (next < 0) break;
    const inner = net.city.innerEdges.has(st.id);
    let sw = sgH === -1 ? net.ang[back] - net.ang[next] : net.ang[next] - net.ang[back];
    if (sw < 0) sw += Math.PI * 2;
    if (Math.abs(sw - Math.PI) > (inner ? 1.9 : 0.45) || (st.e.length > 45 && !inner && first !== st)) { stop = t; break; }
    if (next >> 1 === h >> 1) break;
    cur = next;
  }
  return { p, len: t, h, st: first, stop };
}

function traceAt(tr: Trace, t: number): TP {
  const p = tr.p;
  t = clamp(t, 0, tr.len);
  let i = 0;
  while (i < p.length - 2 && p[i + 1].t < t) i++;
  const a = p[i], b = p[i + 1], u = clamp((t - a.t) / (b.t - a.t || 1), 0, 1);
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u), ox: lerp(a.ox, b.ox, u), oz: lerp(a.oz, b.oz, u), t, id: a.id, sg: a.sg, s: b.id === a.id ? lerp(a.s, b.s, u) : a.s };
}

function cross(A: Trace, B: Trace): [number, number] | null {
  let best: [number, number] | null = null, bs = Infinity;
  for (let i = 0; i + 1 < A.p.length; i++) {
    const a = A.p[i], b = A.p[i + 1];
    if (a.t > bs) break;
    const ex = b.x - a.x, ez = b.z - a.z;
    for (let j = 0; j + 1 < B.p.length; j++) {
      const c = B.p[j], d = B.p[j + 1];
      if (a.t + c.t > bs) break;
      const fx = d.x - c.x, fz = d.z - c.z, den = ex * fz - ez * fx;
      if (Math.abs(den) < 1e-9) continue;
      const qx = c.x - a.x, qz = c.z - a.z, u = (qx * fz - qz * fx) / den, v = (qx * ez - qz * ex) / den;
      if (u < -0.01 || u > 1.01 || v < -0.01 || v > 1.01) continue;
      const ta = lerp(a.t, b.t, u), tb = lerp(c.t, d.t, v);
      if (a.id === c.id) continue;
      if (ta + tb < bs) { bs = ta + tb; best = [ta, tb]; }
    }
  }
  return best;
}

/** Split long edges of a closed or open stride-2 line. */
export function densify2(r: number[], step: number, closed = true): number[] {
  const o: number[] = [], n = r.length;
  for (let i = 0; i < n; i += 2) {
    o.push(r[i], r[i + 1]);
    if (!closed && i + 2 === n) break;
    const j = (i + 2) % n, k = Math.ceil(Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]) / step);
    for (let q = 1; q < k; q++) o.push(lerp(r[i], r[j], q / k), lerp(r[i + 1], r[j + 1], q / k));
  }
  return o;
}

/**
 * Fill a general polygon. On slopes the pieces are triangles of a dense outline so heights follow;
 * `level` gives the surface height.
 */
export function fill(src: Source, ring: number[], sloped: boolean, level: (x: number, z: number) => number, prio: number, mat: number, road: boolean, edge: number, f: number, out = 2) {
  const grp = nextGroup();
  const r = sloped ? densify2(ring, 5) : ring;
  const put = (x: number, z: number, o: number[]) => o.push(x, z, level(x, z), x, -z, 0, out);
  if (sloped) {
    const tri = earcut(r);
    if (tri) {
      for (let i = 0; i < tri.idx.length; i += 3) {
        const o: number[] = [];
        for (let k = 0; k < 3; k++) put(tri.pts[tri.idx[i + k] * 2], tri.pts[tri.idx[i + k] * 2 + 1], o);
        piece(src, o, prio, mat, road, edge, grp, f);
      }
      return grp;
    }
  }
  for (const part of decompose(r)) { const c = convex(widen(part, put)); if (c) piece(src, c, prio, mat, road, edge, grp, f); }
  return grp;
}

export function siteCorners(net: Net, verges: Verges, nodes: number[], j: Junction | null, src: Source) {
  const d = net.city.data;
  const nodeOf = (h: number) => { const e = net.endEdge(h); return h & 1 ? e.b : e.a; };
  const built = new Set<string>();

  const tryPair = (ha: number, hb: number, open: boolean) => {
    const key = ha + ':' + hb;
    if (built.has(key) || ha >> 1 === hb >> 1 || isLayby(net.endEdge(ha)) || isLayby(net.endEdge(hb))) return;
    built.add(key);
    let sw = net.ang[hb] - net.ang[ha];
    if (sw < 0) sw += Math.PI * 2;
    if (sw > 3.0 && !open) return;
    if (sw > 3.4) return;
    const A = trace(net, ha, -1, 70), B = trace(net, hb, 1, 70);
    if (A.p.length < 2 || B.p.length < 2) return;
    const X = cross(A, B);
    if (!X) return;
    corner(net, verges, A, B, X[0], X[1], j, src);
  };

  if (nodes.length > 1) {
    // outer arms ordered around the cluster
    const arms: number[] = [];
    for (const n of nodes) for (const h of net.out[n]) if (!net.city.innerEdges.has(h >> 1)) arms.push(h);
    const cx = nodes.reduce((s, n) => s + d.nodes[n].x, 0) / nodes.length, cz = nodes.reduce((s, n) => s + d.nodes[n].z, 0) / nodes.length;
    const at = newAt(), ord = new Map<number, number>();
    for (const h of arms) {
      const st = net.strip(h >> 1), L = st.s[st.n - 1], q = Math.min(L, 30);
      stripAt(st, h & 1 ? L - q : q, at);
      ord.set(h, Math.atan2(at.z - cz, at.x - cx));
    }
    arms.sort((a, b) => ord.get(a)! - ord.get(b)!);
    for (let i = 0; i < arms.length; i++) {
      const a = arms[i], b = arms[(i + 1) % arms.length];
      if (nodeOf(a) !== nodeOf(b)) tryPair(a, b, true);
      if (nodeOf(a) !== nodeOf(b) && Math.cos(net.ang[a] - net.ang[b]) > 0.85) {
        // twin carriageways entering side by side: close the ground between their mouths
        const A = net.endEdge(a), B = net.endEdge(b);
        const NA = d.nodes[nodeOf(a)], NB = d.nodes[nodeOf(b)];
        if (Math.hypot(NA.x - NB.x, NA.z - NB.z) < (A.width + B.width) / 2 + 10 && Math.abs(NA.y - NB.y) < LEVEL && rankOf(A) > 0 && rankOf(B) > 0) sealMouth(net, a, b, src);
      }
    }
    // seal the core of compact clusters
    const pts: number[] = [];
    let top: Strip | null = null, lo = Infinity, hi = -Infinity;
    for (const n of nodes) {
      const N = d.nodes[n]; lo = Math.min(lo, N.y); hi = Math.max(hi, N.y);
      for (const h of net.out[n]) {
        const st = net.strip(h >> 1);
        if (!top || st.prio > top.prio) top = st;
        // reach out to the edge of the roads crossing this one, never beyond a neighbouring arm's half width
        let reach = 0;
        for (const q of net.out[n]) if (Math.abs(Math.sin(net.ang[q] - net.ang[h])) > 0.7 && rankOf(net.endEdge(q)) > 0) reach = Math.max(reach, net.endEdge(q).width / 2);
        const L = st.s[st.n - 1], r = Math.min(L, reach * 0.95);
        for (const k of [0, r]) {
          stripAt(st, h & 1 ? L - k : k, at);
          const w = at.h * 0.95;
          pts.push(at.x + at.lx * w, at.z + at.lz * w, at.x - at.lx * w, at.z - at.lz * w);
        }
      }
    }
    const core = hull(pts);
    if (top && hi - lo < LEVEL && core.length >= 6 && area2(core) < 2500) {
      const y0 = (lo + hi) / 2, T = top;
      fill(src, core, net.varies(cx, cz), (x, z) => net.height(x, z, coreY(net, nodes, x, z, y0)), ROAD_BASE - 500, roadMat(T.e), true, T.id, roadFlags(T.e) | F_CORE, 0);
    }
  }

  for (const n of nodes) {
    const o = net.out[n];
    if (o.length >= 3) for (let i = 0; i < o.length; i++) tryPair(o[i], o[(i + 1) % o.length], false);
    else if (o.length === 2) {
      const st = net.strip(o[0] >> 1);
      if (!(o[0] & 1 ? st.joinB : st.joinA)) for (let i = 0; i < 2; i++) tryPair(o[i], o[1 - i], false);
    }
    hub(net, n, o, src);
  }
}

/**
 * Twin carriageways entering side by side: fill the mouth between them out to a line square to both,
 * just beyond where either kerb first opens onto free ground, so no notch is left in front of the nose.
 */
function sealMouth(net: Net, a: number, b: number, src: Source) {
  const A = trace(net, a, -1, 40), B = trace(net, b, 1, 40);
  if (A.p.length < 2 || B.p.length < 2) return;
  const blockers: number[][] = [];
  const near = new Set<number>(), P0 = A.p[0];
  net.segsIn({ minX: P0.x - 35, minZ: P0.z - 35, maxX: P0.x + 35, maxZ: P0.z + 35 }, (e) => near.add(e.id));
  const own = new Set([...A.p, ...B.p].map((p) => p.id));
  for (const id of near) {
    if (own.has(id)) continue;
    const st = net.strip(id);
    if (st.rank === 0) continue;
    for (let i = 0; i < st.n; i++) {
      if (i + 1 >= st.n || Math.abs(st.y[i] - P0.y) > LEVEL * 1.2 || Math.hypot(st.x[i] - P0.x, st.z[i] - P0.z) > 70) continue;
      const q = [st.x[i] - st.lx[i] * st.h[i], st.z[i] - st.lz[i] * st.h[i], st.x[i + 1] - st.lx[i + 1] * st.h[i + 1], st.z[i + 1] - st.lz[i + 1] * st.h[i + 1], st.x[i + 1] + st.lx[i + 1] * st.h[i + 1], st.z[i + 1] + st.lz[i + 1] * st.h[i + 1], st.x[i] + st.lx[i] * st.h[i], st.z[i] + st.lz[i] * st.h[i]];
      blockers.push(q);
    }
  }
  const covered = (x: number, z: number) => blockers.some((q) => { let pos = 0, neg = 0; for (let i = 0; i < 8; i += 2) { const j = (i + 2) % 8, c = (q[j] - q[i]) * (z - q[i + 1]) - (q[j + 1] - q[i + 1]) * (x - q[i]); if (c > 0) pos++; else neg++; } return !pos || !neg; });
  const free = (T: Trace) => { for (let t = 0; t < Math.min(T.len, 30); t += 0.5) { const p = traceAt(T, t); if (!covered(p.x + p.ox * 0.3, p.z + p.oz * 0.3)) return t; } return -1; };
  const fa = free(A), fb = free(B);
  if (fa < 0 || fb < 0 || (fa === 0 && fb === 0 && !cross(A, B))) return;
  let dx = Math.cos(net.ang[a]) + Math.cos(net.ang[b]), dz = Math.sin(net.ang[a]) + Math.sin(net.ang[b]); const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  const along = (p: { x: number; z: number }) => (p.x - P0.x) * dx + (p.z - P0.z) * dz;
  const pa = traceAt(A, fa), pb = traceAt(B, fb);
  if (Math.abs(along(pa) - along(pb)) > 10) return;
  const end = Math.max(along(pa), along(pb)) + 0.6;
  const at = (T: Trace) => { for (let t = 0; t <= T.len; t += 0.25) { const p = traceAt(T, t); if (along(p) >= end) return p; } return null; };
  const ea = at(A), eb = at(B);
  if (!ea || !eb) return;
  const gap = Math.hypot(ea.x - eb.x, ea.z - eb.z);
  if (gap > 11 || (eb.x - ea.x) * ea.ox + (eb.z - ea.z) * ea.oz <= 0) return;
  const d = net.city.data, NA = d.nodes[a & 1 ? A.st.e.b : A.st.e.a], NB = d.nodes[b & 1 ? B.st.e.b : B.st.e.a];
  const ring = hull([NA.x, NA.z, NB.x, NB.z, ea.x - ea.ox, ea.z - ea.oz, eb.x - eb.ox, eb.z - eb.oz, NA.x - dx * 2, NA.z - dz * 2, NB.x - dx * 2, NB.z - dz * 2]);
  const T = A.st.prio > B.st.prio ? A.st : B.st, y0 = (NA.y + NB.y) / 2, prio = ROAD_BASE - 520;
  const grp = fill(src, ring, net.varies(NA.x, NA.z), (x, z) => net.height(x, z, y0), prio, roadMat(T.e), true, T.id, roadFlags(T.e) | F_CORE, 0);
  if (gap > 0.3) kerb(src, [ea.x, ea.z, net.height(ea.x, ea.z, ea.y)], [eb.x, eb.z, net.height(eb.x, eb.z, eb.y)], [dx, dz], [dx, dz], 0, grp, prio, T.id, kerbStyle(T.e, true));
}

function coreY(net: Net, nodes: number[], x: number, z: number, y0: number) {
  let best = Infinity, y = y0;
  for (const n of nodes) { const N = net.city.data.nodes[n], q = (N.x - x) ** 2 + (N.z - z) ** 2; if (q < best) { best = q; y = N.y; } }
  return y;
}

/** Asphalt fill whose whole outline may carry a kerb. */
function fringe(net: Net, src: Source, r: number[], st: Strip, y0: number, sloped: boolean) {
  if (r.length < 6 || area2(r) > 400) return;
  const prio = ROAD_BASE - 450 + st.prio * 0.1, lvl = (x: number, z: number) => (sloped ? net.height(x, z, y0) : y0);
  const grp = fill(src, r, sloped, lvl, prio, roadMat(st.e), true, st.id, roadFlags(st.e) | F_CORE, 0);
  if (st.rank === 0) return;
  const N = (i: number) => { const j = (i + 2) % r.length, ex = r[j] - r[i], ez = r[j + 1] - r[i + 1], l = Math.hypot(ex, ez) || 1; return [ez / l, -ex / l]; };
  const J = (a: number[], b: number[]) => { if (a[0] * b[0] + a[1] * b[1] < 0.8) return a; const x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  let s = 0;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length, l = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    if (l < 0.2) continue;
    const n = N(i);
    if (l < 6) kerb(src, [r[i], r[i + 1], lvl(r[i], r[i + 1])], [r[j], r[j + 1], lvl(r[j], r[j + 1])], J(n, N((i + r.length - 2) % r.length)), J(n, N(j)), s, grp, prio, st.id, kerbStyle(st.e, false));
    s += l;
  }
}

/** Close the wedge left between end sections where arms meet at an angle. */
function hub(net: Net, n: number, o: number[], src: Source) {
  if (o.length < 2) return;
  const N = net.city.data.nodes[n];
  const sts = o.map((h) => net.strip(h >> 1));
  if (o.length === 2 && (o[0] & 1 ? sts[0].joinB : sts[0].joinA)) return;
  const top = sts.reduce((a, b) => (b.prio > a.prio ? b : a));
  const sloped = sts.some((s) => s.sloped);
  // hull of all end sections seals wedges between arms
  const pts: number[] = [];
  o.forEach((h, k) => {
    const s = sts[k], i = h & 1 ? s.n - 1 : 0, q = h & 1 ? Math.max(0, s.n - 2) : 1;
    const dx = s.x[q] - s.x[i], dz = s.z[q] - s.z[i], l = Math.hypot(dx, dz) || 1, ext = Math.min(1, l * 0.5) / l;
    for (const g of [1, -1]) pts.push(s.x[i] + s.lx[i] * s.h[i] * g * 0.98 + dx * ext, s.z[i] + s.lz[i] * s.h[i] * g * 0.98 + dz * ext, s.x[i] + s.lx[i] * s.h[i] * g, s.z[i] + s.lz[i] * s.h[i] * g);
  });
  const hh = hull(pts);
  // taper a wide road into a fork of narrower ones
  sts.forEach((w, k) => {
    const kids = o.map((h, q) => ({ h, s: sts[q] })).filter((c, q) => q !== k && Math.cos(net.ang[c.h] - net.ang[o[k]]) < -0.5 && c.s.e.width < w.e.width * 0.85);
    if (kids.length < 2) return;
    const i = o[k] & 1 ? w.n - 1 : 0, fp = [w.x[i] + w.lx[i] * w.h[i], w.z[i] + w.lz[i] * w.h[i], w.x[i] - w.lx[i] * w.h[i], w.z[i] - w.lz[i] * w.h[i]], at2 = newAt();
    // On each side run from the wide corner to the outer kerb of the outermost branch.
    const ux = -Math.cos(net.ang[o[k]]), uz = -Math.sin(net.ang[o[k]]), cx0 = w.x[i], cz0 = w.z[i];
    const sideOf = (x: number, z: number) => (x - cx0) * uz - (z - cz0) * ux;
    const A0 = [fp[0], fp[1]], B0 = [fp[2], fp[3]];
    const pick = (sg: number) => {
      let best: { c: (typeof kids)[0]; g: number; v: number } | null = null;
      for (const c of kids) {
        const L = c.s.s[c.s.n - 1], r = Math.min(L, 12);
        stripAt(c.s, c.h & 1 ? L - r : r, at2);
        for (const g of [1, -1]) { const v = sg * sideOf(at2.x + at2.lx * at2.h * g, at2.z + at2.lz * at2.h * g); if (!best || v > best.v) best = { c, g, v }; }
      }
      return best!;
    };
    const reach = 16, out: number[] = [];
    const run = (from: number[], sg: number) => {
      const { c, g } = pick(sg), L = c.s.s[c.s.n - 1], r = Math.min(L, reach), res: number[] = [];
      stripAt(c.s, c.h & 1 ? L - r : r, at2);
      const ex = at2.x + at2.lx * at2.h * g, ez = at2.z + at2.lz * at2.h * g;
      // control point straight ahead of the wide corner keeps the kerb tangent to the wide road
      const qx = from[0] + ux * r * 0.5, qz = from[1] + uz * r * 0.5;
      for (let s = 0; s <= 8; s++) {
        const t = s / 8, a = (1 - t) ** 2, b = 2 * t * (1 - t), d = t * t;
        let x = a * from[0] + b * qx + d * ex, z = a * from[1] + b * qz + d * ez;
        stripAt(c.s, c.h & 1 ? L - r * t : r * t, at2);
        const kx = at2.x + at2.lx * at2.h * g, kz = at2.z + at2.lz * at2.h * g, over = sg * (sideOf(kx, kz) - sideOf(x, z));
        if (over > 0) { x += uz * sg * over; z -= ux * sg * over; }
        res.push(x, z);
      }
      return res;
    };
    const sgA = Math.sign(sideOf(A0[0], A0[1])) || 1, ra = run(A0, sgA), rb = run(B0, -sgA);
    out.push(...ra);
    for (let s = rb.length - 2; s >= 0; s -= 2) out.push(rb[s], rb[s + 1]);
    fringe(net, src, area2(out) < 0 ? reverse2(out) : out, w, N.y, sloped);
  });
  const cap = convex(widen(hh, (x, z, w) => w.push(x, z, sloped ? net.height(x, z, N.y) : N.y, x, -z, 0, 1)));
  if (cap) piece(src, cap, ROAD_BASE - 300 + top.prio * 0.1, roadMat(top.e), true, top.id, nextGroup(), roadFlags(top.e) | F_CORE);
  // round cap on the outside of wide gaps between consecutive arms
  for (let i = 0; i < o.length; i++) {
    const a = i, b = (i + 1) % o.length;
    let sw = net.ang[o[b]] - net.ang[o[a]];
    if (sw <= 0) sw += Math.PI * 2;
    if (sw <= Math.PI + 0.05) continue;
    const sa = sts[a], sb = sts[b], ia = o[a] & 1 ? sa.n - 1 : 0, ib = o[b] & 1 ? sb.n - 1 : 0;
    // outside of A is its right (outward), of B its left
    const ga = (o[a] & 1 ? 1 : -1), gb = (o[b] & 1 ? -1 : 1);
    const ra = sa.h[ia], rb = sb.h[ib];
    const a0 = Math.atan2(sa.lz[ia] * ga, sa.lx[ia] * ga), a1 = Math.atan2(sb.lz[ib] * gb, sb.lx[ib] * gb);
    const span = wrapAngle(a1 - a0);
    if (span < 0.05) continue;
    const grp = nextGroup(), prio = ROAD_BASE - 200 + top.prio * 0.1;
    const yc = sloped ? net.height(N.x, N.z, N.y) : N.y;
    const ring = [N.x, N.z, yc, N.x, -N.z, 0, 0];
    const k = clamp(Math.ceil((span * Math.max(ra, rb)) / 1.2), 1, 8), style = kerbStyle(top.e, true);
    let prev: number[] = [], po: number[] = [];
    for (let q = 0; q <= k; q++) {
      const an = a0 + (span * q) / k, r = lerp(ra, rb, q / k), c = Math.cos(an), s = Math.sin(an);
      const x = N.x + c * r, z = N.z + s * r, v = [x, z, sloped ? net.height(x, z, N.y) : N.y];
      ring.push(v[0], v[1], v[2], x, -z, 0, 0);
      if (q) kerb(src, prev, v, po, [c, s], q * r * span / k, grp, prio, top.id, style);
      prev = v; po = [c, s];
    }
    const cv = convex(ring);
    if (cv) piece(src, cv, prio, roadMat(top.e), true, top.id, grp, roadFlags(top.e) | F_CORE);
  }
}

function corner(net: Net, verges: Verges, A: Trace, B: Trace, ta: number, tb: number, j: Junction | null, src: Source) {
  const pa = traceAt(A, ta);
  const pb = traceAt(B, tb);
  if (Math.abs(pa.y - pb.y) > LEVEL) return;
  const sa = net.strip(pa.id), sb = net.strip(pb.id), rank = Math.min(sa.rank, sb.rank);
  const la = A.len - ta, lb = B.len - tb;
  if (la < 0.8 || lb < 0.8) return;
  const dirAt = (T: Trace, t: number) => {
    const t0 = clamp(t, 0, Math.max(0, T.len - 4)), p = traceAt(T, t0), q = traceAt(T, t0 + 4);
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  const da = dirAt(A, ta), db = dirAt(B, tb);
  const th = Math.atan2(da[0] * db[1] - da[1] * db[0], da[0] * db[0] + da[1] * db[1]);
  if (th < 0.03 || th > 2.95) return;
  const fast = rank >= 5 || (j?.kind === 'merge' && rank >= 3) ;
  const top = sa.prio > sb.prio ? sa : sb, mat = roadMat(top.e), flags = roadFlags(top.e) | F_CORE;
  const sloped = sa.sloped || sb.sloped || A.st.sloped;
  const Y = (x: number, z: number, y: number) => (sloped ? net.height(x, z, y) : y);
  const prio = ROAD_BASE - 400 + top.prio * 0.1;
  const fitted = cornerSite(sa.e, sb.e), style0 = fitted ? 0 : kerbStyle(top.e, sa.rank > 0 && sb.rank > 0);
  const limit = (l: number, T: Trace) => (T.stop < Infinity ? l * 0.75 : l);
  const capA = limit(la, A), capB = limit(lb, B);

  const curve: number[][] = [];
  let lead = false; // a merge gore
  let tA: number, tB: number;

  const gap = isCrossover(A.st.e) || isCrossover(B.st.e);
  const fork = stretchSide(A.st.e) === 'slip' || stretchSide(B.st.e) === 'slip';
  if (th < 0.6 && rank > 0 && !gap) {
    // gore: fill until the gap opens, then a short rounded nose
    const G = fork ? 2.6 : sa.rank >= 6 || (fast && sa.e.speed >= 70) ? 2.4 : 1.4, maxL = Math.min(capA, capB, fork ? 40 : fast && sa.e.speed >= 70 ? 45 : 24);
    let l = 0;
    for (; l < maxL; l += 1) {
      const p = traceAt(A, ta + l), q = traceAt(B, tb + l);
      if (Math.hypot(p.x - q.x, p.z - q.z) > G && l > 1) break;
    }
    l = Math.min(l, maxL);
    if (l < 1) l = Math.min(1, capA, capB);
    if (l < 0.5) return;
    tA = tB = l;
    lead = true;
  } else {
    let R = RADIUS[rank];
    if (rank === 0 && Math.max(sa.rank, sb.rank) >= 1) R = 1.5;
    if (rank === 1 && Math.max(sa.rank, sb.rank) >= 3 && !gap) R = 5;
    if (gap) R = 1.6;
    if ((sa.e.link || sb.e.link || sa.e.slip || sb.e.slip) && rank > 0) R *= 1.3;
    else if (rank >= 4 && j && j.signal >= 0) R *= 1.35;
    const t = R / Math.tan(th / 2);
    tA = Math.min(t, capA, R * 2.2); tB = Math.min(t, capB, R * 2.2);
    if (Math.min(tA, tB) < 0.4) return;
  }
  const ea = ta + tA, eb = tb + tB;
  const TA = traceAt(A, ea), TB = traceAt(B, eb);
  const chord = Math.hypot(TA.x - TB.x, TA.z - TB.z);
  // control point: intersection of the end tangents
  const ua = dirAt(A, Math.max(0, ea - 3)), ub = dirAt(B, Math.max(0, eb - 3));
  let cx = pa.x, cz = pa.z;
  const den = ua[0] * ub[1] - ua[1] * ub[0];
  if (Math.abs(den) > 1e-3) {
    const k = ((TB.x - TA.x) * ub[1] - (TB.z - TA.z) * ub[0]) / den;
    if (k < 0 && k > -3 * (tA + tB)) { cx = TA.x + ua[0] * k; cz = TA.z + ua[1] * k; }
  }
  if (lead) {
    const mx = (TA.x + TB.x) / 2, mz = (TA.z + TB.z) / 2;
    let bx = pa.x - mx, bz = pa.z - mz; const l = Math.hypot(bx, bz) || 1;
    const dep = Math.min(l, chord * 0.9);
    cx = mx + (bx / l) * dep; cz = mz + (bz / l) * dep;
  }
  const segs = lead ? 8 : clamp(Math.ceil((chord * (Math.PI - th)) / 0.7), 3, 16);
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
    const x = w0 * TA.x + w1 * cx + w2 * TB.x, z = w0 * TA.z + w1 * cz + w2 * TB.z;
    curve.push([x, z, Y(x, z, lerp(TA.y, TB.y, u))]);
  }
  // strip of quads between the curve and a spine running inside both carriageways
  const inset = Math.min(0.8, sa.e.width / 3, sb.e.width / 3);
  const spine: number[][] = [];
  // back point on the bisector behind the crossing, inside the overlap
  let ix = -(pa.ox + pb.ox), iz = -(pa.oz + pb.oz); const il = Math.hypot(ix, iz);
  if (il < 0.05) { ix = -(da[0] + db[0]); iz = -(da[1] + db[1]); }
  const ib = Math.hypot(ix, iz) || 1, back = (sa.e.width + sb.e.width) / 4 / Math.max(0.5, Math.sin(th / 2));
  const bd = Math.min(back, 12);
  const Q = [pa.x + (ix / ib) * bd, pa.z + (iz / ib) * bd];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, first = u <= 0.5, w = first ? u * 2 : (1 - u) * 2;
    const T = first ? A : B, e0 = first ? ea : eb, p0 = first ? ta : tb;
    const p = traceAt(T, lerp(e0, p0, w));
    const x0 = p.x - p.ox * inset, z0 = p.z - p.oz * inset, k = w * w;
    const x = lerp(x0, Q[0], k), z = lerp(z0, Q[1], k);
    spine.push([x, z, Y(x, z, p.y)]);
  }
  const grp = nextGroup(), V = (p: number[]) => [p[0], p[1], p[2], p[0], -p[1], 0, 1];
  const G = (q: number[][]) => { const o: Ring[] = []; pushQuad(o, q.flatMap(V)); for (const r of o) piece(src, r, prio, mat, true, top.id, grp, flags); };
  if (!lead) for (let i = 0; i < segs; i++) G([curve[i], curve[i + 1], spine[i + 1], spine[i]]);
  else {
    // rung fill between the two kerbs behind the nose
    const steps = Math.max(1, Math.ceil(tA / 4));
    let prev: number[][] | null = null;
    for (let i = 0; i <= steps; i++) {
      const l = (tA * i) / steps, p = traceAt(A, ta + l), q = traceAt(B, tb + l);
      const A1 = [p.x - p.ox * inset, p.z - p.oz * inset, 0], B1 = [q.x - q.ox * inset, q.z - q.oz * inset, 0];
      A1[2] = Y(A1[0], A1[1], p.y); B1[2] = Y(B1[0], B1[1], q.y);
      // stop the rungs short of the concave nose
      if (tA - l < chord * 0.6) break;
      if (prev) G([prev[0], A1, B1, prev[1]]);
      prev = [A1, B1];
    }
    if (prev) for (let i = 0; i < segs; i++) {
      const u0 = i / segs, u1 = (i + 1) / segs, mix = (u: number) => prev![0].map((v, k) => lerp(v, prev![1][k], u));
      G([curve[i], curve[i + 1], mix(u1), mix(u0)]);
    }
  }

  const nrm: number[][] = curve.map((_, i) => {
    if (i === 0) return [TA.ox, TA.oz];
    if (i === segs) return [TB.ox, TB.oz];
    const p = curve[Math.max(0, i - 1)], q = curve[Math.min(segs, i + 1)];
    let tx = q[0] - p[0], tz = q[1] - p[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    // travelling from A to B the verge lies ahead of the bisector, i.e. on the left
    return [tz, -tx];
  });
  let s = 0;
  const kg = nextGroup(), style = gap || (lead && rank >= 2) && !(style0 & K_DECK) ? style0 | K_PAINT : style0;
  for (let i = 0; i < segs; i++) { kerb(src, curve[i], curve[i + 1], nrm[i], nrm[i + 1], s, kg, prio, top.id, style); s += Math.hypot(curve[i + 1][0] - curve[i][0], curve[i + 1][1] - curve[i][1]); }

  if (!lead && !gap && (rank >= 2 || (rank === 1 && Math.max(sa.rank, sb.rank) >= 3)) && A.st.e.grade !== 'tunnel' && A.st.e.grade !== 'elevated') (src.corners ??= []).push({ edgeA: net.city.innerEdges.has(sa.id) ? TA.id : sa.id, edgeB: net.city.innerEdges.has(sb.id) ? TB.id : sb.id, signal: !!j && j.signal >= 0 || [A, B].some((T) => { const N = net.city.data.nodes[T.h & 1 ? T.st.e.b : T.st.e.a]; return N.junction >= 0 && net.city.data.junctions[N.junction].signal >= 0; }), y: TA.y, cx: pa.x, cz: pa.z, curve: curve.flatMap((c) => [c[0], c[1]]), da, db });

  if (src.roadOnly) return;
  const usable = (k: number) => k === WALK || k === DECKWALK;
  if (lead) {
    // paved nose behind the tip, closing slivers of bare ground
    const ring: number[] = [], ext = 6;
    for (let i = 0; i <= segs; i++) ring.push(curve[i][0] - nrm[i][0] * 0.15, curve[i][1] - nrm[i][1] * 0.15);
    const backA: number[] = [], backB: number[] = [];
    for (const o of [0.8, ext / 2, ext]) {
      const p = traceAt(A, ea + o), r = traceAt(B, eb + o);
      if (Math.hypot(p.x - r.x, p.z - r.z) > 9) break;
      backA.unshift(p.x - p.ox * 0.4, p.z - p.oz * 0.4); backB.push(r.x - r.ox * 0.4, r.z - r.oz * 0.4);
    }
    if (backB.length >= 2) fill(src, [...backA, ...ring, ...backB], sloped, (x, z) => Y(x, z, TA.y), 600 + top.prio * 0.1, M.concrete, false, top.id, roadFlags(top.e) | F_MEDIAN, 1);
    return;
  }
  // verge apron following the return, matched to the roadside just beyond each end
  const look = (T: Trace, t: number) => {
    let best: { v: SideAt; mat: number; prio: number } | null = null;
    for (const o of [2, 6, 11]) {
      const p = traceAt(T, t + o), v = verges.get(p.id), a = sideAt(v.sides[p.sg === 1 ? 0 : 1], p.s);
      if (!best) best = { v: a, mat: v.mat, prio: v.st.prio };
      if (usable(a.kind) && t + o <= T.len + 2) return o === 2 ? best : { v: { ...a, o: best.v.kind === NONE || best.v.kind === MARGIN ? Math.min(a.o, 3) : a.o }, mat: v.mat, prio: v.st.prio };
    }
    return best!;
  };
  const LA = look(A, ea), LB = look(B, eb), A0 = LA.v, B0 = LB.v;
  let depth = 0, pm = M.concrete, f = roadFlags(top.e);
  if (gap) { depth = 3; pm = M.concrete; f |= F_MEDIAN; }
  else if (usable(A0.kind) || usable(B0.kind)) {
    depth = Math.max(usable(A0.kind) ? A0.o : 0, usable(B0.kind) ? B0.o : 0);
    pm = (usable(A0.kind) && (LA.prio >= LB.prio || !usable(B0.kind))) ? LA.mat : LB.mat;
    if (A0.front || B0.front) f |= F_FRONT;
  } else if ((A0.kind === MEDIAN || A0.kind === DIVIDER) && (B0.kind === MEDIAN || B0.kind === DIVIDER)) {
    depth = 3; pm = M.concrete; f |= F_MEDIAN;
  } else if (rank > 0 && (A0.kind === MARGIN || B0.kind === MARGIN)) { depth = 0.6; pm = M.concrete; f |= F_MARGIN; }
  else return;
  const service = sa.rank === 0 || sb.rank === 0;
  // never push an apron past its centre of curvature
  const rc = chord / (2 * Math.max(0.2, Math.sin((Math.PI - th) / 2)));
  const d0 = usable(A0.kind) ? A0.o : service && sa.rank === 0 ? 0 : Math.min(depth, 4), d1 = usable(B0.kind) ? B0.o : service && sb.rank === 0 ? 0 : Math.min(depth, 4);
  const ap = nextGroup(), aprio = 5000 + top.prio, base = top;
  const rows: number[][][] = curve.map((c, i) => {
    const u = i / segs, mid = Math.sin(u * Math.PI);
    let dd = service ? lerp(d0, d1, u) * (1 - mid * 0.6) : lerp(d0, d1, u);
    dd = Math.min(dd, Math.max(0.8, rc * 0.9));
    if (service) dd = Math.min(dd, 2);
    const [nx, nz] = nrm[i];
    const x = c[0] + nx * dd, z = c[1] + nz * dd;
    return [[c[0], c[1], c[2], c[0], -c[1], 0, 0], [x, z, baseOut(net.city, base, c[2], c[0], c[1], x, z, dd), x, -z, 0, dd]];
  });
  for (let i = 0; i < segs; i++) quadPiece(src, [...rows[i][0], ...rows[i + 1][0], ...rows[i + 1][1], ...rows[i][1]], aprio, pm, false, top.id, ap, f);
  // backing that closes notches between the apron and the flanking strips
  if (!service && usable(A0.kind) && usable(B0.kind)) {
    const ext = 6, back: number[] = [pa.x, pa.z];
    const side = (T: Trace, t: number, dd: number, into: number[]) => { const p = traceAt(T, t); into.push(p.x + p.ox * (dd - 0.05), p.z + p.oz * (dd - 0.05)); };
    const r0 = rows[0][1], r1 = rows[segs][1];
    side(A, ea + ext, 0, back); side(A, ea + ext, d0, back);
    // behind a generous return the backing reaches into the corner between the two frontages
    if (rank === 1 && th > 0.9 && th < 2.2) { const k = 1 / Math.sin(th), far = fitted ? 11 : 0, a = Math.max(far, Math.min(d1, 6)) * k, b = Math.max(far, Math.min(d0, 6)) * k; back.push(pa.x + da[0] * a + db[0] * b, pa.z + da[1] * a + db[1] * b); }
    else back.push(r0[0], r0[1], r1[0], r1[1]);
    side(B, eb + ext, d1, back); side(B, eb + ext, 0, back);
    const y0 = (TA.y + TB.y) / 2;
    fill(src, back, sloped, (x, z) => Y(x, z, y0), 700 + top.prio * 0.3, pm, false, top.id, f, 1);
  }
}
