// The conservatories up close: lit interior planting and mountain behind see-through glazing, and modelled girders.
import * as THREE from 'three';
import { MeshBuilder } from '../../../src/world/landmarks/_kit/builder';
import { buildGeoArches, buildGeoGlass } from '../../../src/world/landmarks/flower-dome-cloud-forest/conservatories-geo';
import { buildCmHall } from '../../../src/world/landmarks/flower-dome-cloud-forest/conservatories-mat-hall';
import { loadCmHall } from '../../../src/world/landmarks/flower-dome-cloud-forest/conservatories-mat';
import { CM_ATLAS, CM_LOW, CM_TALL, cmAxis } from '../../../src/world/landmarks/flower-dome-cloud-forest/conservatories-mat-atlas';
import { FIT2 } from '../../../src/world/landmarks/flower-dome-cloud-forest/conservatories-fit2';
import { geoDomes } from '../../../src/world/landmarks/flower-dome-cloud-forest/conservatories-geo-shape';
import { CF, FD, ORIGIN, TRACK } from '../../../src/world/landmarks/flower-dome-cloud-forest/shape';
import { probe, readKit, unwrap } from './probe.js';
import { Direct, MODE, toSrgb8 } from './direct.js';

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const W = (p) => [p[0] + ORIGIN[0], p[1] + ORIGIN[1], p[2] + ORIGIN[2]];
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fr = (x) => x - Math.floor(x);
function vh(x, y) {
  let a = fr(x * 0.1031), b = fr(y * 0.1031), c = fr(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d;
  return fr((a + b) * c);
}
const depth = (x, z) => (x < 34 ? Math.min(1, Math.max(0, (z - (-90 + 70 * Math.max(0, Math.min(1, (x + 95) / 115)) ** 1.6)) / 45)) : Math.min(1, Math.max(0, (z - (-12 + 60 * Math.max(0, Math.min(1, (x - 70) / 72)) ** 2)) / 50)));

function kit(lod, fn) { const b = new MeshBuilder(lod, 'hall'); fn(b); const m = b.finish().children.find((c) => c.isMesh); return { K: readKit(m.geometry), mat: m.material }; }

/** An eye on the road nearest to p, at least `min` metres away. */
function roadEye(p, min = 40) {
  const q = TRACK.at(TRACK.locate(p[0], p[2]).s);
  let dx = q[0] - p[0], dz = q[1] - p[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  const d = Math.max(min, l);
  return W([p[0] + dx * d, 6 + p[1] * 0.3, p[2] + dz * d]);
}

export async function buildHall(host, cfg) {
  await loadCmHall();
  const matrix = new THREE.Matrix4().makeTranslation(...ORIGIN);
  const { K, mat } = kit(0, (b) => { buildCmHall(b, CF); buildCmHall(b, FD); buildGeoArches(b); });
  const ex = (await host.light('night')) * (cfg.nightGain ?? 1);
  const cam = [W([0, 400, -300]), W([0, 0, 0])];
  const mode = (i) => Math.round(K.param(i, 3));
  const by = new Map();
  for (let t = 0; t < K.idx.length; t += 3) { const m = mode(K.idx[t]); let l = by.get(m); if (!l) by.set(m, (l = [])); l.push(t); }
  const D = new Direct(ORIGIN);
  const dayOf = (c, k = 1) => { const l = lum(c); return [0.05 + l * 0.5 * k, 0.08 + l * 0.7 * k, 0.04 + l * 0.4 * k]; };

  // Cards.
  const cards = [], cardT = by.get(6) ?? [];
  for (let q = 0; q + 1 < cardT.length; q += 2) {
    const vs = [...new Set([0, 1, 2, 3, 4, 5].map((k) => K.idx[cardT[q] + k]))].sort((a, b) => a - b);
    const dec = vs.map((i) => { const pk = K.info[i * 3 + 1] - 4000, qi = Math.floor((pk + 32) / 64); return { i, o: pk - qi * 64, dy: qi * 0.25 }; });
    const p0 = K.p(vs[0]), cx = p0[0] - dec[0].o, cz = p0[2], base = p0[1] - dec[0].dy;
    const tall = K.uv[vs[0] * 2 + 1] < 0.78125, fd = cx < 34, rnd = vh(Math.floor(cx * 2 + 0.5), Math.floor(cz * 2 + 0.5));
    let k = 1;
    if (base < (fd ? 8 : 4)) {
      const s = fd ? FIT2.scaleF : FIT2.scale; k = tall ? s : 1 + (s - 1) * 0.5;
      if (tall) k *= FIT2.front + (1 - FIT2.front) * sstep(0.05, 0.45, depth(cx, cz));
      if (!fd) { const an = Math.atan2(cz - 34, cx - 80) + 2.4; k *= 1 - FIT2.clear * (1 - sstep(0.5, 1.2, Math.abs(Math.atan2(Math.sin(an), Math.cos(an))))); }
      if (tall && rnd < (fd ? FIT2.thinF : FIT2.thin)) continue;
    }
    const us = vs.map((i) => K.uv[i * 2]), ws = vs.map((i) => K.uv[i * 2 + 1]);
    const u = (Math.min(...us) + Math.max(...us)) / 2, v = (Math.min(...ws) + Math.max(...ws)) / 2;
    const C = tall ? CM_TALL : CM_LOW, cell = (tall ? 0 : 100) + Math.floor((u * CM_ATLAS) / C.w) + 10 * Math.floor((v * CM_ATLAS - C.y) / C.h);
    cards.push({ vs, dec, cx, cz, base, k, u, v, cell, gain: K.info[vs[0] * 3 + 2] });
  }
  // One representative card per cell goes into the atlas.
  const rep = new Map();
  for (const c of cards) { const r = rep.get(c.cell); if (!r || Math.abs(c.gain - 1) < Math.abs(r.gain - 1)) rep.set(c.cell, c); }
  const repT = []; for (const c of rep.values()) { const s = new Set(c.vs); for (const t of cardT) if (s.has(K.idx[t])) repT.push(t); }
  const mtnT = by.get(7) ?? [];
  const eyeM = (i) => { const p = K.p(i), [ax, az] = cmAxis(p[1]), dx = p[0] - ax, dz = p[2] - az, l = Math.hypot(dx, dz) || 1; return W([p[0] + (dx / l) * 60, p[1] * 0.5 + 5, p[2] + (dz / l) * 60]); };
  const N = 2048;
  const px = unwrap(host, K, mat, matrix, [...mtnT, ...repT], N, N, (i) => (mode(i) === 7 ? eyeM(i) : roadEye(K.p(i))), { key: 'hall', keepDiscard: true, cam });
  const img = new Uint8Array(N * N * 4);
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 0.5) continue;
    let c = [px[i] * ex, px[i + 1] * ex, px[i + 2] * ex]; const m = Math.max(...c); if (m > 1.5) { const k = (1.5 + 1.5 * (1 - Math.exp(-(m - 1.5) / 1.5))) / m; c = c.map((v) => v * k); }
    img[i] = toSrgb8(c[0] / 3); img[i + 1] = toSrgb8(c[1] / 3); img[i + 2] = toSrgb8(c[2] / 3); img[i + 3] = 255;
  }
  // Bleed colour outward so mips stay clean.
  bleed(img, N, N, 6);

  const samples = [];
  const add = (s) => samples.push(s) - 1;
  const cardS = (c, f) => { const lo = c.dec.reduce((a, b) => (a.dy < b.dy ? a : b)), hi = c.dec.reduce((a, b) => (a.dy > b.dy ? a : b)); const v0 = K.uv[lo.i * 2 + 1], v1 = K.uv[hi.i * 2 + 1];
    return [-0.15, 0, 0.15].map((du) => add({ i: lo.i, p: [c.cx + du * 20, c.base + hi.dy * f, c.cz], n: [0, 1, 0], uv: [c.u + du * 0.3, v0 + (v1 - v0) * f], foot: 1.5, duv: 0.012, eye: roadEye([c.cx, 5, c.cz]) })); };
  for (const c of cards) { c.lo = cardS(c, 0.3); c.hi = cardS(c, 0.65); }

  // Solid parts.
  const solid = [], vs = new Map();
  const probeV = (i, t, foot) => {
    let s = vs.get(i); if (s !== undefined) return s;
    const p = K.p(i), c = [0, 1, 2].map((j) => (K.pos[K.idx[t] * 3 + j] + K.pos[K.idx[t + 1] * 3 + j] + K.pos[K.idx[t + 2] * 3 + j]) / 3);
    const cu = [0, 1].map((j) => (K.uv[K.idx[t] * 2 + j] + K.uv[K.idx[t + 1] * 2 + j] + K.uv[K.idx[t + 2] * 2 + j]) / 3);
    s = add({ i, p: p.map((v, j) => v + (c[j] - v) * 0.2), uv: K.t(i).map((v, j) => v + (cu[j] - v) * 0.2), foot, duv: foot, eye: roadEye(p, 50) });
    vs.set(i, s); return s;
  };
  for (const m of [8, 9, 12, 14, 15, 17]) for (const t of by.get(m) ?? []) solid.push({ t, m, s: [0, 1, 2].map((k) => probeV(K.idx[t + k], t, m === 9 ? 2 : 0.15)) });

  // Girders: split each quad across its width so the beam along the web survives.
  const gird = [], gT = by.get(13) ?? [];
  for (let q = 0; q + 1 < gT.length; q += 2) {
    const set = [...new Set([0, 1, 2, 3, 4, 5].map((k) => K.idx[gT[q] + k]))].sort((a, b) => a - b);
    if (set.length !== 4) continue;
    const [a0, a1, b0, b1] = set, face = Math.floor((K.uv[a0 * 2] + 4) / 16) % 8, n = face === 1 || face === 2 ? 4 : 1;
    const row = (i, j) => Array.from({ length: n + 1 }, (_, k) => {
      const f = k / n, g = Math.min(0.92, Math.max(0.08, f)), p = K.p(i).map((v, c) => v + (K.p(j)[c] - v) * f), uv = K.t(i).map((v, c) => v + (K.t(j)[c] - v) * g);
      const key = `${i}:${k}`; let s = girdKeys.get(key);
      if (s === undefined) girdKeys.set(key, (s = add({ i, p, uv, foot: 0.2, duv: 0.2, eye: roadEye(p, 60) })));
      return { p, s, n: K.N(i), f, face };
    });
    gird.push([row(a0, a1), row(b0, b1)]);
  }
  // Lamps.
  const lamps = []; const lT = by.get(11) ?? [];
  for (let q = 0; q + 1 < lT.length; q += 2) {
    const i = Math.min(K.idx[lT[q]], K.idx[lT[q] + 1], K.idx[lT[q] + 2]), a = K.p(i), b = K.p(i + 2), c = a.map((v, j) => (v + b[j]) / 2);
    lamps.push({ c, r: Math.abs(b[1] - a[1]) / 2, s: add({ i, p: c, uv: [0.5, 0.5], foot: 0.01, duv: 0.01, eye: roadEye(c) }) });
  }
  girdKeys.clear();

  const R = probe(host, K, mat, matrix, samples, { key: 'hallp', cam });
  const get = (s) => [R[s * 4] * ex, R[s * 4 + 1] * ex, R[s * 4 + 2] * ex];
  const avg = (l) => l.map(get).reduce((a, c) => a.map((v, j) => v + c[j] / l.length), [0, 0, 0]);

  for (const c of cards) {
    const r = rep.get(c.cell), k = (a, b) => { const x = avg(a), y = avg(b); return x.map((v, j) => Math.min(3, Math.max(0.25, (v + 0.01) / (y[j] + 0.01)))); };
    const lo = k(c.lo, r.lo), hi = k(c.hi, r.hi);
    const ids = c.dec.map((d) => D.vert([c.cx, c.base + d.dy * c.k, c.cz], [0, 1, 0], K.t(d.i), [1.6, 1.8, 1.5], d.dy > 0 ? hi : lo, MODE.turn, d.o * c.k, 0));
    D.quad(...ids);
  }
  const map = new Map();
  const once = (key, f) => { let v = map.get(key); if (v === undefined) map.set(key, (v = f())); return v; };
  for (const t of mtnT) D.tri(...[0, 1, 2].map((k) => { const i = K.idx[t + k]; return once('m' + i, () => D.vert(K.p(i), K.N(i), K.t(i), [1.6, 1.8, 1.5], [1, 1, 1], MODE.hall)); }));
  for (const { t, m, s } of solid) D.tri(...[0, 1, 2].map((k) => { const i = K.idx[t + k]; return once(i, () => { const c = get(s[k]).map((v) => v * (m === 14 ? 0.3 : 1)); return D.vert(K.p(i), K.N(i), [0, 0], m === 14 ? [0.6, 0.6, 0.6] : m === 9 ? [0.12, 0.12, 0.1] : dayOf(c), c, MODE.flat); }); }));
  for (const [A, B] of gird) {
    const id = (v) => once('g' + v.s, () => D.vert(v.p, v.n, [0, 0], [0.72, 0.72, 0.7], girder(get(v.s), v.f, v.face), MODE.flat));
    for (let k = 0; k + 1 < A.length; k++) D.quad(id(A[k]), id(A[k + 1]), id(B[k + 1]), id(B[k]));
  }
  for (const l of lamps) D.quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => D.vert(l.c, [0, 1, 0], [x, y], [0, 0, 0], get(l.s).map((v) => v * 0.4), MODE.lamp, 0, l.r)));

  // Glazing.
  const G = new Direct(ORIGIN), g = kit(1, buildGeoGlass).K, { fd, cf } = geoDomes();
  for (let i = 0; i < g.n; i++) {
    const [u, v] = g.t(i), reach = Math.floor((u + 100) / 500), bay = Math.floor((v + 200) / 1000), isCf = g.param(i, 1) > 0.5;
    const p = g.p(i), n = g.N(i), dm = isCf ? cf : fd, c = dm.chord(dm.bays / 2), mid = dm.on(c, c.L / 2, -6);
    const out = (p[0] - mid[0]) * n[0] + (p[1] - mid[1]) * n[1] + (p[2] - mid[2]) * n[2] < 0 ? n.map((x) => -x) : n;
    G.vert(p, out, [u - reach * 500, v - bay * 1000], [0, 0, 0], [0, 0, 0], (isCf ? 1 : 0) + (reach < 0.5 ? 2 : 0), bay, 0);
  }
  for (let t = 0; t < g.idx.length; t += 3) {
    const [a, b, c] = [g.idx[t], g.idx[t + 1], g.idx[t + 2]], A = g.p(a), B = g.p(b), C = g.p(c);
    const e1 = B.map((v, j) => v - A[j]), e2 = C.map((v, j) => v - A[j]), f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const o = a * 17 + 3;
    if (f[0] * G.v[o] + f[1] * G.v[o + 1] + f[2] * G.v[o + 2] < 0) G.tri(a, c, b); else G.tri(a, b, c);
  }
  return { set: 'hall', mesh: D, glass: G, textures: [{ name: 'hall-cards', img, w: N, h: N, alpha: true }] };
}
const girdKeys = new Map();

function bleed(img, w, h, n) {
  let mask = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) mask[i] = img[i * 4 + 3] ? 1 : 0;
  for (let it = 0; it < n; it++) {
    const nx = mask.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (mask[i]) continue;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (mask[j]) { img[i * 4] = img[j * 4]; img[i * 4 + 1] = img[j * 4 + 1]; img[i * 4 + 2] = img[j * 4 + 2]; nx[i] = 1; break; }
    }
    mask = nx;
  }
}

/** Holds the girders below white and keeps the shaded outer band of each web. */
function girder(c, f, face) {
  const l = lum(c) + 1e-4, t = 0.75 * (1 - Math.exp(-l / 1.1));
  const web = face === 1 || face === 2, k = web ? 1.15 - 0.7 * sstep(0.2, 1, f) : face === 3 ? 0.6 : 1;
  return c.map((v, j) => (v / l) * t * k * (web ? 1 + (j - 1) * 0.12 * f : 1));
}
