// Reusable pieces of the construction site: frames, trusses, cranes and plant.
import { Rng } from '../../../buildings/core/geom';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, S, SHELL, WALLS, add, at, cross, len3, mix3, norm, sub, xz } from './pen';
import type { Frame, Hex, Pen, Style, Vec2, Vec3 } from './pen';

export const C = {
  conc: '#9d9b95', pale: '#b3b1aa', dark: '#6d6c68', galv: '#b4b8ba', sheet: '#8f9192', maroon: '#74403f',
  rust: '#74483a', red: '#a8363a', green: '#3f5a52', white: '#c9cbca', yellow: '#c9a23a', blue: '#5a7aa0',
  timber: '#95836a', rebar: '#5d463b',
};

/** Frame variants understood by the shader: bay and floor in metres. */
export const FRAMES: [number, number][] = [[9, 6], [9, 6], [8, 5], [6, 6.5], [10, 7]];

export const pick = <T>(P: Pen, a: T, b: T, c: T): T => (P.lod === 0 ? a : P.lod === 1 ? b : c);

/** The four outward faces of a rectangle behind frame f (s along, d inward). */
export function sides(P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number): Frame[] {
  const c = [at(f, s0, 0, -d0), at(f, s1, 0, -d0), at(f, s1, 0, -d1), at(f, s0, 0, -d1)].map(xz);
  return c.map((q, i) => P.fr(q, c[(i + 1) % 4]!));
}
export const ring = (f: Frame, s0: number, s1: number, d0: number, d1: number): Vec2[] =>
  [at(f, s0, 0, -d0), at(f, s1, 0, -d0), at(f, s1, 0, -d1), at(f, s0, 0, -d1)].map(xz);
/** Box behind a frame. */
export const bx = (P: Pen, f: Frame, s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, faces = SHELL) =>
  P.box(f, s0, h0, -d1, s1, h1, -d0, faces, 1);
export const Q = (f: Frame, s: number, h: number, d: number): Vec3 => at(f, s, h, -d);

/** Solid mass whose faces carry a shaded treatment. */
export function mass(P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h0: number, h1: number,
  st: Style, col: Hex, aux = 0, seed = 0, top: Style | 0 = S.DECK, skip = 0) {
  P.s(st, col, 1, aux, seed);
  sides(P, f, s0, s1, d0, d1).forEach((w, i) => {
    if (skip & (1 << i)) return;
    if (st === S.FRAME) framed(P, w, 0, w.len, h0, h1, aux);
    else P.rect(w, 0, h0, w.len, h1, 0, { u: i * 37 + seed * 3 });
  });
  if (top) { P.s(top, top === S.DECK ? '#8e8b85' : col, 1, 0, seed); P.cap(ring(f, s0, s1, d0, d1), h1); }
}

/** Shaded open frame with whole bays fitted to the run. */
export function framed(P: Pen, w: Frame, s0: number, s1: number, h0: number, h1: number, aux: number, d = 0) {
  const [bay, fl] = FRAMES[aux]!;
  const n = Math.max(1, Math.round((s1 - s0) / bay)), m = Math.max(1, Math.round((h1 - h0) / fl));
  const u1 = n * bay, v1 = m * fl;
  P.quad({ p: at(w, s0, h0, d), uv: [0, 0] }, { p: at(w, s1, h0, d), uv: [u1, 0] }, { p: at(w, s1, h1, d), uv: [u1, v1] }, { p: at(w, s0, h1, d), uv: [0, v1] });
}

/** Cut-out lattice panel between two chords a0->a1 and b0->b1. `kind` 0 warren, 1 pratt, 2 cross-braced. */
export function lattice(P: Pen, a0: Vec3, a1: Vec3, b0: Vec3, b1: Vec3, col: Hex, kind = 0, pitch = 0, k = 1, thick = 9) {
  const L = len3(a0, a1), D = (len3(a0, b0) + len3(a1, b1)) / 2;
  const n = Math.max(1, Math.round(L / (pitch || D * 1.1)));
  P.s(S.LATTICE, col, k, kind, thick);
  P.both(a0, a1, b1, b0, [[0, 0], [n, 0], [n, 1], [0, 1]]);
}

/** Box lattice member tapering from w0 to w1. */
export function boom(P: Pen, a: Vec3, b: Vec3, w0: number, w1: number, col: Hex, kind = 0, k = 1, side?: Vec3) {
  const d = norm(sub(b, a));
  let r = side ?? cross(d, [0, 1, 0]); if (Math.hypot(...r) < 1e-3) r = [1, 0, 0];
  r = norm(r); const u = norm(cross(r, d));
  const c = (p: Vec3, w: number, i: number): Vec3 => {
    const [i0, j0] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i % 4]!;
    return add(add(p, r, i0! * w / 2), u, j0! * w / 2);
  };
  const L = len3(a, b), n = Math.max(1, Math.round(L / ((w0 + w1) * 0.6)));
  P.s(S.LATTICE, col, k, kind, 12);
  const faces = P.lod === 2 ? [0, 1] : [0, 1, 2, 3];
  for (const i of faces) {
    const A = c(a, w0, i), B = c(b, w1, i), Cc = c(b, w1, i + 1), D = c(a, w0, i + 1);
    if (P.lod === 2) P.both(A, B, Cc, D, [[0, 0], [n, 0], [n, 1], [0, 1]]);
    else {
      const out = sub(mix3(A, D, 0.5), a);
      P.quad({ p: A, uv: [0, 0] }, { p: B, uv: [n, 0] }, { p: Cc, uv: [n, 1] }, { p: D, uv: [0, 1] }, out);
      if (P.lod === 0) P.quad({ p: A, uv: [0.5, 0], ao: 0.7 }, { p: B, uv: [n + 0.5, 0], ao: 0.7 }, { p: Cc, uv: [n + 0.5, 1], ao: 0.7 }, { p: D, uv: [0.5, 1], ao: 0.7 }, [-out[0], -out[1], -out[2]]);
    }
  }
}

/** Edge protection or debris netting along a run. */
export function rail(P: Pen, a: Vec3, b: Vec3, h = 1.2, col: Hex = '#b9b6ad', net = false) {
  const L = len3(a, b); if (L < 0.5) return;
  P.s(net ? S.NET : S.RAIL, col, 1, 0, Math.round(h * 10));
  const up: Vec3 = [0, h, 0];
  P.both(a, b, add(b, up), add(a, up), [[0, 0], [L, 0], [L, h], [0, h]]);
}

export function lamp(P: Pen, q: Vec3, w = 0.9, k = 2.5, col: Hex = '#eef3ff') {
  const s = w * pick(P, 0.7, 1.3, 2.2);
  P.s(S.LAMP, col, k);
  P.g.block(q[0], q[1] - s * 0.3, q[2], s, s * 0.6, s, 1, 0, F_ALL);
}

/** Mobile lighting tower. */
export function mast(P: Pen, x: number, h: number, z: number, base = 0, ang = 0) {
  if (P.lod < 2) {
    P.s(S.STEEL, '#8a8c8c'); P.blk(x, base, z, 0.25, h - base, 0.25, ang, WALLS);
    P.s(S.STEEL, '#b39a48'); P.blk(x, base, z, 2.4, 1.5, 1.4, ang);
    P.s(S.STEEL, '#55585a'); P.blk(x, h - 0.6, z, 2.2, 1.1, 0.4, ang, F_ALL);
  }
  lamp(P, P.p(x, h, z), 1.3, 3);
}

/** Luffing tower crane: red mast, green A-frame, white jib. */
export function luffer(P: Pen, x: number, z: number, H: number, ang: number, jib = 55, lift = 1.15, base = 0) {
  const dx = Math.cos(ang), dz = Math.sin(ang), side: Vec3 = [-dz, 0, dx];
  const L = (s: number, h: number, o = 0): Vec3 => P.p(x + dx * s - dz * o, h, z + dz * s + dx * o);
  boom(P, P.p(x, base, z), P.p(x, H, z), 2.6, 2.6, C.red, 2, 1.1, side);
  // slewing deck, machinery house and counterweight
  P.s(S.STEEL, C.green); P.blk(x - dx * 3, H, z - dz * 3, 11, 1.2, 3.2, ang, F_ALL);
  P.s(S.STEEL, C.white, 1.2); P.blk(x - dx * 5, H + 1.2, z - dz * 5, 5, 2.6, 3, ang);
  P.blk(x + dx * 1.5 - dz * 2.2, H + 0.6, z + dz * 1.5 + dx * 2.2, 2.2, 2.4, 1.6, ang, F_ALL);
  P.s(S.STEEL, '#6f6d69'); P.blk(x - dx * 8.2, H - 1.5, z - dz * 8.2, 1.6, 5, 3.4, ang, F_ALL);
  const apex = L(-4.5, H + 15), foot = L(2, H + 1.4);
  const tip = L(2 + Math.cos(lift) * jib, H + 1.4 + Math.sin(lift) * jib);
  if (P.lod < 2) {
    boom(P, L(0.5, H + 1), apex, 1.8, 1, C.green, 0, 1, side);
    P.s(S.STEEL, C.green); P.rod(L(-7.5, H + 1), apex, 0.22);
    if (P.lod === 0) { P.rod(L(-3, H + 1, 1), apex, 0.18); P.rod(L(-3, H + 1, -1), apex, 0.18); }
  } else { P.s(S.STEEL, C.green); P.rod(L(0, H), apex, 0.8); }
  const mid = mix3(foot, tip, 0.2), neck = mix3(foot, tip, 0.85);
  if (P.lod === 2) boom(P, foot, tip, 2.2, 1.4, C.white, 0, 1.3, side);
  else {
    boom(P, foot, mid, 1.4, 2.2, C.white, 0, 1.3, side);
    boom(P, mid, neck, 2.2, 1.8, C.white, 0, 1.3, side);
    boom(P, neck, tip, 1.8, 0.8, C.green, 0, 1.3, side);
    P.s(S.STEEL, '#4a4c4e', 0.6);
    P.rod(apex, mix3(foot, tip, 0.92), P.lod ? 0.12 : 0.07);
    if (P.lod === 0) {
      const hook: Vec3 = [tip[0], tip[1] - jib * 0.55, tip[2]];
      P.rod(tip, hook, 0.05);
      P.s(S.STEEL, C.yellow); P.g.block(hook[0], hook[1] - 1, hook[2], 0.8, 1.2, 0.6, dx, dz, F_ALL);
    }
    // tie back into the structure
    P.s(S.STEEL, C.red); if (base < 5) P.blk(x, 0, z, 5, 1.2, 5, ang);
  }
  if (P.lod < 2) {
    lamp(P, add(tip, [0, 0.8, 0]), 0.6, 2.2, '#ff3a2a');
    lamp(P, add(apex, [0, 0.8, 0]), 0.5, 2, '#ff3a2a');
    lamp(P, L(1, H - 0.8, 1.8), 0.9, 2.6);
  }
}

/** Crawler crane with a long lattice boom. */
export function crawler(P: Pen, x: number, z: number, ang: number, len = 55, lift = 1.1, col: Hex = C.yellow, base = 0) {
  const dx = Math.cos(ang), dz = Math.sin(ang), side: Vec3 = [-dz, 0, dx];
  const L = (s: number, h: number, o = 0): Vec3 => P.p(x + dx * s - dz * o, base + h, z + dz * s + dx * o);
  if (P.lod < 2) {
    P.s(S.STEEL, '#3a3a3a');
    for (const o of [-3, 3]) { const q = L(0, 0, o); P.blk(q[0], base, q[2], 9, 1.4, 1.6, ang); }
    P.s(S.STEEL, col); { const q = L(-1, 0); P.blk(q[0], base + 1.4, q[2], 8, 2.6, 4, ang, F_ALL); }
    P.s(S.STEEL, '#5a5a58'); { const q = L(-5.5, 0); P.blk(q[0], base + 1.6, q[2], 2, 2.8, 4.6, ang, F_ALL); }
    P.s(S.STEEL, '#d0d0cc'); { const q = L(3, 0, 2.2); P.blk(q[0], base + 1.6, q[2], 2.2, 2.4, 1.4, ang, F_ALL); }
  }
  const foot = L(3, 3), tip = L(3 + Math.cos(lift) * len, 3 + Math.sin(lift) * len);
  if (P.lod === 2) { boom(P, foot, tip, 2.2, 1.4, col, 0, 1.2, side); return; }
  const a = mix3(foot, tip, 0.15), b = mix3(foot, tip, 0.82);
  boom(P, foot, a, 1.3, 2.3, col, 0, 1.2, side); boom(P, a, b, 2.3, 2.1, col, 0, 1.2, side); boom(P, b, tip, 2.1, 0.9, '#4f8a78', 0, 1.2, side);
  const gantry = L(-6, 14);
  P.s(S.STEEL, C.green); P.rod(L(-1, 4, 1.2), gantry, 0.3); P.rod(L(-1, 4, -1.2), gantry, 0.3);
  P.s(S.STEEL, '#4a4c4e', 0.6); P.rod(gantry, mix3(foot, tip, 0.9), P.lod ? 0.12 : 0.07);
  if (P.lod === 0) P.rod(tip, [tip[0], tip[1] - len * 0.5, tip[2]], 0.05);
}

/** Telescopic mobile crane. */
export function mobile(P: Pen, x: number, z: number, ang: number, len = 40, lift = 1.05, col: Hex = C.yellow, base = 0) {
  if (P.lod === 2) return;
  const dx = Math.cos(ang), dz = Math.sin(ang);
  const L = (s: number, h: number): Vec3 => P.p(x + dx * s, base + h, z + dz * s);
  P.s(S.STEEL, '#3c3e40'); P.blk(x, base + 0.3, z, 12, 1.4, 3, ang);
  P.s(S.STEEL, col); P.blk(x - dx * 2, base + 1.7, z - dz * 2, 6, 1.8, 3, ang);
  const a = L(-3, 3.5), b = L(-3 + Math.cos(lift) * len, 3.5 + Math.sin(lift) * len);
  P.beam(a, mix3(a, b, 0.55), 1.3, 1.5);
  P.s(S.STEEL, '#3a3c3e'); P.beam(mix3(a, b, 0.55), b, 0.9, 1.0);
}

/** See-through layer of falsework standing off a face. */
export function cage(P: Pen, w: Frame, s0: number, s1: number, h0: number, h1: number, d: number, seed = 0, col: Hex = C.galv) {
  P.s(S.CAGE, col, 1.2, 0, seed);
  const u0 = s0, u1 = s1;
  P.both(at(w, s0, h0, d), at(w, s1, h0, d), at(w, s1, h1, d), at(w, s0, h1, d), [[u0, h0], [u1, h0], [u1, h1], [u0, h1]]);
}

/** Block of falsework: a shaded core inside a see-through outer layer. */
export function falsework(P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h0: number, h1: number, seed: number, top: Style | 0 = S.DECK, skip = 0) {
  if (P.lod > 0) { mass(P, f, s0, s1, d0, d1, h0, h1, S.SCAF, C.galv, 0, seed, top, skip); return; }
  const i = 0.9;
  mass(P, f, s0 + i, s1 - i, d0 + i, d1 - i, h0, h1, S.SCAF, C.galv, 0, seed, 0, skip);
  sides(P, f, s0, s1, d0, d1).forEach((w, k) => { if (!(skip & (1 << k))) cage(P, w, 0, w.len, h0, h1, 0, seed + k); });
  if (top) { P.s(top, top === S.DECK ? '#8e8b85' : C.galv, 1, 0, seed); P.cap(ring(f, s0, s1, d0, d1), h1); }
}

/**
 * Open concrete frame built in geometry near the camera: slabs, columns, props and a shaded core.
 * Further out the shader draws the same rhythm. `through` leaves the top storey open to the sky behind.
 */
export function openFrame(P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, floors: number, aux: number, seed: number, h0 = 0, skip = 0, through = 0) {
  const [bay, fl] = FRAMES[aux]!, H = h0 + floors * fl;
  const r = new Rng(seed * 31 + 7), inset = Math.min(6, (s1 - s0) / 3, (d1 - d0) / 3);
  const solid = floors - through, Hs = h0 + solid * fl;
  const outer = sides(P, f, s0, s1, d0, d1);
  if (P.lod > 0) {
    if (solid > 0) mass(P, f, s0, s1, d0, d1, h0, Hs, S.FRAME, C.conc, aux, seed, S.DECK, skip);
    if (!through) return;
    for (let k = solid + 1; k <= floors; k++) {
      const h = h0 + k * fl;
      P.s(S.SLAB, C.conc, 1, 0, seed); bx(P, f, s0, s1, h - 0.9, h, d0, d1, WALLS | F_BOTTOM | (k < floors ? F_TOP : 0));
    }
    P.s(S.DECK, '#8e8b85', 1, 0, seed); P.cap(ring(f, s0, s1, d0, d1), H);
    P.s(S.SLAB, C.pale, 1.1, 1, seed);
    for (const i of [0, 2]) {
      const w = outer[i]!, n = Math.max(1, Math.round(w.len / bay)), bw = w.len / n;
      for (let j = 0; j <= n; j++) { const s = Math.min(w.len - 0.7, Math.max(0.7, j * bw)); P.box(w, s - 0.6, Hs, -1.6, s + 0.6, H - 0.9, -0.4, WALLS); }
    }
    return;
  }
  if (solid > 0) {
    P.s(S.INNER, '#8a8882', 1, aux, seed);
    sides(P, f, s0 + inset, s1 - inset, d0 + inset, d1 - inset).forEach((w, i) => { if (!(skip & (1 << i))) framed(P, w, 0, w.len, h0, Hs, aux); });
  }
  for (let k = 1; k <= floors; k++) {
    const h = h0 + k * fl;
    P.s(S.CONC, C.conc, 1.0, 0, seed); bx(P, f, s0, s1, h - 0.9, h, d0, d1, WALLS);
    P.s(S.SLAB, C.conc, 1, 0, seed); bx(P, f, s0, s1, h - 0.9, h, d0, d1, F_BOTTOM | (k < floors ? F_TOP : 0));
  }
  if (h0 === 0) { P.s(S.SLAB, '#8a8882', 1, 0, seed); P.cap(ring(f, s0, s1, d0, d1), 0.35); }
  P.s(S.DECK, '#8e8b85', 1, 0, seed); P.cap(ring(f, s0, s1, d0, d1), H);
  outer.forEach((w, i) => {
    if (skip & (1 << i)) return;
    const n = Math.max(1, Math.round(w.len / bay)), bw = w.len / n;
    for (let j = 0; j <= n; j++) {
      if (j === n && i % 2 === 0) continue;
      const s = Math.min(w.len - 0.8, Math.max(0.8, j * bw)), q = at(w, s, 0, -1.1);
      P.s(S.SLAB, C.conc, 1.1, 1, seed);
      if (aux === 3 || aux === 4) P.box(w, s - 0.6, h0, -1.8, s + 0.6, H - 0.9, -0.4, WALLS);
      else P.col(q[0], h0, q[2], 0.62, H - 0.9, 8);
    }
    for (let k = 0; k < floors; k++) {
      const h = h0 + k * fl, top = h + fl - 0.9;
      if (aux === 1 && k === floors - 1) { P.s(S.STEEL, C.maroon, 1.2); P.box(w, 0, h + fl - 1.7, -0.3, w.len, h + fl - 0.5, 0.25, F_FRONT | F_BOTTOM | F_TOP); }
      else { P.s(S.SLAB, C.conc, 1, 0, seed); P.box(w, 0, top - 0.6, -1.5, w.len, top, -0.7, F_FRONT | F_BOTTOM | F_BACK); }
      for (let j = 0; j < n; j++) {
        const a = j * bw, t = r.next(), u = r.next();
        // downstand beams running into the floor plate
        P.s(S.SLAB, C.conc, 1, 0, seed);
        P.box(w, a + bw / 2 - 0.3, top - 0.6, -inset, a + bw / 2 + 0.3, top, -1.5, F_LEFT | F_RIGHT | F_BOTTOM);
        if (u < 0.14) cage(P, w, a + 1, a + bw - 1, h, top, -2.6, seed + j, '#9a9ea0');
        else if (u < 0.22) {
          // raking prop
          P.s(S.SLAB, '#8d9092', 1, 1, seed); P.beam(at(w, a + 1.5, h, -2.2), at(w, a + bw * 0.55, top, -2.2), 0.25);
          P.beam(at(w, a + bw - 1.5, h, -2.2), at(w, a + bw * 0.55, top, -2.2), 0.25);
        }
        else if (u < 0.4) {
          // a second row of columns deeper in
          P.s(S.SLAB, C.conc, 0.8, 1, seed); P.box(w, a + bw / 2 - 0.4, h, -inset + 1.5, a + bw / 2 + 0.4, top, -inset + 2.3, F_FRONT | F_LEFT | F_RIGHT);
        }
        else if (u < 0.62) {
          P.s(S.SLAB, r.pick([C.timber, '#8a8c8e', '#6a7c90', '#a8a6a0', C.rebar]), 1, 2, seed);
          const o = a + r.range(1.5, bw - 4.5);
          P.box(w, o, h, -inset + 0.5, o + r.range(1.5, 3), h + r.range(0.8, 1.8), -inset + 2.2, F_FRONT | F_LEFT | F_RIGHT | F_TOP);
        }
        if (k >= solid && i % 2 === 0 && u >= 0.62 && u < 0.8) {
          // props holding the open storey
          P.s(S.SLAB, '#8d9092', 1, 1, seed);
          for (let o = 1.5; o < bw - 1; o += 1.8) P.box(w, o - 0.06, h, -3.6, o + 0.06, top, -3.48, F_FRONT | F_LEFT | F_RIGHT);
        }
        if (k === 0 && h0 === 0) continue;
        if (t < (aux === 2 ? 0.5 : 0.2)) rail(P, at(w, a, h, -0.1), at(w, a + bw, h, -0.1), t < 0.08 ? 2.4 : 1.3, C.blue, true);
        else if (t < 0.8) rail(P, at(w, a, h, -0.1), at(w, a + bw, h, -0.1), 1.1);
      }
    }
  });
}

/** Concrete core with pour joints, openings and a climbing screen. */
export function core(P: Pen, x: number, z: number, w: number, d: number, H: number, ang = 0, seed = 1, screen = true) {
  const f = P.fr([x - Math.cos(ang) * w / 2 - Math.sin(ang) * d / 2, z - Math.sin(ang) * w / 2 + Math.cos(ang) * d / 2],
    [x + Math.cos(ang) * w / 2 - Math.sin(ang) * d / 2, z + Math.sin(ang) * w / 2 + Math.cos(ang) * d / 2]);
  mass(P, f, 0, w, 0, d, -1, H, S.CORE, C.conc, 0, seed, S.CONC);
  if (P.lod === 2 || !screen) return;
  P.s(S.SHEET, '#6f7f90', 1, 1, seed);
  for (const s of sides(P, f, -0.7, w + 0.7, -0.7, d + 0.7)) P.rect(s, 0, H - 3.5, s.len, H + 1.8);
  P.s(S.STEEL, '#55585a'); P.cap(ring(f, -0.7, w + 0.7, -0.7, d + 0.7), H - 3.5, true);
  if (P.lod === 0) {
    P.s(S.STEEL, C.rebar);
    for (let i = 0; i <= 4; i++) for (const dd of [0.4, d - 0.4]) { const q = Q(f, 0.4 + (w - 0.8) * i / 4, H, dd); P.rod(q, add(q, [0, 4.5, 0]), 0.12); }
  }
}

/** Stacks of material, formwork and starter bars on a working deck. */
export function clutter(P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number, n: number, seed: number) {
  if (P.lod === 2) return;
  const r = new Rng(seed * 17 + 3), m = P.lod ? Math.ceil(n / 3) : n;
  for (let i = 0; i < m; i++) {
    const s = r.range(s0 + 2, s1 - 2), d = r.range(d0 + 2, d1 - 2), k = r.int(0, 5), a = r.range(1.5, 4), b = r.range(0.8, 1.8);
    const put = (st: Style, c: Hex, l: number, w: number, t: number) => { P.s(st, c, 1, 0, i); bx(P, f, s - l, s + l, h, h + t, d - w, d + w); };
    if (k === 0) put(S.STEEL, C.rebar, a + 1.5, b * 0.7, 0.6);
    else if (k === 1) put(S.STEEL, C.timber, a * 0.7, b, r.range(0.5, 1.2));
    else if (k === 2) put(S.STEEL, r.chance(0.5) ? C.blue : '#8d9194', a, b * 1.3, r.range(0.4, 1.0));
    else if (k === 3) put(S.CONC, '#b0aea8', a, 0.6, 1.1);
    else if (k === 4) put(S.STEEL, C.maroon, a + 2, 0.4, 0.9);
    else put(S.STEEL, '#c8c6c0', 1.2, 1.2, 1.6);
  }
  if (P.lod === 0) {
    P.s(S.STEEL, C.rebar);
    for (let s = s0 + 1.5; s < s1 - 1; s += 9) for (let d = d0 + 1.5; d < d1 - 1; d += 9) {
      if (r.chance(0.4)) continue;
      bx(P, f, s - 0.35, s + 0.35, h, h + r.range(2, 3.5), d - 0.35, d + 0.35, WALLS);
    }
  }
}

/** Row of stacked site cabins. */
export function cabins(P: Pen, f: Frame, s0: number, n: number, d0: number, tiers: number, seed: number) {
  const L = n * 6.1, H = tiers * 2.8;
  mass(P, f, s0, s0 + L, d0, d0 + 2.6, 0, H, S.CABIN, '#c4c6c4', 0, seed, S.STEEL);
  if (P.lod === 0) for (let t = 1; t < tiers; t++) {
    P.s(S.STEEL, '#6c7072'); P.box(f, s0, t * 2.8 - 0.15, -d0, s0 + L, t * 2.8, -d0 + 1.3, F_FRONT | F_TOP | F_BOTTOM);
    rail(P, at(f, s0, t * 2.8, -d0 + 1.3), at(f, s0 + L, t * 2.8, -d0 + 1.3), 1.1, '#5d7fa8');
  }
}
