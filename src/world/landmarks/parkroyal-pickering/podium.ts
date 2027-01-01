// Stratified podium, colonnade, ground floor, rear cladding and the level 5 garden deck.
import { rng, type MeshBuilder, type Surface, type Vec3 } from '../_kit/kit';
import { band, column, cube, face, ledge, panel, ribbon, slab } from './geo';
import { eastDrum, eastPodium, joinDeck } from './parkroyal-mat-east';
import { lipCushions, podiumCushions, shrubs } from './parkroyal-mat-geo';
import { CUT_X } from './parkroyal-mat-plan';
import { cagesOf, strataOf, type Mats } from './mats';
import { CABANAS, COL_R, CORE_REAR, COURT_G, DECK, DROP, GLAZE, GROUND, HANGING, LOW_COLS, PERGOLA, PONDS, POOL, REAR_BAYS, REAR_SLOTS, REAR_X, RECESS, SIGN, SITE, SLOTS, STRATA, UNDER, UNDER_LOW, UPPER_G, WATERWALL, edge, fillet, hangingEdge, podiumRing, resample, sOfX, shift, slice, soften, stratumEdge, type Edge, type P2, type RearKind } from './plan';

/** Edge of the strata band over the ground floor. */
export const CORE_LINE: P2[] = soften([[GROUND.x0, GROUND.z0], [-30, GROUND.z0], [-26, GROUND.z0 - 0.8], [-10, GROUND.z0 - 0.8], [-6, GROUND.z0], [22, GROUND.z0], [26, GROUND.z0 - 0.7], [50, GROUND.z0 - 0.7], [54, GROUND.z0], [GROUND.x1, -4], [GROUND.x1, 6], [GROUND.x1 + 2, 9], [GROUND.x1 + 2, SITE.z1]], 2);
/** Glazing line of the second storey. */
const UPPER_LINE: P2[] = fillet([[GROUND.x0 + 1, -6.6], [GROUND.x1 - 1, -6.6], [GROUND.x1 + 1, -3], [GROUND.x1 + 1, SITE.z1 - 0.1]], 2);
/** East end of the enclosed back of house. */
export const BACK_X = GROUND.x1 + 2;

export function podium(b: MeshBuilder, M: Mats) {
  const st = strataOf(M), near = b.near;
  const step = b.pick(1.0, 3.5, 12);
  const list = b.lod === 0 ? STRATA : b.lod === 1 ? STRATA.filter((s, i) => i % 2 === 0 || s.planted || s.slot) : [STRATA[0], STRATA[4], STRATA[10], STRATA[14]];
  let prev: Edge | null = null, y = UNDER;
  const cutS = sOfX(CUT_X), split = b.lod < 2;
  list.forEach((s, i) => {
    const full = stratumEdge(s, step), e = split ? slice(full, 0, cutS) : full, y1 = i + 1 < list.length ? list[i + 1].y0 : DECK;
    if (!prev) b.cap(M.soffit, split ? [...e.p, [CUT_X, SITE.z1], [SITE.x0, SITE.z1]] : podiumRing(e), y, true);
    else ledge(b, list[i - 1].planted ? M.bed : st[1], M.soffitDark, prev, e, y);
    b.shade({ phase: y1 + 0.4 }, () => band(b, st[s.tone], e, y, y1));
    if (s.slot) for (const [g, s0, s1] of SLOTS) if (g === s.group && s1 < e.len) b.shade({ phase: s.y0 - 1 }, () => band(b, M.garage, shift(slice(e, s0 + 0.5, s1 - 0.5), 0.04), y + 0.08, y1 - 0.08));
    if (s.planted && b.lod < 2) {
      const top = s === STRATA[STRATA.length - 1];
      shrubs(b, e, y1, top ? 2.0 : 1.3, -0.3);
      podiumCushions(b, s, e, y1);
    }
    prev = e; y = y1;
  });
  let top = prev!;
  if (split) {
    panel(b, st[2], [CUT_X, SITE.z0 + 0.3], [CUT_X, -9], UNDER, DECK, [1, 0]);
    top = joinDeck(top, eastPodium(b, M));
    const hs = near ? [0, 1, 2, 3, 4, 5, 6, 7] : [2, 5, 7];
    let yy = UNDER;
    for (const i of hs) {
      const e = slice(hangingEdge(i, step * 1.3), 0, cutS), h = HANGING[i];
      panel(b, st[h.tone], e.p[e.p.length - 1], [CUT_X, SITE.z1 - 0.05], h.y0, yy, [1, 0]);
      band(b, st[h.tone], e, h.y0, yy);
      panel(b, st[h.tone], e.p[0], [SITE.x0, SITE.z1], h.y0, yy, [-1, 0]);
      panel(b, st[h.tone], [SITE.x0, SITE.z1 - 0.05], e.p[e.p.length - 1], h.y0, yy, [0, 1]);
      b.cap(i % 2 ? M.soffitDark : M.soffit, [...e.p, [CUT_X, SITE.z1 - 0.05], [SITE.x0, SITE.z1 - 0.05]], h.y0, true);
      yy = h.y0;
    }
  }
  deck(b, M, top);
  ground(b, M);
  if (b.lod < 2) eastDrum(b, M); else drum(b, M);
  rear(b, M);
  // West end against One Upper Pickering.
  panel(b, M.concrete, [SITE.x0, SITE.z0], [SITE.x0, SITE.z1], UNDER, DECK, [-1, 0]);
}

function deck(b: MeshBuilder, M: Mats, top: Edge) {
  const inner = shift(top, -2.0);
  ribbon(b, M.bed, top, DECK, inner, DECK);
  b.cap(M.pave, podiumRing(inner), DECK);
  // Rear planter, broken by the middle core.
  for (const [a, c] of [[SITE.x0, CORE_REAR[0]], [CORE_REAR[1], REAR_X]]) {
    cube(b, M.s1, a, DECK, SITE.z1 - 1.6, c, DECK + 0.8, SITE.z1, 'yY');
    slab(b, M.bed, a, c, SITE.z1 - 1.6, SITE.z1, DECK + 0.8);
    if (b.lod < 2) shrubs(b, edge(resample([[a, SITE.z1], [c, SITE.z1]], 4)), DECK + 0.8, 1.2, -0.6);
  }
  const P = POOL;
  slab(b, M.pool, P.x0, P.x1, P.z0, P.z1, DECK + 0.9);
  cube(b, M.s3, P.x0, DECK, P.z0, P.x1, DECK + 0.9, P.z1, 'yY');
  for (const p of PONDS) {
    slab(b, M.pond, p.x0, p.x1, p.z0, p.z1, DECK + 0.25);
    if (b.lod < 2) cube(b, M.s3, p.x0, DECK, p.z0, p.x1, DECK + 0.25, p.z1, 'yY');
  }
  if (b.lod === 2) return;
  slab(b, M.deck, P.x0 - 1, P.x1 + 1, P.z1, P.z1 + 4, DECK + 0.04);
  const cages = cagesOf(M);
  for (const [x, z, c] of CABANAS) cabana(b, M, cages[c], x, z);
  if (!b.near) return;
  for (let x = P.x0 + 1.5; x < P.x1 - 1; x += 2.4) {
    cube(b, M.cushion, x, DECK + 0.3, P.z1 + 1, x + 0.8, DECK + 0.45, P.z1 + 3, '');
    cube(b, M.timber, x + 0.05, DECK, P.z1 + 1.1, x + 0.75, DECK + 0.3, P.z1 + 2.9, 'yY');
  }
  // Glass balustrade behind the planter.
  band(b, M.rail, shift(top, -2.1), DECK, DECK + 1.1);
}

/** Birdcage cabana on a stem: open bars over a translucent lining. */
function cabana(b: MeshBuilder, M: Mats, s: Surface, x: number, z: number) {
  const prof: P2[] = [[0.2, 1.0], [0.9, 1.5], [1.5, 2.3], [1.7, 3.0], [1.7, 4.8], [1.5, 5.5], [0.9, 6.2], [0.5, 6.8], [0.42, 7.6]];
  const y = DECK;
  b.cylinder(M.metal, x, y - 0.3, z, 0.16, 1.4, 8, { top: false });
  b.cylinder(M.deck, x, y + 2.8, z, 1.65, 0.2, b.pick(16, 8), { bottom: true });
  b.lathe(s, [[1.6, 3.0], [1.6, 4.8], [1.42, 5.45], [0.85, 6.1]], x, y, z, b.pick(16, 8));
  cube(b, M.deck, x - 0.6, y + 2.8, z + 1.5, x + 0.6, y + 3.0, z + 4.5, '');
  if (!b.near) { b.lathe(s, [[0.3, 1.1], [1.0, 1.7], [1.6, 2.8]], x, y, z, 8); return; }
  const n = 32;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
    b.tube(s, prof.map(([r, h]) => [x + c * r, y + h, z + d * r] as [number, number, number]), 0.035, { radial: 3, caps: false });
  }
  for (const [r, h] of [[1.71, 3.0], [1.71, 4.8], [1.2, 5.85], [0.43, 7.5]]) b.lathe(M.metal, [[r, h], [r, h + 0.08]], x, y, z, 20);
  b.cylinder(M.bulb, x, y + 5.4, z, 0.2, 0.3, 6, { bottom: true });
}

/** Glazed rooms of the ground floor: [x0, x1]. */
export const ROOMS: [number, number][] = [[GLAZE.x0, COURT_G.x0], [COURT_G.x1, GLAZE.x1]];

function ground(b: MeshBuilder, M: Mats) {
  const st = strataOf(M), near = b.near, seg = b.pick(16, 6, 4);
  const G = GROUND, H = GLAZE.h, ceil = b.lod < 2 ? UNDER_LOW : UNDER;
  // Paving over the site.
  slab(b, M.pave, SITE.x0, SITE.x1 - 1, SITE.z0, SITE.z1, 0.06);
  if (b.lod < 2) {
    cube(b, M.concrete, SITE.x0, -3, SITE.z0, SITE.x1 - 1, 0.06, SITE.z1, 'yY');
    slab(b, M.drive, DROP[0] - 4, DROP[0] + 4, SITE.z0, DROP[1], 0.08);
    b.cap(M.drive, Array.from({ length: 24 }, (_, i): P2 => [DROP[0] + Math.cos(i / 24 * 6.2832) * 11.5, DROP[1] + Math.sin(i / 24 * 6.2832) * 11.5]), 0.09);
    b.cylinder(M.concrete, DROP[0], 0, DROP[1], 4.2, 0.5, b.pick(24, 10), { top: false });
    b.cylinder(M.bed, DROP[0], 0.45, DROP[1], 4.2, 0.02, b.pick(24, 10));
  }
  for (const [x, z] of LOW_COLS) b.shade({ phase: UNDER }, () => column(b, M.column, x, z, -0.5, UNDER + 2.2, COL_R, seg));

  // Strata band over the ground floor, carrying the planted edge of the second storey.
  const core = edge(resample(CORE_LINE, b.pick(1.5, 5, 15)), true);
  const n = b.pick(3, 2, 1), h = (UPPER_G - H) / n;
  let prev: Edge | null = null;
  for (let i = 0; i < n; i++) {
    const q = shift(core, (j) => 0.5 + i * 0.3 + 0.3 * Math.sin(core.s[j] * 0.15 + i * 0.6));
    if (!prev) b.cap(M.soffit, [...q.p, [G.x0, SITE.z1]], H, true);
    else ledge(b, st[1], M.soffitDark, prev, q, H + i * h);
    band(b, st[[2, 0, 3][i]], q, H + i * h, H + (i + 1) * h);
    panel(b, st[[2, 0, 3][i]], q.p[0], [G.x0, SITE.z1], H + i * h, H + (i + 1) * h, [-1, 0]);
    prev = q;
  }
  b.cap(M.bed, [...prev!.p, [G.x0, SITE.z1]], UPPER_G);
  if (b.lod < 2) {
    const west = slice(core, 0, CUT_X - GROUND.x0);
    shrubs(b, west, UPPER_G, 1.1, -0.1);
    lipCushions(b, 'pm-low', shift(west, 1.1), UPPER_G, [1.0, 1.7], { gap: 7, bulge: 0.35, light: 0.5, margin: 6 });
  }
  // Glazed second storey.
  const up = edge(UPPER_LINE, true);
  b.shade({ phase: UPPER_G }, () => {
    band(b, M.glassFar, up, UPPER_G, ceil + 0.1);
    panel(b, M.glassFar, UPPER_LINE[0], [G.x0 + 1, 6], UPPER_G, ceil + 0.1, [-1, 0]);
  });
  panel(b, st[2], [G.x0 + 1, 6], [G.x0 + 1, SITE.z1], UPPER_G, ceil + 0.1, [-1, 0]);
  if (near) {
    const m = edge(resample(UPPER_LINE, 1.8));
    for (const [x, z] of m.p) cube(b, M.metal, x - 0.05, UPPER_G, z - 0.05, x + 0.05, ceil, z + 0.05, 'yY');
  }

  // Solid ends of the ground floor.
  b.shade({ phase: H }, () => {
    panel(b, st[2], [GLAZE.x1, G.z0], [G.x1, G.z0], -1, H, [0, -1]);
    panel(b, st[2], [G.x1, G.z0], [G.x1, 8], -1, H, [1, 0]);
    panel(b, st[2], [G.x1, 8], [BACK_X, 8], -1, H, [0, -1]);
    panel(b, st[2], [BACK_X, 8], [BACK_X, SITE.z1], -1, H, [1, 0]);
    panel(b, st[2], [G.x0, G.z0 + GLAZE.depth + 6], [G.x0, SITE.z1], -1, H, [-1, 0]);
    panel(b, M.greenwall, [COURT_G.x0, COURT_G.z1], [COURT_G.x1, COURT_G.z1], -1, H, [0, -1]);
  });
  slab(b, M.bed, COURT_G.x0, COURT_G.x1, G.z0, COURT_G.z1, 0.1);

  // Water wall on the front of the middle core.
  const wx = WATERWALL.x, ww = WATERWALL.w / 2, wz = WATERWALL.z;
  cube(b, M.s3, wx - ww - 0.2, 0, wz, wx + ww + 0.2, ceil + 0.1, G.z0 + 2, 'yY');
  b.shade({ phase: 0.5 }, () => panel(b, M.falls, [wx - ww, wz - 0.04], [wx + ww, wz - 0.04], 0.5, ceil, [0, -1]));
  if (b.lod < 2) {
    cube(b, M.concrete, wx - ww - 0.6, 0, wz - 1.4, wx + ww + 0.6, 0.5, wz, 'yY');
    slab(b, M.pond, wx - ww - 0.6, wx + ww + 0.6, wz - 1.4, wz, 0.5);
    // Name sign in the street bed.
    const sx = SIGN.x, sw = SIGN.w / 2, sz = SIGN.z;
    cube(b, M.dark, sx - sw, 0, sz, sx + sw, 2.3, sz + 0.2);
    cube(b, M.red, sx - sw + 0.1, 1.25, sz - 0.06, sx + sw - 0.1, 1.37, sz, 'Z');
    for (const [a, c] of [[-56, sx - sw - 0.5], [sx + sw + 0.5, 74]]) b.block(M.concrete, (a + c) / 2, -0.5, -16.5, c - a, 0.8, 0.25, { bevel: 0.04 });
    pergola(b, M);
  }
  if (near) lobby(b, M);
  else b.shade({ phase: 0 }, () => {
    for (const [a, c] of ROOMS) panel(b, M.glassFar, [a, G.z0], [c, G.z0], 0, H, [0, -1]);
    panel(b, M.glassFar, [COURT_G.x0, G.z0], [COURT_G.x0, COURT_G.z1], 0, H, [1, 0]);
    panel(b, M.glassFar, [COURT_G.x1, G.z0], [COURT_G.x1, COURT_G.z1], 0, H, [-1, 0]);
    panel(b, M.glassFar, [G.x0, G.z0], [G.x0, G.z0 + GLAZE.depth + 6], 0, H, [-1, 0]);
  });
}

/** Open steel and glass pergola over the outdoor tables at the east end. */
function pergola(b: MeshBuilder, M: Mats) {
  const { x0, x1, z0, z1, h } = PERGOLA;
  slab(b, M.deck, x0, x1, z0, z1, 0.12);
  slab(b, M.rail, x0, x1, z0, z1, h + 0.2);
  slab(b, M.rail, x0, x1, z0, z1, h + 0.18, true);
  const nz = 5, nx = 3;
  for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx;
    cube(b, M.metal, x - 0.08, h, z0, x + 0.08, h + 0.2, z1, '');
    for (let j = 0; j <= nz; j++) { const z = z0 + ((z1 - z0) * j) / nz; cube(b, M.metal, x - 0.07, 0.1, z - 0.07, x + 0.07, h, z + 0.07, 'yY'); }
  }
  for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / (b.near ? 15 : 5)) cube(b, M.metal, x0, h + 0.05, z - 0.05, x1, h + 0.18, z + 0.05, 'xX');
  if (!b.near) return;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / nx, z = z0 + ((z1 - z0) * (j + 0.5)) / nz;
    if (LOW_COLS.some((c) => Math.hypot(c[0] - x, c[1] - z) < 2)) continue;
    cube(b, M.timber, x - 0.5, 0.85, z - 0.5, x + 0.5, 0.9, z + 0.5, '');
    cube(b, M.metal, x - 0.05, 0.1, z - 0.05, x + 0.05, 0.85, z + 0.05, 'yY');
    for (const d of [-0.9, 0.9]) cube(b, M.metal, x + d - 0.22, 0.1, z - 0.22, x + d + 0.22, 0.58, z + 0.22);
    slab(b, M.bulb, x - 0.1, x + 0.1, z + 0.9, z + 1.1, h - 0.02, true);
  }
}

/** Full-height rounded strata drum at the south-east corner, for the far LOD. */
function drum(b: MeshBuilder, M: Mats) {
  const line = soften([[GROUND.x1 + 1, 9.0], [73, 9.0], [76.5, 9.4], [78.6, 10.8], [79.1, 13], [78.4, 15.6], [76, SITE.z1], [REAR_X, SITE.z1]], 3);
  const e = edge(resample(line, 6), true), h = UNDER + 0.5;
  const q = shift(e, (j) => -0.3 * Math.min(1, (e.len - e.s[j]) / 4));
  b.shade({ phase: h + 0.3 }, () => band(b, M.s2, q, -1, h));
}

function lobby(b: MeshBuilder, M: Mats) {
  const G = GROUND, H = GLAZE.h, z0 = G.z0, z1 = G.z0 + GLAZE.depth, x0 = G.x0;
  const zw = z1 + 6, xw = x0 + 10;
  const R = rng('lobby');
  slab(b, M.inFloor, x0, xw, z1, zw, 0.12);
  slab(b, M.inCeil, x0, xw, z1, zw, H - 0.05, true);
  panel(b, M.inWall, [x0, zw], [xw, zw], 0, H, [0, -1]);
  panel(b, M.inWall, [xw, z1], [xw, zw], 0, H, [-1, 0]);
  for (let z = z1 + 0.2; z < zw - 1; z += 1.1) panel(b, M.inGreen, [xw - 0.05, z], [xw - 0.05, z + 1.1], 0.1, 2.2 + R() * 2.4, [-1, 0]);
  panel(b, M.clear, [x0, z0], [x0, zw], 0.1, H, [-1, 0]);
  for (let z = z0; z <= zw + 0.01; z += (zw - z0) / 8) cube(b, M.metal, x0 - 0.08, 0.1, z - 0.04, x0 + 0.06, H, z + 0.04, 'yY');
  for (const y of [0.1, 3.0, H - 0.15]) cube(b, M.metal, x0 - 0.07, y, z0, x0 + 0.05, y + 0.1, zw, '');
  ROOMS.forEach(([a, c], r) => {
    slab(b, M.inFloor, a, c, z0, z1, 0.12);
    slab(b, M.inCeil, a, c, z0, z1, H - 0.05, true);
    const w0 = r ? a : xw;
    panel(b, M.inWall, [w0, z1], [c, z1], 0, H, [0, -1]);
    for (let x = w0 + 1; x < c - 1.5; x += 1.2) if (Math.floor(x / 9) % 2 === 0) panel(b, M.inGreen, [x, z1 - 0.05], [x + 1.2, z1 - 0.05], 0.1, 2.0 + R() * 2.8, [0, -1]);
    // Side facing the garden court.
    const sx = r ? a : c, dir = r ? -1 : 1;
    panel(b, M.clear, [sx, z0], [sx, z1], 0.1, H, [dir, 0]);
    panel(b, M.s2, [sx, z1], [sx, COURT_G.z1], 0, H, [dir, 0]);
    for (let z = z0; z <= z1 + 0.01; z += GLAZE.depth / 4) cube(b, M.metal, sx - 0.06, 0.1, z - 0.04, sx + 0.06, H, z + 0.04, 'yY');
    if (r) panel(b, M.inWall, [c, z0], [c, z1], 0, H, [-1, 0]);
    panel(b, M.clear, [a, z0], [c, z0], 0.1, H, [0, -1]);
    const nm = Math.round((c - a) / 1.8);
    for (let i = 0; i <= nm; i++) { const x = a + ((c - a) * i) / nm; cube(b, M.metal, x - 0.04, 0.1, z0 - 0.08, x + 0.04, H, z0 + 0.06, 'yY'); }
    for (const y of [0.1, 3.0, H - 0.15]) cube(b, M.metal, a, y, z0 - 0.07, c, y + 0.1, z0 + 0.05, '');
    for (let x = Math.ceil((a + 1) / 4.5) * 4.5; x < c - 1; x += 4.5) for (const z of [z0 + 1.9, z0 + 5.7]) {
      b.cylinder(M.bulbIn, x, 3.4, z, 0.28, 0.4, 8, { bottom: true, top: false });
      cube(b, M.inWood, x - 0.02, 3.8, z - 0.02, x + 0.02, H, z + 0.02, 'yY');
    }
    for (let x = a + 1; x < c; x += 2.25) cube(b, M.inWood, x - 0.05, H - 0.7, z0 + 0.3, x + 0.05, H - 0.05, z1, 'Y');
  });
  // Entrance canopy off the drop-off.
  cube(b, M.metal, x0 - 3.2, 3.6, -3, x0, 3.8, 5, '');
  for (const z of [-1.5, 0, 1.5, 3]) {
    cube(b, M.steel, x0 - 0.15, 0.9, z - 0.5, x0 - 0.1, 1.8, z - 0.45, '');
    slab(b, M.bulb, x0 - 1.8, x0 - 1.5, z - 0.15, z + 0.15, 3.58, true);
  }
  // Reception and lounge.
  cube(b, M.inStone, xw - 3, 0.1, z1 + 0.8, xw - 2.2, 1.15, zw - 0.8);
  for (let x = x0 + 4; x < COURT_G.x0 - 6; x += 9) {
    cube(b, M.inSeat, x, 0.1, z0 + 4.5, x + 3, 0.55, z0 + 5.4);
    cube(b, M.inSeat, x, 0.55, z0 + 5.2, x + 3, 0.95, z0 + 5.4);
    cube(b, M.inWood, x + 0.8, 0.1, z0 + 3.2, x + 2.2, 0.5, z0 + 4);
    cube(b, M.inSeat2, x + 3.6, 0.1, z0 + 3, x + 4.4, 0.8, z0 + 3.9);
  }
  for (const [x, z] of TABLES) {
    cube(b, M.inWood, x - 0.6, 0.82, z - 0.45, x + 0.6, 0.88, z + 0.45, '');
    cube(b, M.inWood, x - 0.06, 0.1, z - 0.06, x + 0.06, 0.82, z + 0.06, 'yY');
    for (const d of [-0.85, 0.85]) {
      cube(b, M.inSeat2, x - 0.25, 0.1, z + d - 0.22, x + 0.25, 0.55, z + d + 0.22);
      cube(b, M.inSeat2, x - 0.25, 0.55, z + d * 1.2 - 0.04, x + 0.25, 1.0, z + d * 1.2 + 0.04);
    }
  }
  // Downlights under the colonnade.
  for (let x = -76; x < -52; x += 6) slab(b, M.bulb, x - 0.15, x + 0.15, -2.65, -2.35, UNDER_LOW - 0.02, true);
}
/** Restaurant tables. */
export const TABLES: P2[] = [];
for (let x = 22.5; x < GLAZE.x1 - 2; x += 4.5) for (const z of [GROUND.z0 + 1.9, GROUND.z0 + 5.7]) TABLES.push([x, z]);

/** Wall on the rear plane with rectangular holes. */
function holed(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, holes: [number, number, number, number][]) {
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[1]])])].sort((a, c) => a - c);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], c = xs[i + 1];
    const hs = holes.filter((h) => h[0] <= a && h[1] >= c).sort((p, q) => p[2] - q[2]);
    let y = y0;
    for (const h of hs) { if (h[2] > y) panel(b, s, [a, z], [c, z], y, h[2], [0, 1]); y = h[3]; }
    if (y < y1) panel(b, s, [a, z], [c, z], y, y1, [0, 1]);
  }
}

function reveal(b: MeshBuilder, s: Surface, back: Surface, [x0, x1, y0, y1]: number[], z: number, d: number) {
  panel(b, s, [x0, z - d], [x0, z], y0, y1, [1, 0]);
  panel(b, s, [x1, z - d], [x1, z], y0, y1, [-1, 0]);
  slab(b, s, x0, x1, z - d, z, y1, true);
  if (y0 > 0.5) slab(b, s, x0, x1, z - d, z, y0);
  b.shade({ phase: y0 - 0.5 }, () => panel(b, back, [x0, z - d], [x1, z - d], y0, y1, [0, 1]));
}

const DEPTH: Record<RearKind, number> = { loading: 6, door: RECESS, recess: 2.2, vent: 0.15, shutter: 0.5, louvre: 0.25, stair: 3.2, hatch: 0.4 };

function rear(b: MeshBuilder, M: Mats) {
  const z = SITE.z1, gx = GROUND.x0;
  if (b.lod === 2) { panel(b, M.clad, [SITE.x0, z], [REAR_X, z], UNDER, DECK, [0, 1]); panel(b, M.clad, [gx, z], [REAR_X, z], -1, UNDER, [0, 1]); return; }
  b.shade({ phase: DECK }, () => holed(b, M.clad, SITE.x0, REAR_X, UNDER, DECK, z, REAR_SLOTS));
  for (const h of REAR_SLOTS) reveal(b, M.concrete, h[1] - h[0] < 2 ? M.louvre : M.garage, h, z, 0.8);
  const bays = REAR_BAYS.map(([a, c, y0, y1]): [number, number, number, number] => [a, c, y0, y1]);
  b.shade({ phase: DECK }, () => holed(b, M.clad, gx, REAR_X, -1, UNDER, z, bays));
  const back: Record<RearKind, Surface> = { loading: M.concrete, door: M.white, recess: M.dark, vent: M.louvre, shutter: M.shutter, louvre: M.louvreDark, stair: M.white, hatch: M.white };
  REAR_BAYS.forEach(([a, c, y0, y1, k], i) => {
    const d = DEPTH[k], zb = z - d, cx = (a + c) / 2;
    reveal(b, k === 'stair' || k === 'door' || k === 'hatch' || k === 'loading' ? M.white : M.concrete, back[k], bays[i], z, d);
    if (y0 === 0) slab(b, M.pave, a, c, zb, z, 0.07);
    if (k === 'stair') { stair(b, M, a, c, z, d); return; }
    if (!b.near) return;
    if (k === 'loading') {
      cube(b, M.metal, a, y1 - 0.45, z - 0.5, c, y1, z - 0.1, '');
      cube(b, M.concrete, a + 2.5, 0, zb, c, 1.1, zb + 2.5, 'Xz');
      for (const x of [a + 1.8, c - 1.8]) slab(b, M.bulb, x - 0.6, x + 0.6, z - 2.1, z - 1.9, y1 - 0.02, true);
      for (const x of [a - 0.5, c + 3.2]) b.block(M.concrete, x, 0, z + 1.6, 0.8, 1.3, 0.5, { bevel: 0.04 });
    } else if (k === 'door') {
      panel(b, M.door, [cx - 0.5, zb + 0.03], [cx + 0.5, zb + 0.03], 0, 2.4, [0, 1]);
      slab(b, M.bulb, cx - 0.15, cx + 0.15, z - 0.5, z - 0.3, y1 - 0.02, true);
    } else if (k === 'recess') slab(b, M.bulb, cx - 0.2, cx + 0.2, z - 1.1, z - 0.9, y1 - 0.02, true);
  });
}

/** White recessed escape stair with two landings and dark railings. */
function stair(b: MeshBuilder, M: Mats, a: number, c: number, z: number, d: number) {
  const zb = z - d, mid = a + 4.8, yU = 5.2, yL = 0.9, zf = z - 1.4;
  cube(b, M.white, a, yU - 0.3, zb, mid, yU, zf, 'xz');
  cube(b, M.white, a, 0, zb, mid, yL, zf, 'xyz');
  const flight = (x0: number, y0: number, x1: number, y1: number) => {
    const p = (x: number, y: number, zz: number): Vec3 => [x, y, zz];
    face(b, M.white, [p(x0, y0, zf), p(x1, y1, zf), p(x1, y1 - 0.5, zf), p(x0, y0 - 0.5, zf)], [0, 0, 1]);
    const l = Math.hypot(x1 - x0, y1 - y0), n: Vec3 = [(y0 - y1) / l, (x1 - x0) / l, 0];
    face(b, M.white, [p(x0, y0, zb), p(x1, y1, zb), p(x1, y1, zf), p(x0, y0, zf)], n);
    face(b, M.white, [p(x0, y0 - 0.5, zb), p(x1, y1 - 0.5, zb), p(x1, y1 - 0.5, zf), p(x0, y0 - 0.5, zf)], [-n[0], -n[1], 0]);
  };
  flight(mid, yU, c - 0.4, 1.4);
  flight(mid, yL, mid + 2, 0.1);
  for (const y of [yU, yL]) {
    panel(b, M.louvreDark, [a + 2.8, zb + 0.03], [a + 4.4, zb + 0.03], y, y + 2.4, [0, 1]);
    panel(b, M.louvre, [a + 1.2, zb + 0.03], [a + 2.5, zb + 0.03], y + 1.4, y + 2.4, [0, 1]);
  }
  panel(b, M.louvre, [c - 3.4, zb + 0.03], [c - 1.2, zb + 0.03], 6.6, 7.6, [0, 1]);
  if (!b.near) return;
  const rail = (x0: number, y0: number, x1: number, y1: number) => {
    b.tube(M.metal, [[x0, y0 + 1.05, zf], [x1, y1 + 1.05, zf]], 0.03, { radial: 4, caps: false });
    const n = Math.round((x1 - x0) / 0.25);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      panel(b, M.metal, [x - 0.015, zf], [x + 0.015, zf], y, y + 1.05, [0, 1]);
    }
  };
  rail(a, yU, mid, yU); rail(mid, yU, c - 0.4, 1.4); rail(a, yL, mid, yL); rail(mid, yL, mid + 2, 0.1);
  for (const y of [yU, yL]) cube(b, M.bulb, a + 3.4, y + 2.7, zb, a + 3.8, y + 2.85, zb + 0.12, 'z');
}
