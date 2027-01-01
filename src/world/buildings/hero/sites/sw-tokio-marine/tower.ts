// Tower: stacked concrete floor plates behind an exoskeleton of leaning columns, crowned by an open roof garden.
import type { Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { edges, fr, hash, sub } from './kit';
import type { Kit, P2 } from './kit';
import { lamp, M, office, WARM } from './look';

export const BASE = 23, FH = 4.5, NF = 18, DECK = BASE + NF * FH, CROWN = DECK + 14, TIP = CROWN + 4;
const UP = 0.75, DOWN = 0.35, REC = 2.0, GROW = 1.3;

/** Outline of the floor plates. Edges: 0 party wall, 1 Stanley Street, 2 west chamfer, 3 McCallum Street, 4 corner chamfer, 5 Cecil Street. */
export function plate(inset = 0, rear = 1.2): P2[] {
  const u0 = 2.2 + inset, u1 = 43.3 - inset, v1 = -34.8 + inset, c = 4.6 - inset * 0.4, w = 3.2 - inset * 0.4;
  return [[u0, -rear], [u1, -rear], [u1, v1 + w], [u1 - w, v1], [u0 + c, v1], [u0, v1 + c]];
}
export const insetAt = (h: number) => GROW * (1 - Math.min(1, Math.max(0, (h - BASE) / (DECK - BASE))));

/** Leaning columns per edge: [foot, head] as shares of the edge length. */
export const COLS: Record<number, [number, number][]> = {
  1: [[0.2, 0.17], [0.3, 0.36], [0.36, 0.3], [0.52, 0.52], [0.6, 0.7], [0.74, 0.64], [0.86, 0.88]],
  3: [[0.06, 0.1], [0.2, 0.17], [0.27, 0.36], [0.42, 0.3], [0.5, 0.52], [0.62, 0.7], [0.7, 0.62], [0.82, 0.84], [0.95, 0.93]],
  5: [[0.08, 0.12], [0.24, 0.34], [0.3, 0.22], [0.46, 0.47], [0.56, 0.66], [0.7, 0.6], [0.8, 0.82]],
};

const out = (f: HeroFrame): Vec3 => [f.n[0], 0, f.n[1]];

/** A column of rectangular section from (s0, h0) to (s1, h1), its front face moving from d0 to d1. */
export function strut(k: Kit, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, w0: number, w1: number, t: number, front: HeroSurface, side: HeroSurface, backFace = false) {
  const A = (s: number, h: number, d: number) => k.p(f, s, h, d);
  // Short segments let baked light and occlusion vary along the column.
  const n = k.near ? Math.max(1, Math.round((h1 - h0) / 4.5)) : 1;
  const mix = (a: number, b: number, u: number) => a + (b - a) * u;
  const C = (u: number, sx: number, back: number) => A(mix(s0, s1, u) + (sx * mix(w0, w1, u)) / 2, mix(h0, h1, u), mix(d0, d1, u) - back * t);
  for (let i = 0; i < n; i++) {
    const u = i / n, v = (i + 1) / n;
    k.use(front); k.m.quad(C(u, -1, 0), C(u, 1, 0), C(v, 1, 0), C(v, -1, 0), [0, mix(h0, h1, u)]);
    k.use(side);
    k.quadT(C(u, -1, 1), C(u, -1, 0), C(v, -1, 0), C(v, -1, 1), [-f.t[0], 0, -f.t[1]]);
    k.quadT(C(u, 1, 0), C(u, 1, 1), C(v, 1, 1), C(v, 1, 0), [f.t[0], 0, f.t[1]]);
    if (backFace) k.quadT(C(u, 1, 1), C(u, -1, 1), C(v, -1, 1), C(v, 1, 1), [-f.n[0], 0, -f.n[1]]);
  }
}

function litAt(n: number, e: number, i: number) {
  const floor = hash(n, 3, 1);
  if (floor < 0.42) return 0;
  const run = Math.floor((i + e * 2) / 2);
  if (hash(run, n, e + 9) > (floor > 0.8 ? 0.95 : 0.6)) return 0;
  return +(0.55 + 0.35 * hash(n, run, 4)).toFixed(2);
}

/** Underside of a slab between the glass at d0 and the edge at d1, with the texture running out from the glass. */
function soffit(k: Kit, f: HeroFrame, a: number, b: number, h: number, d0: number, d1: number) {
  k.m.quad(k.p(f, a, h, d0), k.p(f, b, h, d0), k.p(f, b, h, d1), k.p(f, a, h, d1), [a, 0]);
}

/** One storey along edge `f` of the plate, with its glazing on `g`. */
function floorEdge(k: Kit, f: HeroFrame, g: HeroFrame, n: number, e: number, chamfer: boolean) {
  const y = BASE + n * FH, L = f.len, g0 = y + UP, g1 = y + FH - DOWN;
  const bays = Math.max(1, Math.round(g.len / 6)), bw = g.len / bays;
  const ext = chamfer ? REC * 0.45 : 0;
  for (let i = 0; i < bays; i++) {
    const a = i * bw, l = litAt(n, e, i), q = hash(i, n, e + 20);
    const kelvin = hash(n, 1, 8) < 0.7 ? 3600 : 5000;
    const panes = Math.max(1, Math.round(bw / 1.5)), pw = bw / panes;
    for (let j = 0; j < panes; j++) k.pane(g, a + j * pw, g0, a + (j + 1) * pw, g1, 0, office(n * 40 + e * 7 + i, l, { kelvin, crop: [j / panes, 0, (j + 1) / panes, 1], blind: q < 0.15 ? 0.35 : 0, room: q > 0.8 ? 'meeting' : 'office-open' }));
    k.use(l ? M.soffLit : hash(n, 3, 1) < 0.42 ? M.soff : M.soffDim);
    soffit(k, f, i === 0 ? -ext : (L * i) / bays, i === bays - 1 ? L + ext : (L * (i + 1)) / bays, g1, -REC - 0.3, 0);
  }
  k.use(M.slab); k.rect(f, 0, y - DOWN, L, g0);
  k.use(M.deck); k.floor(f, -ext, -REC - 0.3, L + ext, 0, g0);
  k.use(M.mull); k.box(g, 0, g0 + 2.55, 0, g.len, g0 + 2.62, 0.06, 49);
  for (let s = 1.5; s < g.len - 0.5; s += 1.5) k.box(g, s - 0.04, g0, 0, s + 0.04, g1, 0.1, 13);
}

/** Glazed core wall that closes the rear of each side. */
const CORE = 5.5;

function columns(k: Kit) {
  const E = edges(plate(0));
  for (const key of Object.keys(COLS)) {
    const e = +key, f = E[e];
    COLS[e].forEach(([p, q], i) => {
      const s0 = p * f.len, s1 = q * f.len, d0 = 0.75 - GROW, d1 = 0.75, w = 1.55 + 0.25 * hash(i, e);
      const off = i % 2 ? 0.06 : 0; // keeps crossing columns from sharing a plane
      const at = (h: number) => { const t = (h - BASE) / (DECK - BASE); return [s0 + (s1 - s0) * t, d0 + (d1 - d0) * Math.min(1, t) + off]; };
      const tip = TIP - (i % 3) * 0.8;
      const [sa, da] = at(BASE), [sb, db] = at(DECK), [sc, dc] = at(tip);
      if (k.near) {
        const front = M.col[i % 2];
        strut(k, f, sa, BASE, da, sb, DECK, db, w + 0.35, w, 1.5, front, M.colSide);
        strut(k, f, sb, DECK, db, sc, tip, dc, w, w * 0.8, 1.5, front, M.colSide, true);
        k.use(M.colSide); k.floor(f, sc - w * 0.4, dc - 1.5, sc + w * 0.4, dc, tip);
      } else if (k.far) {
        k.use(M.colFar); k.m.quad(k.p(f, sa - w / 2, BASE, 0.3), k.p(f, sa + w / 2, BASE, 0.3), k.p(f, sc + w / 2, tip, 0.3), k.p(f, sc - w / 2, tip, 0.3));
      } else if (e === 1) { k.use(M.colFar); k.m.quad(k.p(f, sa - w / 2, BASE, 0.3), k.p(f, sa + w / 2, BASE, 0.3), k.p(f, sc + w / 2, tip, 0.3), k.p(f, sc - w / 2, tip, 0.3)); }
      else strut(k, f, sa, BASE, da, sc, tip, dc, w + 0.2, w * 0.85, 1.6, M.colFar, M.colSide);
    });
  }
}

function crown(k: Kit) {
  const R = plate(0), E = edges(R), I = plate(7, 1.2), EI = edges(I);
  // Roof deck and its edge.
  k.use(k.near ? M.slab : M.slabFar);
  E.forEach((f) => k.rect(f, 0, DECK - DOWN, f.len, DECK + UP));
  k.use(M.deck); k.cap(R, DECK + UP);
  // Plant and lift core under the canopy roof.
  EI.forEach((f, e) => {
    if (e === 0) return;
    const mid = DECK + 5;
    k.pane(f, 0, DECK + UP, f.len, mid, 0, office(900 + e, 0.7, { room: 'meeting', kelvin: 3200, ...(k.near ? {} : { cell: [6, 4.25] as [number, number], litShare: 0.8 }), bars: [Math.max(1, Math.round(f.len / 1.6)), 1], frameColor: '#2b2f34' }));
    k.use(M.louvre); k.rect(f, 0, mid, f.len, CROWN - 5);
  });
  // Canopy roof with a soffit that slopes up and out from the core.
  const top = CROWN, lip = CROWN - 1.4;
  E.forEach((f, e) => {
    if (e === 0) return;
    const g = EI[e];
    k.use(k.near ? { ...M.soff, glow: 0.16, glowColor: WARM, wash: [k.g + CROWN - 5, 8] } : M.deck);
    k.quadT(k.p(g, 0, CROWN - 5), k.p(g, g.len, CROWN - 5), k.p(f, f.len, lip), k.p(f, 0, lip), [out(f)[0], -1, out(f)[2]]);
    k.use(k.near ? M.slab : M.slabFar); k.rect(f, 0, lip, f.len, top);
  });
  k.use(M.roof); k.cap(R, top);
  if (k.far) return;
  // Glass balustrade and planting on the deck.
  E.forEach((f, e) => {
    if (e === 0) return;
    k.use(M.rail); k.rect(f, 0, DECK + UP, f.len, DECK + UP + 1.0, -0.3);
    if (k.near && f.len > 10) {
      k.use(M.planter); k.box(f, 2, DECK + UP, -2.2, f.len - 2, DECK + UP + 0.6, -1.0, 61);
      k.use(M.leaf); k.box(f, 2.2, DECK + UP + 0.6, -2.1, f.len - 2.2, DECK + UP + 1.5, -1.1, 31);
      k.use(lamp(WARM, 1.6)); for (let s = 3; s < f.len - 2; s += 5) k.box(f, s - 0.15, CROWN - 3.3, -3.6, s + 0.15, CROWN - 3.2, -3.3, 63);
    }
  });
  // Open steel trellis over the roof.
  const T = fr([34, -27], [12, -27]);
  k.use(M.dark);
  if (k.near) {
    for (let s = 0; s <= 22; s += 2.2) k.box(T, s, top + 3, -18, s + 0.25, top + 3.5, 0, 63);
    for (let d = -18; d <= 0; d += 3) k.box(T, 0, top + 3, d, 22.25, top + 3.5, d + 0.25, 63);
    for (const s of [0, 11, 22]) for (const d of [-18, 0]) k.box(T, s, top, d, s + 0.3, top + 3, d + 0.3, 15);
  } else k.box(T, 0, top + 3, -18, 22, top + 3.4, 0, 63);
}

export function tower(k: Kit) {
  const E0 = edges(plate(0));
  if (k.near) {
    for (let n = 0; n < NF; n++) {
      const E = edges(plate(insetAt(BASE + n * FH)));
      const Gl = edges(plate(insetAt(BASE + n * FH) + REC)), y = BASE + n * FH;
      for (let e = 1; e < 6; e++) {
        const f = E[e], g = Gl[e];
        k.use(M.core);
        if (e === 1) { k.rect(f, 0, y - DOWN, CORE, y + FH - DOWN); k.side(f, CORE, -REC, 0, y, y + FH, 1); floorEdge(k, sub(f, CORE), sub(g, CORE), n, e, false); }
        else if (e === 5) { const L = f.len - CORE; k.rect(f, L, y - DOWN, f.len, y + FH - DOWN); k.side(f, L, -REC, 0, y, y + FH, -1); floorEdge(k, sub(f, 0, 0, L), sub(g, 0, 0, g.len - CORE), n, e, false); }
        else floorEdge(k, f, g, n, e, e === 2 || e === 4);
      }
    }
  } else {
    const E = edges(plate(GROW / 2));
    for (let e = 1; e < 6; e++) {
      let f = E[e];
      k.use(M.core);
      if (e === 1) { k.rect(f, 0, BASE, CORE, DECK); f = sub(f, CORE); }
      if (e === 5) { k.rect(f, f.len - CORE, BASE, f.len, DECK); f = sub(f, 0, 0, f.len - CORE); }
      const w = office(50 + e, 0.7, { cell: [f.len / Math.max(1, Math.round(f.len / 6)), FH], litShare: 0.4 });
      if (k.far || e === 1) { k.pane(f, 0, BASE, f.len, DECK, 0, { ...w, frame: [0, 0.25], frameColor: '#cacac7', tint: '#3a4552' }); continue; }
      const g = edges(plate(GROW / 2 + REC))[e];
      k.pane(g, e === 1 ? CORE : 0, BASE, e === 5 ? g.len - CORE : g.len, DECK, 0, w);
      k.use(M.slabFar);
      for (let n = 0; n < NF; n++) { const y = BASE + n * FH; k.box(f, 0, y - DOWN, -REC, f.len, y + UP, 0, 33); }
    }
  }
  // Party wall and the rear of the crown.
  k.use(M.core); k.rect(E0[0], -0.1, BASE - 0.5, E0[0].len + 0.1, CROWN);
  columns(k);
  crown(k);
}
