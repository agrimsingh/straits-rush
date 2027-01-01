// Lightmap unwrap, packing, tracing and filtering for the landmark baker.
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { ATTR, LIGHT, buildBvh, makeTracer } from './trace.mjs';

const shared = (C, n) => new C(new SharedArrayBuffer(Math.max(1, n) * C.BYTES_PER_ELEMENT));

// ---------- unwrap ----------

/** Split one mesh into charts. coords: per-corner chart coordinates in metres. */
function unwrap(M, mi, density, charts) {
  const { pos, uv, idx } = M, nv = pos.length / 3, nt = idx.length / 3;
  const fn = new Float32Array(nt * 3), area = new Float32Array(nt);
  const parent = new Int32Array(nv);
  for (let i = 0; i < nv; i++) parent[i] = i;
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    if (l > 1e-10) { fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l; area[t] = l / 2; }
    const ra = find(a); parent[find(b)] = ra; parent[find(c)] = ra;
  }
  // Join separately emitted strips whose UVs continue across a shared edge (flutes, faceted curves).
  const weld = new Map();
  for (let i = 0; i < nv; i++) {
    const key = `${Math.round(pos[i * 3] * 500)},${Math.round(pos[i * 3 + 1] * 500)},${Math.round(pos[i * 3 + 2] * 500)},${Math.round(uv[i * 2] * 200)},${Math.round(uv[i * 2 + 1] * 200)},${M.surf[i]}`;
    const o = weld.get(key);
    if (o === undefined) weld.set(key, i); else parent[find(i)] = find(o);
  }
  const comps = new Map();
  for (let t = 0; t < nt; t++) {
    if (!area[t]) continue;
    const r = find(idx[t * 3]);
    let c = comps.get(r); if (!c) comps.set(r, (c = []));
    c.push(t);
  }
  const coords = new Float32Array(nt * 6), owner = new Int32Array(nt).fill(-1);

  const stats = (tris) => {
    let A = 0, x = 0, y = 0, z = 0, cx = 0, cy = 0, cz = 0;
    for (const t of tris) {
      const w = area[t]; A += w; x += fn[t * 3] * w; y += fn[t * 3 + 1] * w; z += fn[t * 3 + 2] * w;
      for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k] * 3; cx += (pos[v] * w) / 3; cy += (pos[v + 1] * w) / 3; cz += (pos[v + 2] * w) / 3; }
    }
    const l = Math.hypot(x, y, z) || 1;
    return { A, n: [x / l, y / l, z / l], c: [cx / A, cy / A, cz / A] };
  };
  const emit = (tris, d, plane) => {
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const u = coords[t * 6 + k * 2], v = coords[t * 6 + k * 2 + 1];
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    charts.push({ mi, tris, d, u0, v0, u1, v1, plane, mask: M.mask[idx[tris[0] * 3]] });
  };
  const project = (tris, n, d, flat) => {
    let T;
    if (Math.abs(n[1]) > 0.98) T = [1, 0, 0];
    else { const l = Math.hypot(n[2], n[0]); T = [n[2] / l, 0, -n[0] / l]; }
    // Re-orthogonalise against n.
    const B = [n[1] * T[2] - n[2] * T[1], n[2] * T[0] - n[0] * T[2], n[0] * T[1] - n[1] * T[0]];
    const bl = Math.hypot(...B); for (let k = 0; k < 3; k++) B[k] /= bl;
    T = [B[1] * n[2] - B[2] * n[1], B[2] * n[0] - B[0] * n[2], B[0] * n[1] - B[1] * n[0]];
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k] * 3;
      coords[t * 6 + k * 2] = pos[v] * T[0] + pos[v + 1] * T[1] + pos[v + 2] * T[2];
      coords[t * 6 + k * 2 + 1] = pos[v] * B[0] + pos[v + 1] * B[1] + pos[v + 2] * B[2];
    }
    const v = idx[tris[0] * 3] * 3;
    const key = flat ? `${mi}|${d}|${M.mask[v / 3]}|${Math.round(n[0] * 100)},${Math.round(n[1] * 100)},${Math.round(n[2] * 100)}|${Math.round((pos[v] * n[0] + pos[v + 1] * n[1] + pos[v + 2] * n[2]) * 50)}` : null;
    emit(tris, d, key);
  };
  const minDot = (tris, n) => { let m = 1; for (const t of tris) m = Math.min(m, fn[t * 3] * n[0] + fn[t * 3 + 1] * n[1] + fn[t * 3 + 2] * n[2]); return m; };

  for (const tris of comps.values()) {
    const s = stats(tris), d = density(s.c, M.surf[idx[tris[0] * 3]]);
    if (!(d > 0)) continue;
    const md = minDot(tris, s.n);
    if (md > 0.85) { project(tris, s.n, d, md > 0.9995); continue; }
    // Curved pieces: reuse the authored UVs when they are roughly metric and unfolded.
    let ua = 0, ok = true, sign = 0;
    for (const t of tris) {
      const a = idx[t * 3] * 2, b = idx[t * 3 + 1] * 2, c = idx[t * 3 + 2] * 2;
      const q = ((uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1])) / 2;
      const r = Math.abs(q) / area[t];
      if (r < 0.2 || r > 5 || (sign && Math.sign(q) !== sign)) { ok = false; break; }
      sign = Math.sign(q); ua += Math.abs(q);
    }
    if (ok) {
      const k = Math.sqrt(s.A / ua);
      for (const t of tris) for (let i = 0; i < 3; i++) { const v = idx[t * 3 + i] * 2; coords[t * 6 + i * 2] = uv[v] * k; coords[t * 6 + i * 2 + 1] = uv[v + 1] * k; }
      emit(tris, d, null); continue;
    }
    // Otherwise split by dominant direction and connectivity.
    const groups = [[], [], [], [], [], []];
    for (const t of tris) {
      const x = fn[t * 3], y = fn[t * 3 + 1], z = fn[t * 3 + 2], ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
      groups[ax > ay && ax > az ? (x > 0 ? 0 : 1) : ay > az ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5].push(t);
    }
    for (const g of groups) {
      if (!g.length) continue;
      const p = new Map(), f = (a) => { while (p.get(a) !== a) { p.set(a, p.get(p.get(a))); a = p.get(a); } return a; };
      for (const t of g) for (let k = 0; k < 3; k++) p.set(idx[t * 3 + k], idx[t * 3 + k]);
      for (const t of g) { const a = f(idx[t * 3]); p.set(f(idx[t * 3 + 1]), a); p.set(f(idx[t * 3 + 2]), a); }
      const sub = new Map();
      for (const t of g) { const r = f(idx[t * 3]); let c = sub.get(r); if (!c) sub.set(r, (c = [])); c.push(t); }
      for (const c of sub.values()) project(c, stats(c).n, d, false);
    }
  }
  M.coords = coords; M.owner = owner;
}

/** Join touching coplanar charts so walls built from many quads share one continuous patch. */
function mergeCoplanar(charts) {
  const by = new Map(), out = [];
  for (const c of charts) { if (!c.plane) { out.push(c); continue; } let g = by.get(c.plane); if (!g) by.set(c.plane, (g = [])); g.push(c); }
  const box = (c) => (c.u1 - c.u0) * (c.v1 - c.v0);
  for (const g of by.values()) {
    if (g.length === 1) { out.push(g[0]); continue; }
    g.sort((a, b) => a.u0 - b.u0);
    const open = [];
    for (const c of g) {
      let hit = null;
      for (let i = open.length - 1; i >= 0 && i >= open.length - 64; i--) {
        const o = open[i];
        if (c.u0 > o.u1 + 0.02 || c.v0 > o.v1 + 0.02 || c.v1 < o.v0 - 0.02) continue;
        const A = (Math.max(o.u1, c.u1) - Math.min(o.u0, c.u0)) * (Math.max(o.v1, c.v1) - Math.min(o.v0, c.v0));
        if (A > (o.fill + box(c)) * 1.6 + 0.05) continue;
        hit = o; break;
      }
      if (hit) {
        hit.fill += box(c); for (const t of c.tris) hit.tris.push(t);
        hit.u0 = Math.min(hit.u0, c.u0); hit.v0 = Math.min(hit.v0, c.v0); hit.u1 = Math.max(hit.u1, c.u1); hit.v1 = Math.max(hit.v1, c.v1);
      } else open.push({ ...c, tris: c.tris.slice(), fill: box(c) });
    }
    for (const o of open) out.push(o);
  }
  return out;
}

// ---------- packing ----------
const GUT = 1;
function pack(charts, size) {
  const dims = (c, k) => {
    const s = k * c.d;
    let w = Math.max(1, Math.ceil((c.u1 - c.u0) * s)), h = Math.max(1, Math.ceil((c.v1 - c.v0) * s));
    c.rot = h > w; if (c.rot) [w, h] = [h, w];
    c.w = Math.min(w, size - 8); c.h = Math.min(h, size - 8);
  };
  const place = (k) => {
    for (const c of charts) dims(c, k);
    const order = charts.slice().sort((a, b) => b.h - a.h || b.w - a.w);
    let x = 4, y = 0, row = 4;
    for (const c of order) {
      const W = c.w + GUT * 2, H = c.h + GUT * 2;
      if (x + W > size) { x = 0; y += row; row = 0; }
      if (y + H > size) return false;
      c.x = x + GUT; c.y = y + GUT; x += W; row = Math.max(row, H);
    }
    return true;
  };
  let A = 0; for (const c of charts) A += Math.max(1e-4, (c.u1 - c.u0) * (c.v1 - c.v0)) * c.d * c.d;
  let hi = Math.min(64, Math.sqrt((size * size) / Math.max(A, 1e-3)) * 1.1), lo = 0;
  if (place(hi)) return hi;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (place(m)) lo = m; else hi = m; }
  // Too many pieces: leave the smallest unbaked.
  while (!place(lo)) {
    const a = (c) => (c.u1 - c.u0) * (c.v1 - c.v0) * c.d * c.d;
    charts.sort((p, q) => a(q) - a(p));
    charts.length = Math.floor(charts.length * 0.8);
    if (!charts.length) throw new Error('atlas too small');
    lo = 0.5;
  }
  return lo;
}

// ---------- tracing ----------
async function runPhase(S, P, out, total, phase, threads, url) {
  const chunk = 512;
  if (threads <= 1 || total < 2000) { const t = makeTracer(S); (phase ? t.runGather : t.runDirect)(P, out, 0, total); return; }
  const next = shared(Int32Array, 1);
  await Promise.all(Array.from({ length: threads }, () => new Promise((ok, no) => {
    const w = new Worker(url, { workerData: { tracer: true, S, P, out, next, total, chunk, phase } });
    w.on('error', no); w.on('exit', (c) => (c ? no(new Error('tracer exited ' + c)) : ok()));
  })));
}

function makeGrid(L, lo, hi) {
  const n = L.length / LIGHT, ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1);
  const c = Math.max(6, ext / 48), o = lo.map((v) => v - 1), d = o.map((v, k) => Math.max(1, Math.ceil((hi[k] + 1 - v) / c)));
  const cells = d[0] * d[1] * d[2], start = shared(Int32Array, cells + 1);
  const each = (f) => {
    for (let i = 0; i < n; i++) {
      const q = i * LIGHT, r = L[q + 11], a = [], b = [];
      for (let k = 0; k < 3; k++) { a[k] = Math.max(0, Math.floor((L[q + k] - r - o[k]) / c)); b[k] = Math.min(d[k] - 1, Math.floor((L[q + k] + r - o[k]) / c)); }
      for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) for (let x = a[0]; x <= b[0]; x++) f((z * d[1] + y) * d[0] + x, i);
    }
  };
  each((cell) => start[cell + 1]++);
  for (let i = 0; i < cells; i++) start[i + 1] += start[i];
  const items = shared(Int32Array, start[cells]), cur = Int32Array.from(start);
  each((cell, i) => { items[cur[cell]++] = i; });
  return { o, c, d, start, items };
}

/**
 * meshes: [{ pos, nrm, uv, idx, surf, mask, col }] receivers.
 * scene: { tris: Float32Array(9n), attr: Float32Array(ATTR*n) }.
 * lights: Float32Array(LIGHT*n).
 */
export async function bakeAtlas({ meshes, scene, lights, density, opt, log = () => {} }) {
  const size = opt.size, t0 = Date.now();
  let charts = [];
  meshes.forEach((M, i) => unwrap(M, i, density, charts));
  if (!charts.length) throw new Error('nothing to bake');
  charts = mergeCoplanar(charts);
  const k = pack(charts, size);
  log(`${charts.length} charts, ${k.toFixed(1)} texels/m`);

  // Map corners to atlas texels and split seam vertices.
  const outMeshes = meshes.map((M) => ({ nv: M.pos.length / 3, uv: [], extra: [], patch: [], seen: new Int32Array(M.pos.length / 3).fill(-1) }));
  const remap = new Map();
  const toTex = (c, u, v) => {
    let a = (u - c.u0) / Math.max(1e-6, c.u1 - c.u0), b = (v - c.v0) / Math.max(1e-6, c.v1 - c.v0);
    if (c.rot) [a, b] = [b, a];
    return [c.x + a * c.w, c.y + b * c.h];
  };
  const pix = new Int32Array(size * size).fill(-1);
  const P = shared(Float32Array, size * size * 8), at = shared(Int32Array, size * size), colr = new Float32Array(size * size * 3);
  let n = 0;
  charts.forEach((c, ci) => {
    const M = meshes[c.mi], O = outMeshes[c.mi], { pos, nrm, idx } = M;
    const texel = Math.max(c.u1 - c.u0, c.v1 - c.v0) / Math.max(c.w, c.h);
    const bias = Math.min(0.05, Math.max(0.015, texel * 0.15));
    remap.clear();
    const put = (x, y, A, B, C, wa, wb, wc) => {
      const p = y * size + x;
      if (pix[p] >= 0) return;
      pix[p] = n; at[n] = p;
      const o = n * 8;
            for (let j = 0; j < 3; j++) { P[o + j] = pos[A * 3 + j] * wa + pos[B * 3 + j] * wb + pos[C * 3 + j] * wc; colr[n * 3 + j] = M.col[A * 3 + j]; }
      const nx = nrm[A * 3] * wa + nrm[B * 3] * wb + nrm[C * 3] * wc, ny = nrm[A * 3 + 1] * wa + nrm[B * 3 + 1] * wb + nrm[C * 3 + 1] * wc, nz = nrm[A * 3 + 2] * wa + nrm[B * 3 + 2] * wb + nrm[C * 3 + 2] * wc;
      const l = Math.hypot(nx, ny, nz) || 1;
      P[o + 3] = nx / l; P[o + 4] = ny / l; P[o + 5] = nz / l; P[o + 6] = c.mask; P[o + 7] = bias;
      n++;
    };
    const T = [];
    for (const t of c.tris) {
      const q = [0, 1, 2].map((j) => toTex(c, M.coords[t * 6 + j * 2], M.coords[t * 6 + j * 2 + 1]));
      const A = idx[t * 3], B = idx[t * 3 + 1], C = idx[t * 3 + 2];
      [A, B, C].forEach((v, j) => {
        let w = v;
        if (O.seen[v] >= 0 && O.seen[v] !== ci) {
          w = remap.get(v);
          if (w === undefined) { w = O.nv + O.extra.length; O.extra.push(v); remap.set(v, w); }
          O.patch.push(t * 3 + j, w);
        } else O.seen[v] = ci;
        O.uv[w * 2] = Math.max(1, Math.round((q[j][0] / size) * 65535)); O.uv[w * 2 + 1] = Math.max(1, Math.round((q[j][1] / size) * 65535));
      });
      T.push([A, B, C, q]);
      const [[ax, ay], [bx, by], [cx, cy]] = q, det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(det) < 1e-9) continue;
      const x0 = Math.max(c.x, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(c.x + c.w - 1, Math.floor(Math.max(ax, bx, cx)));
      const y0 = Math.max(c.y, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(c.y + c.h - 1, Math.floor(Math.max(ay, by, cy)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const wa = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / det, wb = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / det, wc = 1 - wa - wb;
        if (wa >= -1e-4 && wb >= -1e-4 && wc >= -1e-4) put(x, y, A, B, C, wa, wb, wc);
      }
    }
    // Cover texels the surface only grazes.
    for (const [A, B, C, q] of T) {
      const e = Math.max(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]), Math.hypot(q[0][0] - q[2][0], q[0][1] - q[2][1]));
      const steps = Math.min(4096, Math.ceil(e * 1.5));
      const sample = (wa, wb, wc) => {
        const x = Math.min(c.x + c.w - 1, Math.floor(q[0][0] * wa + q[1][0] * wb + q[2][0] * wc)), y = Math.min(c.y + c.h - 1, Math.floor(q[0][1] * wa + q[1][1] * wb + q[2][1] * wc));
        put(x, y, A, B, C, wa * 0.8 + 0.0667, wb * 0.8 + 0.0667, wc * 0.8 + 0.0667);
      };
      sample(1 / 3, 1 / 3, 1 / 3);
      for (let s = 0; s < steps; s++) { const f = s / steps; sample(f, 1 - f, 0); sample(0, f, 1 - f); sample(1 - f, 0, f); }
    }
  });

  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const v = P[i * 8 + j]; if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; }
  const L = shared(Float32Array, lights.length); L.set(lights);
  const S = { bvh: buildBvh(scene.tris, scene.attr, ATTR), lights: L, grid: makeGrid(lights, lo, hi), vox: null, rays: opt.rays, aoRadius: opt.aoRadius, ground: opt.ground, spill: opt.spill, bounce: opt.bounce, shadowSamples: opt.shadowSamples };
  const out = shared(Float32Array, n * 4), threads = opt.threads ?? Math.max(1, availableParallelism() - 1);
  log(`${n} texels, ${S.bvh.n} occluder triangles, ${lights.length / LIGHT} light samples, ${threads} threads`);
  if (lights.length) {
    await runPhase(S, P, out, n, 0, threads, opt.tracer);
    if (opt.bounce > 0) {
      const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1), c = Math.max(0.5, Math.min(2, ext / 60), ext / 120);
      const o = lo.map((v) => v - c), d = o.map((v, j) => Math.ceil((hi[j] + c - v) / c));
      const V = { o, c, d, data: shared(Float32Array, d[0] * d[1] * d[2] * 24) };
      const tr = makeTracer({ ...S, vox: V });
      for (let i = 0; i < n; i++) {
        const q = i * 8, v = tr.voxAt(P[q], P[q + 1], P[q + 2], P[q + 3], P[q + 4], P[q + 5]);
        if (v < 0) continue;
        for (let j = 0; j < 3; j++) V.data[v + j] += (Math.min(out[i * 4 + j], opt.maxLight) * colr[i * 3 + j]) / Math.PI;
        V.data[v + 3]++;
      }
      for (let v = 0; v < V.data.length; v += 4) if (V.data[v + 3]) for (let j = 0; j < 3; j++) V.data[v + j] /= V.data[v + 3];
      S.vox = V;
    }
  }
  await runPhase(S, P, out, n, 1, threads, opt.tracer);

  // Denoise inside each chart, fill buried texels, then extend into the gutter.
  const img = new Float32Array(size * size * 4), ok = new Uint8Array(size * size);
  let buried = 0;
  for (let i = 0; i < n; i++) {
    if (out[i * 4 + 3] < 0) { buried++; continue; }
    const p = at[i]; ok[p] = 1;
    for (let j = 0; j < 3; j++) img[p * 4 + j] = Math.min(out[i * 4 + j], opt.maxLight * 1.5);
    img[p * 4 + 3] = out[i * 4 + 3];
  }
  // Fit the stored range to the light actually present.
  const peaks = [];
  let sr = 0, sg = 0, sb = 0;
  const stride = Math.max(1, Math.floor(n / 200000));
  for (let i = 0; i < n; i += stride) {
    const p = at[i] * 4;
    if (!ok[at[i]]) continue;
    const v = Math.max(img[p], img[p + 1], img[p + 2]);
    if (v > 1e-3) { peaks.push(v); sr += img[p]; sg += img[p + 1]; sb += img[p + 2]; }
  }
  peaks.sort((a, b) => a - b);
  const range = peaks.length ? Math.min(opt.maxLight, Math.max(0.25, peaks[Math.floor((peaks.length - 1) * 0.999)])) : opt.maxLight;
  const sum = sr + sg + sb;
  const tint = sum > 0 ? [sr / sum, sb / sum] : [1 / 3, 1 / 3];
  // Split layout: R, B chromaticity; G occlusion; A intensity.
  const split = new Float32Array(size * size * 4);
  for (let p = 0; p < size * size; p++) { split[p * 4] = Math.round(tint[0] * 255); split[p * 4 + 1] = 255; split[p * 4 + 2] = Math.round(tint[1] * 255); }
  for (const c of charts) {
    const W = c.w + 2, H = c.h + 2, a = new Float32Array(W * H * 4), m = new Uint8Array(W * H), b = new Float32Array(W * H * 4);
    let any = false;
    for (let y = 1; y <= c.h; y++) for (let x = 1; x <= c.w; x++) {
      const p = (c.y + y - 1) * size + c.x + x - 1, q = y * W + x;
      if (ok[p]) { m[q] = 1; any = true; for (let j = 0; j < 4; j++) a[q * 4 + j] = img[p * 4 + j]; }
    }
    if (!any) { m[W + 1] = 1; a[(W + 1) * 4 + 3] = 0.3; } // wholly enclosed
    for (let y = 1; y <= c.h; y++) for (let x = 1; x <= c.w; x++) {
      const q = y * W + x; if (!m[q]) continue;
      let r = 0, g = 0, bl = 0, s = 0, ws = 0, wl = 0;
      const l0 = a[q * 4] + a[q * 4 + 1] + a[q * 4 + 2];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const X = x + dx, Y = y + dy; if (X < 1 || Y < 1 || X > c.w || Y > c.h) continue;
        const e = Y * W + X; if (!m[e]) continue;
        const w = 1 / (1 + dx * dx + dy * dy);
        s += a[e * 4 + 3] * w; ws += w;
        const l1 = a[e * 4] + a[e * 4 + 1] + a[e * 4 + 2], w2 = w / (1 + (4 * Math.abs(l1 - l0)) / (l0 + l1 + 0.2));
        r += a[e * 4] * w2; g += a[e * 4 + 1] * w2; bl += a[e * 4 + 2] * w2; wl += w2;
      }
      b[q * 4] = r / wl; b[q * 4 + 1] = g / wl; b[q * 4 + 2] = bl / wl; b[q * 4 + 3] = s / ws;
    }
    // A second, edge-aware pass removes residual noise, which also compresses better.
    for (let y = 1; y <= c.h; y++) for (let x = 1; x <= c.w; x++) {
      const q = y * W + x; if (!m[q]) continue;
      const l0 = b[q * 4] + b[q * 4 + 1] + b[q * 4 + 2], o0 = b[q * 4 + 3];
      let r = 0, g = 0, bl = 0, s = 0, ws = 0, wl = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const X = x + dx, Y = y + dy; if (X < 1 || Y < 1 || X > c.w || Y > c.h) continue;
        const e = Y * W + X; if (!m[e]) continue;
        const w = 1 / (1 + dx * dx + dy * dy), dO = (b[e * 4 + 3] - o0) / 0.08, wo = w / (1 + dO * dO);
        s += b[e * 4 + 3] * wo; ws += wo;
        const l1 = b[e * 4] + b[e * 4 + 1] + b[e * 4 + 2], dl = (l1 - l0) / (0.25 * (l0 + l1) + 0.02), w2 = w / (1 + dl * dl);
        r += b[e * 4] * w2; g += b[e * 4 + 1] * w2; bl += b[e * 4 + 2] * w2; wl += w2;
      }
      a[q * 4] = r / wl; a[q * 4 + 1] = g / wl; a[q * 4 + 2] = bl / wl; a[q * 4 + 3] = s / ws;
    }
    b.set(a);
    // Breadth-first fill.
    const queue = new Int32Array(W * H); let head = 0, tail = 0;
    for (let q = 0; q < W * H; q++) if (m[q]) queue[tail++] = q;
    while (head < tail) {
      const q = queue[head++], x = q % W;
      for (const e of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W]) {
        if (e < 0 || e >= W * H || m[e]) continue;
        m[e] = 1; queue[tail++] = e;
        for (let j = 0; j < 4; j++) b[e * 4 + j] = b[q * 4 + j];
      }
    }
    // Unlit texels borrow the chart's mean hue so filtering never pulls in a foreign tint.
    let cr = 0, cg = 0, cb = 0;
    for (let q = 0; q < W * H; q++) { cr += b[q * 4]; cg += b[q * 4 + 1]; cb += b[q * 4 + 2]; }
    const cs = cr + cg + cb, fr = cs > 1e-6 ? cr / cs : tint[0], fb = cs > 1e-6 ? cb / cs : tint[1];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 4, p = ((c.y + y - 1) * size + c.x + x - 1) * 4;
      const s = b[q] + b[q + 1] + b[q + 2], k = Math.min(1, s / (range * 0.05));
      split[p] = 255 * (fr + ((s > 0 ? b[q] / s : fr) - fr) * k);
      split[p + 2] = 255 * (fb + ((s > 0 ? b[q + 2] / s : fb) - fb) * k);
      split[p + 1] = 255 * (opt.aoFloor + (1 - opt.aoFloor) * b[q + 3]);
      split[p + 3] = 255 * Math.pow(Math.min(1, Math.max(b[q], b[q + 1], b[q + 2]) / range), 1 / 3);
    }
  }
  // Conventional preview: sqrt(rgb / range), occlusion in alpha.
  const rgba = new Uint8Array(size * size * 4);
  for (let p = 0; p < rgba.length; p += 4) {
    const r = split[p] / 255, bl = split[p + 2] / 255, g = Math.max(0, 1 - r - bl), mx = Math.max(r, g, bl, 1e-3), I = Math.pow(split[p + 3] / 255, 3) / mx;
    rgba[p] = Math.round(Math.sqrt(r * I) * 255); rgba[p + 1] = Math.round(Math.sqrt(g * I) * 255); rgba[p + 2] = Math.round(Math.sqrt(bl * I) * 255); rgba[p + 3] = Math.round(split[p + 1]);
  }
  return {
    image: { width: size, height: size, data: rgba }, split, maxLight: +range.toFixed(4),
    meshes: outMeshes.map((O) => {
      const uv = new Uint16Array((O.nv + O.extra.length) * 2);
      for (let i = 0; i < uv.length; i++) uv[i] = O.uv[i] ?? 0;
      return { vertices: O.nv, uv, extra: Uint32Array.from(O.extra), patch: Uint32Array.from(O.patch) };
    }),
    info: { charts: charts.length, texelsPerMetre: +k.toFixed(2), texels: n, buried, seconds: Math.round((Date.now() - t0) / 100) / 10 },
  };
}
