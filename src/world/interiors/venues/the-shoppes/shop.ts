import { Rng } from '../../../../core/rng';
import type { Batch } from '../../kit/batch';
import { blob, decal, face, grid, Kit, type Light, limb, P, rbox, S, slabBox } from './geo';
import * as props from './props';
import { frame, letters, moulding, shade } from './relief';
import type { FontKind, Signs } from './signs';

/**
 * Parametric retail bay, independent of any venue.
 *
 * Frame: origin at the centre of the shopfront on the floor, +X to the viewer's right, +Z out into
 * the public space. The interior fills z in [-depth, 0] and the shell x in [-width/2, width/2].
 */
export type Category = 'fashion' | 'leather' | 'shoes' | 'jewellery' | 'beauty' | 'cafe' | 'tea' | 'dining' | 'gallery';
export type Frontage = 'portal' | 'glass' | 'classic' | 'slatted' | 'open' | 'stone' | 'arch' | 'grid';

export interface ShopStyle {
  /** Fascia and pier colour, trim metal, interior wall, floor. */
  fascia: number; trim: number; wall: number; floor: number; floorPat?: number; accent: number; pal: number[];
  front: Frontage; font?: FontKind; sign?: number;
  /** 0 warm .. 1 neutral light. */ temp?: number;
  /** Framed, backlit display windows and a feature wall. */ framed?: boolean;
  /** Signature fit-out: mirrored tea-salon front, or a pale boutique with boxed displays. */ look?: 'salon' | 'boutique' | 'clear';
}
export interface ShopSpec {
  name: string; category: Category; style: ShopStyle;
  width: number; height: number; depth: number;
  /** Walk-in bays get an unobstructed opening of this half width and sparser fixtures. */
  walkIn?: number;
  pier?: number; inset?: number;
  /** 0 sparse .. 1 full dressing. */ detail?: number;
  seed?: number | string;
}
export interface ShopObstacle { x: number; z: number; hw: number; hd: number }
export interface ShopResult { obstacles: ShopObstacle[]; spots: { x: number; z: number; fx: number; fz: number; pose: string }[] }

export function buildShopBay(k: Kit, signs: Signs, o: ShopSpec): ShopResult {
  const g = shopSteps(k, signs, o);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
/** Same as buildShopBay, pausing between fixtures. */
export function* shopSteps(k: Kit, signs: Signs, o: ShopSpec): Generator<void, ShopResult> {
  const { a, d, g, t } = k, st = o.style, W = o.width / 2, H = o.height, D = o.depth;
  const r = new Rng(o.seed ?? o.name), det = o.detail ?? 1;
  const pier = o.pier ?? 0.45, ins = o.inset ?? 0.2;
  const X = W - pier, open = Math.min(o.walkIn ?? (st.front === 'open' ? X : Math.min(1.5, X * 0.4)), X);
  const fas = st.look === 'salon' ? Math.min(1.0, H * 0.27) : Math.min(0.85, Math.max(0.55, H * 0.2)), Hd = H - fas, Hc = Math.min(H - 0.2, Hd + 0.25);
  const temp = st.temp ?? 0.3, salon = st.look === 'salon';
  const L = (v: number, ao = 1): Light => [0, ao, v * (salon ? 0.9 : st.look === 'boutique' ? 0.75 : 1), temp];
  const res: ShopResult = { obstacles: [], spots: [] };
  const fs = salon ? S(st.fascia, 0.22, 0, 0.75) : st.front === 'stone' ? S(st.fascia, 0.18, P.marbleDark) : S(st.fascia, st.front === 'classic' ? 0.5 : 0.45, st.front === 'slatted' ? P.wood : st.front === 'classic' || st.front === 'arch' ? P.stone : P.grain);
  const trim = S(st.trim, 0.34, P.metal, 1);

  // ---- shell (lit by the host unless noted) ----
  const host = a.light;
  a.use(fs);
  if (st.front === 'glass') a.use(st.look ? fs : trim).box(-W, Hd, -ins, W, H, 0, 'xXy');
  else a.box(-W, Hd, -ins - 0.1, W, H, 0.06, 'xXY', 3);
  a.use(st.front === 'glass' ? S(0xa8a49c, 0.4, P.stone) : fs).box(-W, 0, -ins - 0.1, -X, Hd, 0.06, 'xyY', 3);
  a.box(X, 0, -ins - 0.1, W, Hd, 0.06, 'XyY', 3);
  a.use(trim);
  if (st.front === 'portal') {
    for (const s of [-1, 1]) { const x0 = s * X; a.box(Math.min(x0, x0 + s * 0.06), 0, 0.06, Math.max(x0, x0 + s * 0.06), Hd + 0.06, 0.1, 'y'); }
    a.box(-X - 0.06, Hd, 0.06, X + 0.06, Hd + 0.06, 0.1);
  } else if (st.front === 'classic') {
    a.box(-W, H - 0.12, 0.06, W, H, 0.16, 'xX'); a.box(-W, Hd, 0.06, W, Hd + 0.06, 0.12, 'xX');
    for (const s of [-1, 1]) { const c = s * (X + pier / 2); a.box(c - pier / 2 + 0.04, 0, 0.06, c + pier / 2 - 0.04, 0.3, 0.1, 'y'); a.box(c - pier / 2 + 0.04, Hd - 0.15, 0.06, c + pier / 2 - 0.04, Hd - 0.05, 0.1); }
  } else if (st.front === 'stone') {
    // heavy polished surround with a projecting plinth and a recessed lit slot
    a.use(fs);
    for (const s of [-1, 1]) { const lo = Math.min(s * X, s * W), hi = Math.max(s * X, s * W); a.box(lo, 0, 0.06, hi, 0.5, 0.14, 'y'); a.box(lo + 0.08, 0.5, 0.06, hi - 0.08, Hd, 0.12, 'y'); }
    a.box(-W, H - 0.2, 0.06, W, H, 0.16, 'xX');
    a.use(S(0xffdcb0, 0.5, 0, 0, 1.8)); face(a, [-X, Hd - 0.005, -0.15], [X, Hd - 0.005, -0.15], [X, Hd - 0.005, -0.1], [-X, Hd - 0.005, -0.1], [0, -1, 0]);
  } else if (st.front === 'arch') {
    // arched heads over each opening
    const spans = X - open > 1 ? [[-X, -open], [-open, open], [open, X]] : [[-X, X]];
    for (const [lo, hi] of spans) {
      const c = (lo + hi) / 2, hw = (hi - lo) / 2, rise = Math.min(0.7, hw * 0.5);
      a.use(fs); grid(a, 12, 1, (u, v) => { const q = u * 2 - 1; return [c + q * hw, v ? Hd : Hd - rise * (1 - Math.sqrt(Math.max(0, 1 - q * q))), -ins + 0.02]; }, [0, 0, 1]);
      a.use(trim); grid(a, 12, 1, (u, v) => { const q = u * 2 - 1; return [c + q * hw, Hd - rise * (1 - Math.sqrt(Math.max(0, 1 - q * q))) + v * 0.05, -ins + 0.03]; }, [0, 0, 1]);
      if (lo !== -open) { a.use(fs).box(lo, 0, -ins, hi, 0.4, 0.02, 'y'); a.box(lo, 0.4, -ins, lo + 0.14, Hd, 0.02, 'yY'); a.box(hi - 0.14, 0.4, -ins, hi, Hd, 0.02, 'yY'); }
    }
  } else if (st.front === 'grid') {
    a.use(fs);
    for (let x = -W + 0.1; x < W; x += 0.3) if (Math.abs(x) > 3.2 || W < 5) a.box(x - 0.02, Hd + 0.05, 0.06, x + 0.02, H - 0.05, 0.1, 'z');
  } else if (st.front === 'slatted') {
    a.use(S(st.fascia, 0.5, P.wood));
    const n = Math.floor(W * 2 / 0.18);
    for (let i = 0; i < n; i++) { const x = -W + (i + 0.5) * ((W * 2) / n); if (Math.abs(x) > X + 0.03) a.box(x - 0.04, 0, 0.06, x + 0.04, Hd, 0.12, 'yYz'); }
  }

  if (!st.look) {
    // relief shared by the ordinary fronts: plinths, a stepped cornice, deep reveals and sills
    const z0 = st.front === 'glass' ? 0 : 0.06, plinthM = S(0x3a3633, 0.3, P.marbleDark);
    for (const s of [-1, 1]) {
      const lo = Math.min(s * X, s * W), hi = Math.max(s * X, s * W);
      a.use(plinthM); rbox(a, lo, 0, -ins, hi, 0.22, 0.16, 0.015);
      if (st.front === 'portal' || st.front === 'glass' || st.front === 'arch') { a.use(st.front === 'glass' ? S(0xb4b0a8, 0.5, P.stone) : fs); frame(a, lo + 0.1, 0.5, hi - 0.1, Hd - 0.3, 0.06, 0.06, 0.05); }
      // reveal lining stepping back to the glass
      const q = s * (X - 0.06);
      shade(a, 0.7).use(fs).box(Math.min(q, s * X), 0, -ins, Math.max(q, s * X), Hd, 0.02, 'yY'); shade(a, 1);
    }
    a.use(st.front === 'glass' ? trim : fs);
    if (st.front !== 'classic' && st.front !== 'stone') moulding(a, -W, W, z0, [[0, H - 0.16], [0.05, H - 0.14], [0.05, H - 0.1], [0.12, H - 0.06], [0.12, H]]);
    if (st.front === 'slatted' || st.front === 'grid') { a.use(trim); moulding(a, -W, W, z0, [[0, Hd], [0.08, Hd + 0.02], [0.08, Hd + 0.07], [0, Hd + 0.09]]); }
    shade(a, 0.65).use(fs).box(-X, Hd - 0.08, -ins, X, Hd, 0.0, 'YxX'); shade(a, 1);
    if (!st.framed && st.front !== 'arch' && st.front !== 'open' && X - open > 1) for (const s of [-1, 1]) {
      const lo = Math.min(s * open, s * X), hi = Math.max(s * open, s * X), sh = st.front === 'glass' ? 0.12 : 0.32;
      a.use(st.front === 'glass' ? plinthM : fs).box(lo, 0, -ins - 0.05, hi, sh, -0.02, 'y');
      a.use(S(0xbab4aa, 0.25, P.marble)); moulding(a, lo, hi, -ins - 0.05, [[0, sh], [ins + 0.08, sh], [ins + 0.08, sh + 0.05], [0, sh + 0.05]]);
    }
  }
  if (st.framed && X - open > 1) for (const s of [-1, 1]) {
    // deep frame around each window with a lit inner reveal
    const lo = Math.min(s * open, s * X), hi = Math.max(s * open, s * X), e = 0.16;
    a.use(fs);
    a.box(lo, 0, -ins, hi, 0.3, 0.08, 'y'); a.box(lo, Hd - e, -ins, hi, Hd, 0.08, 'Y');
    a.box(lo, 0.3, -ins, lo + e, Hd - e, 0.08, 'yY'); a.box(hi - e, 0.3, -ins, hi, Hd - e, 0.08, 'yY');
    a.use(trim);
    a.box(lo + e - 0.03, 0.27, 0.08, hi - e + 0.03, 0.3, 0.11); a.box(lo + e - 0.03, Hd - e, 0.08, hi - e + 0.03, Hd - e + 0.03, 0.11);
    for (const q of [lo + e - 0.03, hi - e]) a.box(q, 0.3, 0.08, q + 0.03, Hd - e, 0.11, 'yY');
    a.use(S(0xffd9a8, 0.5, 0, 0, 2.2));
    for (const q of [lo + e + 0.01, hi - e - 0.03]) a.box(q, 0.32, -ins + 0.02, q + 0.02, Hd - e - 0.02, -ins + 0.06, 'yY');
    a.box(lo + e, Hd - e - 0.03, -ins + 0.02, hi - e, Hd - e - 0.01, -ins + 0.06);
  }
  if (st.look === 'boutique') {
    // lit reveal around the whole portal and glazed doors
    a.use(S(0xfff0c8, 0.5, 0, 0, 2.4));
    for (const s of [-1, 1]) a.box(s * (X + 0.1) - 0.02, 0, 0.06, s * (X + 0.1) + 0.02, Hd + 0.14, 0.09, 'y');
    a.box(-X - 0.12, Hd + 0.1, 0.06, X + 0.12, Hd + 0.14, 0.09);
    for (const s of [-1, 1]) {
      const q = s * (open - 0.08);
      g.light = [0.1, 0.05, 0.5, temp]; g.use(S(0x9fb0b0)); g.quad([q, 0.05, -ins], [q, 0.05, -ins - 1.0], [q, Hd - 0.1, -ins - 1.0], [q, Hd - 0.1, -ins]);
      a.use(trim);
      for (const z of [-ins - 0.04, -ins - 1.0]) a.box(q - 0.02, 0.05, z, q + 0.02, Hd - 0.1, z + 0.04);
      for (const y of [0.05, Hd - 0.14]) a.box(q - 0.02, y, -ins - 1.0, q + 0.02, y + 0.04, -ins);
    }
  }

  // ---- sign ----
  const thin = st.look === 'boutique';
  const lab = signs.text(salon ? o.name.split(' ')[0] : o.name, st.font ?? 'serif', thin ? 300 : st.front === 'stone' ? 400 : 600, st.font === 'script' ? 0 : thin ? 0.16 : 0.08);
  let sh = Math.min(st.look === 'boutique' ? 0.36 : 0.5, fas * 0.62), sw = sh * lab.aspect;
  const maxW = Math.min(W * 1.75, 6.0); if (sw > maxW) { sw = maxW; sh = sw / lab.aspect; }
  const sc = st.sign ?? 0xf2e6d0;
  t.light = L(1.6); t.use(S(sc, 0.4, 31, 0, (sc >> 16) > 128 ? 1.3 : 0));
  if (salon) {
    // oval emblems in plain lettering inside a lit border
    const n2 = o.name.split(' ')[1], l1 = lab, l2 = n2 && signs.text(n2, 'serif', 700, 0.1), cy = Hd + fas / 2, ry = fas / 2 - 0.13;
    for (const s of [-1, 1]) {
      const cx = s * X * 0.55;
      const lw = Math.min(ry * 2.3, 0.3 * l1.aspect); decal(t, l1.rect, cx, cy - 0.07, 0.09, lw, lw / l1.aspect);
      if (l2) decal(t, l2.rect, cx, cy - 0.19, 0.09, 0.12 * l2.aspect, 0.12);
      a.use(S(sc, 0.5, 0, 0, 1.3));
      grid(a, 24, 1, (u, v) => [cx + Math.cos(u * 6.2832) * (ry * 1.5 - v * 0.025), cy + Math.sin(u * 6.2832) * (ry - v * 0.025), 0.09], [0, 0, 1]);
    }
    a.use(S(0xfff0d8, 0.5, 0, 0, 2.4));
    for (const y of [Hd + 0.09, H - 0.08]) a.box(-X, y, 0.06, X, y + 0.025, 0.08);
    for (const s of [-1, 1]) a.box(s * X - 0.012, Hd + 0.09, 0.06, s * X + 0.012, H - 0.06, 0.08);
  } else { const lit = (sc >> 16) > 128; letters(t, lab.rect, 0, Hd + (fas - sh) / 2 - (st.look ? 0 : 0.03), st.front === 'grid' ? 0.11 : 0.08, sw, sh, S(sc, 0.4, 31, 0, lit ? 1.3 : 0), S(lit ? 0x6a5a48 : 0x1a1612, 0.5, 31), thin ? 0.03 : 0.06); }

  // ---- glazing ----
  g.light = [0.1, 0.04, 0.5, temp]; g.use(S(0x9fb0b0));
  for (const s of [-1, 1]) {
    const w = X - open; if (w < 0.3 || salon) break;
    const n = Math.max(1, Math.round(w / (st.front === 'grid' ? 1.2 : st.look === 'clear' ? 4 : 2.2)));
    for (let i = 0; i < n; i++) {
      const x0 = s * (open + (w * i) / n), x1 = s * (open + (w * (i + 1)) / n);
      g.quad([x0, 0, -ins], [x1, 0, -ins], [x1, Hd, -ins], [x0, Hd, -ins]);
      a.use(trim).box(x0 - 0.03, 0, -ins - 0.06, x0 + 0.03, Hd, -ins + 0.05, 'yY');
    }
    const lo = Math.min(s * open, s * X), hi = Math.max(s * open, s * X);
    a.use(trim).box(lo, 0, -ins - 0.04, hi, 0.08, -ins + 0.04, 'y'); a.box(lo, Hd - 0.06, -ins - 0.04, hi, Hd, -ins + 0.04, 'Y');
    if (st.front === 'grid') for (const y of [0.9, 1.8, 2.6]) if (y < Hd - 0.2) a.box(lo, y, -ins - 0.02, hi, y + 0.04, -ins + 0.02);
    if (!o.walkIn && st.front !== 'open') {
      // leaves folded against the reveal
      g.quad([s * (open - 0.05), 0.05, -ins], [s * (open - 0.05), 0.05, -ins - 1.1], [s * (open - 0.05), Hd - 0.05, -ins - 1.1], [s * (open - 0.05), Hd - 0.05, -ins]);
      a.box(s * (open - 0.05) - 0.04, 0.9, -ins - 1.0, s * (open - 0.05) + 0.04, 2.0, -ins - 0.97);
    }
  }

  yield;
  // ---- room ----
  const lit = (x: number, y: number, z: number) => {
    const e = Math.min(X - Math.abs(x), z + D);
    const pool = 0.85 + 0.25 * Math.cos(((x + X) / (2 * X)) * Math.PI * 2 * Math.max(1, Math.round(X / 1.5)));
    return L((1.8 + 0.5 * (y / Hc)) * pool * (0.85 + 0.15 * (1 + z / D)), 0.6 + 0.4 * Math.min(1, Math.max(0, e) / 1.0 + (z < -D + 0.01 ? 0.7 : 0)));
  };
  const back = (x: number, y: number): Light => {
    const e = Math.min(Math.min(X - Math.abs(x), y + 0.3), 1.2) / 1.2;
    // scalloped wash from ceiling spots
    const sc = 0.75 + 0.45 * Math.pow(y / Hc, 0.8) * (0.75 + 0.25 * Math.cos(x * 3.5));
    return L(2.3 * sc, 0.6 + 0.4 * e);
  };
  const nx = Math.max(2, Math.round(X * 1.5)), nz = Math.max(2, Math.round(D / 1.3));
  const fpat = st.floorPat ?? P.stone;
  a.use(S(st.floor, fpat === P.carpet ? 0.95 : 0.26, fpat));
  grid(a, nx, nz, (u, v) => [-X + 2 * X * u, 0.012, -ins - (D - ins) * v], [0, 1, 0], (_u, _v, p) => [p[0], p[2]], (_u, _v, p) => L(1.5, 0.55 + 0.45 * Math.min(1, Math.min(X - Math.abs(p[0]), p[2] + D) / 0.9)));
  a.use(S(st.wall, 0.8, P.plaster));
  grid(a, nx * 2, 4, (u, v) => [-X + 2 * X * u, Hc * v, -D], [0, 0, 1], (_u, _v, p) => [p[0], p[1]], (_u, _v, p) => back(p[0], p[1]));
  for (const s of [-1, 1]) grid(a, nz, 3, (u, v) => [s * X, Hc * v, -ins - (D - ins) * u], [-s, 0, 0], (_u, _v, p) => [p[2], p[1]], (_u, _v, p) => lit(p[0] - s * 0.8, p[1], Math.max(p[2], -D + 0.2)));
  a.use(S(o.category === 'dining' ? 0x5a4430 : salon ? 0x3a2a1c : 0xbab6ae, 0.8, P.plaster));
  grid(a, nx, nz, (u, v) => [-X + 2 * X * u, Hc, -ins - (D - ins) * v], [0, -1, 0], (_u, _v, p) => [p[0], p[2]], (_u, _v, p) => L(0.9, 0.55 + 0.45 * Math.min(1, Math.min(X - Math.abs(p[0]), p[2] + D) / 1)));
  a.light = L(0.8); a.use(fs);
  face(a, [-X, Hd, -ins], [X, Hd, -ins], [X, Hc, -ins], [-X, Hc, -ins], [0, 0, -1]);
  // threshold
  a.use(S(0x3a3633, 0.4, P.stone)); face(a, [-X, 0.012, 0.3], [X, 0.012, 0.3], [X, 0.012, -ins], [-X, 0.012, -ins], [0, 1, 0]);
  // cove and spots
  a.light = L(1);
  const glow = S(temp > 0.5 ? 0xfff6ee : 0xffe4c4, 0.5, 0, 0, 2.6);
  a.use(glow);
  if (!salon) for (let x = -X + 0.8; x < X - 0.5; x += 1.5) for (const z of [-ins - 0.7, -D + 0.7, ...(D > 6 ? [-D / 2] : [])]) face(a, [x - 0.05, Hc - 0.01, z - 0.05], [x + 0.05, Hc - 0.01, z - 0.05], [x + 0.05, Hc - 0.01, z + 0.05], [x - 0.05, Hc - 0.01, z + 0.05], [0, -1, 0]);

  if (!salon && o.category !== 'dining') {
    // ceiling beams and skirting inside the room
    a.light = L(1.0, 0.85); a.use(S(0xa8a296, 0.7, P.plaster));
    for (let x = -X + 1.55; x < X - 0.5; x += 3) a.box(x - 0.12, Hc - 0.16, -D + 0.5, x + 0.12, Hc, -ins, 'YzZ');
    a.box(-X, Hc - 0.16, -ins - 0.3, X, Hc, -ins, 'YZxX');
    a.light = L(1.4); a.use(S(st.accent, 0.4, P.wood));
    for (const s of [-1, 1]) a.box(Math.min(s * X, s * (X - 0.03)), 0, -D, Math.max(s * X, s * (X - 0.03)), 0.12, -ins, 'y');
    a.box(-X, 0, -D, X, 0.12, -D + 0.03, 'yz');
  }
  yield;
  // ---- dressing ----
  d.light = L(1.9);
  a.light = L(1.7, 0.92);
  const hi = !!o.walkIn && det > 0.6;
  props.lod.hi = hi;
  if (k.f) k.f.light = L(1.9);
  const c: Ctx = { a, d, g, t, f: k.f, r, X, D: D - 0.02, Hc, ins, open, st, det, walk: !!o.walkIn, res, glow: S(0xffecd4, 0.5, 0, 0, 1.6), L, cat: o.category, signs };
  for (const part of [DRESS[o.category](c), sideWalls(c)]) while (!part.next().done) { yield; props.lod.hi = hi; }
  // cove light around the ceiling
  a.use(S(salon ? 0x3a2a1c : 0xb5ada0, 0.8, P.plaster));
  a.box(-X, Hc - 0.18, -D, X, Hc, -D + 0.5, 'xXzY');
  a.use(glow); face(a, [-X, Hc - 0.19, -D + 0.3], [X, Hc - 0.19, -D + 0.3], [X, Hc - 0.19, -D + 0.36], [-X, Hc - 0.19, -D + 0.36], [0, -1, 0]);
  props.lod.hi = true;
  if (o.walkIn && !salon) res.spots.push({ x: -0.8, z: -Math.min(3.4, D - 2.2), fx: -2, fz: -D, pose: 'browse' });
  k.lit(host);
  return res;
}

interface Ctx { a: Batch; d: Batch; f: Batch | null; g: Batch; t: Batch; r: Rng; X: number; D: number; Hc: number; ins: number; open: number; st: ShopStyle; det: number; walk: boolean; res: ShopResult; glow: ReturnType<typeof S>; L: (v: number, ao?: number) => Light; cat: Category; signs: Signs }

/** Centre of each window zone. */
const windows = (c: Ctx) => { const w = c.X - c.open; return w > 1 ? [-(c.open + w / 2), c.open + w / 2] : []; };
const solid = (c: Ctx, x: number, z: number, hw: number, hd: number) => { c.res.obstacles.push({ x, z, hw, hd }); };
const each = <T,>(n: number, span: number, f: (x: number, i: number) => T) => { for (let i = 0; i < n; i++) f(-span + ((i + 0.5) * 2 * span) / n, i); };
/** Floor positions for mid-room fixtures, clear of the entrance aisle in walk-in bays. */
const islands = (c: Ctx) => (c.walk ? (c.X > 5 ? [-c.X + 2.3, c.X - 2.3] : [c.X - 1.5]) : [0]);
const midZ = (c: Ctx) => (c.walk ? -c.D * 0.56 : -c.D * 0.58);

/** Build a prop up close and its stand-in for distance. */
function both(c: Ctx, near: (b: Batch) => void, far: (b: Batch) => void) { near(c.d); if (c.f) far(c.f); }
const SIZE: Partial<Record<Category, [number, number, number]>> = { fashion: [0.3, 0.16, 0.26], leather: [0.32, 0.24, 0.12], shoes: [0.26, 0.1, 0.1], jewellery: [0.1, 0.14, 0.08], tea: [0.14, 0.22, 0.14], cafe: [0.12, 0.2, 0.12], dining: [0.12, 0.2, 0.12] };

/** One piece of merchandise for the category. */
function item(c: Ctx, x: number, y: number, z: number, s = 1, i = 0) {
  const { d, r, st } = c;
  let col = r.pick(st.pal);
  switch (c.cat) {
    case 'fashion': i % 3 === 2 ? props.handbag(d, x, y, z, col, s, r.int(0, 5), r.pick(st.pal)) : props.folded(d, r, x, y, z, col, r.int(2, 5)); break;
    case 'leather': d.push(x, y, z, r.range(-0.35, 0.35)); props.handbag(d, 0, 0, 0, col, s * r.range(0.8, 1.2), r.int(0, 5), r.chance(0.4) ? r.pick(st.pal) : col); d.pop(); break;
    case 'shoes': {
      if (st.look === 'boutique' && y > 1.7 && z < -c.D + 0.5) { props.handbag(d, x, y, z, col, 1.05, i % 6); c.f?.use(S(col, 0.6)).cube(x, y, z, 0.3, 0.24, 0.12, 'yz'); break; }
      d.push(x, y, z, r.range(0.1, 0.6));
      const k = r.int(0, 4);
      if (k === 0) props.boot(d, 0, 0, 0, col);
      else { props.shoe(d, 0, 0, -0.05, col, k === 1); if (props.lod.hi) props.shoe(d, 0.04, 0, 0.06, col, k === 1); }
      d.pop(); break;
    }
    case 'jewellery': i % 2 ? props.bust(d, x, y, z, col, 0.6 * s) : props.watch(d, x, y, z, col); break;
    case 'tea': col = st.pal[Math.floor((x + 20) / 1.1 + i * 0.34) % st.pal.length]; props.tin(d, x, y, z, col, s); break;
    case 'cafe': case 'dining': i % 2 ? props.tin(d, x, y, z, col, 0.8) : props.bottle(d, x, y, z, col, 1.8); break;
    default: for (const o of props.lod.hi ? [-0.07, 0, 0.07] : [0]) props.bottle(d, x + o, y, z, col, 1.3 * s);
  }
  if (c.f && (c.cat !== 'tea' || i % 2 === 0)) { const [w, h, dd] = SIZE[c.cat] ?? [0.16, 0.18, 0.08]; c.f.use(S(col, 0.6)).cube(x, y, z, w * s * (c.cat === 'tea' ? 2.6 : 1), h * s, dd, 'yz'); }
}
function figure(c: Ctx, x: number, y: number, z: number, rot: number, dress: boolean, pose: number) {
  const top = c.r.pick(c.st.pal), low = c.r.pick(c.st.pal), pat = props.weave(c.r);
  both(c, (b) => props.mannequin(b, x, y, z, rot, top, low, dress, pose, pat), (b) => {
    b.use(S(dress ? top : low, 0.8)).lathe(x, y, z, [[0.1, 0], [0.17, 0.9]], 5);
    b.use(S(top, 0.8)).lathe(x, y, z, [[dress ? 0.22 : 0.19, dress ? 0.5 : 0.85], [0.18, 1.42], [0, 1.5]], 5);
    b.use(S(0xc4b8aa, 0.5)).lathe(x, y + 1.55, z, [[0.05, 0], [0.08, 0.12], [0, 0.24]], 5);
  });
}
function hang(c: Ctx, x: number, y: number, z: number, w: number, legs = true) {
  both(c, (b) => props.rail(b, c.r, x, y, z, w, c.st.pal, legs), (b) => {
    const n = Math.ceil(w / 0.45);
    for (let i = 0; i < n; i++) { const q = x - w / 2 + (i * w) / n; b.use(S(c.st.pal[(i * 7 + Math.floor(x + 9)) % c.st.pal.length], 0.8)).box(q + 0.05, y + 0.7 + (i % 2) * 0.15, z - 0.22, q + w / n - 0.02, y + 1.45, z + 0.22, 'y'); }
  });
}
const GAP: Partial<Record<Category, number>> = { fashion: 0.48, leather: 0.62, shoes: 0.5, jewellery: 0.45, tea: 0.24, beauty: 0.3, cafe: 0.3, dining: 0.35 };

/** Wall shelving with lit niches, against the plane z = -D. */
function* shelves(c: Ctx, x0: number, x1: number, rows: number, put: (x: number, y: number, z: number, i: number) => void = (x, y, z, i) => item(c, x, y, z, 1, i), gap = GAP[c.cat] ?? 0.4) {
  const { a, D, Hc, st } = c, top = Math.min(2.7, Hc - 0.35), step = (top - 0.5) / rows, keep = a.light;
  const pale = st.look === 'boutique', wood = pale ? S(st.wall, 0.6, P.grain) : S(st.accent, 0.5, P.wood);
  a.use(wood).box(x0, 0.08, -D, x1, 0.5, -D + 0.45, 'zy');
  a.use(S(0x1c1a18, 0.6)).box(x0, 0, -D, x1, 0.08, -D + 0.4, 'zyY');
  const cols = Math.max(1, Math.round((x1 - x0) / 1.5)), cw = (x1 - x0) / cols;
  for (let i = 0; i < rows; i++) {
    const y = 0.5 + i * step;
    // back panel washed from the strip above
    a.use(S(st.wall, 0.7, P.plaster, 0, pale ? 0.25 : 0));
    grid(a, 1, 2, (u, v) => [x0 + (x1 - x0) * u, y + step * v, -D + 0.02], [0, 0, 1], (_u, _v, p) => [p[0], p[1]], (_u, v) => c.L(1.1 + 1.4 * v * v, 0.8 + 0.2 * v));
    if (i) a.use(wood).box(x0, y - 0.035, -D, x1, y, -D + 0.38, 'z');
    a.use(c.glow); face(a, [x0, y + step - 0.04, -D + 0.26], [x1, y + step - 0.04, -D + 0.26], [x1, y + step - 0.04, -D + 0.32], [x0, y + step - 0.04, -D + 0.32], [0, -1, 0]);
  }
  a.light = keep;
  a.use(wood);
  for (let i = 0; i <= cols; i++) { const x = x0 + cw * i; a.box(x - 0.03, 0.5, -D, x + 0.03, top, -D + 0.4, 'zy'); }
  a.box(x0 - 0.03, top - 0.035, -D, x1 + 0.03, top + 0.06, -D + 0.42, 'z');
  a.box(x0 - 0.06, top + 0.06, -D, x1 + 0.06, top + 0.12, -D + 0.47, 'z');
  a.use(S(st.trim, 0.3, P.metal, 1)).box(x0, 0.46, -D + 0.45, x1, 0.5, -D + 0.47, 'z');
  const n = Math.max(1, Math.floor((cw / gap) * (c.walk ? 1 : 0.5 + 0.5 * c.det)));
  const dl = c.d.light; c.d.light = c.L(2.3);
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) { for (let j = 0; j < n; j++) put(x0 + cw * (k + (j + 0.5) / n), y0(i, step), -D + 0.2, i + j + k); if (k % 2) yield; }
  c.d.light = dl;
}
const y0 = (i: number, step: number) => 0.5 + i * step;

function plinth(c: Ctx, x: number, z: number, w: number, h: number, dd: number, col = 0xc9c2b6) {
  c.a.use(S(col, 0.5, c.st.look === 'boutique' ? P.grain : col === c.st.accent ? P.wood : P.marble)); slabBox(c.a, x, 0, z, w, h, dd); solid(c, x, z, w / 2, dd / 2);
  return h;
}
/** Display table on legs. */
function display(c: Ctx, x: number, z: number, w = 1.6, dd = 0.75) {
  const { a, st } = c;
  a.use(S(st.accent, 0.4, P.wood)); rbox(a, x - w / 2, 0.72, z - dd / 2, x + w / 2, 0.8, z + dd / 2, 0.015, true);
  a.use(S(st.trim, 0.3, P.metal, 1));
  for (const i of [-1, 1]) for (const j of [-1, 1]) a.cube(x + i * (w / 2 - 0.08), 0, z + j * (dd / 2 - 0.08), 0.04, 0.72, 0.04, 'yY');
  a.use(S(st.accent, 0.4, P.wood)).box(x - w / 2 + 0.08, 0.2, z - dd / 2 + 0.08, x + w / 2 - 0.08, 0.24, z + dd / 2 - 0.08);
  solid(c, x, z, w / 2, dd / 2);
  each(3, w / 2 - 0.1, (q, i) => { if (i === 1) both(c, (b) => props.vase(b, x, 0.8, z, 0.8, 0xcfc6b8, 0xe0c0c8, c.r), (b) => b.use(S(0xd0b0b8, 0.7)).ball(x, 1.1, z, 0.15, 1.3, 5)); else { item(c, x + q, 0.8, z + 0.12, 1, i + 2); item(c, x + q, 0.8, z - 0.18, 1, i); } item(c, x + q, 0.24, z, 1, i); });
}
function rug(c: Ctx, x: number, z: number, w: number, dd: number) { c.a.use(S(0x8a7c6c, 0.95, P.carpet)); c.a.box(x - w / 2, 0.012, z - dd / 2, x + w / 2, 0.022, z + dd / 2, 'y'); }

function vitrine(c: Ctx, x: number, z: number, w: number) {
  plinth(c, x, z, w, 0.85, 0.55, c.st.accent);
  c.a.use(S(0xe8dcc8, 0.6, 0, 0, 0.4)); slabBox(c.a, x, 0.85, z, w - 0.1, 0.04, 0.45, 0);
  each(Math.floor(w / 0.3), w / 2 - 0.1, (q) => props.watch(c.d, x + q, 0.89, z, c.r.pick(c.st.pal)));
  const prev = c.g.light; c.g.light = c.L(1.2, 0.1);
  c.g.box(x - w / 2, 0.85, z - 0.27, x + w / 2, 1.15, z + 0.27, 'y'); c.g.light = prev;
}

/** Run a builder against a side wall: its local -D plane lies on that wall. */
function* onSide(c: Ctx, s: number, z: number, f: () => Generator<void>) {
  const bs = [c.a, c.d];
  if (c.f) bs.push(c.f);
  for (const b of bs) { b.push(s * c.X, 0, z, -s * Math.PI / 2); b.push(0, 0, c.D); }
  yield* f();
  for (const b of bs) { b.pop(); b.pop(); }
}

/** Original abstract artwork. */
function art(c: Ctx, x: number, y: number, z: number, w: number, h: number, i: number) {
  const { r, st } = c, b = c.a;
  b.use(S(0x1c1c1c, 0.5)).box(x - w / 2 - 0.04, y - 0.04, z, x + w / 2 + 0.04, y + h + 0.04, z + 0.05, 'z');
  const hex = (v: number) => '#' + v.toString(16).padStart(6, '0');
  const lab = c.signs.panel(`art${st.pal[0]}${i % 3}`, 160, 160, (g, W, H) => {
    const q = new Rng(st.pal[0] + i);
    g.fillStyle = hex(st.pal[(i + 1) % st.pal.length]); g.fillRect(0, 0, W, H);
    for (let j = 0; j < 14; j++) {
      g.globalAlpha = q.range(0.25, 0.8); g.fillStyle = g.strokeStyle = hex(q.pick(st.pal));
      if (i % 3 === 0) g.fillRect(q.range(0, W * 0.7), q.range(0, H * 0.7), q.range(20, 90), q.range(20, 90));
      else if (i % 3 === 1) { g.beginPath(); g.arc(q.range(20, 140), q.range(20, 140), q.range(8, 50), 0, 7); g.fill(); }
      else { g.lineWidth = q.range(4, 22); g.lineCap = 'round'; g.beginPath(); g.moveTo(q.range(0, W), q.range(0, H)); g.quadraticCurveTo(q.range(0, W), q.range(0, H), q.range(0, W), q.range(0, H)); g.stroke(); }
    }
  });
  c.t.use(S(0xd0d0d0, 0.8, 0, 0, 0.12)); c.t.light = c.L(1.8);
  c.t.push(); c.t.M.copy(b.M); decal(c.t, lab.rect, x, y, z + 0.055, w, h); c.t.pop();
}

/** Fixtures along the side walls. */
function* sideWalls(c: Ctx) {
  const { a, st, X, D, Hc, cat } = c;
  const z0 = -D + 0.7, z1 = -1.5, len = z1 - z0;
  if (len < 1) return;
  const bays = Math.max(1, Math.round(len / 1.8)), w = len / bays;
  for (const s of [-1, 1]) for (let i = 0; i < bays; i++) {
    const zm = z0 + w * (i + 0.5), hw = w / 2 - 0.12;
    if (!c.walk && (c.det < 0.3 || (i % 2 && c.det < 0.5))) {
      a.use(S(st.trim, 0.35, P.metal, 0.9)); const x0 = s * X, x1 = s * (X - 0.06); a.box(Math.min(x0, x1), 0.1, zm - hw, Math.max(x0, x1), Hc, zm - hw + 0.05, 'yY');
      continue;
    }
    yield* onSide(c, s, zm, function* () {
      if (cat === 'gallery' || (cat === 'dining') || (cat === 'fashion' && i % 2 && bays > 1)) art(c, 0, 1.0, -D, Math.min(1.2, hw * 1.6), 1.2, i + (s > 0 ? 1 : 0));
      else if (cat === 'fashion') {
        a.use(S(st.wall, 0.7, P.plaster)); grid(a, 1, 2, (u, v) => [-hw + 2 * hw * u, 0.3 + 2.1 * v, -D + 0.02], [0, 0, 1], (_u, _v, p) => [p[0], p[1]], (_u, v) => c.L(1.2 + 1.3 * v));
        a.use(S(st.accent, 0.45, P.wood)).box(-hw, 2.3, -D, hw, 2.36, -D + 0.5, 'z');
        a.use(c.glow); face(a, [-hw, 2.29, -D + 0.4], [hw, 2.29, -D + 0.4], [hw, 2.29, -D + 0.46], [-hw, 2.29, -D + 0.46], [0, -1, 0]);
        hang(c, 0, 0.2, -D + 0.32, hw * 2, false);
      } else yield* shelves(c, -hw, hw, cat === 'tea' || cat === 'shoes' ? 5 : 4);
    });
    if (cat !== 'gallery' && cat !== 'dining') solid(c, s * (X - 0.25), zm, 0.25, hw);
    yield;
  }
}

function pendant(c: Ctx, x: number, y: number, z: number, col = 0xffc27a) {
  const a = c.a;
  a.use(S(c.st.trim, 0.3, P.metal, 1)).lathe(x, y, z, [[0.2, 0], [0.17, 0.1], [0.05, 0.22], [0, 0.23]], 10, true);
  a.use(S(col, 0.5, 0, 0, 2.2)).lathe(x, y + 0.01, z, [[0, 0], [0.18, 0.01]], 10);
  a.use(S(0x222222)).box(x - 0.006, y + 0.2, z - 0.006, x + 0.006, c.Hc, z + 0.006, 'yY');
}
function diningSet(c: Ctx, x: number, z: number) {
  const { d, st } = c;
  props.table(c.a, x, 0, z, 0xc8c0b4);
  both(c, (b) => { props.chair(b, x - 0.62, 0, z, Math.PI / 2, st.pal[0]); props.chair(b, x + 0.62, 0, z, -Math.PI / 2, st.pal[0]); },
    (b) => { b.use(S(st.pal[0], 0.8)); for (const s of [-1, 1]) { b.cube(x + s * 0.62, 0.4, z, 0.42, 0.07, 0.42); b.cube(x + s * 0.82, 0.5, z, 0.05, 0.35, 0.4); } });
  if (props.lod.hi) props.setting(d, x, 0, z, c.walk);
  solid(c, x, z, 0.8, 0.36);
  if (c.walk) c.res.spots.push({ x: x - 0.62, z, fx: x, fz: z, pose: 'eat' });
}
/** Backlit feature panel behind a window display. */
function backdrop(c: Ctx, x: number, z: number, w: number, h: number) {
  c.a.use(S(c.st.accent, 0.4, P.wood)).box(x - w / 2 - 0.06, 0, z - 0.08, x + w / 2 + 0.06, h + 0.06, z, 'y');
  c.a.use(S(c.st.wall, 0.6, P.marble, 0, 0.2)); face(c.a, [x - w / 2, 0.2, z + 0.005], [x + w / 2, 0.2, z + 0.005], [x + w / 2, h, z + 0.005], [x - w / 2, h, z + 0.005], [0, 0, 1]);
  // stepped brass inlay and a floating shelf
  c.a.use(S(c.st.trim, 0.3, P.metal, 1));
  for (let i = 0; i < 3; i++) { const e = 0.15 + i * 0.18, t = h - e; for (const s of [-1, 1]) c.a.box(x + s * (w / 2 - e) - 0.012, 0.3, z, x + s * (w / 2 - e) + 0.012, t, z + 0.02, 'zy'); c.a.box(x - w / 2 + e, t - 0.012, z, x + w / 2 - e, t + 0.012, z + 0.02, 'z'); }
  c.a.box(x - 0.6, 1.55, z, x + 0.6, 1.58, z + 0.25, 'z');
  item(c, x - 0.3, 1.58, z + 0.13); item(c, x + 0.3, 1.58, z + 0.13);
  solid(c, x, z - 0.04, w / 2, 0.05);
}

const DRESS: Record<Category, (c: Ctx) => Generator<void>> = {
  *fashion(c) {
    const { r, st, X, D } = c, seed = r.int(0, 5);
    windows(c).forEach((x, i) => {
      const y = plinth(c, x, -0.9, 1.6, 0.12, 0.8);
      for (const o of [-0.4, 0.4]) figure(c, x + o, y, -0.9 + o * 0.3, o * 0.6, (i + (o > 0 ? 1 : 0)) % 2 === 0, seed + i * 2 + (o > 0 ? 1 : 0));
      if (!c.walk) { backdrop(c, x, -1.7, 1.8, 2.4); const h = plinth(c, x, -0.65, 0.3, 0.6, 0.25, st.accent); item(c, x, h, -0.65, 1, 2); }
    });
    yield;
    const n = Math.max(2, Math.floor((X * 2 - 1) / 2.3));
    for (let i = 0; i < n; i++) {
      const x = -X + 0.6 + ((i + 0.5) * (2 * X - 1.2)) / n;
      yield;
      if (i % 2) yield* shelves(c, x - 1, x + 1, 4);
      else {
        c.a.use(S(st.wall, 0.7, P.plaster)); grid(c.a, 1, 2, (u, v) => [x - 1.05 + 2.1 * u, 0.2 + 1.85 * v, -D + 0.02], [0, 0, 1], (_u, _v, p) => [p[0], p[1]], (_u, v) => c.L(1.2 + 1.3 * v));
        hang(c, x, 0.1, -D + 0.35, 2);
        c.a.use(S(st.accent, 0.45, P.wood)).box(x - 1.05, 2.05, -D, x + 1.05, 2.1, -D + 0.45, 'z');
        c.a.use(c.glow); face(c.a, [x - 1, 2.04, -D + 0.36], [x + 1, 2.04, -D + 0.36], [x + 1, 2.04, -D + 0.42], [x - 1, 2.04, -D + 0.42], [0, -1, 0]);
        for (const q of [-0.6, 0, 0.6]) item(c, x + q, 2.1, -D + 0.22, 1, 2);
        solid(c, x, -D + 0.35, 1, 0.3);
      }
    }
    islands(c).forEach((x, i) => {
      if (c.walk) rug(c, x, midZ(c), 2.6, 1.8);
      if (i === 1) { hang(c, x, 0, midZ(c), 1.5); solid(c, x, midZ(c), 0.75, 0.3); }
      else display(c, x, midZ(c));
    });
  },
  *leather(c) {
    const { st, X } = c;
    yield* shelves(c, -X + 0.6, X - 0.6, 4);
    for (const x of windows(c)) if (!c.walk) backdrop(c, x, -1.7, 1.8, 2.4);
    for (const x of windows(c)) [0.6, 1.0, 0.8].forEach((h, i) => { const q = x + (i - 1) * 0.65, z = -0.9 - (i % 2) * 0.3; plinth(c, q, z, 0.45, h, 0.45, i === 1 ? st.accent : 0xcfc7ba); item(c, q, h, z, 1.25, i); });
    islands(c).forEach((x, i) => {
      if (i === 1) { props.sofa(c.a, x, 0, midZ(c), -0.5, 0.9, st.accent); solid(c, x, midZ(c), 0.5, 0.5); }
      else display(c, x, midZ(c), 1.5, 0.7);
    });
  },
  *shoes(c) {
    const { st, X } = c;
    yield* shelves(c, -X + 0.6, X - 0.6, 5);
    if (st.look === 'boutique') {
      // boxed displays under globe pendants
      const globe = (q: number, h: number, z: number) => { c.a.use(S(0xfff2e0, 0.5, 0, 0, 2.2)).ball(q, h, z, 0.1, 1, 10); c.a.use(S(0x222222)).box(q - 0.005, h, z - 0.005, q + 0.005, c.Hc, z + 0.005, 'yY'); };
      for (const x of windows(c)) {
        const s = Math.sign(x), y = plinth(c, x + s * 0.3, -0.95, 1.2, 0.8, 0.7, st.accent);
        c.a.use(S(0x6a2418, 0.6)); for (const q of [-0.2, 0.2]) c.a.box(x + s * 0.3 + q - 0.01, 0.05, -0.6, x + s * 0.3 + q + 0.01, 0.75, -0.595, 'z');
        each(3, 0.58, (q, i) => {
          const h = [0.2, 0.5, 0.32][i], px = x + s * 0.3 + q; c.a.use(S(st.accent, 0.5, P.grain)); slabBox(c.a, px, y, -1.1, 0.36, h, 0.36, 0.01);
          if (i === 1) props.handbag(c.d, px, y + h, -1.1, 0x1c1a1a, 1.2, 2); else item(c, px, y + h, -1.1, 1.4, i);
          item(c, px, y, -0.74, 1.2, i + 1);
        });
        const y2 = plinth(c, x - s * 0.62, -1.0, 0.55, 0.15, 0.55, st.accent);
        figure(c, x - s * 0.62, y2, -1.0, -s * 0.3, s > 0, s > 0 ? 2 : 1);
        const y3 = plinth(c, x - s * 0.62, -0.6, 0.4, 0.5, 0.25, st.accent); item(c, x - s * 0.62, y3, -0.6, 1.2, 0);
        for (let i = 0; i < 6; i++) globe(x + ((i % 3) - 1) * 0.4, 1.95 + ((i * 2) % 3) * 0.2, -0.8 - Math.floor(i / 3) * 0.45);
        yield;
      }
      for (let i = 0; i < 5; i++) globe(-1.2 + i * 0.6, 2.3 + (i % 2) * 0.2, -c.D * 0.6);
      for (const x of islands(c)) display(c, x, midZ(c) - 0.4);
      rug(c, 0, midZ(c) - 0.6, 2.4, 1.6);
      return;
    }
    for (const x of windows(c)) {
      if (st.framed) backdrop(c, x, -1.6, 1.7, 2.3);
      for (let i = 0; i < 3; i++) {
        const q = x + (i - 1) * 0.55, y = plinth(c, q, -0.9 - (i % 2) * 0.2, 0.45, 0.55 + (i % 2) * 0.45 + i * 0.1, 0.45, i === 1 ? 0xcfc7ba : st.accent);
        c.d.push(q, y, -0.9 - (i % 2) * 0.2, 0.5, 0, 0, 1.3); c.f?.push(q, y, -0.9 - (i % 2) * 0.2, 0.5, 0, 0, 1.3);
        item(c, 0, 0, 0); c.d.pop(); c.f?.pop();
      }
    }
    for (const x of c.walk ? [-2.3, 2.3] : [-1, 1]) {
      c.a.use(S(st.accent, 0.8, P.fabric)).lathe(x, 0, midZ(c), [[0.33, 0], [0.37, 0.1], [0.38, 0.36], [0.33, 0.44], [0, 0.46]], 16, true);
      solid(c, x, midZ(c), 0.36, 0.36);
    }
  },
  *jewellery(c) {
    const { a, d, r, st, X, D } = c;
    const n = Math.max(3, Math.floor(X));
    for (let j = 0; j < n; j++) {
      const x = -X + 0.6 + ((j + 0.5) * (2 * X - 1.2)) / n;
      if (j % 2) yield;
      a.use(S(st.accent, 0.4, P.wood)).box(x - 0.5, 0, -D, x + 0.5, 0.95, -D + 0.4, 'zy');
      a.box(x - 0.5, 2.15, -D, x + 0.5, 2.3, -D + 0.4, 'z');
      for (const s of [-0.47, 0.47]) a.box(x + s - 0.03, 0.95, -D, x + s + 0.03, 2.15, -D + 0.4, 'zyY');
      a.use(S(0xe6d8c0, 0.6, 0, 0, 0.55)); face(a, [x - 0.44, 0.95, -D + 0.03], [x + 0.44, 0.95, -D + 0.03], [x + 0.44, 2.15, -D + 0.03], [x - 0.44, 2.15, -D + 0.03], [0, 0, 1]);
      a.use(S(st.trim, 0.3, P.metal, 1)).box(x - 0.44, 1.55, -D, x + 0.44, 1.57, -D + 0.35, 'z');
      both(c, (b) => props.bust(b, x, 0.95, -D + 0.2, r.pick(st.pal)), (b) => b.use(S(0x3a302a, 0.8)).lathe(x, 0.95, -D + 0.2, [[0.08, 0], [0.14, 0.22], [0, 0.4]], 5));
      for (const q of [-0.2, 0, 0.2]) props.watch(d, x + q, 1.57, -D + 0.2, r.pick(st.pal));
      a.use(c.glow).box(x - 0.4, 2.12, -D + 0.1, x + 0.4, 2.15, -D + 0.3);
    }
    for (const x of windows(c)) {
      // dressed jewellery window: lit back panel, three cases and a low tray
      backdrop(c, x, -1.7, 1.8, 2.4);
      [-0.6, 0, 0.6].forEach((o, i) => { const h = i === 1 ? 1.15 : 0.85, z = i === 1 ? -1.1 : -0.85; plinth(c, x + o, z, 0.46, h, 0.46, i === 1 ? st.accent : 0xcfc7ba); both(c, (b) => props.bust(b, x + o, h, z, st.pal[i % st.pal.length], 1.1), (b) => b.use(S(0x3a302a, 0.8)).lathe(x + o, h, z, [[0.1, 0], [0.15, 0.25], [0, 0.45]], 5)); c.g.box(x + o - 0.22, h, z - 0.22, x + o + 0.22, h + 0.55, z + 0.22, 'y'); });
    }
    each(Math.max(2, Math.floor(X / 1.6)), X - 0.8, (x) => { if (!c.walk || Math.abs(x) > 2.4) vitrine(c, x, -Math.max(D * 0.62, 1.9), 1.3); });
  },
  *beauty(c) {
    const { X } = c;
    yield* shelves(c, -X + 0.6, X - 0.6, 4);
    for (const x of windows(c)) {
      plinth(c, x, -0.9, 1.2, 0.9, 0.5);
      for (let i = 0; i < 4; i++) item(c, x - 0.42 + i * 0.28, 0.9, -0.9 + (i % 2) * 0.12, 1.3, i);
    }
    for (const cx of c.walk ? [-2.5, 2.5] : [0]) {
      plinth(c, cx, midZ(c), 1.2, 0.9, 0.6, 0xcfcac2);
      for (let i = 0; i < 8; i++) item(c, cx - 0.42 + (i % 4) * 0.28, 0.9, midZ(c) + (i < 4 ? -0.13 : 0.13), 1, i);
    }
  },
  *cafe(c) {
    const { a, d, r, st, X, D } = c, zc = -D + 1.5;
    yield* shelves(c, -X + 0.6, X - 0.6, 4);
    a.use(S(st.accent, 0.5, P.wood)); rbox(a, -X * 0.6, 0, zc - 0.3, X * 0.6, 1.0, zc + 0.3, 0.02);
    a.use(S(0xc8c0b4, 0.25, P.marble)).box(-X * 0.6 - 0.05, 1.0, zc - 0.33, X * 0.6 + 0.05, 1.05, zc + 0.35);
    solid(c, 0, zc, X * 0.6, 0.32);
    a.use(S(0xa8a8a8, 0.3, P.metal, 1)); slabBox(a, -1.2, 1.05, zc - 0.05, 0.7, 0.42, 0.4);
    // pastry case
    for (let i = 0; i < 10; i++) { d.use(S(r.pick([0xc08040, 0x6a3a24, 0xd8a0a0, 0xe0c890]), 0.6)); blob(d, 0.2 + (i % 5) * 0.28, 1.1, zc + (i < 5 ? -0.1 : 0.1), 0.09, 0.05, 0.09, 8, 4); }
    c.g.box(0, 1.05, zc - 0.25, 1.55, 1.4, zc + 0.25, 'y');
    for (const x of windows(c)) diningSet(c, x, -1.4);
    each(Math.floor(X), X * 0.6, (x) => pendant(c, x, 2.2, zc));
  },
  *tea(c) {
    const { a, d, st, X, D, Hc, g } = c, brass = S(0xc8a458, 0.3, P.metal, 1), dark = S(st.accent, 0.4, P.wood), keep = g.light;
    const glassOn = () => { g.light = [0, 0.08, 1.0, 0.2]; };
    // grey-brown paving, lectern and a rope line on brass posts outside
    if (c.walk) {
      a.light = [0, 1, 1.4, 0.3];
      a.use(S(0x4e4842, 0.45, P.paving)); face(a, [-X - 0.5, 0.016, 2.6], [X + 0.5, 0.016, 2.6], [X + 0.5, 0.016, 0], [-X - 0.5, 0.016, 0], [0, 1, 0], [-X, 2.6, X, 0]);
      const lx = c.open + 0.45;
      a.use(dark); slabBox(a, lx, 0, 0.45, 0.5, 0.06, 0.4); slabBox(a, lx, 0.06, 0.45, 0.16, 1.0, 0.12); slabBox(a, lx, 1.06, 0.45, 0.5, 0.6, 0.06, 0.01);
      a.use(S(0xcfc4ae, 0.8)).box(lx - 0.2, 1.12, 0.48, lx + 0.2, 1.6, 0.485, 'z');
      a.use(S(0x4a3a2c, 0.8)); for (let i = 0; i < 7; i++) a.box(lx - 0.14, 1.18 + i * 0.055, 0.485, lx + (i % 3 ? 0.08 : 0.14), 1.2 + i * 0.055, 0.49, 'z');
      solid(c, lx, 0.45, 0.25, 0.2);
      for (let i = 0; i < 3; i++) {
        const q = -c.open - 0.5 - i * 1.3;
        a.use(brass).lathe(q, 0, 0.7, [[0.16, 0], [0.15, 0.03], [0.03, 0.05], [0.03, 0.92], [0.045, 0.95], [0, 0.99]], 10);
        if (i) { a.use(S(0x6a1420, 0.8, P.fabric)); limb(a, [0, 1, 2, 3, 4, 5, 6].map((j) => [q + (j / 6) * 1.3, 0.92 - 0.3 * Math.sin((j / 6) * Math.PI), 0.7, 0.018]), 5); }
      }
      solid(c, -c.open - 1.8, 0.7, 1.4, 0.12);
      a.light = c.L(1.7, 0.92);
    }
    yield* shelves(c, -X + 0.6, X - 0.6, 6, undefined, 0.22);
    const cols = [0xc8a040, 0x3e5a4a, 0x8a3a2a, 0xb08a40, 0x3a4a60, 0xc8a040];
    const goods = (x: number, y: number, z: number, i: number) => {
      const col = cols[i % cols.length];
      if (i % 3 === 0) props.tin(d, x, y, z, col, 1.1); else if (i % 3 === 1) props.giftBox(d, x, y, z, 0.2, 0.16, col); else { props.tin(d, x - 0.06, y, z, col, 0.8); props.tin(d, x + 0.07, y, z + 0.03, col, 0.7); }
    };
    // curved glass cabinets flanking the entrance, bowed toward the aisle
    const Hd = Hc - 0.25;
    for (const s of [-1, 1]) {
      yield;
      const R = 0.9, cx = s * (c.open + R), cz = -c.ins - 0.05 - R;
      const path = (o: number): [number, number][] => {
        const p: [number, number][] = [[s * X, cz + R + o]];
        for (let i = 0; i <= 8; i++) { const t = (i / 8) * Math.PI / 2; p.push([cx - s * (R + o) * Math.sin(t), cz + (R + o) * Math.cos(t)]); }
        p.push([cx - s * (R + o), cz - 0.7]); return p;
      };
      const strip = (b: Batch, o: number, y0: number, y1: number, n = 1) => { const p = path(o); for (let i = 0; i < p.length - 1; i++) { const [u, v] = [p[i], p[i + 1]]; face(b, [u[0], y0, u[1]], [v[0], y0, v[1]], [v[0], y1, v[1]], [u[0], y1, u[1]], [n * s * (v[1] - u[1]), 0, -n * s * (v[0] - u[0])]); } };
      const shelf = (y: number, dep: number) => { const p = path(0), q = path(-dep); for (let i = 0; i < p.length - 1; i++) for (const n of [1, -1]) face(a, [p[i][0], y, p[i][1]], [p[i + 1][0], y, p[i + 1][1]], [q[i + 1][0], y, q[i + 1][1]], [q[i][0], y, q[i][1]], [0, n, 0]); };
      glassOn(); strip(g, 0, 0, Hd); g.light = keep;
      a.use(dark); strip(a, 0.005, 0, 0.4); strip(a, -0.4, 0, 0.4, -1); shelf(0.4, 0.4);
      a.use(brass); for (const y of [0.4, 0.9, 1.4, 1.9, 2.4]) { strip(a, 0.01, y - 0.03, y + 0.01); if (y > 0.5) shelf(y, 0.36); }
      strip(a, 0.01, Hd - 0.06, Hd);
      const p = path(0);
      for (const [u, v] of [p[1], p[5], p[9], p[10]]) a.box(u - 0.02, 0, v - 0.02, u + 0.02, Hd, v + 0.02, 'yY');
      const len = X - Math.abs(cx), n = Math.floor(len / 0.36);
      for (let x = 1; x < 4; x++) a.box(cx + s * (len * x) / 4 - 0.02, 0, cz + R - 0.02, cx + s * (len * x) / 4 + 0.02, Hd, cz + R + 0.02, 'yY');
      const mid = path(-0.18);
      for (let j = 0; j < 4; j++) {
        const y = 0.4 + j * 0.5;
        for (let i = 0; i < n; i++) if ((i + j * 2) % 5 !== 4) goods(cx + s * (0.2 + i * 0.36), y, cz + R - 0.18, Math.floor(i / 3) + j + (s > 0 ? 2 : 0));
        for (const i of [3, 7, 10]) goods(mid[i][0], y, mid[i][1] + (i === 10 ? 0.3 : 0), i + j);
        c.f?.use(S(cols[j], 0.5)).box(Math.min(cx, s * X), y, cz + R - 0.26, Math.max(cx, s * X), y + 0.16, cz + R - 0.1, 'y');
        yield;
      }
      solid(c, s * (c.open + X) / 2, cz + 0.1, (X - c.open) / 2, R - 0.1);
    }
    // central display table with a tiered stand
    const table = (x: number, z: number, w: number, k: number) => {
      a.use(dark); rbox(a, x - w / 2, 0.74, z - 0.4, x + w / 2, 0.82, z + 0.4, 0.015, true);
      for (const i of [-1, 1]) for (const j of [-1, 1]) a.cube(x + i * (w / 2 - 0.08), 0, z + j * 0.32, 0.06, 0.74, 0.06, 'yY');
      slabBox(a, x, 0.82, z, w * 0.6, 0.25, 0.3); a.use(brass).box(x - w / 2, 0.8, z - 0.405, x + w / 2, 0.815, z + 0.405, 'yY');
      for (let i = 0; i < 5; i++) for (const j of [-1, 1]) goods(x + (i - 2) * (w / 5.5), 0.82, z + j * 0.28, k + j + (i >> 1));
      for (let i = 0; i < 3; i++) goods(x + (i - 1) * 0.28, 1.07, z, k + 3);
      c.f?.use(S(cols[k % 6], 0.5)).cube(x, 0.82, z, w * 0.8, 0.2, 0.6, 'y');
      solid(c, x, z, w / 2, 0.4);
    };
    table(0, -D + 1.35, 1.8, 0); table(-3.6, -D + 1.5, 1.6, 2); table(3.6, -D + 1.5, 1.6, 4);
    if (c.walk) c.res.spots.push({ x: -2.4, z: -D + 1.5, fx: -3.6, fz: -D + 1.5, pose: 'browse' });
    // coffered ceiling with lit coves
    const nx = 6, nz = 2, cw = (2 * X) / nx, cd = (D - c.ins) / nz;
    for (let i = 0; i <= nx; i++) { const x = -X + i * cw; a.use(dark).box(x - 0.12, Hc - 0.3, -D, x + 0.12, Hc, -c.ins, 'YzZ'); }
    for (let j = 0; j <= nz; j++) { const z = -c.ins - j * cd; a.use(dark).box(-X, Hc - 0.3, z - 0.12, X, Hc, z + 0.12, 'YxX'); }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = -X + i * cw + 0.12, x1 = x0 + cw - 0.24, z1 = -c.ins - j * cd - 0.12, z0 = z1 - cd + 0.24;
      a.use(S(0x8a6a40, 0.5, 0, 0, 0.18)); face(a, [x0, Hc - 0.02, z0], [x1, Hc - 0.02, z0], [x1, Hc - 0.02, z1], [x0, Hc - 0.02, z1], [0, -1, 0]);
      a.use(S(0xffc880, 0.5, 0, 0, 2));
      a.box(x0, Hc - 0.2, z0, x1, Hc - 0.16, z0 + 0.03); a.box(x0, Hc - 0.2, z1 - 0.03, x1, Hc - 0.16, z1); a.box(x0, Hc - 0.2, z0, x0 + 0.03, Hc - 0.16, z1); a.box(x1 - 0.03, Hc - 0.2, z0, x1, Hc - 0.16, z1);
    }
    // hanging emblem over the aisle
    const em = c.signs.panel('salon-emblem', 192, 192, (q, w, h) => {
      q.fillStyle = '#1c1612'; q.fillRect(0, 0, w, h); q.strokeStyle = '#d8b060'; q.lineWidth = 6; q.strokeRect(8, 8, w - 16, h - 16);
      q.lineWidth = 4; q.beginPath(); q.ellipse(w / 2, h / 2, 72, 56, 0, 0, 7); q.stroke();
      q.fillStyle = '#e8c878'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '700 44px Georgia, serif'; q.fillText('TWG', w / 2, h / 2 - 8); q.font = '700 22px Georgia, serif'; q.fillText('TEA', w / 2, h / 2 + 26);
    });
    const ez = -2.4, ey = 2.05;
    a.use(dark).box(-0.36, ey, ez - 0.04, 0.36, ey + 0.72, ez + 0.04);
    a.use(brass); for (const s of [-0.25, 0.25]) a.box(s - 0.01, ey + 0.72, ez - 0.01, s + 0.01, Hc, ez + 0.01, 'yY');
    c.t.use(S(0xffffff, 0.5, 0, 0, 0.5)); c.t.light = c.L(1.6); decal(c.t, em.rect, 0, ey + 0.02, ez + 0.045, 0.68, 0.68);
  },
  *dining(c) {
    const { a, r, st, X, D } = c;
    yield* shelves(c, -X + 0.4, X - 0.4, 4);
    for (const x of [-X + 1.6, X - 1.6]) for (const z of D > 4 ? [-1.2, -2.6] : [-1.5]) { diningSet(c, x, z); pendant(c, x, 2.1, z); }
    // host stand and timber ceiling battens
    plinth(c, 1.0, -0.6, 0.5, 1.05, 0.4, st.accent);
    a.use(S(st.accent, 0.5, P.wood)); for (let x = -X + 0.3; x < X; x += 0.5) a.box(x - 0.03, c.Hc - 0.3, -D + 0.5, x + 0.03, c.Hc, -0.3, 'Y');
    both(c, (b) => props.planter(b, r, X - 0.4, 0, -0.6, 0.7), (b) => b.use(S(0x35501f, 0.8)).ball(X - 0.4, 0.9, -0.6, 0.3, 1.3, 5)); solid(c, X - 0.4, -0.6, 0.25, 0.25);
  },
  *gallery(c) {
    const { r, st, X, D } = c;
    each(Math.max(2, Math.floor(X / 1.4)), X - 0.5, (x, i) => art(c, x, 0.9, -D, 1.5, 1.4, i));
    for (const x of windows(c)) { plinth(c, x, -1.2, 0.6, 0.9, 0.6); c.a.use(S(r.pick(st.pal), 0.3, 0, 0.6)).lathe(x, 0.9, -1.2, [[0.12, 0], [0.25, 0.3], [0.08, 0.6], [0.18, 0.85], [0, 1.0]], 16, true); }
    if (c.walk) { props.bench(c.a, X - 2.4, 0, midZ(c), 1.6); solid(c, X - 2.4, midZ(c), 0.8, 0.3); }
  },
};
