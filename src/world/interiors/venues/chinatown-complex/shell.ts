import { PAT, type Batch, type Surf } from '../../kit/batch';
import { arc, batten, bbox, bcube, C, decalAt, face, hang, lantern, OUT, rail, S, wall, wallFan, type Ctx } from './geo';
import { WALL, WING_END, type Front, type Span } from './front';
import * as L from './layout';
import { CP } from './patterns';

const { HALL, L2, H, ROOF, SOFFIT, WELL, ESC, STAIR, VEST, MARKET, SIDE } = L;

const RED = S(0xc8502e, 0.7, PAT.plaster);

/** Open street entrance fitted into a bay of the podium frontage. */
function portal(c: Ctx, drop: number, F: Front) {
  const { b, g } = c, R = c.sg.R, { z, top, x0, x1, gaps, bay } = F, lidY = Math.max(bay.top, top + 0.1) + 0.02, back = z + WALL;
  // Orange-red columns, lanterns and a gold-on-black name board, after the entrances of the real complex.
  b.light = g.light = OUT;
  const piers: Span[] = [];
  let at = x0;
  for (const [a, e] of gaps) { piers.push([at, a]); at = e; }
  piers.push([at, x1]);
  for (const [a, e] of piers) {
    bbox(b.use(RED), a, -0.3, z - 0.08, e, lidY, back, 0.03, false, false);
    bbox(b.use(C.granite), a - 0.015, -0.3, z - 0.095, e + 0.015, 0.3, back + 0.01, 0.02);
  }
  for (const [a, e] of gaps) {
    // The head is deep enough to hide any transom the city leaves over its door.
    b.use(S(0x15161a, 0.6, CP.paint)).box(a, top, z, e, lidY, z + 0.45, 'xX');
    const n = Math.max(1, Math.round((e - a) / 2.2));
    for (let i = 0; i < n; i++) lantern(b, a + ((i + 0.5) / n) * (e - a), top - 0.32, z - 0.3, 0.17, top);
  }
  // Ramp down to the pavement.
  b.use(S(0x6e6c68, 0.8, CP.granite));
  face(b, [x0, drop, z - 1.4], [x1, drop, z - 1.4], [x1, 0, z], [x0, 0, z], [0, 1, 0]);
  for (const [x, s] of [[x0, -1], [x1, 1]]) face(b, [x, drop - 0.3, z - 1.4], [x, drop - 0.3, z + 0.1], [x, 0, z + 0.1], [x, drop, z - 1.4], [s, 0, 0]);
  b.use(C.nose); face(b, [x0, drop * 0.93 + 0.004, z - 1.3], [x1, drop * 0.93 + 0.004, z - 1.3], [x1, drop * 0.86 + 0.004, z - 1.2], [x0, drop * 0.86 + 0.004, z - 1.2], [0, 1, 0]);
  // The name board spans the opening between the outer columns.
  const bw = Math.max(3.2, x1 - x0 - 0.5), bc = (x0 + x1) / 2, bh = Math.min(1.4, Math.max(0.85, bay.head - 0.5 - top)), bz = z - 0.42, dw = Math.min(bw - 0.3, (bh - 0.12) * 6.24);
  bbox(b.use(S(0x15161a, 0.6, CP.paint)), bc - bw / 2, top, bz, bc + bw / 2, top + bh, z, 0.02, true);
  b.use(S(0x2a2b30, 0.6, CP.paint));
  for (const y of [top, top + bh - 0.05]) b.box(bc - bw / 2, y, bz - 0.03, bc + bw / 2, y + 0.05, bz, 'Z');
  for (let x = bc - bw / 2 + 0.3; x < bc + bw / 2 - 0.2; x += 0.4) if (Math.abs(x - bc) > dw / 2 + 0.05) b.box(x - 0.012, top + 0.05, bz - 0.015, x + 0.012, top + bh - 0.05, bz, 'ZyY');
  decalAt(g, R.main, bc, top + (bh - dw / 6.24) / 2, bz, Math.PI, dw, dw / 6.24, 1.1);
  const [pa, pe] = piers[piers.length - 1];
  if (pe - pa >= 0.3) decalAt(g, R.smoke, (pa + pe) / 2, 1.3, z - 0.08, Math.PI, 0.26, 0.33, 0.2);
  // Close whatever is left of an opened bay.
  for (const [a, e] of F.fill) {
    b.use(S(0xcfc6b0, 0.8, PAT.plaster)).box(a - 0.02, -0.3, z + 0.36, e + 0.02, lidY, back, 'yY');
    b.use(C.granite).box(a, -0.3, z + 0.33, e, 0.3, z + 0.36, 'yZ');
    if (e - a > 1.3) {
      bbox(b.use(C.iron), (a + e) / 2 - 0.6, 0.85, z + 0.3, (a + e) / 2 + 0.6, 2.42, z + 0.36, 0.01);
      decalAt(g, R.dir, (a + e) / 2, 0.9, z + 0.3, Math.PI, 1.1, 1.47, 0.3);
    }
  }
  b.light = g.light = null;
}

/** Stand-in for a neighbouring eatery whose deep room would fill the market. */
function eatery(c: Ctx, F: Front, { x0, x1, z1 }: Front['rooms'][number], i: number) {
  const { b, g } = c, z0 = F.z, top = Math.max(F.bay.top, 2.6), lidY = F.bay.head, cx = (x0 + x1) / 2, w = x1 - x0, dep = z1 - z0;
  const set = c.sg.sets[[15, 1, 13, 11][i % 4]];
  b.light = g.light = [0, 1, 1.5, 0.6];
  b.use(S(0x9a968e, 0.5, PAT.tile)).floor(x0, z0, x1, z1, 0.01);
  b.use(C.slab).floor(x0, z0, x1, z1, top, 9, true);
  b.use(S(0x8a8478, 0.8)).box(x0, top, z0, x1, Math.max(lidY, top + 0.1), z0 + 0.1, 'Z');
  const grey = S(0x7c8084, 0.6, CP.paint);
  for (const [y0, y1, s] of [[0, 1.1, grey], [1.1, top, C.tile]] as [number, number, Surf][]) { b.use(s); wall(b, x1, z1, x0, z1, y0, y1); wall(b, x0, z1, x0, z0, y0, y1); wall(b, x1, z0, x1, z1, y0, y1); }
  const n = Math.max(1, Math.min(10, Math.floor((w - 1.4) / 0.8))), my = Math.min(2.5, top - 0.8);
  const mz = z1 - Math.min(1.0, dep * 0.4);
  b.use(C.salmon).box(cx - n * 0.4 - 0.2, my, mz, cx + n * 0.4 + 0.2, my + 0.6, mz + 0.1);
  for (let k = 0; k < n; k++) decalAt(g, c.sg.decals.dishes[(12 + k + i * 5) % 24], cx + (k - (n - 1) / 2) * 0.8, my + 0.06, mz, Math.PI, 0.7, 0.48, 1.2);
  decalAt(g, set.banner, cx, 1.5, z1, Math.PI, 1.8, 0.58, 1.0);
  b.use(C.steel).box(x0 + 0.5, 0, z1 - 0.9, x1 - Math.min(1.8, w * 0.25), 0.95, z1 - 0.3, 'yZ');
  for (const x of [cx - w * 0.22, cx + w * 0.15]) b.use(C.steel).cyl(x, 0.95, z1 - 0.6, 0.2, 0.35, 10);
  b.use(C.tube).box(x0 + 0.8, top - 0.07, z0 + dep * 0.35, x1 - 0.8, top - 0.02, z0 + dep * 0.35 + 0.1);
  const m = dep > 2.8 ? Math.max(1, Math.floor(w / 2.2)) : 0;
  for (let k = 0; k < m; k++) {
    const x = x0 + ((k + 0.5) / m) * w, tz = z0 + 1.1;
    b.use(S(0xd8d6d0, 0.4, CP.laminate)).cyl(x, 0.72, tz, 0.42, 0.04, 14); b.use(C.iron).cyl(x, 0, tz, 0.05, 0.72, 6);
    for (const s of [-1, 1]) b.use(S(0xb08a58, 0.6, PAT.wood)).cyl(x + s * 0.65, 0, tz, 0.15, 0.45, 8, 0.13);
  }
  b.light = g.light = null;
}

function ground(c: Ctx, F: Front) {
  const { b, g } = c, R = c.sg.R, { v0, v1, z, top } = F, back = z + WALL, { l0, l1, link } = F, wing = v0 < VEST.x0 - 0.01;
  for (const [a, e] of F.gaps) b.use(C.floor2).floor(a, z, e, back, 0, 20);
  b.use(C.floor2).floor(v0, back, v1, link, 0, 20).floor(MARKET.x0, MARKET.z0, MARKET.x1, MARKET.z1, 0, 20).floor(WELL.x0 - 0.1, MARKET.z1, WELL.x1 + 0.1, L.TOP, 0, 20);
  b.use(C.slab).floor(v0, z + 0.3, v1, link, SOFFIT, 20, true).floor(MARKET.x0, MARKET.z0, MARKET.x1, MARKET.z1, SOFFIT, 20, true);
  const lined = (x0: number, z0: number, x1: number, z1: number, s: Surf = C.white) => {
    b.use(C.tile); wall(b, x0, z0, x1, z1, 0, 1.2); b.use(s); wall(b, x0, z0, x1, z1, 1.2, SOFFIT);
  };
  if (wing) {
    b.use(C.floor2).floor(v0, VEST.z1, VEST.x0, WING_END, 0, 20);
    b.use(C.slab).floor(v0, VEST.z1, VEST.x0, WING_END, SOFFIT, 20, true);
    lined(v0, WING_END, v0, back); lined(VEST.x0, WING_END, v0, WING_END); lined(VEST.x0, MARKET.z1, VEST.x0, WING_END);
  } else {
    lined(VEST.x0, MARKET.z1, VEST.x0, link); lined(v0, link, l0, link); lined(v0, link, v0, back);
  }
  if (l1 > v1 + 0.01) { lined(v1, back, v1, link); lined(v1, link, l1, link); lined(l1, link, l1, VEST.z1); } else lined(v1, back, v1, VEST.z1);
  b.use(C.floor2).floor(l0, link, l1, VEST.z1, 0, 20);
  b.use(C.slab).floor(l0, link, l1, VEST.z1, SOFFIT, 20, true);
  // Inside face of the front wall.
  let at = v0;
  for (const [a, e] of F.gaps) { if (a > at + 0.01) { b.use(RED); wall(b, at, back + 0.01, a, back + 0.01, 0.3, top); } at = e; }
  if (v1 > at + 0.01) lined(at, back + 0.01, v1, back + 0.01);
  b.use(C.white); wall(b, v0, back + 0.01, v1, back + 0.01, top, SOFFIT);
  b.use(C.salmon).box(v0, top, z + 0.45, v1, top + 0.45, back + 0.08, 'xX');
  if (v1 - v0 > 3) decalAt(g, R.exit, (v0 + v1) / 2, top + 0.06, back + 0.08, 0, 0.82, 0.33, 1.2);
  // Aisle beside the escalators.
  b.use(C.floor2).floor(SIDE.x0, SIDE.z0, SIDE.x1, SIDE.z1, 0, 20);
  b.use(C.slab).floor(SIDE.x0, SIDE.z0, SIDE.x1, SIDE.z1, SOFFIT, 20, true);
  b.use(C.white);
  wall(b, SIDE.x1, SIDE.z0, SIDE.x1, SIDE.z1, 0, SOFFIT); wall(b, SIDE.x1, SIDE.z1, SIDE.x0, SIDE.z1, 0, SOFFIT); wall(b, SIDE.x0, SIDE.z1, SIDE.x0, L.TOP, 0, SOFFIT);
  b.use(C.duct).box(6.0, 3.3, SIDE.z0 - 0.8, 6.8, 3.7, SIDE.z1);
  // Round jet fan over the aisle.
  b.push(7.6, 3.5, 12, 0, Math.PI / 2); b.use(C.ductW).lathe(0, -0.6, 0, [[0.22, 0], [0.22, 1.2]], 12); b.use(C.black).lathe(0, -0.58, 0, [[0, 0], [0.22, 0]], 12); b.pop();
  for (let z = SIDE.z0; z < SIDE.z1; z += 1.5) b.use(C.dull).box(5.97, 3.27, z, 6.83, 3.7, z + 0.04, 'Y');
  for (let z = 10; z < SIDE.z1; z += 4) b.use(C.slab).box(SIDE.x0, SOFFIT - 0.5, z - 0.2, SIDE.x1, SOFFIT, z + 0.2, 'YxX');
  b.use(S(0xc8a040, 0.6, CP.paint)).tube([8.2, 3.45, MARKET.z0], [8.2, 3.45, SIDE.z1], 0.035, 6);
  b.use(C.pipe).tube([7.0, 3.75, SIDE.z0], [7.0, 3.75, SIDE.z1], 0.025, 5).tube([7.15, 3.75, SIDE.z0], [7.15, 3.75, SIDE.z1], 0.02, 5);
  for (let z = 9.5; z < SIDE.z1; z += 3) for (const x of [7.3, 5.5]) batten(b, x, 3.2, z, false, SOFFIT);
  // White pier beside the escalator with a camera on it.
  bbox(b.use(C.white), 3.4, 0, 8.6, 3.9, SOFFIT, 9.1, 0.02, false, false);
  c.col.on(0, 3.35, 8.6, 3.9, 9.1);
  bcube(c.d.use(S(0xe0ded8, 0.5)), 3.65, 3.0, 8.45, 0.12, 0.12, 0.28, 0.02, true);
  bcube(c.d.use(C.black), 3.65, 2.5, 8.55, 0.24, 0.16, 0.1, 0.01, true);
  decalAt(g, c.sg.decals.notices[3], 3.65, 1.4, 8.6, Math.PI, 0.24, 0.32);
  // Curved slab edge sweeping around the pier over the escalator.
  const white = S(0xe2e0da, 0.7, PAT.plaster), ax = 3.3, az = 10.2, q = -Math.PI / 2;
  b.use(white);
  for (const [rr, y, y1] of [[1.9, 3.1, SOFFIT], [1.6, 2.9, 3.1]]) {
    arc(b, ax, az, rr, q, 0, y, y1); wall(b, ax + rr, az + 4.5, ax + rr, az, y, y1); wall(b, ax, az + 4.5, ax + rr, az + 4.5, y, y1);
    const k = b.vert(ax, y, az, 0, -1, 0, 0, 0);
    for (let i = 0; i <= 10; i++) { const a = q * (1 - i / 10); b.vert(ax + Math.cos(a) * rr, y, az + Math.sin(a) * rr, 0, -1, 0, 0, 0); if (i) b.tri(k, k + i + 1, k + i); }
    b.floor(ax - 0.05, az, ax + rr, az + 4.5, y, 9, true);
  }
  // The same edge carried across the well mouth.
  b.box(0, 4.05, 7.6, ax, SOFFIT, WELL.z0, 'Y');
  b.use(C.white);
  if (v1 < MARKET.x1 - 0.01) wall(b, v1, MARKET.z0, MARKET.x1, MARKET.z0, 0, SOFFIT);
   wall(b, MARKET.x1, MARKET.z0, MARKET.x1, MARKET.z1, 0, SOFFIT);
  b.use(C.white).box(WELL.x0 - 0.3, 0, MARKET.z1, WELL.x0 - 0.1, SOFFIT, L.TOP);
  b.use(C.white); wall(b, WELL.x1 + 0.3, L.TOP, WELL.x0 - 0.3, L.TOP, 0, SOFFIT);
  // Beams and lights.
  for (const x of [0, 6]) b.use(C.slab).box(x - 0.2, SOFFIT - 0.5, MARKET.z0, x + 0.2, SOFFIT, MARKET.z1, 'YzZ');
  b.use(C.ductW).box(MARKET.x0, 3.7, 6.6, 6.0, 4.05, 7.4);
  // Services on the ground-floor soffit.
  for (let x = -2; x < 5.5; x += 1.5) b.use(C.dull).box(x - 0.02, 3.67, 6.57, x + 0.02, 4.05, 7.43, 'Y');
  b.use(C.pipe).tube([MARKET.x0, 3.7, 5.6], [MARKET.x1, 3.7, 5.6], 0.035, 6);
  b.use(C.pipe).tube([MARKET.x0, 3.72, 5.3], [MARKET.x1, 3.72, 5.3], 0.03, 5).tube([2.6, 3.9, VEST.z1], [2.6, 3.9, 5.3], 0.025, 5).tube([2.45, 3.92, VEST.z1], [2.45, 3.92, 5.3], 0.018, 5);
  b.use(S(0x9a9c9e, 0.55, CP.grate, 0.5)).box(MARKET.x0, 3.68, 4.4, MARKET.x1, 3.74, 4.8, 'xX');
  for (let x = -1.5; x <= 7.5; x += 3) batten(b, x, 3.25, 6.5, true, SOFFIT);
  const nb = Math.max(1, Math.round((v1 - v0) / 3));
  for (let i = 0; i < nb; i++) batten(b, v0 + ((i + 0.5) / nb) * (v1 - v0), 3.4, (back + VEST.z1) / 2, true, SOFFIT);
  if (l1 - v1 > 1.4) {
    const dx = (v1 + l1) / 2;
    b.use(C.iron).box(dx - 0.6, 0.85, link, dx + 0.6, 2.42, link + 0.05, 'z');
    decalAt(g, R.dir, dx, 0.9, link + 0.05, 0, 1.1, 1.47, 0.3);
  } else {
    const dz = Math.max(1.6, back + 0.8);
    b.use(C.iron).box(v1 - 0.05, 0.85, dz - 0.6, v1, 2.42, dz + 0.6, 'X');
    decalAt(g, R.dir, v1 - 0.05, 0.9, dz, -Math.PI / 2, 1.1, 1.47, 0.3);
  }
  hang(c, R.up, 0, 2.75, 4.3, Math.PI, 2.2, 0.41, SOFFIT, 0.6);
}

/** Side profile along z extruded across x. */
function profile(b: Batch, pts: L.P2[], x0: number, x1: number) {
  b.push(x1, 0, 0, -Math.PI / 2); b.extrude(pts, 0, x1 - x0); b.pop();
}

function escalators(c: Ctx) {
  const { b } = c, z0 = ESC.z0, z1 = z0 + ESC.flat, z2 = z1 + ESC.run, z3 = z0 + L.ELEN;
  const x0 = ESC.cx - ESC.half, x1 = ESC.cx + ESC.half;
  // Truss.
  profile(b.use(C.white), [[z1 + 0.3, -0.3], [z1 + 1.4, -0.3], [z2 + 0.4, L2 - 1.0], [z3, L2 - 1.0], [z3, L2 - 0.3], [z2, L2 - 0.3]], x0, x1);
  for (const l of L.LANES) {
    for (const [za, zb, y] of [[z0 - 0.6, z0 + 0.05, 0], [z3 - 0.05, z3 + 0.6, L2]]) {
      b.use(S(0x8a8c8e, 0.4, CP.grate, 0.6)).box(l.x - 0.55, y, za, l.x + 0.55, y + 0.012, zb, 'y');
      b.use(C.nose).box(l.x - 0.5, y, y ? za : zb - 0.06, l.x + 0.5, y + 0.016, y ? za + 0.06 : zb, 'y');
    }
    for (const s of [-1, 1]) {
      const xi = l.x + s * (ESC.lane / 2), xo = l.x + s * (ESC.lane / 2 + 0.27), [a, e] = [Math.min(xi, xo), Math.max(xi, xo)];
      // Skirt and decking.
      profile(b.use(C.steel), [[z0 + 0.3, -0.35], [z1, -0.35], [z2, L2 - 0.35], [z3 - 0.3, L2 - 0.35], [z3 - 0.3, L2 + 0.12], [z2, L2 + 0.12], [z1, 0.12], [z0 + 0.3, 0.12]], a, e);
      const xm = l.x + s * (ESC.lane / 2 + 0.1);
      // Dark solid balustrade with rounded newels and a black handrail, as in the real centre.
      const a0 = z0 + 0.75, a1 = z3 - 0.75, arc: L.P2[] = [];
      for (let i = 0; i <= 6; i++) { const t = -Math.PI / 2 + (i / 6) * Math.PI; arc.push([a1 + Math.cos(t) * 0.42, L2 + 0.53 + Math.sin(t) * 0.42]); }
      const back: L.P2[] = [];
      for (let i = 0; i <= 6; i++) { const t = Math.PI / 2 + (i / 6) * Math.PI; back.push([a0 + Math.cos(t) * 0.42, 0.53 + Math.sin(t) * 0.42]); }
      profile(b.use(S(0x5c5e62, 0.5, CP.paint, 0.1)), [[z1, 0.11], [z2, L2 + 0.11], ...arc, [z2, L2 + 0.95], [z1, 0.95], ...back], xm - 0.04, xm + 0.04);
      const hr: L.P2[] = [...back.slice(0, 5).reverse(), [z1, 0.95], [z2, L2 + 0.95], ...arc.slice(2).reverse()];
      b.use(S(0x141416, 0.45, CP.gloss));
      for (let i = 0; i < hr.length - 1; i++) b.beam([xm, hr[i][1] + 0.02, hr[i][0]], [xm, hr[i + 1][1] + 0.02, hr[i + 1][0]], 0.09, 0.05);
    }
  }
  // White cladding under the outer side, and a guard rail along it.
  profile(b.use(C.white), [[z1, 0], [z3, 0], [z3, L2 - 0.3], [z2, L2 - 0.3]], x1 - 0.05, x1);
  rail(b, [x1 + 0.12, 0, z0 + 1.2], [x1 + 0.12, 0, 7.6], C.steel, 1.0);
  c.col.on(0, x1, z0 + 1.2, x1 + 0.15, 8.6);
  // Guard rail curving out around the pier.
  let prev: [number, number, number] = [x1 + 0.12, 0, 7.6];
  for (let i = 1; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * (Math.PI / 2), p: [number, number, number] = [3.4 + Math.cos(a) * 0.8, 0, 8.6 + Math.sin(a) * 1.0]; rail(b, prev, p, C.steel, 1.0); prev = p; }
  rail(b, prev, [4.2, 0, 9.6], C.steel, 1.0); rail(b, [4.2, 0, 9.6], [x1 + 0.1, 0, 9.6], C.steel, 1.0);
  arc(b.use(C.white), 3.4, 8.6, 0.8, -Math.PI / 2, 0, 0, 0.08, 1, 6);
  c.col.on(0, x1, 8.0, 4.2, 9.6);
  // Cladding between the pair.
  profile(b.use(C.dull), [[z0 + 0.3, 0], [z1, 0], [z2, L2], [z3 - 0.3, L2], [z3 - 0.3, L2 + 0.1], [z2, L2 + 0.1], [z1, 0.1], [z0 + 0.3, 0.1]], ESC.cx - 0.05, ESC.cx + 0.05);
}

function stairs(c: Ctx) {
  const { b } = c, { x0, x1, z0, n, going, land } = STAIR, xm = (x0 + x1) / 2;
  const m0 = L.STAIR_MID, m1 = m0 + land, e = L.STAIR_END, kerb = S(0xc8c6c0, 0.4, PAT.tile), tread = S(0xa8a6a2, 0.4, CP.granite), nose = S(0xc4a040, 0.7, CP.studs);
  for (let f = 0; f < 2; f++) for (let i = 0; i < n; i++) {
    const z = z0 + f * (n * going + land) + i * going, y = (f * n + i + 1) * L.RISE;
    b.use(tread).box(x0, y - L.RISE - 0.02, z, x1, y, z + going, 'xXyZ');
    for (const [a, q] of [[x0 + 0.08, xm - 0.08], [xm + 0.08, x1 - 0.08]]) b.use(nose).box(a, y - 0.012, z - 0.004, q, y + 0.005, z + 0.045, 'xXyZ');
  }
  b.use(tread).box(x0, L2 / 2 - 0.3, m0, x1, L2 / 2, m1, 'xXzZ');
  // Tactile strips and painted arrows on the landings.
  const tact = S(0xc8a848, 0.7, CP.studs), paint = S(0xc8a030, 0.8, CP.paint);
  for (const [z, y] of [[z0 - 0.45, 0], [m0 + 0.2, L2 / 2], [m1 - 0.5, L2 / 2], [e + 0.62, L2]]) for (const [a, q] of [[x0 + 0.2, xm - 0.2], [xm + 0.2, x1 - 0.2]]) b.use(tact).floor(a, z, q, z + 0.3, y + 0.006, 4);
  for (const [z, y] of [[m0 + 0.55, L2 / 2], [e + 0.12, L2]]) for (const s of [-1, 1]) b.at(xm + s * 0.7, y + 0.008, z + 0.2, s < 0 ? 0 : Math.PI, () => {
    b.use(paint).floor(-0.035, -0.2, 0.035, 0.04, 0, 1);
    const k = b.vert(-0.11, 0, 0.04, 0, 1, 0, 0, 0); b.vert(0, 0, 0.2, 0, 1, 0, 0, 0); b.vert(0.11, 0, 0.04, 0, 1, 0, 0, 0); b.tri(k, k + 1, k + 2);
  });
  profile(b.use(C.white), [[z0, -0.1], [z0 + 0.8, -0.1], [m0 + 0.3, L2 / 2 - 0.45], [m1 + 0.3, L2 / 2 - 0.45], [e + 0.3, L2 - 0.45], [e, L2 - 0.2], [m1, L2 / 2 - 0.2], [m0, L2 / 2 - 0.2], [z0 + 0.1, -0.05]], x0, x1);
  // Low divider toward the escalator, with a rail above.
  const dv = ESC.cx - ESC.half;
  profile(b.use(kerb), [[ESC.z0 + 0.3, 0], [e, 0], [e, L2 + 0.15], [m1, L2 / 2 + 0.15], [m0, L2 / 2 + 0.15], [z0, 0.15], [ESC.z0 + 0.3, 0.15]], x1, dv);
  const line: L.P2[] = [[z0, 0], [m0, L2 / 2], [m1, L2 / 2], [e, L2]];
  for (let i = 0; i < 3; i++) {
    const [za, ya] = line[i], [zb, yb] = line[i + 1];
    b.use(C.steel).tube([xm, ya + 0.9, za], [xm, yb + 0.9, zb], 0.025, 8);
    for (const t of i === 1 ? [] : [0.05, 0.5, 0.95]) { const z = za + (zb - za) * t, y = ya + (yb - ya) * t; b.tube([xm, y - 0.1, z], [xm, y + 0.9, z], 0.022, 6); }
    rail(b, [x0 - 0.05, ya + 0.1, za], [x0 - 0.05, yb + 0.1, zb], C.steel, 0.95, 0.12);
    rail(b, [x1 + 0.08, ya + 0.15, za], [x1 + 0.08, yb + 0.15, zb], C.steel, 0.9, 0.12);
  }
  profile(b.use(kerb), [[z0, 0], [e, 0], [e, L2 + 0.1], [m1, L2 / 2 + 0.1], [m0, L2 / 2 + 0.1], [z0, 0.1]], x0 - 0.1, x0);
}

const KEY = S(0xd8d4cc, 0.35, CP.key);

/** A run of outer wall. In its frame +z points into the hall. */
function outerWall(c: Ctx, x: number, z: number, ry: number, len: number) {
  const { b } = c;
  b.at(x, L2, z, ry, () => {
    const seg = (a: number, e: number, y0: number, y1: number, s: Surf) => { b.use(s); wall(b, a, 0, e, 0, y0, y1); };
    const solid = (a: number, e: number) => {
      if (e - a < 0.01) return;
      const n = Math.ceil((e - a) / 3), st = (e - a) / n;
      for (let i = 0; i < n; i++) {
        const u0 = a + i * st, u1 = u0 + st, um = (u0 + u1) / 2;
        if (L.green(x + um * Math.cos(ry) + Math.sin(ry), z - um * Math.sin(ry) + Math.cos(ry))) { seg(u0, u1, 0, 0.4, C.tile); seg(u0, u1, 0.4, 1.2, KEY); seg(u0, u1, 1.2, 1.4, C.tile); seg(u0, u1, 1.4, 1.6, C.tileGreen); seg(u0, u1, 1.6, H, C.white); }
        else { seg(u0, u1, 0, 0.15, C.granite); seg(u0, u1, 0.15, H, C.white); }
      }
    };
    solid(0, len);
  });
}

function column(c: Ctx, x: number, z: number, i: number) {
  const { b, g } = c, k = L.COL, R = c.sg.R;
  const band = (y0: number, y1: number, s: Surf, o = 0) => bbox(b.use(s), x - k - o, L2 + y0, z - k - o, x + k + o, L2 + y1, z + k + o, 0.03, false, false);
  const gz = L.green(x, z), grey = (x === -1 && z === 20) || (x === 4.8 && z === 14), bandS = gz ? C.tileGreen : C.tilePink;
  if (grey) band(0, H, S(0xc4c4c2, 0.8, PAT.plaster));
  else if (gz) { band(0, 0.4, C.tile); band(0.4, 1.2, KEY); band(1.2, 1.4, C.tile); band(1.4, 1.6, bandS); band(1.6, H, C.white); }
  else { band(0, 0.9, C.tile); band(0.9, 1.1, bandS); band(1.1, 1.3, C.tile); band(1.3, 1.5, bandS); band(1.5, 1.7, C.tile); band(1.7, H, gz ? C.white : C.salmon); }
  const dirs = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  dirs.forEach((ry, j) => {
    const px = x + Math.sin(ry) * k, pz = z + Math.cos(ry) * k;
    if (!grey && (i + j) % 4 !== 3) wallFan(c, px, L2 + 2.6, pz, ry);
    if (grey || (i + j) % 3 === 0) decalAt(g, R.tout, px, L2 + 1.75, pz, ry, 0.46, 0.32);
    else if (gz || (i + j) % 3 === 1) decalAt(g, R.smoke, px, L2 + 1.0, pz, ry, 0.24, 0.3);
  });
  // Conduit, a switch box and the odd camera.
  c.d.use(C.pipe).tube([x + 0.2, L2 + 1.75, z - k - 0.02], [x + 0.2, L2 + L.BEAM, z - k - 0.02], 0.014, 5);
  bcube(c.d.use(S(0xcfcac0, 0.5)), x + 0.2, L2 + 1.72, z - k - 0.03, 0.09, 0.09, 0.05, 0.01, true);
  if (i % 4 === 1) { c.d.use(S(0xe0ded8, 0.5)).tube([x - k, L2 + 3.2, z], [x - k - 0.15, L2 + 3.2, z], 0.02, 5); bcube(c.d, x - k - 0.22, L2 + 3.12, z, 0.26, 0.1, 0.1, 0.02, true); }
  if (i % 5 === 2) { c.d.use(C.red).cyl(x + k + 0.1, L2 + 0.5, z, 0.07, 0.45, 8); c.d.use(C.black).cyl(x + k + 0.1, L2 + 0.95, z, 0.03, 0.08, 6); }
}

/** Rectangular duct along x or z, built in slightly uneven sections with flanges and hangers. */
function duct(b: Batch, s: Surf, ax: boolean, at: number, from: number, to: number, y: number, w: number, h: number) {
  const len = to - from, n = Math.max(1, Math.round(len / 1.5)), seg = len / n;
  b.at(ax ? from : at, L2 + y, ax ? at : from, ax ? 0 : -Math.PI / 2, () => {
    for (let i = 0; i < n; i++) {
      const u = i * seg, j = (L.hash(u + at * 7) - 0.5) * 0.016;
      bbox(b.use(s), u, j, -w / 2 + j, u + seg, h + j, w / 2 + j, 0.012, true, false);
      b.use(C.dull).box(u - 0.02, -0.03, -w / 2 - 0.03, u + 0.02, h, w / 2 + 0.03, 'Y');
      if (i % 2) for (const q of [-1, 1]) b.tube([u, 0, q * (w / 2 + 0.04)], [u, H - y, q * (w / 2 + 0.04)], 0.008, 3);
    }
  });
}

function* ceiling(c: Ctx) {
  const { b, d } = c, Y = (v: number) => L2 + v;
  b.use(C.slab).floor(HALL.x0, HALL.z0, HALL.x1, HALL.z1, ROOF, 40, true);
  const y0 = Y(L.BEAM);
  for (const x of [-6.6, -1.0, 4.8, 12.8, 19.0]) bbox(b.use(C.slab), x - 0.22, y0, HALL.z0, x + 0.22, ROOF, HALL.z1, 0.025, true, false);
  for (const z of [8, 14, 20, 26, 32]) bbox(b.use(C.slab), HALL.x0, y0 + 0.08, z - 0.2, HALL.x1, ROOF, z + 0.2, 0.025, true, false);
  for (const x of [-9.3, -3.8, 1.9, 8.8, 15.9, 21.8]) b.use(C.slab).box(x - 0.12, y0 + 0.2, HALL.z0, x + 0.12, ROOF, HALL.z1, 'YzZ');
  yield;
  // Exhaust ducts over each aisle, with risers from the stalls.
  for (const [i, a] of L.AISLES.entries()) {
    if (i < 2) duct(b, i === 1 ? C.ductW : C.duct, true, a.z0 + 0.8, 3.6, HALL.x1, 3.12, 0.95, 0.45);
    if (i < 2) duct(b, C.ductW, true, a.z1 - 0.85, 6, HALL.x1, 3.2, 0.75, 0.38);
    d.use(C.pipe).tube([HALL.x0, Y(3.52), a.line + 0.45], [HALL.x1, Y(3.52), a.line + 0.45], 0.04, 6).tube([HALL.x0, Y(3.54), a.line + 0.6], [HALL.x1, Y(3.54), a.line + 0.6], 0.02, 5);
    d.use(i === 2 ? C.red : C.pipe).tube([HALL.x0, Y(3.5), a.line - 0.55], [HALL.x1, Y(3.5), a.line - 0.55], 0.035, 6);
    d.use(S(0x9a9c9e, 0.55, CP.grate, 0.5)).box(HALL.x0, Y(3.42), a.line - 0.18, HALL.x1, Y(3.48), a.line + 0.18, 'xX');
    for (let x = 8.15; x < L.BX1; x += 3.1) {
      if (i < 2) b.use(C.duct).cube(x, Y(3.1), a.z0 - 0.9, 0.5, 0.45, 0.5, 'y').box(x - 0.2, Y(3.36), a.z0 - 0.9, x + 0.2, Y(3.56), a.z0 + 0.4);
      // Suspended extinguisher cylinder.
      if (i === 1 || x > 15) {
      d.use(C.red).cyl(x + 1, Y(3.05), a.line - 0.55, 0.06, 0.36, 8);
      d.use(C.white).cyl(x + 1, Y(3.3), a.line - 0.55, 0.063, 0.05, 8);
      d.use(C.dull).tube([x + 1, Y(3.41), a.line - 0.55], [x + 1, Y(3.5), a.line - 0.55], 0.015, 4);
      }
      // Supply grille under the white duct.
      if (i < 2) { bbox(b.use(C.ductW), x - 0.3, Y(3.12), a.z1 - 1.15, x + 0.3, Y(3.2), a.z1 - 0.55, 0.02, true, false); b.use(S(0x4a4c4e, 0.7, PAT.slats)).floor(x - 0.24, a.z1 - 1.09, x + 0.24, a.z1 - 0.61, Y(3.115), 2, true); }
      const tx = 5.6 + 2.6 * Math.round((x - 5.6) / 2.6), tz = i < 2 ? a.line - 1.5 : a.line - 1.9;
      if (c.detail > 0) d.use(C.pipe).tube([tx + 0.3, Y(3.04), tz], [tx + 0.3, Y(3.42), tz], 0.01, 4).tube([tx + 0.3, Y(3.42), tz], [tx + 0.3, Y(3.42), a.line], 0.01, 4);
      if (c.detail > 1) {
        // Brackets, a loudspeaker and bundled cables on the tray.
        d.use(C.dull).box(x - 0.02, Y(3.39), a.line - 0.7, x + 0.02, Y(3.42), a.line + 0.7);
        for (const o of [-0.7, 0.7]) d.tube([x, Y(3.4), a.line + o], [x, ROOF, a.line + o], 0.007, 3);
        for (let k = 0; k < 3; k++) d.use(k ? C.black : C.pipe).tube([x - 1.55, Y(3.5), a.line - 0.1 + k * 0.1], [x + 1.55, Y(3.5), a.line - 0.1 + k * 0.1], 0.018, 5);
        d.use(S(0xd0ccc4, 0.6)).cyl(x - 0.6, Y(3.3), a.line + 0.9, 0.1, 0.1, 10).tube([x - 0.6, Y(3.4), a.line + 0.9], [x - 0.6, ROOF, a.line + 0.9], 0.01, 3);
      }
    }
    yield;
  }
  duct(b, C.ductW, false, -3.0, HALL.z0, 31.5, 3.12, 1.3, 0.45);
  for (let z = 4; z < 30; z += 6) { d.use(C.red).cyl(-0.6, Y(3.1), z, 0.06, 0.36, 8); d.use(C.dull).tube([-0.6, Y(3.46), z], [-0.6, ROOF, z], 0.012, 4); }
  duct(b, C.duct, false, 4.0, 3.5, 29.5, 3.2, 0.8, 0.38);
  duct(b, C.ductW, true, 30.9, HALL.x0, 4.0, 3.3, 0.6, 0.28);
  duct(b, C.duct, true, 29.6, 6.6, HALL.x1, 3.25, 0.7, 0.34);
  duct(b, C.ductW, true, 34.0, 6.6, HALL.x1, 3.3, 0.6, 0.28);
  duct(b, C.ductW, false, -12.2, HALL.z0, 30.4, 3.25, 0.6, 0.32);
  for (let x = 9; x < 24; x += 3.1) { b.use(C.ductW).box(x - 0.2, Y(3.36), 30, x + 0.2, Y(3.56), 33.7); d.use(C.pipe).tube([x + 1, Y(3.4), 29], [x + 1, Y(3.4), 34.5], 0.015, 4); }
  duct(b, C.ductW, false, -9.4, HALL.z0, 30.4, 3.25, 0.6, 0.32);
  for (const z of [11, 17, 23]) {
    b.use(C.ductW).box(-9.1, Y(3.28), z - 0.25, -3.5, Y(3.53), z + 0.25);
    b.use(C.ductW).box(-2.5, Y(3.3), z + 1.75, 1.6, Y(3.52), z + 2.15);
    for (const [x, zz] of [[-8, z], [1.6, z + 1.95]]) {
      bbox(b.use(C.ductW), x - 0.35, Y(3.18), zz - 0.35, x + 0.35, Y(3.55), zz + 0.35, 0.03, true, false);
      b.use(S(0x4a4c4e, 0.7, PAT.slats)).floor(x - 0.27, zz - 0.27, x + 0.27, zz + 0.27, Y(3.175), 2, true);
    }
  }
  for (const x of [-7.6, -7.45, 0.4, 0.52]) d.use(C.pipe).tube([x, Y(3.55), HALL.z0], [x, Y(3.55), HALL.z1], 0.025, 5);
  d.use(S(0x9a9c9e, 0.55, CP.grate, 0.5)).box(-0.2, Y(3.45), HALL.z0, 0.15, Y(3.51), 29.5);
  for (let z = 5.8; z < 27; z += 5.6) d.use(C.pipe).tube([0, Y(3.45), z], [2.4, Y(3.45), z], 0.012, 4).tube([2.4, Y(3.45), z], [2.4, Y(3.04), z], 0.012, 4);
  // Round jet fans.
  for (const [x, z] of [[-5.0, 11], [-5.0, 23], [1.0, 17.5]]) {
    d.push(x, Y(3.3), z, 0, Math.PI / 2); d.use(C.ductW).lathe(0, -0.6, 0, [[0.2, 0], [0.22, 0.1], [0.22, 1.1], [0.2, 1.2]], 14);
    d.use(C.black).lathe(0, -0.58, 0, [[0, 0], [0.2, 0]], 14).lathe(0, 0.58, 0, [[0.2, 0], [0, 0]], 14); d.pop();
    d.use(C.dull).tube([x, Y(3.5), z], [x, ROOF, z], 0.01, 3);
  }
  yield;
  for (const [x, z, ax] of L.TUBES) batten(b, x, Y(L.TUBE), z, ax, ROOF);
}

function upper(c: Ctx) {
  const { b } = c;
  b.use(C.floor);
  b.floor(HALL.x0, HALL.z0, WELL.x0, HALL.z1, L2, 40).floor(WELL.x1, HALL.z0, HALL.x1, HALL.z1, L2, 40);
  b.floor(WELL.x0, HALL.z0, WELL.x1, WELL.z0, L2, 40).floor(WELL.x0, WELL.z1, WELL.x1, HALL.z1, L2, 40);
  // Slab edge and guards around the well.
  b.use(C.white).box(WELL.x0 - 0.1, SOFFIT, WELL.z0 - 0.1, WELL.x1 + 0.1, L2 + 0.1, WELL.z0, 'y');
  b.box(WELL.x0 - 0.1, SOFFIT, WELL.z0, WELL.x0, L2 + 0.1, WELL.z1, 'y').box(WELL.x1, SOFFIT, WELL.z0, WELL.x1 + 0.1, L2 + 0.1, WELL.z1, 'y');
  rail(b, [WELL.x0 - 0.05, L2 + 0.1, WELL.z0 - 0.05], [WELL.x1 + 0.05, L2 + 0.1, WELL.z0 - 0.05], C.steel, 1.0);
  rail(b, [WELL.x0 - 0.05, L2 + 0.1, WELL.z0], [WELL.x0 - 0.05, L2 + 0.1, WELL.z1 - 2.2], C.steel, 1.0);
  rail(b, [WELL.x1 + 0.05, L2 + 0.1, WELL.z0], [WELL.x1 + 0.05, L2 + 0.1, WELL.z1 - 2.0], C.steel, 1.0);
  const wx = HALL.x1 - HALL.x0, wz = HALL.z1 - HALL.z0;
  outerWall(c, HALL.x0, HALL.z0, 0, wx);
  outerWall(c, HALL.x0, HALL.z1, Math.PI / 2, wz);
  outerWall(c, HALL.x1, HALL.z0, -Math.PI / 2, wz);
  outerWall(c, HALL.x1, HALL.z1, Math.PI, wx);
}

/** Ground floor and circulation: all that shows from the street. */
export function* lower(c: Ctx, drop: number, F: Front) {
  portal(c, drop, F); F.rooms.forEach((r, i) => eatery(c, F, r, i)); yield; ground(c, F); yield;
  escalators(c); yield; stairs(c); yield;
}

/** Blank enclosure over the well, drawn in place of level 2 when seen from outside. */
export function lid(b: Batch) {
  b.use(C.slab).floor(-6, 4, 6, 20, ROOF, 20, true);
  b.use(C.white); wall(b, -6, 20, -6, 4, L2, ROOF); wall(b, 6, 4, 6, 20, L2, ROOF); wall(b, 6, 20, -6, 20, L2, ROOF); wall(b, -6, 4, 6, 4, L2, ROOF);
  b.use(C.tube); for (const x of [-1.6, 2.4]) for (const z of [11.4, 14.2, 17]) b.box(x - 0.03, L2 + L.TUBE, z - 0.6, x + 0.03, L2 + L.TUBE + 0.05, z + 0.6);
}

export function* shell(c: Ctx) {
  upper(c); yield;
  for (const [i, [x, z]] of L.COLS.entries()) { column(c, x, z, i); if (i % 2) yield; }
  yield* ceiling(c);
}
