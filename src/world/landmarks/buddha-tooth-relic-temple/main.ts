// The main block: ground storey, podium floor with the rear annex, two tall storeys and the roof pavilions.
import type { Vec2 } from '../_kit/kit';
import type { G } from './g';
import { M, clear } from './mats';
import { ABAY, APROJ, AZ, BEDS, CANOPY, CEN_Z, CZ, DOOR_F, DOOR_R, GARDEN_Y, GFZ, GRX, GRZ, GX, GZ, HALL, MAIN, MX, OVER, OX, POTS, RF, RR, TH, TX, TZ, Y, ZR, rect, sq } from './plan';
import { cap, edges, face, finial, hip, inset, pathEdges, skirt, skirtPath, union, xieshan, type Edge } from './roof';
import { balcony, bay, column, corbel, cornerSet, dougong, frieze, railing, run, type Run } from './walls';
import { plaque } from './signs';

const SX = [-1, 1];
const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
const facing = (e: Edge) => { const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1]; return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'F' : 'R') : dz < 0 ? 'E' : 'W'; };
/** The race route passes behind the temple and along Sago Lane. */
const seen = (f: string) => f === 'R' || f === 'W';
/** Stronger highlights on the faces the route sees; the front keeps its own balance. */
const hot = (f: string, light: number): Partial<Run> => (seen(f) ? { light, hot: true, brK: 2.1, eaveK: 1.5, upK: 1.1 } : {});

/** Eave light multiplier per edge. */
const eaveAt = (e: Edge) => (seen(facing(e)) ? 1.25 : 1);

function each(g: G, r: readonly Vec2[], y: number, fn: (e: Edge, len: number) => void, open = false) {
  for (const e of open ? pathEdges(r) : edges(r)) g.along(e.a, e.b, y, (len) => fn(e, len));
}
function hall(g: G, wall: readonly Vec2[], y: number, st: Run, per: (e: Edge, f: string) => Partial<Run> | null, open = false) {
  each(g, wall, y, (e, len) => {
    const o = per(e, facing(e));
    if (o) run(g, len, { ext: st.out, ...st, first: e.c0 >= 0, last: e.c1 === 0, ...o });
  }, open);
}
function corners(g: G, r: readonly Vec2[], y: number, st: Run) {
  for (const e of edges(r)) if (e.c0 > 0) cornerSet(g, e.a[0], e.a[1], y + st.h, Math.atan2(e.a[1] - e.b[1], e.b[0] - e.a[0]) - Math.PI / 4, st.br, 1.1, (st.light ?? 1) * (e.a[0] < 0 || e.a[1] < -15 ? 2.1 : 1));
}

const TALL: Run = { h: 4.4, br: 1.15, out: 1.35, sill: 1.0, head: 3.35 };
const LOW: Run = { h: 2.7, br: 0.5, out: 0.9, sill: 0.65, head: 2.1, col: 0.22 };
const SLAB1 = 0.6;

function storey(g: G, y: number, upper: boolean) {
  hall(g, MAIN, y, TALL, (e, f) => {
    const rich = f !== 'E', detail = seen(f) ? 2 : 1;
    if (e.len > 20) return { n: 7, fill: upper ? 'wwwdwww' : 'wwwwwww', light: 0.5, rich: false, detail, ...hot(f, 1.0) };
    if (e.len > 8) return { ratios: [1, 1.12, 1], light: 1.3, rich, detail, fill: f === 'E' || f === 'W' ? 'wdw' : 'www', ...hot(f, 1.4) };
    if (e.len > 6) return { ratios: [0.8, 1.4, 0.8], fill: 'dwd', light: 1.3, rich, detail, ...hot(f, 1.4) };
    return { n: 1, fill: f === 'E' || f === 'W' ? 'w' : 'd', light: 0.9, ext: 0, ...hot(f, 1.1) };
  });
  corners(g, MAIN, y, TALL);
  cap(g, M.redDark, MAIN, y + TALL.h + TALL.br + 0.1, true);
  const ey = y + Y.eave;
  if (upper) {
    const rise = 1.9, run_ = OVER + 1.5;
    skirt(g, MAIN, ey, { over: OVER, run: run_, rise, lift: 0.55, reach: 5, lightAt: eaveAt });
    return inset(MAIN, OVER - run_);
  }
  skirt(g, MAIN, ey, { over: OVER, run: OVER, rise: 0.95, lift: 0.5, reach: 5, rim: false, lightAt: eaveAt });
  each(g, MAIN, 0, (e, len) => frieze(g, len, ey + 0.5, Y.s2 - 0.7, 0.3, len / Math.max(1, Math.round(len / 3.1))));
  return [];
}

/** Band between a podium roof and the slab above. */
function neck(g: G, r: readonly Vec2[]) {
  each(g, r, 0, (_e, len) => {
    g.ao = 0.6; g.li = 0.25;
    g.front(M.cream, 0, len, Y.e0, Y.s1 - SLAB1, 0);
    if (g.lod === 0) g.strip(M.red, 0, len, Y.s1 - SLAB1 - 0.3, Y.s1 - SLAB1 - 0.1, 0, 0.06);
  });
}
const under = (g: G, len: number) => frieze(g, len, Y.skirtTop - 0.5, Y.s0 - 0.6, 0.3);

/** Podium floor: front towers, mezzanine, and the rear block with the annex. */
function podium(g: G) {
  const zr = CZ - GZ, roof = { over: 2.2, run: 2.2, rise: Y.e0rise, lift: 0.35, rim: false, light: 0.7 };
  for (const s of SX) {
    // Only the exposed faces are built: the back of each tower lies inside the hall volume.
    const zf = CZ + TZ + TH, zb = CZ + GZ, zi = RF - 0.05;
    const path: Vec2[] = s > 0 ? [[GX, zi], [GX, zf], [OX, zf], [OX, zb], [MX + 0.3, zb]] : [[-MX - 0.3, zb], [-OX, zb], [-OX, zf], [-GX, zf], [-GX, zi]];
    hall(g, path, Y.s0, LOW, (e, f) => {
      if (e.len < 3) return { n: 1, fill: 'p', ext: 0 };
      if (e.len < 6) return { n: 1, fill: 'd', light: 0.9, ext: 0, first: s < 0, last: s > 0 };
      return { n: 3, fill: f === 'F' ? 'www' : 'wdw', light: 0.9, rich: f !== 'E', detail: f === 'W' || f === 'F' ? 2 : 1, ...hot(f, 1.1) };
    }, true);
    balcony(g, path, Y.s0, 1.1, { open: true, L: 0.8, t: 0.6, corbels: 0 });
    each(g, path, 0, (e, len) => { if (e.len > 6) for (let i = 0; i < 3; i++) corbel(g, (len * (i + 0.5)) / 3, Y.s0 - 0.6, 1.1, 0.3); }, true);
    skirtPath(g, path, Y.e0, { ...roof, fine: s < 0, lightAt: eaveAt });
    each(g, path, 0, (_e, len) => {
      g.ao = 0.6; g.li = 0.25;
      g.front(M.cream, 0, len, Y.e0, Y.s1 - SLAB1, 0);
      if (g.lod === 0) g.strip(M.red, 0, len, Y.s1 - SLAB1 - 0.3, Y.s1 - SLAB1 - 0.1, 0, 0.06);
      under(g, len);
    }, true);
    // mezzanine bays between the towers
    // the ground roof carries on up to the mezzanine wall
    const my = Y.s1 - SLAB1 - 3.3, ex = GRX - 0.5;
    g.along([s * ex, CZ + s * GZ], [s * ex, CZ - s * GZ], Y.skirtTop, (len) => face(g, len, 0, 0, { run: ex - MX, rise: my - Y.skirtTop, curve: 0.3, lift: 0, lip: false, soffit: 0, light: 0.3 }));
    g.along([s * MX, CZ + s * GZ], [s * MX, CZ - s * GZ], my, (len) => {
      const H = Y.s1 - SLAB1 - my;
      run(g, len, { h: H, br: 0, n: 7, sill: 1.15, head: 0, col: 0.22, light: 0.45, fill: 'w', first: false, last: false, detail: s < 0 ? 2 : 1, ...hot(s < 0 ? 'W' : 'E', 0.55) });
      g.ao = 0.9; g.li = 0.1; g.front(M.ridgeLight, 0, len, -0.1, 0.15, 0.12);
      if (g.lod === 0) { g.li = 0.4; g.strip(M.trim, 0, len, 0.9, 1.05, 0, 0.06); }
    });
  }
  // front recess over the hall door
  g.along([-GX, RF], [GX, RF], 5.0, (len) => run(g, len, { h: Y.s1 - SLAB1 - 5.0, br: 0, n: 2, sill: 1.6, head: 3.9, light: 0.8, fill: 'd', first: false, last: false }));

  // rear block
  const rearR = union([[-OX, OX, AZ, zr - 0.01], [-ABAY, ABAY, AZ - APROJ, AZ]]);
  const mx = MX + 0.3;
  const path: Vec2[] = [[mx, zr], [OX, zr], [OX, AZ], [ABAY, AZ], [ABAY, AZ - APROJ], [-ABAY, AZ - APROJ], [-ABAY, AZ], [-OX, AZ], [-OX, zr], [-mx, zr]];
  hall(g, path, Y.s0, LOW, (e, f) => {
    if (e.len < 3) return { n: 1, fill: 'p', ext: 0 };
    const rich = seen(f), detail = rich ? 2 : 1;
    if (e.len > 15) return { n: Math.round(e.len / 3.0), fill: 'wdwwwdw', rich, detail, light: 0.9, ...hot(f, 1.15) };
    if (e.len > 10) return { n: 3, fill: 'd', sill: 0.1, rich, detail, light: 1.2, ...hot(f, 1.3) };
    return { n: 2, fill: e.a[0] > 0 ? 'wd' : 'dw', rich, detail, light: 1.0, ...hot(f, 1.2) };
  }, true);
  corners(g, rearR, Y.s0, LOW);
  each(g, path, 0, (_e, len) => under(g, len), true);
  balcony(g, path, Y.s0, 1.1, { open: true, L: 0.8, t: 0.6 });
  skirt(g, rearR, Y.e0, { ...roof, capTop: M.deck, light: 0.8, fine: true, lightAt: eaveAt });
  for (const s of SX) neck(g, sq(s * TX, CZ - TZ, TH));
  g.along([GX, RR], [-GX, RR], 0, (len) => g.front(M.cream, 0, len, Y.e0, Y.s1, 0));
  annexTop(g);
}

/** Air-handling unit with fan cowls. */
function plantUnit(g: G, x: number, y: number, z: number, w: number, d: number) {
  g.ao = 0.85; g.li = 0.05;
  g.box(M.plant, x - w / 2, x + w / 2, y, y + 1.0, z - d / 2, z + d / 2, 'b');
  if (g.lod > 0) return;
  for (const k of SX) {
    const fx = x + (k * w) / 4;
    g.cyl(M.metal, fx, z, y + 1.0, y + 1.15, 0.38, 10);
    g.cyl(M.fan, fx, z, y + 1.15, y + 1.17, 0.38, 10, 0.01);
  }
  g.front(M.vent, x - w / 2 + 0.1, x + w / 2 - 0.1, y + 0.15, y + 0.85, z + d / 2 + 0.02);
}

function annexTop(g: G) {
  const y = Y.e0 + Y.e0rise, z0 = AZ + 0.5, z1 = ZR - 0.3, hx = 5.0, H = 3.5;
  // walled light wells either side of the tea hall
  for (const s of SX) {
    const [a, b] = s > 0 ? [hx + 0.05, OX - 0.4] : [-OX + 0.4, -hx - 0.05];
    const r = rect(a, b, z0 + 0.3, z1);
    hall(g, r, y, { h: H, br: 0.3, out: 0.4, sill: 0.55, head: 2.6, col: 0.18, light: 0.5 }, (e, f) => ({ n: Math.max(1, Math.round(e.len / 2.1)), fill: 'v', detail: seen(f) ? 2 : 0 }));
    const top = skirt(g, r, y + H + 0.35, { over: 0.6, run: 1.1, rise: 0.4, lift: 0.1, light: 0.5, rim: false });
    // tall flat parapet above the skirt
    const yt = y + H + 0.75, yp = yt + 0.7, yb = yt - 1.6, inner = inset(top, -0.3);
    for (const e of edges(top)) g.along(e.a, e.b, 0, (len) => {
      g.ao = 1; g.li = 0.05;
      g.front(M.mortar, 0, len, yt - 0.1, yp, 0);
      g.flat(M.ridgeLight, -0.05, len + 0.05, -0.35, 0.05, yp);
    });
    for (const e of edges(inner)) g.along(e.b, e.a, 0, (len) => { g.ao = 0.6; g.li = 0.1; g.front(M.mortar, 0, len, yb, yp, 0); });
    cap(g, M.deck, inner, yb);
    const cx = (a + b) / 2, cz = (z0 + z1) / 2;
    if (g.lod < 2) {
      plantUnit(g, cx, yb, cz - 1.5, 2.0, 1.2);
      if (g.lod === 0) {
        g.ao = 0.8; g.li = 0.05;
        g.box(M.metal, cx - 0.3, cx + 0.3, yb + 0.2, yb + 0.7, cz - 1.0, cz + 2.5, 'b');
      }
    }
  }
  const tz0 = AZ - 0.3, tz1 = ZR - 4.4, tx = 4.5, r = rect(-tx, tx, tz0, tz1);
  // the tea hall stands on the annex roof, its front over the projecting bays
  g.ao = 0.9; g.li = 0.5;
  g.box(M.slab, -tx - 0.6, tx + 0.6, y - 0.4, y + 0.3, tz0 - 1.0, z0 + 1, '');
  if (g.lod < 2) each(g, [[tx + 0.45, z0 + 0.3], [tx + 0.45, tz0 - 0.85], [-tx - 0.45, tz0 - 0.85], [-tx - 0.45, z0 + 0.3]], y + 0.3, (_e, len) => railing(g, 0, len, 0, 0, 0.9), true);
  for (const s of SX) { g.ao = 0.8; g.li = 0.3; g.box(M.redDark, s > 0 ? tx : -hx - 0.05, s > 0 ? hx + 0.05 : -tx, y, y + 3.3, z0 + 0.4, tz1, 'b'); }
  const fy = y + 0.3, st: Run = { h: 3.45, br: 0.8, out: 1.2, sill: 0.15, head: 2.9, rich: true, light: 1.1 };
  hall(g, r, fy, st, (_e, f) => ({ n: 3, ratios: f === 'R' ? [1, 1.6, 1] : undefined, fill: 'ccc', detail: f === 'R' ? 2 : 1, ...hot(f, 1.3) }));
  corners(g, r, fy, st);
  cap(g, M.redDark, r, fy + st.h + st.br + 0.1, true);
  xieshan(g, 0, (tz0 + tz1) / 2, fy + 4.35, tx + 2.6, (tz1 - tz0) / 2 + 2.2, { rise: 2.7, curve: 0.5, lift: 0.5, reach: 5, chiwen: 1.2, split: 0.62, soffit: 2.4, fine: true });
}

function pavilion(g: G, cx: number, cz: number) {
  const h = 2.35, r = sq(cx, cz, h), y = Y.roof - 0.4;
  each(g, r, y, (_e, len) => {
    const H = Y.pav - y - 0.5;
    g.ao = 0.85; g.li = 0.3;
    g.front(M.cream, 0, len, -0.5, 0, 0);
    bay(g, 0, len, 'w', { h: H, br: 1.0, sill: 0.95, head: 0, col: 0.75, detail: 0 }, 0.15);
    if (g.lod < 2) {
      column(g, 0, 0.03, 0, H, 0.24, 0.2);
      for (const x of [0, len / 2]) dougong(g, x, H - 0.2, 0.05, 0.8, 1.1, 0.2, false, 0.9);
      g.ao = 0.6; g.li = 0.4;
      g.box(M.red, -1.2, len + 1.2, H + 0.5, H + 0.8, 0.95, 1.25, 'kt');
    }
  });
  cap(g, M.redDark, r, Y.pav + 0.6, true);
  hip(g, cx, cz, Y.pav, h + 2.45, h + 2.45, { rise: Y.pavTop - Y.pav, lift: 0.65, reach: 4.8, curve: 0.75, soffit: 2.5, light: 0.3 });
  finial(g, cx, Y.pavTop, cz, Y.finial - Y.pavTop);
}

function rooftop(g: G, top: Vec2[]) {
  const yt = Y.s2 + Y.eave + 1.9, floor = GARDEN_Y;
  const inner = inset(top, -0.5);
  // parapet and sunken garden
  each(g, top, yt, (_e, len) => {
    g.ao = 1; g.li = 0.05;
    g.flat(M.ridgeLight, -0.5, len + 0.5, -0.5, 0, 0.05);
  });
  for (const e of edges(inner)) g.along(e.b, e.a, 0, (len) => { g.ao = 0.7; g.li = 0.2; g.front(M.red, 0, len, floor, yt, 0); });
  cap(g, M.granite, inner, floor);
  // galleries along the long sides
  const gal: Run = { h: 1.55, br: 0.3, out: 0.5, sill: 0.75, head: 0, col: 0.18, light: 0.3, fill: 'w', detail: 0 };
  for (const s of SX) {
    const xo = s * (MX - 0.9), xi = s * (MX - 3.0), [a, b] = s > 0 ? [xi, xo] : [xo, xi];
    const r = rect(a, b, CZ - GZ - 3, CZ + GZ + 3), y = yt - 0.6;
    each(g, r, y, (e, len) => {
      g.ao = 0.7; g.li = 0.2; g.front(M.redDark, 0, len, floor - y, 0, 0);
      if (e.len < 10) { g.front(M.red, 0, len, 0, gal.h + 0.6, 0); return; }
      run(g, len, { ...gal, n: 10 });
    });
    hip(g, (a + b) / 2, CZ, y + gal.h + 0.25, (b - a) / 2 + 1.1, GZ + 3.5, { rise: 1.2, lift: 0.2, light: 0.3, soffit: 1.1, run: (b - a) / 2 + 1.08 });
  }
  for (const sx of SX) for (const sz of SX) {
    pavilion(g, sx * TX, CZ + sz * TZ);
    g.ao = 0.7; g.li = 0.2;
    g.box(M.redDark, sx * TX - 2.3, sx * TX + 2.3, floor, Y.roof - 0.8, CZ + sz * TZ - 2.3, CZ + sz * TZ + 2.3, 'tb');
  }
  for (const sz of SX) {
    const z = sz > 0 ? RF - 2.4 : RR + 2.4, r = rect(-TX, TX, z - 1.0, z + 1.0), y = yt - 0.6;
    each(g, r, y, (_e, len) => {
      if (len < 5) return;
      g.ao = 0.7; g.li = 0.2; g.front(M.redDark, 0, len, floor - y, 0, 0);
      run(g, len, { ...gal, n: 6 });
    });
    hip(g, 0, z, y + 1.8, TX, 2.1, { rise: 1.15, lift: 0.2, light: 0.3, soffit: 1.1 });
  }
  // central prayer-wheel pavilion with two tiers
  const cz = CEN_Z, h = 3.9, r = sq(0, cz, h);
  g.ao = 0.9; g.li = 0.3;
  g.box(M.stone, -h - 0.8, h + 0.8, floor, floor + 0.9, cz - h - 0.8, cz + h + 0.8, 'b');
  const y0 = floor + 0.9;
  if (g.lod === 0) for (const s of SX) for (let k = 0; k < 3; k++) {
    const d = h + 0.8 + (3 - k) * 0.3, [a, b] = s > 0 ? [cz + h + 0.8, cz + d] : [cz - d, cz - h - 0.8];
    g.box(M.stone, -1.3, 1.3, floor, floor + 0.22 * (k + 1), a, b, 'b');
  }
  hall(g, r, y0, { h: 2.9, br: 0.6, out: 0.9, sill: 0.7, head: 0, light: 0.5, col: 0.22 }, () => ({ n: 3, fill: 'wdw' }));
  const e1 = y0 + 3.4;
  hip(g, 0, cz, e1, h + 1.8, h + 1.8, { rise: 1.4, run: 2.9, lift: 0.4, soffit: 1.9, light: 0.4 });
  const h2 = h + 1.8 - 2.9;
  each(g, sq(0, cz, h2), 0, (_e, len) => {
    g.ao = 0.7; g.li = 0.4;
    g.front(M.red, 0, len, e1 + 1.0, Y.cen + 0.8, 0);
    if (g.lod < 2) for (let i = 0; i < 4; i++) g.at(0, Y.cen - 0.6, 0, 0, () => dougong(g, (len * i) / 4, 0, 0, 0.7, 1.0, 0.4));
  });
  hip(g, 0, cz, Y.cen, h2 + 2.4, h2 + 2.4, { rise: Y.cenTop - Y.cen, lift: 0.75, reach: 5, curve: 0.75, soffit: 2.5, light: 0.35 });
  finial(g, 0, Y.cenTop, cz, Y.spire - Y.cenTop, true);
  // raised beds; the vegetation system grows the plants
  for (const [a, b, c, d] of BEDS) {
    g.ao = 0.9; g.li = 0.1;
    g.box(M.stone, a, b, floor, floor + 0.4, c, d, 'bt');
    g.flat(M.soil, a, b, c, d, floor + 0.4);
  }
  // vents tucked behind the corner pavilions
  if (g.lod < 2) for (const sx of SX) for (const sz of SX) plantUnit(g, sx * 5.2, floor, sz > 0 ? 13.5 : -12.6, 1.8, 0.9);
}

/** Ground storey with doorways into the hall. */
const FX = GX;
export const GROUND: Vec2[] = [[-GRX, GFZ], [-FX, GFZ], [-FX, DOOR_F.z], [FX, DOOR_F.z], [FX, GFZ], [GRX, GFZ], [GRX, GRZ], [-GRX, GRZ]];
const GW = 3.2; // wall height under the canopy

function groundRun(g: G, len: number, fill: string, detail: number, n?: number, route = false) {
  run(g, len, { h: GW, br: 0, n, pitch: 3.3, sill: 0.12, head: 0, col: 0.26, light: route ? 0.65 : 0.4, hot: route, fill, first: true, last: false, detail, ground: true });
  if (g.lod === 0) { g.ao = 0.8; g.li = 0.3; for (let i = 0, k = n ?? Math.max(1, Math.round(len / 3.3)); i < k; i++) g.cyl(M.stone, (len * i) / k, 0.06, 0, 0.3, 0.34, 8, 0.29, -2, 2); }
}

function doorway(g: G, len: number, w: number, h: number, depth: number, n: 'f' | 'r') {
  const c = len / 2, side = c - w / 2;
  // read from the doorway outward; the west side (right, seen from behind) carries the notices
  for (const x0 of [0, c + w / 2]) g.at(x0, 0, 0, 0, () => {
    const k = Math.max(1, Math.round(side / 3.4));
    groundRun(g, side, n === 'f' ? 'g' : x0 > 0 ? 'rsn' : 'ssg', 2, k, n === 'r');
    column(g, side, 0.06, 0, GW, 0.26, n === 'r' ? 0.7 : 0.5);
  });
  g.ao = 0.8; g.li = 0.6;
  g.box(M.redDark, c - w / 2, c + w / 2, h, Math.max(h + 0.3, GW + 0.1), -depth, 0.1, 't');
  g.side(M.red, c - w / 2, 0, h, -depth, 0, 1);
  g.side(M.red, c + w / 2, 0, h, -depth, 0, -1);
  g.flat(M.granite, c - w / 2, c + w / 2, -depth, 0.3, 0.005);
  g.light('down', n === 'r' ? 1.2 : 1.0, [c, h - 0.1, 0.8], [c, 0, 0.8]);
  if (g.lod === 0) for (const s of SX) {
    g.cbox(M.red, c + s * (w / 2 + 0.1), 0.3, 0, h, -0.1, 0.2, 'bkt');
    // opened leaves folded back inside the reveal
    const x = c + s * (w / 2 - 0.06);
    g.box(M.redDark, x - 0.05, x + 0.05, 0.02, h - 0.05, -depth, -0.05, 'b');
  }
}

/** Clerestory band and brackets between the canopy and the skirt roof. */
function upperBand(g: G, len: number, sets = true, route = false) {
  const y0 = Y.floor + GW, y1 = Y.skirtTop;
  g.ao = 0.7; g.li = route ? 0.35 : 0.3;
  g.front(M.cream, 0, len, y0, y1, 0);
  if (g.lod === 2) return;
  const n = Math.max(1, Math.round(len / 3.3));
  g.front(M.red, 0, len, Y.skirt - 0.1, y1, g.lod ? 0.1 : 0.04);
  for (let i = 0; i < n; i++) {
    const x = (len * i) / n, w = len / n;
    if (g.lod === 0) {
      g.cbox(M.red, x, 0.4, y0, Y.skirt, 0, 0.15, 'ktb');
      g.strip(M.trim, x + 0.2, x + w - 0.2, Y.skirt - 0.3, Y.skirt - 0.18, 0, 0.06);
    }
    if (sets) dougong(g, x, Y.skirt - 0.6, 0.1, 0.5, 0.7, route ? 1.3 : 0.4, false, 0.6);
    // uplight from the canopy onto the band and the skirt soffit
    if (route && sets) g.light('eave', 0.5, [x + w * 0.35, Y.canopy + 0.15, 1.6], [x + w * 0.35, Y.skirt + 0.4, 0.3], [x + w * 0.65, Y.canopy + 0.15, 1.6]);
  }
}

function ground(g: G) {
  each(g, GROUND, 0, (e, len) => {
    const f = facing(e);
    // plinth with two steps
    g.ao = 0.85; g.li = 0.4;
    const st = len > 6 ? 0.7 : 0.3;
    g.front(M.stoneDark, -st, len + st, -3, Y.floor, st);
    g.flat(M.granite, -st, len + st, 0, st, Y.floor);
    if (g.lod === 0 && len > 6) g.box(M.stone, -st - 0.35, len + st + 0.35, -0.5, Y.floor / 2, st, st + 0.35, 'kb');
    upperBand(g, len, len > 8, seen(f));
    g.push(0, Y.floor, 0);
    if (f === 'R') doorway(g, len, DOOR_R.w, DOOR_R.h, 0.8, 'r');
    else if (near(e.a[1], DOOR_F.z) && f === 'F') doorway(g, len, DOOR_F.w, DOOR_F.h, 0.45, 'f');
    else if (len < 6) run(g, len, { h: GW, br: 0, n: 1, fill: 'p', sill: 0.8, head: 2.6, light: 0.4, first: false, last: false, ground: true });
    else if (f === 'W') groundRun(g, len, 'wrswrnsrwgswrrswn', 2, undefined, true);
    else groundRun(g, len, f === 'E' ? 'rwgsrwsr' : 'rw', f === 'E' ? 1 : 2);
    g.pop();
  });
  // skirt roof
  const X = GRX, Z0 = GRZ, Z1 = GFZ, P = 0.7;
  const path: Vec2[] = [[FX, Z1], [X, Z1], [X, Z0], [ABAY, Z0], [ABAY, Z0 - P], [-ABAY, Z0 - P], [-ABAY, Z0], [-X, Z0], [-X, Z1], [-FX, Z1]];
  skirtPath(g, path, Y.skirt, { over: 2.1, run: 2.6, rise: Y.skirtTop - Y.skirt, lift: 0.3, reach: 4, soffit: 2.15, light: 0.5, fine: true, curve: 0.4, lightAt: (e) => (seen(facing(e)) ? 1.7 : 1) });
  // close the open ends at the front recess
  for (const s of SX) {
    g.ao = 0.7; g.li = 0.3;
    g.side(M.redDark, s * FX, Y.skirt - 0.4, Y.skirtTop, Z1 - 0.5, Z1 + 2.1, -s);
  }
  // deck around the hall volume only
  {
    const dy = Y.skirtTop - 0.03, X0 = GRX - 0.4, hx = HALL.x + 0.05;
    g.ao = 0.9; g.li = 0.1;
    g.flat(M.deck, -X0, X0, GRZ + 0.4, HALL.z0 - 0.05, dy);
    g.flat(M.deck, -X0, -hx, HALL.z0 - 0.05, GFZ - 0.4, dy);
    g.flat(M.deck, hx, X0, HALL.z0 - 0.05, GFZ - 0.4, dy);
    for (const s of SX) g.flat(M.deck, s > 0 ? FX + 0.4 : -hx, s > 0 ? hx : -FX - 0.4, HALL.z1 + 0.05, GFZ - 0.4, dy);
  }
  canopy(g);
  site(g);
}

/** Glass canopy on a slim frame around three sides. */
function canopy(g: G) {
  const X = GRX, Z0 = GRZ, Z1 = GFZ, D = CANOPY;
  const cpath: Vec2[] = [[X, Z1 - 1], [X, Z0], [-X, Z0], [-X, Z1 - 2]];
  for (const e of pathEdges(cpath)) g.along(e.a, e.b, Y.canopy, (len) => {
    const a = -e.c0 * D, b = len + e.c1 * D;
    g.ao = 0.9; g.li = 0.5;
    g.box(M.frameRed, a, b, -0.16, 0, D - 0.1, D, '');
    if (g.lod === 2) { g.flat(M.mortar, a, b, 0, D, -0.05); return; }
    g.box(M.redDark, 0, len, -0.22, 0.02, 0, 0.3, 'kt');
    g.box(M.frameRed, a / 2, len + (b - len) / 2, -0.1, 0, D / 2 - 0.04, D / 2 + 0.04, 't');
    const n = Math.round(len / 1.65);
    // one downlight every 3.3 m on the route sides
    const route = seen(facing(e)), every = route ? 2 : 4;
    for (let i = 0; i < n; i += every) {
      const x = (len * i) / n + 0.82, k = 0.8 + 0.3 * ((i * 7) % 5) / 4;
      if (route) g.light('walk', k, [x, -0.2, 1.1], [x, -2.6, 0.2]);
      else g.light('down', k, [x, -0.2, 1.1], [x, -3.5, 0.5]);
    }
    for (let i = 0; i <= n; i += g.lod ? 2 : 1) {
      const x = (len * i) / n;
      g.ao = 0.85; g.li = route ? 0.9 : i % 4 < 2 ? 0.6 : 0.3;
      g.box(M.frameRed, x - 0.04, x + 0.04, -0.16, 0, 0.3, D - 0.1, 'kft');
      if (g.lod === 0 && i % 2 === 0) {
        // knee brace
        g.kit((m) => m.beam(M.frameRed, [x, -0.75, 0.1], [x, -0.12, 1.1], 0.08));
        if (i < n && i % every === 0) {
          g.li = route ? 1.4 : 0.8;
          // on the route sides the fitting hangs as a small box, so it reads from the road
          if (route) g.box(M.lamp, x + 0.7, x + 0.94, -0.2, -0.1, 0.98, 1.22, 't');
          else g.flat(M.lamp, x + 0.72, x + 0.92, 1.0, 1.2, -0.13, false);
        }
      }
      if (i < n) g.more('high', (d) => {
        d.cbox(M.frameRed, x, 0.14, -0.2, 0.02, D, D + 0.04, 'k');
        d.box(M.frameRed, x, x + len / n, -0.08, -0.02, D * 0.75, D * 0.75 + 0.05, 'tlr');
      });
    }
    g.ao = 0.9; g.li = 0.3;
    g.quad(g.lod ? M.mortar : clear, [a, -0.03, D], [b, -0.03, D], [len, -0.03, 0.3], [0, -0.03, 0.3]);
  });
}

/** Paving, kerbs, drains and planters on the site. */
function site(g: G) {
  if (g.lod === 2) return;
  const y = 0.16, X = 15.5, Z0 = -38.7, Z1 = 27.1;
  g.ao = 0.95; g.li = 0.3;
  const slab = (a: number, b: number, c: number, d: number) => {
    g.flat(M.granite, a, b, c, d, y);
    g.box(M.stoneDark, a, b, -0.6, y, c, d, 'tb');
  };
  slab(-X, X, Z0, GRZ); slab(-X, -GRX, GRZ, Z1); slab(GRX, X, GRZ, Z1);
  if (g.lod > 0) return;
  // kerb and drainage channel
  g.li = 0.2;
  g.flat(M.stoneDark, -X, X, Z0, Z0 + 0.3, y + 0.015);
  for (const s of SX) {
    const [a, b] = s > 0 ? [X - 0.3, X] : [-X, -X + 0.3];
    g.flat(M.stoneDark, a, b, Z0 + 0.3, Z1, y + 0.015);
    g.flat(M.stoneDark, s * (GRX + 1.9) - 0.1, s * (GRX + 1.9) + 0.1, GRZ - 1.9, GFZ, y + 0.012);
  }
  g.flat(M.stoneDark, -GRX - 2.0, GRX + 2.0, GRZ - 2.1, GRZ - 1.9, y + 0.012);
  for (const [x, z] of POTS) {
    g.ao = 0.85; g.li = 0.4;
    g.lathe(M.stone, x, 0.15, z, [[0.32, 0], [0.45, 0.5], [0.48, 0.52], [0.48, 0.6], [0.42, 0.61]], 10);
    g.cyl(M.soil, x, z, 0.72, 0.74, 0.42, 10, 0.01);
  }
}

export function mainBlock(g: G) {
  ground(g); podium(g);
  balcony(g, MAIN, Y.s1, 1.3, { t: SLAB1 });
  storey(g, Y.s1, false);
  balcony(g, MAIN, Y.s2, 1.35);
  const top = storey(g, Y.s2, true);
  rooftop(g, top);
  plaque(g, 1, 0, Y.s2 + 4.6, RF + 1.7, 0, 2.5);
  plaque(g, 2, 0, Y.s1 + 4.6, RF + 1.7, 0, 2.5);
  plaque(g, 3, 0, Y.floor + 4.25, DOOR_F.z + 0.4, 0, 2.4);
}
