/** The Annexe: a plain two-storey studio block inside a single-storey covered walkway, and the low pavilion beside it. */
import { type Surface, surface } from '../_kit/kit';
import { EL_TAG } from './esplanade-light';
import { X } from './fit';
import { type FrontSpec, Wall, front } from './front';
import { ANNEXE, ANNEXE_ARM, ANNEXE_CORE, ANNEXE_H, ANNEXE_LEN, ANNEXE_U, ANNEXE_W, ANNEXE_WALK, PAVILION_H, type P2, type V3, add, arc, at, mix2, ring2, sub } from './layout';
import { Mesh, normals2 } from './mesh';
import { M } from './podium';
import { ceiling, elTagged, lit } from './skin';

const UP: V3 = [0, 1, 0], DN: V3 = [0, -1, 0];
const A = ANNEXE, H = ANNEXE_H, WALK = ANNEXE_WALK, [A0, A1, C0, C1] = ANNEXE_CORE;
const C: P2 = A.P(24, 12);

const S = {
  core: elTagged(lit({ color: 0xbcaeaa, roughness: 0.85, variation: 0.2, grime: 0.35, scan: 'render' }, 0xffc890, 0.3), EL_TAG.wall),
  sheet: surface({ color: 0xa8aeb2, pattern: 'panels', cell: [0.6, 8], metalness: 0.15, roughness: 0.6, relief: 0.6, grime: 0.3 }),
  ribbed: lit({ color: 0xa8aeb2, pattern: 'panels', cell: [0.6, 6], metalness: 0.15, roughness: 0.6, relief: 0.5, grime: 0.25, scan: 'metal-painted' }, 0xffc890, 0.3),
  red: ceiling({ color: 0x9a3a34, roughness: 0.7 }, { every: 3.5, share: 0.8, intensity: 0.7, floor: 0.08 }),
  redEdge: lit({ color: 0x8e3430, roughness: 0.6, metalness: 0.2 }, 0xffb090, 0.5),
  redBox: lit({ color: 0xa8302c, roughness: 0.6, metalness: 0.2, grime: 0.2 }, 0xff9080, 0.6),
  blind: lit({ color: 0x4a4c52, roughness: 0.9, variation: 0.2, scan: 'fabric' }, 0xffc890, 0.35),
  post: lit({ color: 0x9a9c9c, roughness: 0.55, metalness: 0.4 }, 0xffc890, 0.5),
  floor: lit({ color: 0x9a6a58, roughness: 0.8, scan: 'paving' }, 0xffc080, 0.6),
  vault: surface({ color: 0xb4b8ba, pattern: 'panels', cell: [0.8, 8], metalness: 0.2, roughness: 0.55, grime: 0.25 }),
  dark: lit({ color: 0x3c3c3c, roughness: 0.6, metalness: 0.3, pattern: 'louvres', cell: [3, 0.2], fill: [0.6, 1], color2: 0x1a1a1a }, 0xffc890, 0.3),
  green: surface({ color: 0x5e7a3a, pattern: 'foliage', cell: [0.3, 0.3], relief: 0.4 }),
};

const shops: FrontSpec = { wall: 0x4a4642, bay: [4.5, 3.6], opening: [4.0, 3.2], y: 0.1, rows: 1, lit: 0.8, all: true, group: 2, panes: [3, 1], blinds: 0, wash: 0.1, seed: 33, depth: 0.3, room: 3, kind: 'shop', shade: 0.7 };

const blk = (m: Mesh, s: Surface, top: Surface | boolean, a0: number, a1: number, c0: number, c1: number, y0: number, y1: number, glow = 0.1) =>
  m.slab(s, top, A.R(a0, a1, c0, c1), y0, y1, { glow, foot: 0.8 });

interface Walk { o: [P2, P2]; i: [P2, P2]; red: boolean; bays: number }
const L = ANNEXE_LEN, D = ANNEXE_W, W0 = 0.4;
const WALKS: Walk[] = [
  { o: [A.P(L, W0), A.P(L, D)], i: [A.P(A1, C0), A.P(A1, C1)], red: true, bays: 7 },
  { o: [A.P(0, D), A.P(L, D)], i: [A.P(A0, C1), A.P(A1, C1)], red: true, bays: 12 },
  { o: [A.P(0, W0), A.P(0, D)], i: [A.P(A0, C0), A.P(A0, C1)], red: false, bays: 6 },
  { o: [A.P(0, W0), A.P(L, W0)], i: [A.P(A0, C0), A.P(A1, C0)], red: false, bays: 10 },
];
const EAVE = WALK - 0.35;

/** Red entrance box at the north-west corner. */
const BOX: [number, number, number, number] = [L - 5, L + 0.3, 0.2, 6.5];

export function annexeSign(): { p: P2; heading: number; y: number } {
  const o = A.P(0, 0), n = A.P(1, 0);
  return { p: A.P(BOX[1] + 0.15, (BOX[2] + BOX[3]) / 2), heading: Math.atan2(-(n[0] - o[0]), -(n[1] - o[1])), y: 5.3 };
}

export function buildAnnexe(m: Mesh) {
  const lod = m.lod;
  // ground floor of shops under a plain upper storey
  WALKS.forEach((w, i) => front(m, new Wall(w.i, C), -3, WALK, { ...shops, room: i < 2 ? 3 : undefined }, i * 45));
  blk(m, S.core, S.green, A0, A1, C0, C1, WALK, H);
  m.k((b) => b.cap(M.soffit, A.R(A0, A1, C0, C1), WALK, true));

  for (const w of WALKS) {
    const W = new Wall(w.o, C);
    m.use(S.sheet); m.quad(at(w.o[0], WALK), at(w.o[1], WALK), at(w.i[1], WALK + 0.25), at(w.i[0], WALK + 0.25), UP);
    m.use(w.red ? S.red : M.soffit, 0.75); m.quad(at(w.o[0], EAVE), at(w.o[1], EAVE), at(w.i[1], EAVE + 0.2), at(w.i[0], EAVE + 0.2), DN);
    m.use(w.red ? S.redEdge : S.ribbed, 1, 0.3); W.face(m, 0, W.L, EAVE, WALK);
    m.use(X.paving); m.quad(at(w.o[0], 0.12), at(w.o[1], 0.12), at(w.i[1], 0.12), at(w.i[0], 0.12), UP, 0.9, 0.6, 0.3, 0.6);
    if (lod === 2) continue;
    const step = (W.L - 0.6) / w.bays;
    for (let i = 0; i < w.bays; i++) {
      const s = 0.3 + step * i;
      m.use(S.post, 0.9, 0.3); m.beam(W.P(s, 0, 0.3), W.P(s, EAVE, 0.3), 0.18);
      if (w.red) {
        // dark roller blinds let part-way down
        const drop = 1.7 + ((i * 7) % 3) * 0.3;
        m.use(S.blind, 0.9, 0.25);
        W.face(m, s + 0.15, s + step - 0.15, EAVE - drop, EAVE - 0.05, 0.35);
        W.face(m, s + 0.15, s + step - 0.15, EAVE - drop, EAVE - 0.05, 0.37, { back: true, ao0: 0.6 });
      }
    }
  }

  // entrance box: solid lower half, open lattice above
  const [b0, b1, d0, d1] = BOX;
  blk(m, S.redBox, S.redBox, b0, b1, d0, d1, 3.6, 6.0, 0.4);
  m.k((b) => b.cap(S.redBox, A.R(b0, b1, d0, d1), 3.6, true), { glow: 0.4, ao: 0.7 });
  for (const c of [d0 + 0.6, d1 - 0.6]) blk(m, S.post, false, b1 - 1.2, b1 - 0.6, c - 0.3, c + 0.3, -1, 3.6, 0.3);
  if (lod === 2) blk(m, S.redBox, S.redBox, b0, b1, d0, d1, 6.0, 8.0, 0.4);
  else {
    m.use(S.redBox, 1, 0.4);
    for (let y = 6.4; y <= 8.05; y += 0.4) for (const [p, q] of [[A.P(b1, d0), A.P(b1, d1)], [A.P(b0, d0), A.P(b1, d0)], [A.P(b0, d1), A.P(b1, d1)]]) m.beam(at(p, y), at(q, y), 0.14);
    for (let c = d0; c <= d1 + 0.01; c += (d1 - d0) / 6) m.beam(at(A.P(b1, c), 6), at(A.P(b1, c), 8), 0.14);
    for (let a = b0; a < b1; a += (b1 - b0) / 5) for (const c of [d0, d1]) m.beam(at(A.P(a, c), 6), at(A.P(a, c), 8), 0.14);
  }

  // roof: plant deck on the west third, barrel vault in the middle, louvred terrace at the south
  m.k((b) => b.cap(M.deck, A.R(A0, A1, C0, 9), H + 0.05));
  const n = [10, 6, 3][lod], v0 = 16, v1 = 32, c0 = 11, c1 = 18.5, cm = (c0 + c1) / 2;
  const V = (a: number, k: number): V3 => { const t = k / n; return at(A.P(a, c0 + (c1 - c0) * t), H + 0.8 + 1.3 * Math.sin(Math.PI * t)); };
  blk(m, S.dark, false, v0, v1, c0, c1, H, H + 0.8);
  for (let k = 0; k < n; k++) {
    m.use(S.vault); m.quad(V(v0, k), V(v1, k), V(v1, k + 1), V(v0, k + 1), UP);
    m.use(S.dark, 1, 0.2);
    for (const [a, sg] of [[v0, -1], [v1, 1]] as [number, number][]) m.tri(at(A.P(a, cm), H + 0.8), V(a, k), V(a, k + 1), sub(at(A.P(a + sg, cm), 0), at(A.P(a, cm), 0)));
  }
  blk(m, S.dark, S.dark, A0 + 1, 12, 10, 19, H, H + 2.2);
  if (lod < 2) {
    for (const [a, c, la, lc] of [[14, 4, 5, 3], [24, 4.5, 6, 2.5], [35, 4, 4, 3], [38, 13, 3, 4]]) blk(m, M.plant, M.metalFlat, a, a + la, c, c + lc, H, H + 1.4);
    // railing around the green roof
    m.use(M.rail);
    const R = A.R(A0 + 0.2, A1 - 0.2, C0 + 0.2, C1 - 0.2);
    for (let i = 0; i < 4; i++) {
      const p = R[i], q = R[(i + 1) % 4];
      m.beam(at(p, H + 1.1), at(q, H + 1.1), 0.06);
      if (lod === 0) for (let t = 0; t < 1; t += 2.5 / Math.hypot(q[0] - p[0], q[1] - p[1])) m.beam(at(mix2(p, q, t), H), at(mix2(p, q, t), H + 1.1), 0.05);
    }
  }
  buildPavilion(m);
}

const PAV = 3.4;

/** Low open pavilion with a two-tier ribbed metal roof: the horseshoe and the arm north of it. */
function buildPavilion(m: Mesh) {
  const lod = m.lod, { x, z, r0, r1 } = ANNEXE_U, n = [28, 14, 8][lod], c: P2 = [x, z];
  const low = ring2(x, z, r0, r1, -5, 190, n), high = ring2(x, z, r0 + 1.2, r1 - 1.4, 0, 185, n);
  m.k((b) => {
    b.extrude(S.ribbed, low, PAV, PAV + 0.9, { top: S.sheet, bottom: M.soffit });
    b.extrude(S.ribbed, high, PAV + 0.9, PAVILION_H, { top: S.sheet });
  }, { glow: 0.3 });
  m.k((b) => b.cap(S.floor, low, 0.1), { glow: 0.5, ao: 0.75 });
  const back = arc(x, z, r1 - 4.5, 0, 185, n);
  front(m, new Wall(back, c), -3, PAV, { ...shops, opening: [4.0, 2.9], bay: [4.5, 3.3], y: 0, room: 2.5, seed: 37, unglazed: true });
  m.use(S.core, 0.7, 0.2);
  m.run(arc(x, z, r0 + 1.2, 0, 185, n), -3, PAV, c, { inset: true });
  for (const a of [0, 185]) m.run([arc(x, z, r0 + 1.2, a, a, 1)[0], arc(x, z, r1 - 4.5, a, a, 1)[0]], -3, PAV, arc(x, z, 9, 90, 90, 1)[0]);
  if (lod < 2) {
    m.use(S.post, 0.9, 0.4);
    for (const p of arc(x, z, r1 - 0.6, 5, 180, lod ? 6 : 10)) m.beam(at(p, 0), at(p, PAV), 0.16, 0.16, { sides: lod ? 4 : 8 });
    // lip between the two tiers
    const E = arc(x, z, r1, -5, 190, n);
    m.use(M.fascia); m.sweep(E.map((p) => at(p, PAV + 0.9)), normals2(E, false, c), [[0, -0.12], [0.12, -0.12], [0.12, 0.05], [0, 0.05]], false);
  }

  // arm running north between the podium and the Annexe
  const [p0, p1, p2, p3] = ANNEXE_ARM, ac: P2 = [380.5, -714];
  m.k((b) => b.extrude(S.ribbed, ANNEXE_ARM, PAV, PAV + 0.8, { top: S.sheet, bottom: M.soffit }), { glow: 0.3 });
  m.k((b) => b.cap(S.floor, ANNEXE_ARM, 0.1), { glow: 0.5, ao: 0.75 });
  const i1 = mix2(p1, p0, 0.3), i2 = mix2(mix2(p2, p3, 0.3), i1, 0.05);
  front(m, new Wall([i1, i2], ac), -3, PAV, { ...shops, opening: [4.0, 2.9], bay: [4.5, 3.3], y: 0, room: 2.5, seed: 38 });
  m.use(S.core, 0.7, 0.2);
  m.run([i2, mix2(p3, p0, 0.05)], -3, PAV, ac);
  m.run([p0, p3], -3, PAV, ac);
  if (lod < 2) {
    m.use(S.post, 0.9, 0.4);
    for (let t = 0.05; t < 1; t += 0.1) { const p = mix2(mix2(p1, p2, t), mix2(p0, p3, t), 0.06); m.beam(at(p, 0), at(p, PAV), 0.16); }
    for (const t of [0.2, 0.45, 0.7]) { const [qx, qz] = mix2(mix2(p0, p1, 0.5), mix2(p3, p2, 0.5), t); m.box(M.fascia, qx, PAV + 0.8, qz, 2.4, 0.35, 2.4, A.rotY); }
  }
}

/** Roof seams and walkway framing for high (1) and ultra (2). */
export function annexeDetail(m: Mesh, level: number) {
  const { x, z, r0, r1 } = ANNEXE_U;
  if (level === 1) {
    // raised ribs on both tiers of the pavilion fascia
    m.use(S.ribbed, 0.9, 0.3);
    for (const [r, y0, y1] of [[r1, PAV, PAV + 0.78], [r1 - 1.4, PAV + 0.9, PAVILION_H]]) for (const p of arc(x, z, r, 0, 185, 60)) {
      const o: V3 = [(p[0] - x) / r, 0, (p[1] - z) / r];
      m.rib(at(p, y0), at(p, y1), o, 0.08, 0.05);
    }
    for (const w of WALKS) for (let t = 0.02; t < 1; t += 0.6 / (w.bays * 3.8)) m.rib(at(mix2(w.o[0], w.o[1], t), WALK), at(mix2(w.i[0], w.i[1], t), WALK + 0.25), UP, 0.06, 0.05);
    for (let a = 16; a <= 32; a += 2) for (let k = 0; k < 10; k++) {
      const V = (j: number) => at(A.P(a, 11 + 0.75 * j), H + 0.8 + 1.3 * Math.sin((Math.PI * j) / 10));
      m.rib(V(k), V(k + 1), UP, 0.08, 0.06);
    }
  } else {
    // rafters and downlights under the walkways
    for (const w of WALKS) for (let i = 0; i < w.bays * 2; i++) {
      const t = (i + 0.5) / (w.bays * 2), o = mix2(w.o[0], w.o[1], t), q = mix2(w.i[0], w.i[1], t);
      m.use(w.red ? S.redEdge : S.post, 0.7, 0.3); m.beam(at(o, EAVE - 0.06), at(q, EAVE + 0.14), 0.1, 0.14);
      if (i % 2) { const p = at(mix2(o, q, 0.5), EAVE + 0.1); m.use(X.lens, 1, 0.7); m.beam(p, add(p, DN, 0.04), 0.25, 0.25, { sides: 6, cap: true }); }
    }
    m.use(S.sheet);
    for (let a = 2; a < 185; a += 4) {
      const [p] = arc(x, z, r0 + 1.3, a, a, 1), [q] = arc(x, z, r1 - 1.5, a, a, 1);
      m.rib(at(p, PAVILION_H), at(q, PAVILION_H), UP, 0.06, 0.05);
    }
  }
}
