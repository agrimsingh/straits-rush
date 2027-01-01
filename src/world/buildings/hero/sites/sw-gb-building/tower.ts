// Tower of GB Building: a glazed slab cantilevered from two solid clad cores.
import { Rng } from '../../../core/geom';
import type { HeroFrame, HeroWindow } from '../../api';
import type { Hole, Kit } from './kit';
import { CLAD, GLASS, M, vary } from './look';
import { across, cctv, clad, cladH, coping, hash, louvre, soffit } from './parts';
import { BASE, COURSE, C0, C1, C2, C3, CD, CROWN, DEP, F, FH, FL, fr, FRONT, LEN, LOUV, NF, REAR, ROOF, SLAB, SP, TOP } from './plan';
import type { Side } from './plan';

/** Floors still working after dark, as [from, to] shares of the front. */
const LIT: Record<number, [number, number]> = { 1: [0.1, 0.6], 3: [0.3, 0.8], 8: [0.5, 0.9], 13: [0.2, 0.5], 18: [0.4, 0.8] };
const KELV = [5000, 4200, 5600, 4500];

function office(fl: number, q: number, n: number, sd: number): HeroWindow {
  const L = LIT[(fl + sd * 4) % NF], u = (q + 0.5) / n, on = !!L && u > L[0] && u < L[1] && hash(fl, q, sd) > 0.1;
  const r = hash(fl, q >> 1, sd + 9);
  return {
    room: r < 0.2 ? 'meeting' : r < 0.6 ? 'office-open' : 'office', tint: GLASS, lit: on ? +(0.3 + 0.25 * hash(fl, q, 3)).toFixed(2) : 0,
    kelvin: KELV[fl % 4], seed: fl * 40 + (q >> 1) + sd * 2000, depth: 8, reflect: +(0.55 + (Math.floor(hash(fl, q, 7) * 4) - 1.5) * 0.015).toFixed(3),
    blind: r > 0.9 ? +(0.2 + 0.5 * hash(fl, q, 5)).toFixed(2) : 0, grade: { gain: 0.85, chroma: 0.35, steady: 0.4 },
  };
}

/** One glazed face of the slab from BASE to ROOF. */
function face(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, n: number, sd: number, rich: boolean) {
  const W = s1 - s0, w = W / n;
  if (k.far) {
    k.pane(f, s0, BASE, s1, ROOF, d, { room: 'office-open', tint: GLASS, lit: 0.6, litShare: 0.15, kelvin: 4200, cell: [w * Math.min(n, 4), FH], bars: [Math.min(n, 4), 1], frame: [0, SP / FH], frameColor: CLAD, reflect: 0.55, seed: sd });
    return;
  }
  if (!k.near) {
    for (let i = 0; i < NF; i++) {
      const y = BASE + i * FH, L = LIT[(i + sd * 4) % NF];
      k.use(M.clad); k.rect(f, s0, y, s1, y + SP, d);
      k.pane(f, s0, y + SP, s1, y + FH, d, { room: 'office-open', tint: GLASS, lit: L ? 0.65 : 0, litShare: L ? 0.7 : 0.01, kelvin: KELV[i % 4], cell: [w * Math.min(n, 4), FH - SP], bars: [Math.min(n, 4), 2], frameColor: '#5a6068', reflect: 0.55, seed: i + sd * 50, grade: { gain: 0.85, chroma: 0.35, steady: 0.4, bar: 0.1 } });
    }
    return;
  }
  const rec = 0.16, rooms = Math.max(1, Math.round(n / 2));
  for (let i = 0; i < NF; i++) {
    const y = BASE + i * FH, a = y + SP, b = y + FH, near = rich && i < 6;
    if (near) clad(k, f, s0, y, s1, a, d, { rich: true, nx: n, ny: 1 });
    else { k.use(vary(M.clad, 0.98 + 0.03 * hash(i, sd))); k.rect(f, s0, y, s1, a, d); }
    k.use(M.sill); k.floor(f, s0, d - rec, s1, d, a);
    k.use({ ...M.edge, ao: 0.75 }); k.floor(f, s0, d - rec, s1, d, b, true);
    for (let q = 0; q < rooms; q++) k.pane(f, s0 + (q * W) / rooms, a, s0 + ((q + 1) * W) / rooms, b, d - rec, office(i, q, rooms, sd));
    k.inst(`mul${n}${near ? 'n' : ''}${W.toFixed(1)}`, f, s0, a, d - rec, (q, L) => {
      const H = FH - SP, tr = H * 0.3;
      q.use(M.mullL);
      for (let j = 0; j <= n; j++) {
        const c = Math.min(W - 0.04, Math.max(0.04, j * w));
        if (near) q.box(L, c - 0.04, 0, 0, c + 0.04, H, 0.06, 13); else q.rect(L, c - 0.055, 0, c + 0.055, H, 0.04);
      }
      if (near) q.box(L, 0, tr - 0.035, 0, W, tr + 0.035, 0.05, 49); else q.rect(L, 0, tr - 0.05, W, tr + 0.05, 0.05);
    });
  }
}

/** Deep clad band at the foot of the cantilever, with its louvre strip. */
function foot(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, rich: boolean, n: number) {
  clad(k, f, s0, SLAB, s1, LOUV, d, { rich, nx: n, ny: 3 });
  clad(k, f, s0, LOUV + 0.9, s1, BASE, d, { rich, nx: n, ny: 1 });
  louvre(k, f, s0, LOUV, s1, LOUV + 0.9, d, M.slat, 0.15, 0.15, !rich);
}

function slabSide(k: Kit, S: Side) {
  const f = S.f, rich = S.front;
  foot(k, f, 0, LEN, 0, rich, 20);
  face(k, f, 0, LEN, 0, 20, S.front ? 0 : 1, rich);
  // Crown with the recessed sign panel.
  const hole: Hole = [2.9, ROOF + 1.6, 8.6, ROOF + 3.0];
  cladH(k, f, 0, ROOF, LEN, CROWN, 0, [hole]);
  k.use(vary(M.edge, 0.9)); k.rect(f, ...hole, -0.15); k.reveal(f, ...hole, -0.15, 0);
  coping(k, f, 0, LEN, CROWN, 0);
  // Returns of the cantilever back to the core.
  for (const [s, dir] of [[0, -1], [LEN, 1]] as const) {
    const g = across(f, s, -CD, CD, dir), mcc = (dir < 0) === S.front;
    foot(k, g, 0, CD, 0, mcc, 3);
    face(k, g, 0, CD, 0, 3, mcc ? 2 : 3, mcc);
    clad(k, g, 0, ROOF, CD, CROWN);
    coping(k, g, 0, CD, CROWN, 0);
  }
  // Transfer zone under the cantilever.
  const [a, b] = S.span(C1, C2);
  k.use({ mat: 'concrete', tint: '#5c5e62', rough: 0.85, ao: 0.7, bounce: 0.25 }); k.rect(f, a, TOP - 1.2, b, SLAB, -CD - 3.2);
  soffit(k, f, 0, -CD, LEN, 0, SLAB); soffit(k, f, a, -CD - 3.2, b, -CD, SLAB);
  // Three stepped blue-grey blocks.
  for (let i = 0; i < 3; i++) {
    const [p, q] = S.span(10.6 + i * 5.4, 16 + i * 5.4), dd = -CD - 1.6 + i * 0.9;
    k.use({ ...vary(M.blue, 0.95 + i * 0.04), joints: [2.7, 1.9, 0.02, 0.35] }); k.bevel(f, p, TOP - 1.2, -CD - 3.2, q, SLAB, dd, 0.06, 13);
  }
  // Plant louvres beside them.
  const [p, q] = S.span(4.6, 10.2);
  k.use({ ...M.clad, bounce: 0.5 }); k.box(f, p, TOP - 1.2, -CD - 3.2, q, TOP + 2.6, -CD - 1.8, 29);
  louvre(k, f, p + 0.4, TOP + 0.4, q - 0.4, TOP + 2.0, -CD - 1.8 + 0.12, M.slat, 0.1, 0.16, !rich);
}

/** Solid core at one end of the tower. */
function core(k: Kit, mcc: boolean) {
  const [s0, s1] = mcc ? [C0, C1] : [C2, C3], d0 = -DEP + CD, d1 = -CD, h0 = mcc ? -0.5 : TOP - 1.2, top = CROWN + 0.8;
  const sides: [HeroFrame, boolean][] = [[fr(s0, d1, s1, d1), true], [fr(s1, d0, s0, d0), false]];
  for (const [g, front] of sides) {
    const rich = front && mcc;
    if (mcc) {
      clad(k, g, 0, h0, g.len, FL, k.near ? -0.08 : 0, { m: M.joint });
      const y1 = FL + 12 * COURSE;
      if (rich && k.near) {
        // Twelve courses of chamfered cassettes carrying the weathering read from the photographs.
        clad(k, g, 0, FL, g.len, y1, 0, { rich, nx: 5, ny: 12, soft: true, map: [0, FL, g.len, y1] });
        k.use(M.edge); k.floor(g, 0, -0.08, g.len, -0.035, FL, true); k.floor(g, 0, -0.035, g.len, 0, y1, true);
        // Closer strip where the cantilever return meets the core.
        k.use(vary(M.edge, 0.8)); k.box(g, -C0 - 0.14, SLAB, -0.04, -C0, y1, 0.07, 37);
        // Security cameras at the outer corner.
        cctv(k, g, 0.25, 4.6); cctv(k, g, 0.7, 4.9);
      } else clad(k, g, 0, FL, g.len, y1, 0, rich ? { m: M.core } : {});
      clad(k, g, 0, y1, g.len, top);
      // Raised name near the foot.
      const c = front ? 2.3 : g.len - 2.3;
      if (k.near) { k.letters('gb', g, c, FL + 1.75, 0, 0.07, M.letters); k.sign(g, c - 0.8, FL + 1.4, c + 0.8, FL + 1.56, 0.04, '143 CECIL STREET', '#6e7072', 0.1); }
      if (!front) louvre(k, g, 1.2, 3.6, 1.8, 6.6, 0.1, M.slat, 0.08, 0.12, true);
    } else clad(k, g, 0, h0, g.len, top);
    coping(k, g, 0, g.len, top, 0);
  }
  // Inner face of the core, seen in the transfer gap.
  const inner = mcc ? fr(s1, d1, s1, d0) : fr(s0, d0, s0, d1);
  clad(k, inner, 0, TOP - 1.2, inner.len, SLAB, 0, { m: { ...M.clad, bounce: 0.4 } });
  clad(k, inner, 0, CROWN - 1, inner.len, top);
  // End face with its full-height glazed slot.
  const e = mcc ? fr(s0, d0, s0, d1) : fr(s1, d1, s1, d0), L = e.len, c = L / 2, hw = 0.75, y0 = mcc ? 7.4 : TOP + 2;
  const slot: Hole = [c - hw, y0, c + hw, ROOF];
  if (mcc) {
    const vent: Hole = [c - hw, 2.4, c + hw, 6.4], door: Hole = [1.4, FL, 3.0, FL + 2.6];
    clad(k, e, 0, h0, L, FL, k.near ? -0.08 : 0, { m: M.joint });
    const y1 = FL + 11 * COURSE;
    if (k.near) { k.use(M.edge); k.floor(e, 0, -0.08, L, -0.035, FL, true); k.floor(e, 0, -0.035, L, 0, y1, true); }
    cladH(k, e, 0, FL, L, y1, 0, [vent, door, slot], { rich: true, nx: 8, ny: 11, soft: true });
    cladH(k, e, 0, y1, L, top, 0, [slot]);
    louvre(k, e, ...vent, 0, M.slat, 0.15, 0.12);
    k.use(M.edge); k.reveal(e, ...door, -0.2, 0);
    k.use({ mat: 'paint', tint: '#8e9296', rough: 0.55, metal: 0.2 }); k.rect(e, ...door, k.near ? -0.2 : 0.02);
    if (k.near) { k.use(M.joint); k.rect(e, 2.19, FL, 2.21, FL + 2.6, -0.19); k.use(M.steel); k.box(e, 2.3, FL + 1, -0.2, 2.34, FL + 1.3, -0.14, 61); }
  } else cladH(k, e, 0, h0, L, top, 0, [slot]);
  coping(k, e, 0, L, top, 0);
  const rec = k.near ? 0.45 : 0;
  if (k.near) { k.use({ ...M.edge, ao: 0.7 }); k.reveal(e, ...slot, -rec, 0); }
  if (k.near) for (let y = y0, i = 0; y < ROOF - 0.1; y += FH, i++) {
    const y1 = Math.min(ROOF, y + FH);
    k.pane(e, c - hw, y, c + hw, y1 - 0.5, -rec, { room: 'lobby', tint: '#3a4654', lit: i % 3 ? 0 : 0.25, kelvin: 4500, seed: i, reflect: 0.45, depth: 3, grade: { gain: 0.6, steady: 0.6, recess: [0.45, 0.2] } });
    k.use(M.mull); k.rect(e, c - hw, y1 - 0.5, c + hw, y1, -rec + 0.03);
  } else k.pane(e, ...slot, 0, { room: 'lobby', tint: '#3a4654', lit: 0.25, litShare: 0.3, cell: [1.5, FH], frame: [0, 0.15], frameColor: '#2e3238', reflect: 0.45, grade: { gain: 0.6 } });
  k.use(M.deck); k.floor(F, s0, d0, s1, d1, top);
}

function roof(k: Kit) {
  k.use(M.deck); k.floor(F, 0, -DEP, LEN, 0, CROWN - (k.far ? 0 : 1.0));
  if (k.far) return;
  const y = CROWN - 1.0;
  k.use(M.plant);
  for (const g of [fr(LEN - 0.3, -0.3, 0.3, -0.3), fr(0.3, -DEP + 0.3, LEN - 0.3, -DEP + 0.3), fr(0.3, -0.3, 0.3, -DEP + 0.3), fr(LEN - 0.3, -DEP + 0.3, LEN - 0.3, -0.3)]) k.rect(g, 0, y, g.len, CROWN);
  k.use(M.coping);
  k.floor(F, 0, -0.3, LEN, 0, CROWN); k.floor(F, 0, -DEP, LEN, -DEP + 0.3, CROWN); k.floor(F, 0, -DEP, 0.3, 0, CROWN); k.floor(F, LEN - 0.3, -DEP, LEN, 0, CROWN);
  // Plant room and chillers.
  k.use(M.plant); k.box(F, 8, y, -14, 20, y + 3.2, -6, 31);
  for (const g of [fr(8, -6, 20, -6), fr(20, -14, 8, -14)]) louvre(k, g, 1, y + 0.6, 11, y + 2.6, 0.12, M.slatD, 0.1, 0.2, true);
  if (!k.near) return;
  const r = new Rng(77);
  for (let i = 0; i < 3; i++) {
    const s = 21.5 + (i % 2) * 0.2, d = -15 + i * 4.2;
    k.use({ mat: 'paint', tint: '#b8bcbe', rough: 0.6, wear: 0.4 }); k.box(F, s, y, d, s + 3.6, y + 1.8, d + 2.6, 31);
    k.use(M.void); for (const o of [1, 2.6]) k.post(F, s + o, d + 1.3, 0.65, y + 1.8, y + 1.9, 12);
  }
  k.use(M.steel); k.box(F, 3.5, y, -11, 8, y + 0.9, -9.8, 29);
  for (let i = 0; i < 4; i++) k.post(F, 10 + i * 2.5, -8 - r.range(0, 4), 0.3, y + 3.2, y + 4, 8);
  k.use(M.iron); k.post(F, 30, -9, 0.08, CROWN + 0.8, CROWN + 7, 6, 0.04);
}

export function tower(k: Kit) {
  slabSide(k, FRONT); slabSide(k, REAR);
  core(k, true); core(k, false);
  roof(k);
}
