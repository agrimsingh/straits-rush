// Pickering Operations Complex (Kenzo Tange, 1986): a slab between four round piers. Each broad face stacks modules of
// five floors over one recessed plant floor; every floor has a narrow ribbon of windows above a projecting ledge.
import type { Hex, Vec2 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { RUNS, TUNE } from './baked';
import { Kit, Plan, SHEEN } from './kit';
import type { Sheet } from './kit';

const U: Vec2 = [0.89912, 0.4377];
const plan = new Plan([-535.99, -240.57], U, [-U[1], U[0]]);

const F = 4.6, FW = 14, SLOT = 2.2, HW = FW + SLOT, MH = 6 * F;
const LEDGE = 1.0, WIN = 1.2;
const TOP = 160, MODS = 5, LOW = TOP - MODS * MH, FOOT = LOW - 3 * F;
const BAND = TOP + 5, GAP = BAND + 2, SIGN = GAP + 7.2, PIER = 177;
const R = 3.0, PU = 18.4, PV = 10.6, FACE = 12.9, ENDU = 22.6, ENDV = 6.3;
const SPAND = -TUNE.ledge, DEEP = -1.4, PLANT = -1.0;
/** World height above which the per-tower night look keeps emission whole. */
const CAP = 174.8;
const NIGHT: Hex = '#eef0f2';

const tile = (t: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', sculpt: t, glow: TUNE.tGlow, glowColor: NIGHT, bounce: TUNE.tBounce, age: 0.08, wear: 0, ...o });
const farTile = (t: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', atlas: { region: t, normal: 0.3 }, rough: 0.6, metal: 0, glow: TUNE.farBody, glowColor: NIGHT, wear: 0, ...o });
const AMB = 0.06 * TUNE.tGlow;
const solid = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint, rough: 0.55, metal: 0, detail: 0, wear: 0, bounce: TUNE.tBounce, glow: AMB, glowColor: NIGHT, ...o });
const farSolid = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint, rough: 0.6, metal: 0, detail: 0, wear: 0, glow: TUNE.farBody, glowColor: NIGHT, ...o });

const CLAD = TUNE.tClad as Hex, UNDER: Hex = '#8f949b', SIDE: Hex = '#a3a8af', SHADE: Hex = '#6f757d';
const ROOF: HeroSurface = { mat: 'roof', tint: '#8a8b8c', rough: 0.9 };
const lamp = (glow: number, c: Hex = NIGHT, tint: Hex = '#4a5056'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor: c });
/** The same surface with the glow scaled down, for parts above CAP. */
const capped = (s: HeroSurface): HeroSurface => ({ ...s, glow: (s.glow ?? 0) * 0.1 });
const capAt = (k: Kit) => CAP - k.g;

/** Frame of a broad face, centred: s runs from -HW to HW. */
const centred = (f: HeroFrame): HeroFrame => ({ o: [f.o[0] + f.t[0] * f.len / 2, f.o[1] + f.t[1] * f.len / 2], t: f.t, n: f.n, len: f.len });
const NORTH = centred(plan.face(HW, -FACE, -HW, -FACE)), SOUTH = centred(plan.face(-HW, FACE, HW, FACE));

/** A sheet split where the night look changes. */
function sheet(k: Kit, s: HeroSurface, S: Sheet, a: number, b: number, c: number, e: number, d: number, cell: number) {
  const y = capAt(k);
  k.use(s).cut(S, a, b, c, Math.min(e, y), d, cell);
  if (e > y) k.use(capped(s)).cut(S, a, Math.max(b, y), c, e, d, cell);
}
function wall(k: Kit, s: HeroSurface, f: HeroFrame, a: number, b: number, c: number, e: number, d = 0, v0 = 0) {
  const y = capAt(k);
  k.use(s).grid(f, a, b, c, Math.min(e, y), d, 0, v0);
  if (e > y) k.use(capped(s)).grid(f, a, Math.max(b, y), c, e, d, 0, v0);
}

function ledge(k: Kit, S: Sheet, y: number, back: number, above: number, surf: HeroSurface) {
  const f = S.f, a = -HW - 0.6, b = HW + 0.6;
  k.use(surf).cut(S, -HW, y, HW, y + LEDGE, 0, 16);
  k.use(solid(CLAD)); k.rect(f, a, y, -HW, y + LEDGE); k.rect(f, HW, y, b, y + LEDGE);
  k.flat(f, a, b, above, 0, y + LEDGE);
  k.use(solid(UNDER)).flat(f, a, b, back, 0, y, true);
}

function floor(k: Kit, S: Sheet, y: number, plant: boolean, below: number, surf: HeroSurface) {
  const f = S.f, y0 = y + LEDGE, y1 = y + F;
  if (plant) {
    ledge(k, S, y, below, PLANT, surf);
    k.use(surf).cut(S, -HW, y0, HW, y1, PLANT, 16);
    return;
  }
  ledge(k, S, y, below, DEEP, surf);
  k.use(surf);
  k.cut(S, -FW, y0, FW, y1, SPAND, 14);
  k.cut(S, -HW, y0, -FW, y1, DEEP); k.cut(S, FW, y0, HW, y1, DEEP);
  k.use(solid(SIDE)); k.jamb(f, -FW, y0, y1, DEEP, SPAND, -1); k.jamb(f, FW, y0, y1, DEEP, SPAND, 1);
}

function module(k: Kit, f: HeroFrame, name: string, h0: number, floors = 6) {
  const S: Sheet = { f, s0: -HW, h0, w: 2 * HW, h: MH }, y0 = h0 + MH - floors * F;
  if (k.far) {
    k.use(farTile(name)).cut(S, -HW, y0, HW, h0 + MH, 0, 40);
    for (const [x0, y, x1, g] of RUNS[name]) {
      if (y < y0 - h0) continue;
      k.use(lamp(TUNE.farWin * (g > 0.7 ? 1 : 0.65), NIGHT, '#59616b')).rect(f, -HW + x0, h0 + y - 0.1, -HW + x1, h0 + y + WIN + 0.1, 0.25);
    }
    return;
  }
  if (!k.near || TUNE.ledge <= 0) {
    // prefiltered sheets: thin ledges break up at this distance, so only the plant floor steps back
    const mid = tile(name + 'f'), y1 = h0 + MH, p = h0 + F;
    if (floors < 6 || TUNE.ledge <= 0) { k.use(mid).cut(S, -HW, y0, HW, y1, 0, 16); return; }
    k.use(mid).cut(S, -HW, p, HW, y1, 0, 16); k.cut(S, -HW, h0, HW, p, -0.5, 16);
    k.use(solid(SIDE)).flat(f, -HW, HW, -0.5, 0, p, true);
    k.use(solid(CLAD)).flat(f, -HW, HW, -0.5, 0, h0);
    return;
  }
  const surf = tile(name);
  for (let i = 0; i < floors; i++) floor(k, S, h0 + MH - (i + 1) * F, i === 5, i === 4 ? PLANT : i === 0 ? PLANT : SPAND, surf);
}

function crown(k: Kit, f: HeroFrame) {
  const B: Sheet = { f, s0: -HW, h0: TOP, w: 2 * HW, h: 5 }, G: Sheet = { f, s0: -HW, h0: GAP, w: 2 * HW, h: 7.2 };
  if (k.far) {
    k.use(farTile('band')).sheet(B, 0, 40);
    k.use(farSolid('#2a2d31')).rect(f, -HW, BAND, HW, GAP, -1);
    sheet(k, farTile('sign'), G, -HW, GAP, HW, SIGN, 0.2, 40);
    // lettering at this range is a few strokes of light
    k.use(lamp(TUNE.farWin * 0.8, '#f2f4ff', '#2b2e33'));
    for (let i = 0; i < 7; i++) { const x = -6.3 + i * 1.8; k.rect(f, x + 0.2, GAP + 1.1, x + 1.5, GAP + (i % 3 ? 3.2 : 3.8), 0.5); }
    k.use(lamp(0.3, '#e8505a', '#c8505a'));
    for (let i = 0; i < 5; i++) { const a = ((150 - i * 30) * Math.PI) / 180, x = Math.cos(a) * 4.6, y = GAP + 7.2 * 0.38 + Math.sin(a) * 3.3, r = 0.4 + i * 0.1; k.rect(f, x - r, y - r, x + r, y + r, 0.5); }
    return;
  }
  const band = tile('band');
  if (k.near && TUNE.ledge > 0) {
    ledge(k, B, TOP, SPAND, SPAND, band);
    k.use(band).cut(B, -HW, TOP + LEDGE, HW, BAND, SPAND, 16);
  } else k.use(band).sheet(B, 0, 16);
  k.use(solid(CLAD)).flat(f, -HW - 0.6, HW + 0.6, -4, 0, BAND);
  k.use(solid('#2c2f33', { glow: 0 })).rect(f, -HW - 0.6, BAND, HW + 0.6, GAP, -4);
  k.use(solid(CLAD));
  for (const x of [-6, 6]) k.box(f, x - 0.4, BAND, -2.2, x + 0.4, GAP, -1.4, 13);
  sheet(k, tile('sign', { glow: TUNE.tGlow, glowColor: '#f2f4ff', age: 0 }), G, -HW, GAP, HW, SIGN, 0.2, 16);
  k.use(capped(solid(CLAD))).box(f, -HW - 0.6, GAP, -3, HW + 0.6, SIGN, 0.19, 16 | 12);
  wall(k, solid(CLAD), f, -HW - 0.6, GAP, -HW, SIGN, 0.2); wall(k, solid(CLAD), f, HW, GAP, HW + 0.6, SIGN, 0.2);
  k.use(solid(UNDER)).flat(f, -HW - 0.6, HW + 0.6, -4, 0.2, GAP, true);
}

function base(k: Kit, f: HeroFrame) {
  if (k.far) { k.use(farSolid(CLAD)).rect(f, -HW, -1, HW, FOOT, -1); return; }
  k.use({ mat: 'panel', sculpt: 'clad', bounce: TUNE.tBounce, age: 0.2 }).grid(f, -HW - 0.6, 5, HW + 0.6, FOOT, -1.2, -HW, FOOT);
  k.use(solid(UNDER)).flat(f, -HW - 0.6, HW + 0.6, -3.5, -1.2, 5, true);
  k.pane(f, -HW, -1, HW, 5, -3.5, { room: 'lobby', tint: '#3a4046', lit: 0.5, kelvin: 4000, cell: [4, 6], litShare: 0.8, frame: [0.12, 0], frameColor: '#9a9ea2' });
}

function piers(k: Kit) {
  const seg = [24, 14, 8][k.lod], circ = 2 * Math.PI * R;
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const c = plan.p(su * PU, sv * PV), mast = su > 0 && sv > 0, top = PIER + (mast ? 1 : 0);
    const out = plan.dir(su * 0.75, 0, sv * 0.66), zero = SHEEN;
    if (k.far) {
      const ps = farSolid('#d6dae0');
      k.use(ps).pier(c, R, -1, capAt(k), seg, zero, circ); k.use(capped(ps)).pier(c, R, capAt(k), top, seg, zero, circ);
      if (su < 0 && sv < 0) {
        const l = Math.hypot(out[0], out[2]), n: Vec2 = [out[0] / l, out[2] / l];
        const f: HeroFrame = { o: [c[0] + n[0] * (R + 0.2), c[1] + n[1] * (R + 0.2)], t: [n[1], -n[0]], n, len: 1 };
        k.use(lamp(TUNE.farWin * 0.8, NIGHT, '#8a8f94'));
        for (let y = LOW + 3.3; y < GAP; y += F) k.rect(f, -0.5, y, 0.5, y + 0.9);
      }
    } else {
      const ps = tile(su < 0 && sv < 0 ? 'pierv' : 'pier', { metal: TUNE.pierMetal });
      k.use(ps).pier(c, R, -1, capAt(k), seg, zero, circ, LOW, k.near ? 8 : 4);
      k.use(capped(ps)).pier(c, R, capAt(k), top, seg, zero, circ, LOW);
    }
    k.use(ROOF).disc(c, R, top, seg);
    if (mast) antenna(k, c, top);
    else if (su > 0) k.use(lamp(0.8, '#ff3a30', '#a33a32')).cyl(c, 0.45, top, top + 0.9, 6);
  }
}

function antenna(k: Kit, c: Vec2, y: number) {
  const steel = capped(k.far ? farSolid('#9a9ea3') : solid('#a3a7ab', { metal: 0.2, rough: 0.45 }));
  const seg = k.near ? 12 : 6;
  k.use(steel).cyl(c, 0.6, y, y + 9.5, seg, true, 0.45);
  k.cyl(c, 2.3, y + 4, y + 4.4, seg); k.disc(c, 2.3, y + 4, seg, true);
  k.cyl(c, 1.6, y + 7.2, y + 7.5, seg); k.disc(c, 1.6, y + 7.2, seg, true);
  if (!k.far) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, q: Vec2 = [c[0] + Math.cos(a) * 1.4, c[1] + Math.sin(a) * 1.4];
      k.cyl(q, 0.22, y + 7.5, y + 10.5, 5);
    }
  } else k.cyl(c, 1.4, y + 7.5, y + 10.5, 6);
  k.use(lamp(0.8, '#ff3a30', '#a33a32')).cyl(c, 0.5, y + 10.5, y + 11.5, 6);
}

function ends(k: Kit) {
  for (const su of [-1, 1]) {
    const u0 = su * (PU - 1.5), u1 = su * ENDU, inner = su * (PU - 0.4);
    const f = su > 0 ? plan.face(u1, ENDV, u1, -ENDV) : plan.face(u1, -ENDV, u1, ENDV);
    const top = SIGN;
    wall(k, k.far ? farSolid('#cfd3d8') : tile('end'), f, 0, -1, f.len, top, 0, LOW);
    if (!k.far) {
      // shaded arrises set the end block off from the piers
      const arris = solid('#8f959d');
      wall(k, arris, f, 0, -1, 0.5, top, 0.06); wall(k, arris, f, f.len - 0.5, -1, f.len, top, 0.06);
    }
    // returns of the end block and the dark slot between it and each pier
    for (const sv of [-1, 1]) {
      const g = su * sv > 0 ? plan.face(u0, sv * ENDV, u1, sv * ENDV) : plan.face(u1, sv * ENDV, u0, sv * ENDV);
      wall(k, k.far ? farSolid('#c0c4c9') : solid('#8d939b'), g, 0, -1, g.len, top, 0, LOW);
    }
    const s = su > 0 ? plan.face(inner, PV, inner, -PV) : plan.face(inner, -PV, inner, PV);
    wall(k, k.far ? farSolid(SHADE) : solid(SHADE, { rough: 0.7 }), s, 0, -1, s.len, top - 2);
    if (k.near) {
      k.use(solid(SIDE));
      for (let y = FOOT; y < TOP; y += F) k.box(s, 0, y, 0, s.len, y + 0.4, 0.8, 49);
    }
    k.use(ROOF).cap(plan.box(Math.min(u0, u1), -ENDV, Math.max(u0, u1), ENDV), top);
  }
}

export function tower(k: Kit) {
  const order = [['n0', 'n1', 'n2', 'n3', 'n4'], ['s0', 's1', 's0', 's1', 's0']];
  [NORTH, SOUTH].forEach((f, i) => {
    for (let m = 0; m < MODS; m++) module(k, f, order[i][m], TOP - (m + 1) * MH);
    module(k, f, 'n4', LOW - MH, 3);
    crown(k, f); base(k, f);
    const edge = k.far ? farSolid(CLAD) : solid(SHADE), d = k.far ? 0 : k.near && TUNE.ledge > 0 ? DEEP : -0.05, top = k.far ? SIGN : BAND;
    wall(k, edge, f, -PU, -1, -HW, top, d); wall(k, edge, f, HW, -1, PU, top, d);
  });
  piers(k); ends(k);
  const d = FACE - 2.9, w = PU;
  k.use(ROOF).cap(plan.box(-w, -d, w, d), SIGN - 1.5);
  if (!k.far) {
    k.use(capped(solid(SIDE))).prism(plan.box(-w, -d, w, d), BAND - 1, SIGN - 1.5, false);
    k.use({ mat: 'louvre', sculpt: 'louvre', bounce: TUNE.tBounce }).prism(plan.box(-8, -5, 8, 5), SIGN - 1.5, SIGN + 1);
    k.use(solid(CLAD, { glow: 0 })).box(NORTH, -HW, SIGN - 1.5, -3.2, HW, SIGN, -3, 2);
    k.box(SOUTH, -HW, SIGN - 1.5, -3.2, HW, SIGN, -3, 2);
  } else k.use(capped(farSolid(CLAD))).prism(plan.box(-w, -d, w, d), BAND, SIGN - 1.5, false);
}
