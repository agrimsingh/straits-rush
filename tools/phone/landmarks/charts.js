// Splits a mesh into near-planar charts, each captured head-on through its own orthographic frame.
import { dot, faceInfo } from './geom.js';

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Frame for a chart. Walls keep world up; roofs and soffits align with `angle`. */
export function chartFrame(d, angle = 0) {
  d = norm(d);
  let r;
  if (Math.abs(d[1]) > 0.92) {
    const a = [Math.cos(angle), 0, Math.sin(angle)], k = dot(a, d);
    r = norm([a[0] - d[0] * k, -d[1] * k, a[2] - d[2] * k]);
  } else r = norm(cross([0, 1, 0], d));
  return { d, r, u: cross(d, r) };
}

/** Edge adjacency of an indexed mesh. */
export function adjacency(I, nv) {
  const n = I.length / 3, map = new Map(), adj = Array.from({ length: n }, () => []);
  for (let t = 0; t < n; t++) for (let c = 0; c < 3; c++) {
    const a = I[t * 3 + c], b = I[t * 3 + ((c + 1) % 3)], k = a < b ? a * nv + b : b * nv + a;
    const o = map.get(k);
    if (o === undefined) map.set(k, t);
    else if (Array.isArray(o)) { for (const s of o) { adj[s].push(t); adj[t].push(s); } if (o.length < 4) o.push(t); }
    else { adj[o].push(t); adj[t].push(o); map.set(k, [o, t]); }
  }
  return adj;
}

/**
 * mesh: {pos, idx}. o: { cos, depth, minArea, angle, group(t) }.
 * Returns charts [{tris, F, u0, v1, w, h, d0, d1, area, c}] in metres, and chartOf.
 */
export function segment(mesh, o = {}) {
  const { pos: P, idx: I } = mesh, n = I.length / 3;
  const S = new Float32Array(n * 9);
  for (let i = 0; i < n * 3; i++) { S[i * 3] = P[I[i] * 3]; S[i * 3 + 1] = P[I[i] * 3 + 1]; S[i * 3 + 2] = P[I[i] * 3 + 2]; }
  const { N, A } = faceInfo(S);
  const adj = adjacency(I, P.length / 3);
  const cosT = o.cos ?? 0.9, cosSeed = o.cosSeed ?? cosT - 0.08, depth = o.depth ?? 2, maxExt = o.maxExt ?? 400;
  const grp = o.group;
  const nrm = (t) => [N[t * 3], N[t * 3 + 1], N[t * 3 + 2]];
  const pt = (t, c) => [S[t * 9 + c * 3], S[t * 9 + c * 3 + 1], S[t * 9 + c * 3 + 2]];
  const cen = new Float32Array(n * 3);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) cen[t * 3 + k] = (S[t * 9 + k] + S[t * 9 + 3 + k] + S[t * 9 + 6 + k]) / 3;
  const C = (t) => [cen[t * 3], cen[t * 3 + 1], cen[t * 3 + 2]];

  const of = new Int32Array(n).fill(-1);
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[b] - A[a]);
  let charts = [];
  for (const seed of order) {
    if (of[seed] >= 0) continue;
    const id = charts.length, n0 = nrm(seed), c0 = C(seed), p0 = dot(n0, c0);
    const ch = { tris: [seed], sum: n0.map((v) => v * A[seed]), area: A[seed], n: n0 };
    charts.push(ch); of[seed] = id;
    let lo = Infinity, hi = -Infinity;
    for (let c = 0; c < 3; c++) { const d = dot(n0, pt(seed, c)) - p0; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    const g0 = grp ? grp[seed] : 0;
    for (let q = 0; q < ch.tris.length; q++) {
      const t = ch.tris[q], nt = nrm(t);
      for (const s of adj[t]) {
        if (of[s] >= 0 || (grp && grp[s] !== g0)) continue;
        const ns = nrm(s);
        if (dot(ns, nt) < cosT - 0.05 || dot(ns, n0) < cosSeed || dot(ns, ch.n) < cosT) continue;
        let l2 = lo, h2 = hi;
        for (let c = 0; c < 3; c++) { const d = dot(n0, pt(s, c)) - p0; l2 = Math.min(l2, d); h2 = Math.max(h2, d); }
        if (h2 - l2 > depth) continue;
        const cs = C(s);
        if (Math.abs(cs[0] - c0[0]) + Math.abs(cs[1] - c0[1]) + Math.abs(cs[2] - c0[2]) > maxExt) continue;
        lo = l2; hi = h2; of[s] = id; ch.tris.push(s); ch.area += A[s];
        for (let k = 0; k < 3; k++) ch.sum[k] += ns[k] * A[s];
        ch.n = norm(ch.sum);
      }
    }
  }

  const bbox = (ch) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of ch.tris) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { const v = S[t * 9 + c * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    ch.lo = lo; ch.hi = hi; ch.c = lo.map((v, k) => (v + hi[k]) / 2);
  };
  charts.forEach(bbox);
  const absorb = (a, b, bi, ai) => {
    for (const t of b.tris) { a.tris.push(t); of[t] = ai; }
    for (let k = 0; k < 3; k++) { a.sum[k] += b.sum[k]; a.lo[k] = Math.min(a.lo[k], b.lo[k]); a.hi[k] = Math.max(a.hi[k], b.hi[k]); }
    a.area += b.area; a.n = norm(a.sum); a.c = a.lo.map((v, k) => (v + a.hi[k]) / 2);
    b.dead = true; b.tris = [];
  };

  // Join disconnected pieces lying in one plane.
  {
    const gap = o.gap ?? 3, buckets = new Map();
    const keyOf = (ch) => { const q = ch.n.map((v) => Math.round(v * 6)); return q.join(',') + '|' + Math.floor(dot(ch.n, ch.c) / Math.max(depth, 0.5)); };
    charts.forEach((ch, i) => { const k = keyOf(ch); let b = buckets.get(k); if (!b) buckets.set(k, (b = [])); b.push(i); });
    for (const b of buckets.values()) {
      if (b.length < 2) continue;
      b.sort((x, y) => charts[y].area - charts[x].area);
      const hosts = [];
      for (const i of b) {
        const ch = charts[i]; let done = false;
        for (const h of hosts) {
          const H = charts[h];
          if (grp && grp[H.tris[0]] !== grp[ch.tris[0]]) continue;
          if (dot(H.n, ch.n) < 0.97 || Math.abs(dot(H.n, sub(ch.c, H.c))) > depth * 0.5) continue;
          let ok = true, ext = 0;
          for (let k = 0; k < 3; k++) { if (ch.lo[k] > H.hi[k] + gap || ch.hi[k] < H.lo[k] - gap) ok = false; ext = Math.max(ext, Math.max(H.hi[k], ch.hi[k]) - Math.min(H.lo[k], ch.lo[k])); }
          if (!ok || ext > maxExt) continue;
          absorb(H, ch, i, h); done = true; break;
        }
        if (!done && hosts.length < 200) hosts.push(i);
      }
    }
  }

  // Fold slivers into the best neighbour.
  const minArea = o.minArea ?? 0.5;
  for (let pass = 0; pass < 2; pass++) {
    const ids = charts.map((_, i) => i).filter((i) => !charts[i].dead && charts[i].area < minArea).sort((a, b) => charts[a].area - charts[b].area);
    for (const i of ids) {
      const ch = charts[i]; if (ch.dead) continue;
      let best = -1, bv = o.fold ?? 0.55;
      for (const t of ch.tris) for (const s of adj[t]) {
        const j = of[s]; if (j === i || charts[j].area < ch.area) continue;
        if (grp && grp[s] !== grp[t]) continue;
        const v = dot(charts[j].n, ch.n);
        if (v > bv) { bv = v; best = j; }
      }
      if (best >= 0) absorb(charts[best], ch, i, best);
    }
  }

  // Remaining crumbs (tubes, clutter) share coarse cells per dominant axis.
  const crumb = o.crumb ?? minArea;
  if (o.cell) {
    const cells = new Map();
    charts.forEach((ch, i) => {
      if (ch.dead || ch.area >= crumb) return;
      const ax = [0, 1, 2].sort((a, b) => Math.abs(ch.n[b]) - Math.abs(ch.n[a]))[0];
      const k = ax * 2 + (ch.n[ax] < 0 ? 1 : 0) + ':' + ch.c.map((v) => Math.floor(v / o.cell)).join(',') + ':' + (grp ? grp[ch.tris[0]] : 0);
      const h = cells.get(k);
      if (h === undefined) { cells.set(k, i); ch.crumb = true; ch.axis = [0, 0, 0]; ch.axis[ax] = ch.n[ax] < 0 ? -1 : 1; }
      else absorb(charts[h], ch, i, h);
    });
  }

  const out = [], chartOf = new Int32Array(n);
  const emit = (tris, F, extra, depthLeft) => {
    const ch = makeChart(S, A, tris, F, extra);
    // Cut sprawling charts in two when that saves texels.
    const waste = ch.mw * ch.mh - ch.area;
    if (depthLeft > 0 && tris.length > 6 && waste > (o.splitWaste ?? 400) && ch.area < ch.mw * ch.mh * 0.45) {
      const ax = ch.mw > ch.mh ? F.r : F.u;
      const keyed = tris.map((t) => [dot(C(t), ax), t]).sort((p, q) => p[0] - q[0]);
      let acc = 0, cut = 1;
      for (let i = 0; i < keyed.length - 1; i++) { acc += A[keyed[i][1]]; cut = i + 1; if (acc > ch.area / 2) break; }
      const L = keyed.slice(0, cut).map((k) => k[1]), Rr = keyed.slice(cut).map((k) => k[1]);
      const a = makeChart(S, A, L, F, extra), b = makeChart(S, A, Rr, F, extra);
      if (a.mw * a.mh + b.mw * b.mh < ch.mw * ch.mh * 0.85) { emit(L, F, extra, depthLeft - 1); emit(Rr, F, extra, depthLeft - 1); return; }
    }
    ch.id = out.length;
    for (const t of tris) chartOf[t] = ch.id;
    out.push(ch);
  };
  for (const ch of charts) {
    if (ch.dead) continue;
    let d = ch.crumb ? norm(ch.axis.map((v, k) => v + ch.n[k] * 0.5)) : ch.n;
    // Snap near-vertical walls upright so storeys stay level.
    if (Math.abs(d[1]) < 0.04) d = norm([d[0], 0, d[2]]);
    let F = chartFrame(d, o.angle ?? 0);
    if (Math.abs(d[1]) > 0.3 || ch.crumb) F = tightFrame(S, ch.tris, F);
    emit(ch.tris, F, { crumb: !!ch.crumb, g: grp ? grp[ch.tris[0]] : 0 }, ch.crumb ? 1 : 4);
  }
  return { charts: out, chartOf, S, N, A };
}

export function makeChart(S, A, tris, F, extra = {}) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, d0 = Infinity, d1 = -Infinity, area = 0;
  const c = [0, 0, 0];
  for (const t of tris) {
    area += A[t];
    for (let k = 0; k < 3; k++) {
      const p = [S[t * 9 + k * 3], S[t * 9 + k * 3 + 1], S[t * 9 + k * 3 + 2]], u = dot(p, F.r), v = dot(p, F.u), z = -dot(p, F.d);
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; if (z < d0) d0 = z; if (z > d1) d1 = z;
      c[0] += p[0]; c[1] += p[1]; c[2] += p[2];
    }
  }
  return { id: 0, tris, F, u0, v1, mw: Math.max(u1 - u0, 0.02), mh: Math.max(v1 - v0, 0.02), d0, d1, area, c: c.map((v) => v / (tris.length * 3)), crumb: false, g: 0, ...extra };
}

/** Turn the frame in its plane to the smallest bounding rectangle. */
export function tightFrame(S, tris, F) {
  const step = Math.max(1, Math.floor(tris.length / 200)), pts = [];
  for (let i = 0; i < tris.length; i += step) for (let k = 0; k < 3; k++) { const o = tris[i] * 9 + k * 3, p = [S[o], S[o + 1], S[o + 2]]; pts.push(dot(p, F.r), dot(p, F.u)); }
  const areaAt = (a) => {
    const c = Math.cos(a), s = Math.sin(a); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) { const x = pts[i] * c + pts[i + 1] * s, y = pts[i + 1] * c - pts[i] * s; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return (x1 - x0) * (y1 - y0);
  };
  const base = areaAt(0); let best = 0, bv = base;
  for (let i = 1; i < 18; i++) { const a = (i / 18) * (Math.PI / 2), v = areaAt(a); if (v < bv) { bv = v; best = a; } }
  if (bv > base * 0.85) return F;
  const c = Math.cos(best), s = Math.sin(best);
  const r = norm(F.r.map((v, k) => v * c + F.u[k] * s));
  return { d: F.d, r, u: cross(F.d, r) };
}
