// The Supertrees up close: the desktop build carried over with real members, planting cards and per-vertex light.
import * as THREE from 'three';
import { MeshBuilder } from '../../../src/world/landmarks/_kit/builder';
import { Emit } from '../../../src/world/landmarks/supertrees/mesh';
import { ORIGIN, SITES } from '../../../src/world/landmarks/supertrees/sites';
import { buildRebuilt } from '../../../src/world/landmarks/supertrees/supertrees-rebuild';
import { makeMats, roadSide } from '../../../src/world/landmarks/supertrees/tree';
import { stMaterial } from '../../../src/world/landmarks/supertrees/look';
import { loadRebuild, nightTex } from '../../../src/world/landmarks/supertrees/supertrees-rebuild-tex';
import { fitUniforms, loadFit } from '../../../src/world/landmarks/supertrees/supertrees-fit';
import { foliageAtlas } from '../../../src/world/landmarks/supertrees/atlas';
import { curvesOf, PROFILES, trunkAt } from '../../../src/world/landmarks/supertrees/supertrees-rebuild-shape';
import { inRideSpace } from '../../../src/world/landmarks/supertrees/ride';
import { probe, readKit } from './probe.js';
import { Direct, fromSrgb8, MODE, pixels, toSrgb8, tube } from './direct.js';

const TAU = Math.PI * 2;
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const sc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/** Space riders need along the skyway branch, in local metres. */
export function rideClear(list) {
  const pts = (list ?? []).map((s) => [s[0] - ORIGIN[0], s[1] - ORIGIN[1], s[2] - ORIGIN[2], s[3]]);
  return (p, pad = 0) => {
    if (inRideSpace(p[0], p[1], p[2])) return true;
    for (const s of pts) {
      const h = p[1] - s[1];
      if (h < -1.2 - pad || h > 6.2 + pad) continue;
      if (Math.hypot(p[0] - s[0], p[2] - s[2]) < s[3] + pad) return true;
    }
    return false;
  };
}

function meanOf(img, x0, y0, w, h, f = (c) => c) {
  const s = [0, 0, 0]; let n = 0;
  for (let y = y0; y < y0 + h; y += 2) for (let x = x0; x < x0 + w; x += 2) {
    const i = (y * img.w + x) * 4; if (img.d[i + 3] < 128) continue;
    const c = f([fromSrgb8(img.d[i]), fromSrgb8(img.d[i + 1]), fromSrgb8(img.d[i + 2])]);
    s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n++;
  }
  return s.map((v) => v / Math.max(n, 1));
}

export async function buildGrove(host, cfg) {
  await Promise.all([loadRebuild(), loadFit()]);
  const M = makeMats(), mat = stMaterial(), clear = rideClear(cfg.clear);
  const matrix = new THREE.Matrix4().makeTranslation(...ORIGIN);
  const D = new Direct(ORIGIN);

  // Textures: planting cards, and the wrapped trunk image graded as the desktop shader grades it.
  const cards = pixels(foliageAtlas().value, 1024, 1024);
  const cardMean = Array.from({ length: 16 }, (_, t) => meanOf(cards, (t & 3) * 256, (t >> 2) * 256, 256, 256));
  const wall = pixels(nightTex().value, 2048, 1024);
  const grade = (c) => { const l = Math.max(lum(c), 1e-4), l2 = 0.3 * (l / 0.3) ** 1.05, k = Math.min(l2 / l, 4); return c.map((v) => Math.max(0, l2 + (v * k - l2) * 1.1)); };
  const wallMean = meanOf(wall, 0, 0, 2048, 1024, grade);
  const wallOut = new Uint8Array(2048 * 1024 * 4);
  for (let i = 0; i < wallOut.length; i += 4) { const c = grade([fromSrgb8(wall.d[i]), fromSrgb8(wall.d[i + 1]), fromSrgb8(wall.d[i + 2])]); for (let k = 0; k < 3; k++) wallOut[i + k] = toSrgb8(c[k] / 1.5); wallOut[i + 3] = 255; }

  // Build every tree.
  const trees = SITES.map((T, idx) => {
    const gap = roadSide(T).gap, near = cfg.clear?.some((s) => Math.hypot(s[0] - ORIGIN[0] - T.x, s[2] - ORIGIN[2] - T.z) < 45);
    const detail = gap < 30 || near ? 0 : 1;
    const b = new MeshBuilder(0, 'grove' + idx), e = new Emit(b);
    e.run(() => buildRebuilt(e, M, T, idx, detail));
    const mesh = b.finish().children.find((c) => c.isMesh);
    return { T, idx, detail, K: readKit(mesh.geometry) };
  });

  const jobs = [];
  for (const tr of trees) jobs.push(plan(tr, clear));

  // Probe day and night.
  const total = jobs.reduce((s, j) => s + j.samples.length, 0);
  const run = () => {
    const res = new Float32Array(total * 4); let o = 0;
    for (const j of jobs) { res.set(probe(host, j.tr.K, mat, matrix, j.samples, { key: 'grove', foot: 0.04 }), o * 4); o += j.samples.length; }
    return res;
  };
  const exN = await host.light('night');
  const N = run();
  const cal = await host.light('day');
  const Dd = run();
  let o = 0;
  for (const j of jobs) {
    const get = (A, k, g) => [A[(o + k) * 4] * g, A[(o + k) * 4 + 1] * g, A[(o + k) * 4 + 2] * g];
    j.emit(D, (k) => get(N, k, exN * (cfg.nightGain ?? 1)), (k) => get(Dd, k, 1 / cal), (k) => N[(o + k) * 4 + 3] < 0.75, { cardMean, wallMean });
    o += j.samples.length;
  }
  return { set: 'grove', mesh: D, textures: [{ name: 'grove-cards', img: cards.d, w: 1024, h: 1024, alpha: true }, { name: 'grove-wall', img: wallOut, w: 2048, h: 1024, repeat: true }] };
}

function plan(tr, clear) {
  const { T, idx, K, detail } = tr, P = PROFILES[T.h], big = T.h >= 42;
  const samples = [], ops = [];
  const role = (i) => Math.round(K.param(i));
  const S = fitUniforms.uSfSize.value[idx].x;
  const rel = (p) => { const x = p[0] - T.x, z = p[2] - T.z, r = Math.hypot(x, z) || 1; return { x, z, r, o: [x / r, 0, z / r], a: Math.atan2(-z, x) }; };
  const eyeFor = (p, dist = 45, drop = 0.3, turn = 0.35) => {
    const { o } = rel(p), c = Math.cos(turn), s = Math.sin(turn), x = o[0] * c - o[2] * s, z = o[0] * s + o[2] * c;
    return [ORIGIN[0] + p[0] + x * dist, ORIGIN[1] + Math.max(3, p[1] - drop * dist), ORIGIN[2] + p[2] + z * dist];
  };
  const add = (s) => { samples.push(s); return samples.length - 1; };
  const info = (i) => [K.info[i * 3], K.info[i * 3 + 1], K.info[i * 3 + 2]];
  const reps = big ? 1.5 : 1, wrapH = (6.2832 * S / reps) * 0.6 * 0.9;

  // Triangles by role.
  const byRole = new Map();
  for (let t = 0; t < K.idx.length; t += 3) { const r = role(K.idx[t]); let l = byRole.get(r); if (!l) byRole.set(r, (l = [])); l.push(t); }
  const isBar = (i) => K.uv[i * 2] > 2990 && K.uv[i * 2] < 3010;

  // ---- trunk wall on a finer grid
  const wallT = byRole.get(20);
  if (wallT) {
    const i0 = K.idx[wallT[0]], seg = big ? 28 : 20, rows = big ? 16 : 12, inset = detail === 0 ? (big ? 0.3 : 0.2) : big ? 0.28 : 0.18;
    const grid = [];
    for (let j = 0; j <= rows; j++) {
      const y = -0.6 + ((P.plant - 0.4 + 0.6) * j) / rows, r = trunkAt(P, y) - inset, row = [];
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU, n = [Math.cos(a), 0, -Math.sin(a)], p = [T.x + n[0] * r, y, T.z + n[2] * r];
        const inf = info(i0); inf[2] = idx + 0.98 * Math.min(1, Math.max(0, y / P.plant));
        const s = add({ i: i0, p: [p[0], Math.max(0.3, Math.min(y, P.plant - 3.2)), p[2]], n, uv: [k * 0.3, y / 6], info: inf, foot: 0.6, duv: 0.1, eye: eyeFor(p, 40, 0.1, 0.5) });
        row.push({ p, n, s, uv: [((k / seg)) * reps + Math.floor(idx * 5) / 16, -y / wrapH + ((idx * 0.61) % 1)] });
      }
      grid.push(row);
    }
    ops.push((D, N, Dy, _g, X) => {
      const ids = grid.map((row) => row.map((v) => D.vert(v.p, v.n, v.uv, ratio(Dy(v.s), X.wallMean), calm(ratio(N(v.s), X.wallMean), idx), MODE.wall, idx, 0)));
      for (let j = 0; j < rows; j++) for (let k = 0; k < seg; k++) D.quad(ids[j][k], ids[j][k + 1], ids[j + 1][k + 1], ids[j + 1][k]);
    });
  }

  // ---- planting cards: runs of 4 or 6 vertices
  const cardT = byRole.get(21) ?? [];
  {
    // Group triangles into cards by union of vertices.
    const parent = new Map(), find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    for (const t of cardT) { for (let k = 0; k < 3; k++) if (!parent.has(K.idx[t + k])) parent.set(K.idx[t + k], K.idx[t + k]); parent.set(find(K.idx[t + 1]), find(K.idx[t])); parent.set(find(K.idx[t + 2]), find(K.idx[t])); }
    const groups = new Map();
    for (const t of cardT) { const g = find(K.idx[t]); let l = groups.get(g); if (!l) groups.set(g, (l = [])); l.push(t); }
    const keepEvery = detail === 0 ? (big ? 2 : 1.5) : 1.5;
    let acc = 0;
    for (const g of groups.values()) {
      acc += 1; if (acc < keepEvery) continue; acc -= keepEvery;
      const vs = [...new Set(g.flatMap((t) => [K.idx[t], K.idx[t + 1], K.idx[t + 2]]))].sort((a, b) => a - b);
      const q = [vs[0], vs[1], vs[vs.length - 1], vs[vs.length - 2]];
      const ps = q.map((i) => K.p(i)), c = [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k], 0) / 4);
      if (clear(c, 0.3)) continue;
      const uvs = q.map((i) => K.t(i)), cu = uvs.reduce((s, u) => s + u[0], 0) / 4, cv = uvs.reduce((s, u) => s + u[1], 0) / 4;
      const tile = Math.min(3, Math.floor(cu * 4)) + 4 * Math.min(3, Math.floor(cv * 4));
      const grow = keepEvery > 1 ? 1.25 : 1.05;
      const s = add({ i: q[0], p: c, n: K.N(q[0]), uv: [cu, cv], foot: 0.25, duv: 0.03, eye: eyeFor(c, 40, 0.1, 0.5) });
      const w0 = K.info[q[0] * 3 + 1], w1 = K.info[q[2] * 3 + 1];
      ops.push((D, N, Dy, _g, X) => {
        const n = calm(ratio(N(s), X.cardMean[tile]), idx), d = ratio(Dy(s), X.cardMean[tile]);
        const ids = q.map((i, k) => D.vert(ps[k].map((v, j) => c[j] + (v - c[j]) * grow), K.N(i), uvs[k], sc(d, k < 2 ? 0.8 : 1.1), sc(n, k < 2 ? 1.15 : 1.15 * Math.max(0.45, (0.5 + 0.57 * w1) / (0.5 + 0.57 * w0)) * 0.8), MODE.card, idx, 0));
        D.quad(...ids);
      });
    }
  }

  // ---- members drawn as facing strips: rebuild as tubes
  for (const r of [23, 24, 25]) {
    const list = (byRole.get(r) ?? []).filter((t) => isBar(K.idx[t]));
    const next = new Map(), hasPrev = new Set();
    for (const t of list) { const a = Math.min(K.idx[t], K.idx[t + 1], K.idx[t + 2]); next.set(a, a + 2); hasPrev.add(a + 2); }
    let n = 0;
    for (const start of next.keys()) {
      if (hasPrev.has(start)) continue;
      const chain = [start]; while (next.has(chain[chain.length - 1])) chain.push(next.get(chain[chain.length - 1]));
      n++;
      const hw = K.uv[start * 2 + 1];
      // Thin out the finest twigs on the reduced trees.
      if (r === 24 && detail > 0 && hw < P.bar * 0.55 && n % 2) continue;
      if (r === 24 && detail === 0 && hw < P.bar * 0.45 && n % 3 === 0) continue;
      if (r === 25 && (n % 2 || Math.hypot(K.p(start)[0] - K.p(chain[chain.length - 1])[0], K.p(start)[2] - K.p(chain[chain.length - 1])[2]) > 0.8)) continue;
      let pts = chain.map((i) => ({ i, p: K.p(i), w: K.uv[i * 2 + 1] }));
      if (r === 24) {
        // Cut members where they enter the riders' space.
        const runs = []; let cur = [];
        for (let k = 0; k < pts.length; k++) {
          const bad = clear(pts[k].p, 0.4) || (k > 0 && [0.33, 0.66].some((f) => clear(pts[k].p.map((v, j) => pts[k - 1].p[j] + (v - pts[k - 1].p[j]) * f), 0.4)));
          if (bad) { if (cur.length > 1) runs.push(cur); cur = clear(pts[k].p, 0.4) ? [] : [pts[k]]; } else cur.push(pts[k]);
        }
        if (cur.length > 1) runs.push(cur);
        for (const run of runs) member(run, r);
      } else member(pts, r);
    }
  }
  function member(run, r) {
    // Drop points on nearly straight runs.
    const keep = [run[0]];
    for (let k = 1; k < run.length - 1; k++) {
      const a = keep[keep.length - 1].p, b = run[k].p, c = run[k + 1].p;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]], lu = Math.hypot(...u), lv = Math.hypot(...v);
      if ((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv || 1) > 0.995 && lu < 5) continue;
      keep.push(run[k]);
    }
    keep.push(run[run.length - 1]);
    const ss = keep.map((q, k) => (k % 2 === 0 || k === keep.length - 1 ? add({ i: q.i, p: q.p, n: K.N(q.i), uv: [3000.3, q.w], foot: 0.05, duv: 0.01, eye: eyeFor(q.p, 60, 0.35, 0.6) }) : -1));
    const thick = r === 24 ? (detail === 0 ? 1.25 : 1.5) : 1.15;
    ops.push((D, N, Dy) => {
      const fillc = (f) => ss.map((s, k) => (s >= 0 ? f(s) : f(ss[k - 1]).map((v, j) => (v + f(ss[k + 1])[j]) / 2)));
      tube(D, keep.map((q) => q.p), keep.map((q) => q.w * thick), 3, fillc(Dy), fillc(N).map((c, k) => (r === 24 ? show(c, idx, rel(keep[k].p).r / 14, 0.55) : r === 25 ? sc(c, 0.6) : c)), r === 24 ? MODE.show : MODE.flat, (p) => rel(p).o, [idx, 0]);
    });
  }

  // ---- core funnel on a denser grid so its bands survive
  const coneT = byRole.get(22);
  if (coneT && T.h !== 50) {
    const { cone } = curvesOf(T.h), src = K.idx[coneT[0]];
    const seg = P.ribs * (detail === 0 ? 2 : 1), rows = detail === 0 ? 10 : 6, grid = [];
    const ph = K.param(src, 2);
    for (let j = 0; j <= rows; j++) {
      const u = j / rows, [r, y] = cone.at(u), [nr, ny] = cone.normal(u), row = [];
      for (let k = 0; k <= seg; k++) {
        const a = ((k / seg) - ph / P.ribs) * TAU, c = Math.cos(a), s = -Math.sin(a), p = [T.x + c * r, y, T.z + s * r], n = [c * nr, ny, s * nr];
        const inf = info(src); inf[2] = idx + 0.98 * Math.min(0.99, Math.max(0.01, u)); inf[1] = 1;
        row.push({ p, n, uv: [k / seg * P.ribs, u], s: add({ i: src, p, n, uv: [k, y], info: inf, foot: 0.08, duv: 0.08, eye: eyeFor(p, 70, 0.35, 0.25) }) });
      }
      grid.push(row);
    }
    ops.push((D, N, Dy) => {
      const ids = grid.map((row) => row.map((v) => D.vert(v.p, v.n, v.uv, Dy(v.s), show(N(v.s), idx, 0.15 + v.uv[1] * 0.3, 0.75), MODE.cone, idx, big ? 10 : 8)));
      for (let j = 0; j < rows; j++) for (let k = 0; k < seg; k++) D.quad(ids[j][k], ids[j][k + 1], ids[j + 1][k + 1], ids[j + 1][k]);
    });
  }

  // ---- lamps
  const lamps = new Set((byRole.get(30) ?? []).map((t) => Math.min(K.idx[t], K.idx[t + 1], K.idx[t + 2])));
  let li = 0;
  for (const a of lamps) {
    if (li++ % 3) continue;
    const p = K.p(a); if (clear(p, 0.5)) continue;
    const uv = [K.uv[a * 2] + 1, K.uv[a * 2 + 1] + 1];
    const s = add({ i: a, p, n: [0, 1, 0], uv, foot: 0.001, duv: 0.01, eye: eyeFor(p) });
    ops.push((D, N, _Dy, gone) => {
      if (gone(s)) return;
      const c = sc(N(s), 1.0), ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => D.vert(p, [0, 1, 0], [x, y], [0, 0, 0], c, MODE.lamp, idx, 0.08));
      D.quad(...ids);
    });
  }

  // ---- everything else, vertex for vertex
  const done = new Map();
  for (const [r, list] of byRole) {
    if (r === 20 || r === 21 || r === 30 || r === 13 || r === 2 || r === 11 || r === 18 || r === 9) continue;
    const tris = [];
    for (const t of list) {
      const a = K.idx[t];
      if (isBar(a) || K.uv[a * 2] > 4900) continue;
      if (r === 22 && T.h !== 50) {
        // Keep only the lip.
        if ([0, 1, 2].some((k) => (K.info[K.idx[t + k] * 3 + 2] - idx) / 0.98 < 0.99)) continue;
      }
      if (r === 24 && K.param(a, 1) === 2) continue; // fine cables
      if (r === 24 && [0, 1, 2].some((k) => clear(K.p(K.idx[t + k]), 0.3))) continue;
      for (let k = 0; k < 3; k++) {
        const i = K.idx[t + k];
        if (!done.has(i)) {
          const p = K.p(i), c = [0, 1, 2].map((j) => (K.pos[K.idx[t] * 3 + j] + K.pos[K.idx[t + 1] * 3 + j] + K.pos[K.idx[t + 2] * 3 + j]) / 3);
          done.set(i, add({ i, p: p.map((v, j) => v + (c[j] - v) * 0.15), foot: r === 27 ? 0.3 : 0.06, duv: r === 17 ? 0.002 : 0.06, eye: eyeFor(p, 60, 0.3, 0.4) }));
        }
      }
      tris.push(t);
    }
    if (!tris.length) continue;
    ops.push((D, N, Dy) => {
      const map = new Map();
      const id = (i) => {
        let v = map.get(i);
        if (v === undefined) {
          const s = done.get(i);
          v = r === 17 ? D.vert(K.p(i), K.N(i), K.t(i), [0.8, 0.8, 0.8], [0.9, 0.9, 0.9], MODE.card, idx, 1) : D.vert(K.p(i), K.N(i), [0, 0], Dy(s), N(s), r === 24 || r === 27 || r === 28 ? MODE.show : MODE.flat, idx, 0);
          map.set(i, v);
        }
        return v;
      };
      for (const t of tris) D.tri(id(K.idx[t]), id(K.idx[t + 1]), id(K.idx[t + 2]));
    });
  }
  return { tr, samples, emit: (...a) => ops.forEach((f) => f(...a)) };
}

const ratio = (c, m) => [0, 1, 2].map((k) => Math.min(7.9, c[k] / Math.max(m[k], 0.01)));

/** Keeps trunk light near neutral and inside a readable range. */
function calm(c, idx) {
  const l = Math.max(lum(c), 1e-3), t = 0.28 + 0.9 * (1 - Math.exp(-l / 1.1));
  const keep = idx >= 15 ? 0.8 : 0.3;
  return c.map((v) => (t + ((v / l) * t - t) * keep));
}

/** Pulls the canopy light toward the blue and violet of the evening show, brightest inside the crown. */
function show(c, idx, out, k) {
  const l = Math.min(1.6, lum(c)), t = Math.min(1, Math.max(0, out));
  const inner = idx % 3 === 2 ? [0.75, 0.45, 1.5] : [0.4, 0.6, 1.7], outer = [1.25, 0.45, 1.35];
  const hue = inner.map((v, j) => v + (outer[j] - v) * t);
  const e = (0.25 + 0.9 * (1 - Math.exp(-l / 0.8))) * k * (1.5 - 0.7 * t);
  return hue.map((v) => v * e);
}
