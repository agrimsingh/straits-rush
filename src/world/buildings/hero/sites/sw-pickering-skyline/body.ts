// Shaft of the Central Telephone Exchange: round panelled corner piers, four louvre bands and three rows of small vents
// at uneven spacing, and recessed slots crossed by clad bridges beside the piers.
import type { Vec2 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { STACK } from './baked';
import { SHEEN } from './kit';
import type { Kit, Sheet } from './kit';
import * as L from './look';

const { BAY, VW, SH, SOF, ROOF, CORE_TOP, FACE, END, SLOT_D, R, MARGIN, LEN, DEP, P, face, ring } = L;
const HALF = 9.5 * BAY, LD = 0.15, VD = 0.15;
/** Faces: front, west end, rear, east end. Each runs the full length of its side. */
export const SIDES: HeroFrame[] = [face(0, 0, LEN, 0), face(LEN, 0, LEN, -DEP), face(LEN, -DEP, 0, -DEP), face(0, -DEP, 0, 0)];
const CORES: Vec2[] = [[R, -R], [LEN - R, -R], [LEN - R, -DEP + R], [R, -DEP + R]];

const bands = STACK.map(([k, a, b]) => ({ k, a: SOF + a, b: SOF + b })).sort((p, q) => p.a - q.a);
/** Clad bridges across the slots: one under each row of vents and one below each louvre band. */
const BRIDGES: [number, number][] = (() => {
  const out: [number, number][] = [], t = 1.5;
  bands.forEach((q, i) => {
    if (i === bands.length - 1) { out.push([q.a - 1.3, ROOF]); return; }
    if (q.k === 'V') out.push([q.a - 0.5 - t, q.a - 0.5]);
    else if (i === 0) out.push([q.b, q.b + t]);
    else out.push([q.a - t, q.a]);
  });
  return out;
})();

function core(k: Kit, [cs, cd]: Vec2) {
  const seg = [32, 16, 8][k.lod], c = P(cs, cd);
  k.use(k.far ? L.farSolid('#c3c9cf') : k.near ? L.CORE : L.CORE_MID).pier(c, R, -1, CORE_TOP, seg, SHEEN, 2 * Math.PI * R, SOF, k.near ? 6 : 3);
  k.use(L.ROOFM).disc(c, R, CORE_TOP, seg);
  if (!k.near) return;
  k.use(L.POST).cyl(c, R + 0.06, CORE_TOP - 0.3, CORE_TOP + 0.05, seg, false);
  k.use(L.STONE).cyl(c, R + 0.05, -1, 0.45, seg, false);
}

/** One elevation: the baked sheet, with louvres and vents cut back into it up close. */
function elevation(k: Kit, f: HeroFrame, name: string, n: number, margin: number, d: number, foot: number, blankLast: boolean, cheek = margin) {
  const w = n * BAY + 2 * margin, S: Sheet = { f, s0: f.len / 2 - w / 2, h0: SOF, w, h: SH };
  const a = S.s0 + margin, b = a + n * BAY, e0 = a - cheek, e1 = b + cheek;
  if (k.far) { k.use(L.farTile(name)).cut(S, e0, foot, e1, ROOF, d, 60); return; }
  const surf = L.tile(name);
  if (!k.near) {
    k.use(L.tile(name + 'f')).cut(S, e0, foot, e1, ROOF, d, 15);
    return;
  }
  k.use(surf);
  k.cut(S, e0, foot, a, ROOF, d); k.cut(S, b, foot, e1, ROOF, d);
  let y = foot;
  const top = bands.filter((q) => q.k === 'V').pop()!.a;
  for (const q of bands) {
    k.use(surf).cut(S, a, y, b, q.a, d);
    y = q.b;
    if (q.k === 'L') {
      k.cut(S, a, q.a, b, q.b, d - LD);
      k.use(L.CLAD_EDGE).reveal(f, [a, q.a, b, q.b], d - LD, d);
      continue;
    }
    let x = a;
    for (let i = 0; i < n; i++) {
      if (blankLast && q.a === top && i === n - 1) break;
      const c = a + (i + 0.5) * BAY, l = c - VW / 2, r = c + VW / 2;
      k.use(surf).cut(S, x, q.a, l, q.b, d); x = r;
      k.use(L.CLAD_EDGE).reveal(f, [l, q.a, r, q.b], d - VD, d);
      k.use(L.VENT).rect(f, l, q.a, r, q.b, d - VD);
    }
    k.use(surf).cut(S, x, q.a, b, q.b, d);
  }
  k.use(surf).cut(S, a, y, b, ROOF, d);
}

/** Recessed slot between a pier and the clad field. */
function slot(k: Kit, f: HeroFrame, edge: number, left: boolean) {
  const p = left ? R : edge, q = left ? edge : LEN - R, i = FACE - SLOT_D;
  if (k.far) { k.use(L.farSolid('#9a9fa4')).rect(f, p, SOF, q, ROOF, FACE - 0.4); return; }
  const S: Sheet = { f, s0: left ? edge - 2.2 : edge - 0.8, h0: SOF, w: 3, h: SH };
  k.use(L.tile('slot')).sheet(S, i, 20);
  k.use(L.SLOTW).rect(f, left ? p : S.s0 + 3, SOF, left ? S.s0 : q, ROOF, i);
  k.jamb(f, edge, SOF, ROOF, i, FACE, left ? -1 : 1);
  for (const [y0, y1] of BRIDGES) {
    k.use(L.CLAD).grid(f, p, y0, q, y1, FACE, edge, SOF);
    k.use(L.SOFFIT).flat(f, p, q, i, FACE, y0, true);
    k.use(L.CLAD_EDGE).flat(f, p, q, i, FACE, y1);
  }
}

/** Full-height louvre strip on the inner flank of the north-west pier. */
function strip(k: Kit, f: HeroFrame) {
  if (k.far) return;
  const p = LEN / 2 + HALF + 1.1, q = p + 1.6, d = -0.3;
  k.use(L.tile('strip', { mat: 'louvre' })).grid(f, p, SOF, q, ROOF, d, p, SOF);
  k.use(L.POST).jamb(f, p, SOF, ROOF, FACE - SLOT_D, d, -1);
  k.use(L.CLAD_EDGE).flat(f, p, q, -R, d, ROOF);
}

function longFace(k: Kit, f: HeroFrame, front: boolean) {
  const a = LEN / 2 - HALF, b = LEN / 2 + HALF;
  elevation(k, f, front ? 'long' : 'rear', 19, 0, FACE, SOF, front);
  slot(k, f, a, true); slot(k, f, b, false);
  if (front) strip(k, f);
  if (k.near) k.use(L.POST).box(f, a, ROOF - 0.2, FACE, b, ROOF + 0.1, FACE + 0.08, 49);
}

function endFace(k: Kit, f: HeroFrame, east: boolean) {
  const foot = east ? L.PORTAL : SOF, a = DEP / 2 - 3 * BAY, b = DEP / 2 + 3 * BAY;
  if (k.far) {
    elevation(k, f, 'end', 6, MARGIN, END, foot, false);
    k.use(L.farSolid('#d6d9dc'));
    k.rect(f, R, foot, a - MARGIN, ROOF, END); k.rect(f, b + MARGIN, foot, DEP - R, ROOF, END);
    return;
  }
  // clad cheeks either side, with a narrow reveal against each core
  const cheek = 0.5, g = 0.9, back = END - 0.7;
  elevation(k, f, 'end', 6, MARGIN, END, foot, false, cheek);
  for (const [g0, g1, p, q] of [[a - cheek - g, a - cheek, R, a - cheek - g], [b + cheek, b + cheek + g, b + cheek + g, DEP - R]]) {
    k.use(L.CLAD).grid(f, p, foot, q, ROOF, END, a, SOF);
    k.use(L.SLOTW).rect(f, g0, foot, g1, ROOF, back);
    k.jamb(f, g0, foot, ROOF, back, END, 1); k.jamb(f, g1, foot, ROOF, back, END, -1);
    for (const [y0, y1] of BRIDGES) {
      k.use(L.CLAD).grid(f, g0, y0, g1, y1, END, a, SOF);
      k.use(L.SOFFIT).flat(f, g0, g1, back, END, y0, true);
      k.use(L.CLAD_EDGE).flat(f, g0, g1, back, END, y1);
    }
  }
  if (k.near) k.use(L.POST).box(f, R, ROOF - 0.2, END, DEP - R, ROOF + 0.1, END + 0.08, 49);
}

export function body(k: Kit) {
  CORES.forEach((c) => core(k, c));
  longFace(k, SIDES[0], true); endFace(k, SIDES[1], false); longFace(k, SIDES[2], false); endFace(k, SIDES[3], true);
  const s0 = -END, s1 = LEN + END, d1 = FACE, d0 = -DEP - FACE, c = 3;
  k.use(L.ROOFM).cap(ring([[s0 + c, d1], [s1 - c, d1], [s1, d1 - c], [s1, d0 + c], [s1 - c, d0], [s0 + c, d0], [s0, d0 + c], [s0, d1 - c]]), ROOF);
  if (k.far) return;
  k.use(L.paint('#a2a5a8'));
  k.prism(ring([[14, -7], [24, -7], [24, -13], [14, -13]]), ROOF, ROOF + 2.4);
  k.prism(ring([[27, -8], [31, -8], [31, -12], [27, -12]]), ROOF, ROOF + 1.6);
}
