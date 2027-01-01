// Sky gardens and podium leisure decks.
import { clamp, mixHex, shadeHex } from '../../core/geom';
import type { Hex, Vec2 } from '../../core/types';
import type { R, Score } from './deck';
import type { Ground, Pen } from './pen';
import { add, left } from './types';
import type { Kit } from './types';

const WARM = '#ffc98a', ORIGIN: R = { u: 0, v: 0, hu: 0, hv: 0 };
const hash = (i: number) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };

function tree(p: Pen, k: Kit, a: number, b: number, h0: number, rad: number, H: number, seed: number, q: number, palm = false) {
  const leaf = k.pal.leaf[Math.floor(Math.abs(seed)) % 4];
  if (palm) {
    H = Math.min(H, 1.5 + rad * 1.6);
    p.S('timber', '#7a6c5c'); p.tube([a, b, h0], [a, b, h0 + H], 0.2);
    p.S('foliage', shadeHex(leaf, 1.15));
    const n = q > 1 ? 7 : 5, top = h0 + H;
    for (let i = 0; i < n; i++) {
      const t = seed + (i / n) * 6.283, c = Math.cos(t), s = Math.sin(t), L = rad * (0.8 + hash(seed + i) * 0.2), w = L * 0.32;
      const M1: [number, number, number] = [a + c * L * 0.5 - s * w, b + s * L * 0.5 + c * w, top + L * 0.15], M2: [number, number, number] = [a + c * L * 0.5 + s * w, b + s * L * 0.5 - c * w, top];
      const O: [number, number, number] = [a, b, top - 0.15], E: [number, number, number] = [a + c * L, b + s * L, top - L * (0.35 + (i % 3) * 0.15)];
      p.t(O, M1, E, [0, 0, 1], [0.6, 1, 0.85]); p.t(O, E, M2, [0, 0, 1], [0.6, 0.85, 0.8]);
      if (q > 1) p.t(O, M1, E, [0, 0, -1], [0.4, 0.5, 0.5]);
    }
    return;
  }
  const cy = h0 + Math.min(H - rad * 0.6, 1.3 + rad * 0.95);
  p.S('timber', '#5a4c40'); p.tube([a, b, h0], [a, b, cy], Math.max(0.14, rad * 0.08));
  if (q === 1) { p.clump(a, b, cy, rad, rad * 0.9, rad * 0.75, seed, 3, leaf); return; }
  // overlapping lobes break up the silhouette
  p.clump(a, b, cy, rad * 0.82, rad * 0.82, rad * 0.85, seed, 2, leaf);
  for (let i = 0; i < 2; i++) {
    const t = seed * 1.3 + i * 2.6, o = rad * 0.42, lr = rad * 0.58;
    p.clump(a + Math.cos(t) * o, b + Math.sin(t) * o, cy - rad * (0.3 + i * 0.1), lr, lr, lr * 0.8, seed + i * 3.3, 3, shadeHex(leaf, 0.92 + i * 0.14));
  }
}
function shade(p: Pen, a: number, b: number, r: number, h: number, gr: Ground) {
  p.S(gr.m, gr.c); p.disc(a, b, h + 0.02, r, 6, 0.3, shadeHex(gr.c, 0.55), gr.c);
}

/** Continuous planted border that follows the outline, curves included. */
export function border(k: Kit, depth: number, trees: number) {
  const Q = k.d.contour(0.55, depth, Math.max(8, Math.floor(left(k) / 45))), P = k.pal; if (!Q.length) return;
  const T: number[] = [], S: number[] = []; let run = k.rng.range(1, 4), srun = 0;
  const gapT = 9 / Math.max(0.2, trees);
  for (const q of Q) {
    const cu = (q[0] + q[2]) / 2, cv = (q[1] + q[3]) / 2, iu = (q[0] + q[2] + q[4] + q[6]) / 4 - cu, iv = (q[1] + q[3] + q[5] + q[7]) / 4 - cv;
    const du = q[2] - q[0], dv = q[3] - q[1], l = Math.hypot(du, dv), half = Math.hypot(iu, iv) * 0.95;
    for (; srun < l; srun += 3) if (l > 2.4 && srun > 1.1 && srun < l - 1.1) S.push(cu + (du / l) * (srun - l / 2) + iu, cv + (dv / l) * (srun - l / 2) + iv, Math.min(1.1, half));
    srun -= l;
    if (trees > 0) {
      for (; run < l; run += gapT * k.rng.range(0.6, 1.5)) {
        const rad = Math.min(half, 1.8); if (rad < 1.1 || run < rad || run > l - rad) continue;
        T.push(cu + (du / l) * (run - l / 2) + iu, cv + (dv / l) * (run - l / 2) + iv, rad, k.rng.range(1.6, 2.6) + rad * 0.6);
      }
      run -= l;
    }
  }
  const seed = k.rng.range(1, 90), maxS = Math.floor(left(k) / 70), maxT = Math.floor(left(k) / 200);
  const pick = (arr: number[], stride: number, max: number) => { const n = arr.length / stride; if (n <= max) return arr; const o: number[] = []; for (let i = 0; i < max; i++) { const j = Math.floor((i * n) / max) * stride; o.push(...arr.slice(j, j + stride)); } return o; };
  const shrubs = pick(S, 3, Math.max(0, maxS)), tr = pick(T, 4, Math.max(0, maxT));
  const lamps: number[] = [];
  for (let i = 0; i < Q.length; i += 1 + Math.floor(Q.length / 12)) {
    const q = Q[i], u = q[4] * 0.6 + q[6] * 0.6 - (q[0] + q[2]) * 0.1, v = q[5] * 0.6 + q[7] * 0.6 - (q[1] + q[3]) * 0.1;
    if (k.d.exact({ u, v, hu: 0.15, hv: 0.15 }, 0)) lamps.push(u, v);
  }
  add(k, { ...ORIGIN, hu: 6, hv: 6 }, (p, _r, lvl) => {
    p.at(ORIGIN);
    const H = 1.25;
    for (let i = 0; i < Q.length; i++) {
      const q = Q[i], col = mixHex(P.leaf[2], P.leaf[0], 0.5 + 0.5 * Math.sin(q[0] * 0.21 + q[1] * 0.17));
      const oa = (q[0] + q[2] - q[4] - q[6]) / 2, ob = (q[1] + q[3] - q[5] - q[7]) / 2;
      p.S('foliage', col);
      if (!lvl) { p.q([q[0], q[1], 0.6], [q[2], q[3], 0.6], [q[4], q[5], 0.6], [q[6], q[7], 0.6], [0, 0, 1]); continue; }
      p.k = 1.8;
      // ridge profile: inner and outer walls, crowned top
      const m0 = [(q[0] + q[6]) / 2, (q[1] + q[7]) / 2], m1 = [(q[2] + q[4]) / 2, (q[3] + q[5]) / 2];
      const r0 = H + hash(Math.round(q[0] * 3 + q[1])) * 0.5, r1 = H + hash(Math.round(q[2] * 3 + q[3])) * 0.5;
      p.q([q[0], q[1], 1.05], [q[2], q[3], 1.05], [m1[0], m1[1], r1], [m0[0], m0[1], r0], [oa, ob, 2], [0.8, 0.8, 1, 1]);
      p.q([q[6], q[7], 1.05], [q[4], q[5], 1.05], [m1[0], m1[1], r1], [m0[0], m0[1], r0], [-oa, -ob, 2], [0.8, 0.8, 1, 1]);
      p.C(shadeHex(P.leaf[2], 0.9)); p.q([q[6], q[7], 0.55], [q[4], q[5], 0.55], [q[4], q[5], 1.05], [q[6], q[7], 1.05], [-oa, -ob, 0], [0.5, 0.5, 0.8, 0.8]);
      p.S('concrete', P.planter); p.q([q[6], q[7], 0], [q[4], q[5], 0], [q[4], q[5], 0.55], [q[6], q[7], 0.55], [-oa, -ob, 0], [0.5, 0.5, 1, 1]);
      p.C(P.leaf[2]); p.q([q[0], q[1], 0], [q[2], q[3], 0], [q[2], q[3], 1.05], [q[0], q[1], 1.05], [oa, ob, 0], [0.5, 0.5, 1, 1]);
      const prev = Q[(i + Q.length - 1) % Q.length], next = Q[(i + 1) % Q.length], ea = q[2] - q[0], eb = q[3] - q[1];
      p.C(P.planter);
      if (prev[2] !== q[0] || prev[3] !== q[1]) { p.q([q[0], q[1], 0], [q[6], q[7], 0], [q[6], q[7], 1.05], [q[0], q[1], 1.05], [-ea, -eb, 0]); p.t([q[0], q[1], 1.05], [q[6], q[7], 1.05], [m0[0], m0[1], r0], [-ea, -eb, 0]); }
      if (next[0] !== q[2] || next[1] !== q[3]) { p.q([q[2], q[3], 0], [q[4], q[5], 0], [q[4], q[5], 1.05], [q[2], q[3], 1.05], [ea, eb, 0]); p.t([q[2], q[3], 1.05], [q[4], q[5], 1.05], [m1[0], m1[1], r1], [ea, eb, 0]); }
    }
    if (!lvl) return;
    for (let i = 0; i < shrubs.length; i += lvl > 1 ? 3 : 6) p.clump(shrubs[i], shrubs[i + 1], 0.9, shrubs[i + 2], shrubs[i + 2], 1.1, seed + i, lvl > 1 ? 1 : 0, P.leaf[(i / 3) % 4]);
    for (let i = 0; i < lamps.length; i += 2) p.lamp(lamps[i], lamps[i + 1], 0.05, 0.14, WARM, 3);
    for (let i = 0; i < tr.length; i += 4) tree(p, k, tr[i], tr[i + 1], 1, tr[i + 2], tr[i + 3], seed + i, 1);
  }, Q.length * 10 + shrubs.length * 2.5 + (tr.length / 4) * 24, Q.length * 2, -1);
}

/** Paved deck surface cut around holes and obstructions. */
export function surface(k: Kit, poly: Vec2[], cut: Vec2[][], col: Hex, cost: number) {
  k.ground = { m: 'paving', c: col, own: false };
  add(k, { ...ORIGIN, hu: 20, hv: 20 }, (p, _r, q) => {
    p.S('paving', q ? col : mixHex(col, k.pal.leaf[1], 0.5 * k.green));
    p.g.cap(poly, p.y0 + (q ? 0.05 : 0.25), cut);
  }, cost, cost, -1);
}

/** Raised bed with shrubs and trees, or a lawn edged with planting. */
function bed(k: Kit, r: R) {
  const P = k.pal, rng = k.rng, seed = rng.range(1, 500), mn = Math.min(r.hu, r.hv);
  const lawn = mn > 3 && rng.chance(0.45), palms = k.style === 'resort' ? rng.chance(0.6) : rng.chance(0.2);
  const gr: Ground = { m: 'grass', c: lawn ? P.turf : mixHex(P.leaf[2], '#3a4030', 0.4), own: true };
  const A4 = r.hu * r.hv * 4, spend = Math.max(50, k.budget * clamp((A4 / Math.max(1, k.area)) * 2, 0.04, 0.25));
  const nT = Math.min(Math.floor(spend / 40), clamp(Math.round((A4 / (lawn ? 60 : 30)) * (0.4 + k.green * 0.8)), A4 > 14 ? 1 : 0, 10)), T: number[] = [];
  const side = rng.chance(0.5) ? 1 : -1;
  for (let i = 0; i < nT * 4 && T.length < nT * 4; i++) {
    const rad = Math.min(rng.range(1.5, 3), mn); if (rad < 1) break;
    let a = rng.range(-r.hu + rad, r.hu - rad); const b = rng.range(-r.hv + rad, r.hv - rad);
    if (lawn) a = side * (r.hu - rad - rng.range(0, (r.hu - rad) * 0.5)); // grove on one end
    let ok = true; for (let j = 0; j < T.length; j += 4) if (Math.hypot(T[j] - a, T[j + 1] - b) < (T[j + 2] + rad) * 0.55) ok = false;
    if (ok) T.push(a, b, rad, 2 + rad * 1.35 + rng.range(-0.4, 0.8));
  }
  const S: number[] = [], nS = Math.min(Math.floor(spend / 12), Math.round(clamp((A4 / (lawn ? 14 : 5)) * (0.5 + k.green * 0.6), 2, 26)));
  for (let i = 0; i < nS; i++) {
    const rad = Math.min(rng.range(0.8, 1.8), mn);
    let a = rng.range(-r.hu + rad, r.hu - rad), b = rng.range(-r.hv + rad, r.hv - rad);
    if (lawn) { if (i % 3) b = -r.hv + rad; else a = -side * (r.hu - rad); }
    S.push(a, b, rad, rng.range(0.6, 1.1) * Math.min(1.2, rad));
  }
  const ed = lawn ? 0.25 : 0.55;
  add(k, r, (p, r, q) => {
    const A = r.hu, B = r.hv;
    if (!q) {
      if (lawn) { p.S('grass', P.turf); p.top(-A, -B, A, B, 0.55); }
      else { p.S('foliage', mixHex(P.leaf[1], P.leaf[0], 0.5)); p.box(-A, -B, 0, A, B, 1.2, 19); }
      for (let j = 0; j < T.length && j < 8; j += 4) { p.S('foliage', P.leaf[(j / 4) % 4]); const w = T[j + 2] * 0.7; p.taper(T[j], T[j + 1], 0.4, w, w, 2 + T[j + 2] * 1.3, w * 0.45, w * 0.45, true, 0.4); }
      return;
    }
    p.S('concrete', P.planter); p.sides(-A, -B, A, B, 0, ed, 0.55);
    const e = q > 1 && lawn ? 0.25 : 0;
    if (e) p.band(-A, -B, A, B, e, ed);
    p.S(gr.m, gr.c); p.top(-A + e, -B + e, A - e, B - e, ed);
    if (!lawn) {
      // massed ground cover under the individual shrubs
      p.S('foliage', mixHex(P.leaf[0], P.leaf[2], 0.5)); p.k = 1.8; p.taper(0, 0, ed, A, B, ed + 0.6, Math.max(0.2, A - 1), Math.max(0.2, B - 1), true, 0.55);
    }
    if (q > 1 && lawn) for (let j = 0; j < T.length; j += 4) shade(p, T[j], T[j + 1], T[j + 2] * 0.9, ed, gr);
    const z = lawn ? ed : ed + 0.35;
    for (let j = 0; j < S.length; j += 4) p.clump(S[j], S[j + 1], z, S[j + 2], S[j + 2], S[j + 3], seed + j * 1.7, q > 1 ? 1 : 0, P.leaf[(j / 4 + Math.floor(seed)) % 4]);
    for (let j = 0; j < T.length; j += 4) tree(p, k, T[j], T[j + 1], ed, T[j + 2], T[j + 3], seed + j, q, palms && j % 8 !== 4);
    if (A > 3) for (let a = -A + 0.2; a < A - 0.1; a += 9) p.lamp(a, -B + 0.15, ed, 0.14, WARM, 3);
  }, 30 + nS * 5 + (T.length / 4) * 24, 16, 1.8);
}

function lounger(p: Pen, a: number, b: number, cloth: Hex, q: number) {
  p.S('fabric', cloth);
  if (q < 2) { p.box(a - 0.35, b - 0.95, 0.12, a + 0.35, b + 0.95, 0.42, 24); return; }
  p.box(a - 0.35, b - 0.95, 0.12, a + 0.35, b + 0.25, 0.42, 23, 0.5);
  p.q([a - 0.35, b + 0.25, 0.42], [a + 0.35, b + 0.25, 0.42], [a + 0.35, b + 0.9, 0.95], [a - 0.35, b + 0.9, 0.95], [0, -1, 1]);
  p.q([a - 0.35, b + 0.9, 0.95], [a + 0.35, b + 0.9, 0.95], [a + 0.35, b + 0.9, 0.12], [a - 0.35, b + 0.9, 0.12], [0, 1, 0]);
}

function pergolaAt(p: Pen, k: Kit, a: number, b: number, A: number, B: number, h0: number, q: number, solid: boolean, cloth: Hex) {
  const H = h0 + 2.8, fr = k.style === 'resort' ? shadeHex(k.pal.timber, 0.7) : '#4a4c4e';
  p.S('timber', fr);
  const n = Math.max(1, Math.round((2 * A) / 4));
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) { const x = a - A + 0.15 + ((2 * A - 0.3) * i) / n; p.cbox(x, b + s * (B - 0.15), h0, 0.2, 0.2, 2.8, 15); }
  if (solid) {
    p.S('fabric', cloth, 0.18); p.taper(a, b, H, A, B, H + Math.min(A, B) * 0.35, A * Math.max(0.1, 1 - B / A), 0.05, false, 0.95);
    p.g.ao = 0.6; p.q([a - A, b - B, H], [a + A, b - B, H], [a + A, b + B, H], [a - A, b + B, H], [0, 0, -1]); p.g.ao = 1;
  } else {
    p.S('timber', k.pal.timber);
    for (const s of [-1, 1]) p.box(a - A, b + s * (B - 0.2) - 0.1, H - 0.25, a + A, b + s * (B - 0.2) + 0.1, H, 3 | 16);
    const st = q > 1 ? 0.55 : 0.9;
    for (let x = a - A; x < a + A - 0.25; x += st) {
      p.top(x, b - B, x + st * 0.45, b + B, H + 0.1);
      if (q > 1) p.q([x, b - B, H - 0.1], [x, b + B, H - 0.1], [x, b + B, H + 0.1], [x, b - B, H + 0.1], [-1, 0, 0]);
    }
  }
  if (!solid) { p.L(WARM, 3); p.sides(a - A, b - B + 0.09, a + A, b + B - 0.09, H - 0.24, H - 0.14, 1, 3); }
}

export function terrace(k: Kit, score: Score | null, w = 12, d = 8): R | null {
  const r = k.d.fit(w, d, 0.5, k.rng, score, true); if (!r) return null;
  const P = k.pal, solid = k.rng.chance(0.35), off = k.rng.chance(0.5) ? 1 : -1, seed = k.rng.range(1, 99);
  return add(k, r, (p, r, q) => {
    const A = r.hu, B = r.hv, pa = Math.min(A * 0.55, 4), pb = Math.min(B * 0.6, 2.3), ca = off * (A - pa - 0.3);
    p.S('timber', P.timber);
    if (!q) { p.top(-A, -B, A, B, 0.5); p.S(solid ? 'fabric' : 'timber', solid ? P.cloth : mixHex(shadeHex(P.timber, 0.8), '#404040', 0.3)); p.cbox(ca, 0, 2.6, pa * 2, pb * 2, 0.3, 19); return; }
    p.sides(-A, -B, A, B, 0, 0.12, 0.6);
    p.S('timber', P.timber, 0.3); p.top(-A, -B, A, B, 0.12);
    pergolaAt(p, k, ca, 0, pa, pb, 0.12, q, solid, P.cloth);
    // seating under and beside the pergola
    p.S('fabric', mixHex(P.cloth, '#6a6660', 0.4)); p.cbox(ca, -pb * 0.5, 0.12, pa * 1.5, 0.8, 0.45);
    if (q > 1) { p.S('timber', shadeHex(P.timber, 0.7)); p.cbox(ca, 0.2, 0.12, 1.4, 0.7, 0.4); }
    for (let b = -B + 1; b < B - 0.9; b += 2.6) {
      const x = -off * (A - 1.2);
      p.S('concrete', P.planter); p.cbox(x, b, 0.12, 1.4, 1.4, 0.5, 15);
      p.clump(x, b, 0.6, 1.1, 0.9, 1.1, seed + b * 10, 1, P.leaf[Math.floor(b + 20) % 4]);
    }
  }, 180, 8, 1.2);
}

/** Swimming pool with timber surround. `w`×`d` is the water. */
export function pool(k: Kit, w: number, d: number, score: Score | null, r?: R | null): R | null {
  const sur = clamp(d * 0.35, 1.2, 2.8);
  r = r ?? k.d.fit(w + sur * 2, d + sur * 2 + 1, 0.5, k.rng, score, true);
  if (!r) return null;
  if (r.hv > r.hu) r = { ...r, hu: r.hv, hv: r.hu, c: 0, s: 1 };
  const P = k.pal, m = Math.min(sur, r.hv * 0.35), beach = r.hu > 8 && k.rng.chance(0.5), seed = k.rng.range(1, 90);
  const deckG: Ground = { m: 'timber', c: P.timber, own: true };
  return add(k, r, (p, r, q) => {
    const A = r.hu, B = r.hv, a0 = -A + m, a1 = A - m, b0 = -B + m, b1 = B - m - Math.min(1, B * 0.15), z = 0.35, deep = shadeHex(P.pool, 0.72), shal = mixHex(P.pool, '#8fc4c0', 0.4);
    if (!q) { p.S('timber', P.timber); p.top(-A, -B, A, B, 0.5); p.S('water', P.pool, 0.15); p.top(a0, b0, a1, b1, 0.7); return; }
    p.S('timber', shadeHex(P.timber, 0.8)); p.sides(-A, -B, A, B, 0, z, 0.6);
    p.S('timber', P.timber, 0.22);
    p.top(-A, -B, A, b0, z); p.top(-A, b1, A, B, z); p.top(-A, b0, a0, b1, z); p.top(a1, b0, A, b1, z);
    const c = 0.3;
    p.S('stone', '#b8b3a8'); p.band(a0, b0, a1, b1, c, z); p.C('#5d8c94'); p.sides(a0 + c, b0 + c, a1 - c, b1 - c, z - 0.2, z, 0.5, 47);
    // water shaded from shallow entry to deep end
    const st = beach ? a0 + (a1 - a0) * 0.3 : a0 + Math.min(2.5, (a1 - a0) * 0.2), wz = z - 0.18;
    p.S('water', deep);
    p.grad(a0 + c, b0 + c, a1 - c, b1 - c, wz, shal, deep);
    if (beach) { p.C(shal); p.top(a0 + c, b0 + c, st, b1 - c, wz + 0.01); }
    if (q > 1 && b1 - b0 > 5 && a1 - a0 > 2.2 * (b1 - b0)) { p.C(shadeHex(deep, 0.8)); for (let b = b0 + 2; b < b1 - 1.2; b += 2.4) p.top(st + 1, b - 0.08, a1 - 1.5, b + 0.08, wz + 0.012); }
    p.y += z - 0.12;
    const room = B - b1;
    if (room >= 1.2) {
      const n = Math.min(q > 1 ? 12 : 6, Math.floor((2 * A - 3) / (q > 1 ? 1.8 : 3.5)));
      for (let i = 0; i < n; i++) {
        const a = -A + 2 + (i * (2 * A - 4)) / Math.max(1, n - 1);
        if (room >= 2.3) { if (q > 1) p.ao(a - 0.35, B - 2.15, a + 0.35, B - 0.25, 0.3, deckG, 0.13); lounger(p, a, B - 1.2, P.cloth, q); }
        else { p.S('fabric', P.cloth); p.box(a - 0.8, b1 + 0.3, 0.12, a + 0.8, B - 0.25, 0.4, 17); }
      }
    }
    if (room >= 2.6 && q > 1) for (let a = -A + 4; a < A - 3; a += 7) {
      const b = B - 1.3; p.S('metal', '#777777'); p.tube([a, b, 0.1], [a, b, 2.3], 0.04);
      p.S('fabric', P.cloth); p.cyl(a, b, 2.1, 1.25, 0.5, 6, 0.05, false, 0.9);
    }
    p.y -= z - 0.12;
    // planted border on the far side
    if (m >= 1.4) { p.S('foliage', P.leaf[0]); p.taper(0, -B + m * 0.4, z, A - 0.2, m * 0.36, z + 0.7, A - 0.6, m * 0.15, true, 0.6); for (let a = -A + 1; a < A - 1; a += q > 1 ? 2.3 + hash(a + seed) : 5) p.clump(a, -B + m * 0.4, z + 0.2, 0.95, m * 0.4, 0.9, seed + a, q > 1 ? 1 : 0, P.leaf[Math.floor(hash(a) * 4) % 4]); }
    for (const [x, y] of [[-A + 0.2, B - 0.2], [A - 0.2, B - 0.2]]) p.lamp(x, y, z, 0.14, WARM, 3);
  }, 60 + r.hu * 4, 4, 1);
}

export function court(k: Kit, score: Score | null, exact?: R): R | null {
  let r = exact ?? k.d.fit(32, 16, 0.8, k.rng, score, true);
  r = r ?? k.d.fit(22, 12, 0.8, k.rng, score, true);
  if (!r) return null;
  const [inn, out] = [['#3f6478', '#4f6a50'], ['#84503f', '#4b6650'], ['#4f7350', '#7d5444']][Math.floor(k.area) % 3];
  return add(k, r, (p, r, q) => {
    const A = r.hu, B = r.hv, sc = Math.min(1, (2 * A - 4) / 23.77, (2 * B - 2.5) / 10.97), L = 11.885 * sc, W = 5.485 * sc, z = 0.1;
    p.S('rubber', out);
    if (!q) { p.top(-A, -B, A, B, 0.5); p.C(inn); p.top(-L, -W, L, W, 0.7); return; }
    p.top(-A, -B, A, B, z); p.C(inn); p.top(-L, -W, L, W, z + 0.015);
    const y = z + 0.03, t = 0.07; p.C('#c8c6c0');
    const la = (a: number, b0: number, b1: number) => p.top(a - t, b0, a + t, b1, y), lb = (b: number, a0: number, a1: number) => p.top(a0, b - t, a1, b + t, y);
    la(-L, -W, W); la(L, -W, W); lb(-W, -L, L); lb(W, -L, L);
    if (q > 1) { const s = 6.4 * sc, w2 = 4.115 * sc; lb(-w2, -L, L); lb(w2, -L, L); la(-s, -w2, w2); la(s, -w2, w2); lb(0, -s, s); }
    p.S('fabric', '#3a3d3f'); p.sides(0, -W - 0.6, 0, W + 0.6, z, z + 0.95, 0.8, 12); p.top(-0.06, -W - 0.6, 0.06, W + 0.6, z + 0.95);
    p.S('metal', '#34503f');
    // low fence mesh panels and posts
    p.sides(-A + 0.1, -B + 0.1, A - 0.1, B - 0.1, 0, 1.0, 0.7); p.sides(-A + 0.1, -B + 0.1, A - 0.1, B - 0.1, 0, 1.0, 0.7, 47);
    if (q > 1) p.sides(-A + 0.1, -B + 0.1, A - 0.1, B - 0.1, 2.8, 2.9, 1, 15);
    for (const [x, b] of [[-A + 0.15, -B + 0.15], [A - 0.15, -B + 0.15], [A - 0.15, B - 0.15], [-A + 0.15, B - 0.15]]) { p.S('metal', '#34503f'); p.tube([x, b, 0], [x, b, 4.5], 0.1); p.lamp(x, b, 4.5, 0.15, '#e8f0ff', 4); }
  }, 70, 4, 1);
}

/** Plant the free deck in beds separated by paths, largest first. */
export function landscape(k: Kit, share: number) {
  const d = k.d, target = d.used + (d.free0 - Math.min(d.used, d.free0)) * share, cap = clamp(Math.sqrt(k.area) * 0.7, 8, 60), huge = k.area > 5000;
  for (let i = 0; i < 30 && d.used < target && left(k) > 120; i++) {
    const w = cap * k.rng.range(0.6, 1.2), dp = cap * k.rng.range(0.35, 0.6), turn = k.rng.chance(0.4);
    const r = d.largest(turn ? dp : w, turn ? w : dp, 3);
    if (!r || r.hu * r.hv < 2 || Math.min(r.hu, r.hv) < 0.9) break;
    bed(k, { ...r, hu: r.hu - 0.1, hv: r.hv - 0.1 });
  }
  if (k.green <= 0.5) return;
  // When detail runs out, low planted strips keep big decks green.
  const rest = d.patches(k.area > 4000 ? 3 : 2, 40).filter((r) => (huge ? Math.min(r.hu, r.hv) >= 4 && Math.max(r.hu, r.hv) < 4 * Math.min(r.hu, r.hv) : Math.min(r.hu, r.hv) >= 1.5 && r.hu * r.hv >= 5));
  rest.splice(Math.floor(clamp((target - d.used) / 150 + 4, 4, 40)));
  if (!rest.length) return;
  const inset = k.area > 4000 ? 1 : 0.6;
  add(k, { ...ORIGIN, hu: 4, hv: 4 }, (p, _r, q) => {
    rest.forEach((r, i) => {
      const a0 = r.u - r.hu + inset, a1 = r.u + r.hu - inset, b0 = r.v - r.hv + inset, b1 = r.v + r.hv - inset;
      if (a1 - a0 < 1 || b1 - b0 < 1) return;
      if (!q) { if (i < 6) { p.S('grass', mixHex(k.pal.turf, k.pal.leaf[0], 0.4)); p.top(a0, b0, a1, b1, 0.5); } return; }
      if (i % 3 === 0 || (!huge && i % 2)) { p.S('foliage', mixHex(k.pal.leaf[i % 4], k.pal.turf, 0.3)); p.taper(r.u, r.v, 0, (a1 - a0) / 2, (b1 - b0) / 2, 1, (a1 - a0) / 2 - 0.4, (b1 - b0) / 2 - 0.4, true, 0.45); }
      else { p.S('grass', k.pal.turf); p.top(a0, b0, a1, b1, 0.1); }
    });
  }, rest.length * (huge ? 5 : 6), 12, -1);
}
