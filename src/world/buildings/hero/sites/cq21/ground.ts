import type { HeroFrame, HeroMesh, HeroRoom, HeroSurface } from '../../api';
import type { Vec2 } from '../../../core/types';
import { ALL, at, back, BOX, F, flat, GRID, hash, P, Path, post, side, tube, W } from './kit';
import type { Lod } from './kit';
import { H, M } from './look';
import { podiumPlan } from './podium';
import { bollard, cafeSet, chair, clump, doors, downlight, handrail, pendant, potted, ramp, shelves, sofa, steps, table, turnstile } from './props';

// Glazing line in grid space.
const EU = -4.5, NV = -1.8, CR = 11, CU = EU + CR, CV = NV - CR; // curve centre (6.5, -12.8)
const SV = -31.5, WU = 37.5, SPLIT = -15.5;

const arcPts = (n: number): Vec2[] => Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * Math.PI / 2; return [CU - Math.cos(a) * CR, CV + Math.sin(a) * CR] as Vec2; });
const ring = (pts: Vec2[]) => pts.map(([u, v]) => P(u, v));
const gb = (m: HeroMesh, u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, s: number = ALL) => m.box(GRID, u0, h0, v0, u1, h1, v1, s);
/** Frame at a grid point facing direction (du, dv). */
const facing = (u: number, v: number, du: number, dv: number): HeroFrame => { const l = Math.hypot(du, dv), a = du / l, b = dv / l; const f = F(u, v, u + b, v - a); return { ...f, len: 0 }; };

function glaze(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, tr: number, lower?: HeroSurface, d = 0) {
  const n = Math.max(1, Math.round((s1 - s0) / 1.6)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w;
    m.use(lower ?? M.glass); m.rect(f, a, y0, b, tr, d);
    m.use(M.glass); m.rect(f, a, tr, b, y1, d);
  }
  m.use(M.alu);
  for (let i = 0; i <= n; i++) m.box(f, s0 + i * w - 0.03, y0, d - 0.08, s0 + i * w + 0.03, y1, d + 0.05, 15);
  m.box(f, s0, tr - 0.05, d - 0.08, s1, tr + 0.05, d + 0.06, 51);
  m.box(f, s0, y0, d - 0.08, s1, y0 + 0.1, d + 0.06, 19);
  m.box(f, s0, y1 - 0.12, d - 0.08, s1, y1, d + 0.06, 35);
}

function farGlaze(m: HeroMesh, f: HeroFrame, y0: number, y1: number, room: HeroRoom, seed: number, lit = 0.9) {
  const n = Math.max(1, Math.round(f.len / 6)), w = f.len / n;
  for (let i = 0; i < n; i++) m.pane(f, i * w, y0, (i + 1) * w, y1, 0, { room, tint: '#8a9a9c', lit, kelvin: 3200, seed: seed + i, depth: 9 });
}

export function buildGround(m: HeroMesh, lod: Lod, G: number) {
  const { path, runs } = podiumPlan(lod);
  const yw = G + H.walk, yl = G + 0.42, yr = G + H.raised, ys = G + H.soffit, yc = ys - 0.35;
  const east = runs.find((r) => r.kind === 'side' && r.i === 1)!, north = runs.find((r) => r.kind === 'side' && r.i === 2)!;
  const A = east.s0, B = north.s1;

  // Walkway slab
  m.use(M.paving); m.cap(path.ringAt(0.6), yw);
  m.use(M.kerb); path.wall(m, G - 0.6, yw, 0.6);

  // Rear walls
  m.use(M.granite2);
  const rear = new Path(ring([[WU, NV], [WU, -19.5], [31, -31.5], [EU, SV]]));
  rear.wall(m, yw, ys);
  if (lod < 2) {
    const rf = F(31, -31.5, 14, -31.5);
    for (let i = 0; i < 3; i++) { m.use(M.louvreTex); m.rect(rf, 1 + i * 5.5, yw + 1, 4.5 + i * 5.5, yw + 4, 0.03); }
  }

  // Colonnade columns
  const cols: number[] = [];
  const entU0 = 19, entU1 = 29; // main entrance span
  const sE0 = path.near(P(entU0, 1.8)), sE1 = path.near(P(entU1, 1.8));
  const nc = Math.round((sE0 - A) / 6.2);
  for (let i = 0; i <= nc; i++) cols.push(A + 0.9 + ((sE0 - A - 0.9) * i) / nc);
  cols.push(sE1, (sE1 + B) / 2, B - 0.9);
  for (const s of cols) {
    const f = path.frameAt(s, -1.1);
    if (lod === 0) {
      m.use(M.granite); post(m, f, 0, 0, 0.95, 0.95, yw, ys, 0.04);
      m.use(M.kerb); post(m, f, 0, 0, 1.0, 1.0, yw, yw + 0.25, 0.04, true);
      m.use(M.concreteDark); for (let j = 1; j < 5; j++) post(m, f, 0, 0, 0.96, 0.96, yw + j * 1.1, yw + j * 1.1 + 0.015, 0.04);
      m.use(M.soffitJoint); post(m, f, 0, 0, 1.1, 1.1, ys - 0.08, ys, 0.04);
    } else { m.use(M.granite); post(m, f, 0, 0, 0.95, 0.95, yw, ys, 0); }
  }

  const arc = arcPts(lod === 0 ? 10 : 5);
  const fEast = F(EU, SV, EU, CV), fNorth = F(CU, NV, WU, NV); // s = v - SV ; s = u - CU
  if (lod > 0) {
    farGlaze(m, fEast, yw, ys, 'cafe', 300, 0.7);
    m.use(M.blackPanel); m.rect(fEast, 0, yw, SPLIT - SV, yw + 2.7, 0.05);
    for (let i = 0; i < arc.length - 1; i++) farGlaze(m, F(...arc[i], ...arc[i + 1]), yw, ys, 'lobby', 320 + i);
    farGlaze(m, fNorth, yw, ys, 'lobby', 340);
    if (lod === 1) { m.use(M.lamp); for (let s = A + 3; s < B; s += 6) { const f = path.frameAt(s, -2.2); flat(m, f, -0.6, 0.6, -0.1, 0.1, ys - 0.03, true); } }
    lights(m, G, lod);
    return;
  }

  // Soffit joints and downlights
  m.use(M.soffitJoint);
  for (let s = A + 1; s < B; s += 1.5) { const f = path.frameAt(s); flat(m, f, -0.02, 0.02, -3.6, -0.2, ys - 0.01, true); }
  path.sweep(m, [[-1.9, ys - 0.012], [-1.86, ys - 0.012]], A, B);
  for (let s = A + 1.75; s < B - 1; s += 3) { downlight(m, path.at(s, ys, -1.2)); downlight(m, path.at(s + 1.5, ys, -2.6)); }

  // ---------- Floors and ceiling ----------
  const lobbyPoly = ring([[EU, SPLIT], ...arc, [entU0 + 0.6, NV], [entU0 + 0.6, NV - 2.6], [entU1 - 0.6, NV - 2.6], [entU1 - 0.6, NV], [WU, NV], [WU, -19.5], [31, SV], [12, SV], [12, SPLIT]]);
  const loungePoly = ring([[EU, SV + 5.5], [EU, SPLIT], [12, SPLIT], [12, SV], [EU + 5, SV], [EU + 5, SV + 5.5]]);
  m.use(M.marble); m.cap(lobbyPoly, yl);
  m.use(M.timber); m.cap(loungePoly, yr);
  m.use(M.ceiling); m.cap(ring([[EU, SV], ...arc, [WU, NV], [WU, -19.5], [31, SV]]), yc, true);
  // inner faces of the rear walls
  m.use(M.stoneWall); rear.wall(m, ys, yw, -0.05);
  // plinth under the lobby glazing
  m.use(M.granite2); new Path(ring([[EU, SPLIT], ...arc, [entU0 + 0.6, NV]])).wall(m, yw, yl, 0.06);
  new Path(ring([[entU1 - 0.6, NV], [WU, NV]])).wall(m, yw, yl, 0.06);

  // ---------- East: stair recess ----------
  const R0 = 0, R1 = 5.5, RD = -5;
  m.use(M.granite);
  side(m, fEast, R0 + 0.1, yw, ys, RD, 0, 1);
  side(m, fEast, R1, yw, ys, RD, 0, -1);
  m.box(fEast, R0, yw, -0.1, R0 + 0.5, ys, 0.1, 13);
  const top = steps(m, fEast, R0 + 0.5, R1, -0.6, yw, yr, 7, 0.32);
  m.use(M.granite); flat(m, fEast, R0, R1, RD, top, yr);
  m.use(M.granite); side(m, fEast, R0 + 0.5, yw, yr, top, -0.6, 1); flat(m, fEast, R0, R0 + 0.5, RD, -0.6, yr);
  for (const s of [0.6, 3, R1 - 0.1]) handrail(m, at(fEast, s, yw + 0.15, -0.6), at(fEast, s, yr, top));
  doors(m, fEast, 3, yr, RD);
  glaze(m, fEast, R0, 1.82, yr, yc, yr + 2.7, undefined, RD); glaze(m, fEast, 4.18, R1, yr, yc, yr + 2.7, undefined, RD);
  m.use(M.glass); m.rect(fEast, 1.82, yr + 2.78, 4.18, yc, RD);
  m.use(M.soffit); flat(m, fEast, R0, R1, RD, 0, yc - 0.02, true);
  downlight(m, at(fEast, 3, yc - 0.02, -3.8), 0.2);

  // ---------- East: raised lounge ----------
  const S1 = SPLIT - SV;
  glaze(m, fEast, R1, S1, yw, yc, yw + 2.7, M.blackPanel);
  m.use(M.blackPanel); m.rect(fEast, 0, yc, fEast.len, ys, 0);
  m.use(M.timberDark); back(m, fEast, R1, yr, S1, yw + 2.7, -0.05);
  glaze(m, fEast, S1, fEast.len, yl, yc, yl + 2.7);
  // step between lounge and lobby
  const sp = F(EU, SPLIT, 12, SPLIT);
  m.use(M.granite); m.rect(sp, 0, yl, sp.len, yr, 0);
  m.use(M.glass); m.rect(sp, 0.2, yr, 10, yr + 1.05, -0.1); back(m, sp, 0.2, yr, 10, yr + 1.05, -0.11);
  handrail(m, at(sp, 0.2, yr, -0.1), at(sp, 10, yr, -0.1), 1.08);
  steps(m, sp, 10.5, 13.5, 1.6, yl, yr, 5, 0.32, M.marble);
  // lounge back wall
  const lb = F(12, SPLIT, 12, SV);
  m.use(M.timber); m.rect(lb, 0, yl, lb.len, yc, 0);
  m.use(M.timberDark); for (let s = 0.2; s < lb.len; s += 0.3) m.box(lb, s, yr, 0, s + 0.1, yc, 0.06, 13);
  shelves(m, lb, 3, 11, yr, 0.08, 5);
  m.use(M.timberDark); m.box(lb, 3, yr, 2.2, 11, yr + 1.05, 2.9, 31);
  m.use(M.marble); m.box(lb, 2.9, yr + 1.05, 2.1, 11.1, yr + 1.1, 3.0, ALL);
  m.use(M.lampSoft); m.box(lb, 3.1, yr + 0.1, 2.9, 10.9, yr + 0.16, 2.92, 1);
  for (let i = 0; i < 4; i++) pendant(m, lb, 4 + i * 2, 2.6, yc, 1.6);
  for (let i = 0; i < 3; i++) { cafeSet(m, fEast, 7.5 + i * 3.2, -2.2, yr, M.fabric2); pendant(m, fEast, 7.5 + i * 3.2, -2.2, yc, 1.7); }
  for (let i = 0; i < 2; i++) cafeSet(m, fEast, 9 + i * 3.6, -6.5, yr, M.fabric3);
  potted(m, fEast, 2.5, -9, yr, 11, 1.3); potted(m, fEast, 15.2, -1.0, yr, 12);

  // ---------- Corner lounge ----------
  for (let i = 0; i < arc.length - 1; i++) {
    const f = F(...arc[i], ...arc[i + 1]);
    glaze(m, f, 0, f.len, yl, yc, yl + 2.7);
    m.use(M.glassFrost); m.rect(f, 0.04, yl + 1.05, f.len - 0.04, yl + 1.15, 0.01);
    m.use(M.blackPanel); m.rect(f, 0, yc, f.len, ys, 0);
  }
  // banquette following the curve
  const bq = new Path(ring(arc.slice(1, -1)));
  m.use(M.timberDark); bq.sweep(m, [[-0.5, yl], [-0.5, yl + 0.4]]); bq.sweep(m, [[-1.2, yl + 0.4], [-1.2, yl]]);
  m.use(M.fabric); bq.sweep(m, [[-0.5, yl + 0.4], [-0.5, yl + 1.0], [-0.65, yl + 1.0], [-0.7, yl + 0.5], [-1.2, yl + 0.5], [-1.2, yl + 0.4]]);
  for (const [s, g] of [[0, -1], [bq.len, 1]] as const) {
    const f = bq.frameAt(s); m.use(M.fabric);
    side(m, f, 0, yl + 0.5, yl + 1.0, -0.68, -0.5, g);
    side(m, f, 0, yl, yl + 0.5, -1.2, -0.5, g);
  }
  for (let i = 0; i < 5; i++) {
    const f = bq.frameAt(1.5 + (i * (bq.len - 3)) / 4);
    table(m, f, 0, -1.9, yl); chair(m, f, -0.4, -2.7, yl, 0.4, 1); chair(m, f, 0.45, -2.7, yl, -0.4, 1);
    pendant(m, f, 0, -1.9, yc, 2.4);
  }
  for (let i = 0; i < 3; i++) {
    const a = 0.35 + i * 0.45, u = CU - Math.cos(a) * 4.5, v = CV + Math.sin(a) * 4.5, f = facing(u, v, -Math.cos(a), Math.sin(a));
    cafeSet(m, f, 0, 0, yl, M.fabric3); pendant(m, f, 0, 0, yc, 2.2);
  }
  // coffee kiosk in the corner
  const kf = facing(9.5, -12, -1, 1);
  m.use(M.timber); m.box(kf, -3, yl, -0.4, 3, yl + 1.05, 0.4, 31);
  m.use(M.marble); m.box(kf, -3.1, yl + 1.05, -0.5, 3.1, yl + 1.1, 0.5, ALL);
  m.use(M.lampSoft); m.box(kf, -2.9, yl + 0.05, 0.4, 2.9, yl + 0.12, 0.42, 1);
  m.use(M.spider); m.box(kf, -1.5, yl + 1.1, -0.2, -0.6, yl + 1.55, 0.25, 31);
  m.use(M.glass); m.box(kf, 0.8, yl + 1.1, -0.3, 2.6, yl + 1.5, 0.3, 31);
  m.use(M.timberDark); m.box(kf, -3.2, yl, -3.2, 3.2, yc, -2.8, 31);
  shelves(m, kf, -2.8, 2.8, yl, -2.8, 8);
  m.use(M.timberDark); m.box(kf, -2.2, yl + 3.2, -0.1, 2.2, yl + 4.1, 0.1, ALL);
  m.use(M.inDark); for (const s of [-1.8, 1.8]) tube(m, at(kf, s, yl + 4.1, 0), at(kf, s, yc, 0), 0.015, 4);
  m.sign(kf, -1.9, yl + 3.3, 1.9, yl + 4.0, 0.13, { text: 'COFFEE', color: '#f3e6cf', glow: 0.8, font: 'sans', weight: 500 });
  for (let i = 0; i < 3; i++) pendant(m, kf, -2 + i * 2, 0.5, yc, 2.3);
  potted(m, facing(0, -14.6, -1, 0), 0, 0, yl, 21, 1.3); potted(m, facing(8.5, -3.2, 0, 1), 0, 0, yl, 22, 1.2);

  // ---------- North lobby ----------
  const e0 = entU0 + 0.6 - CU, e1 = entU1 - 0.6 - CU, ED = -2.6;
  const rd = e1 + 2.6;
  glaze(m, fNorth, 0, e0 - 0.15, yl, yc, yl + 2.7); glaze(m, fNorth, e1 + 0.15, rd - 0.98, yl, yc, yl + 2.7); glaze(m, fNorth, rd + 0.98, fNorth.len, yl, yc, yl + 2.7);
  m.use(M.glass); m.rect(fNorth, rd - 0.98, yl + 2.78, rd + 0.98, yc, 0);
  m.use(M.blackPanel); m.rect(fNorth, 0, yc, fNorth.len, ys, 0);
  // vestibule
  m.use(M.paving); flat(m, fNorth, e0, e1, ED, 0.1, yw + 0.01);
  m.use(M.granite);
  side(m, fNorth, e0, yw, yc, ED, 0, 1); side(m, fNorth, e1, yw, yc, ED, 0, -1);
  m.use(M.stoneWall); side(m, fNorth, e0 - 0.15, yl, yc, ED, 0, -1); side(m, fNorth, e1 + 0.15, yl, yc, ED, 0, 1);
  m.use(M.granite); m.rect(fNorth, e0 - 0.15, yw, e0, yc, 0.03); m.rect(fNorth, e1, yw, e1 + 0.15, yc, 0.03);
  const vt = steps(m, fNorth, e0, e1, -0.5, yw, yl, 2, 0.4);
  m.use(M.tread); flat(m, fNorth, e0, e1, ED, vt, yl + 0.005);
  const ec = (e0 + e1) / 2;
  doors(m, fNorth, ec - 1.6, yl, ED); doors(m, fNorth, ec + 1.6, yl, ED);
  glaze(m, fNorth, e0, ec - 2.78, yl, yc, yl + 2.7, undefined, ED); glaze(m, fNorth, ec + 2.78, e1, yl, yc, yl + 2.7, undefined, ED);
  glaze(m, fNorth, ec - 0.42, ec + 0.42, yl, yl + 2.7, yl + 2.65, undefined, ED);
  m.use(M.glass); m.rect(fNorth, ec - 2.78, yl + 2.78, ec + 2.78, yc, ED);
  // entrance canopy
  m.use(M.plantDark); m.box(fNorth, e0 - 0.3, yl + 3.28, ED, e1 + 0.3, yl + 3.72, 2.2, ALL);
  m.use(M.bronze); m.box(fNorth, e0 - 0.3, yl + 3.28, 2.2, e1 + 0.3, yl + 3.32, 2.24, 1);
  m.use(M.timber); flat(m, fNorth, e0 - 0.4, e1 + 0.4, ED, 2.0, yl + 3.27, true);
  for (let i = 0; i < 6; i++) downlight(m, at(fNorth, e0 + 0.6 + (i * (e1 - e0 - 1.2)) / 5, yl + 3.27, 1.0), 0.14);
  m.use(M.spider); for (const s of [e0, e1]) tube(m, at(fNorth, s, yl + 3.65, 1.9), at(fNorth, s, ys, 0.2), 0.025, 5);
  m.sign(fNorth, ec - 2.6, yl + 3.33, ec + 2.6, yl + 3.67, 2.27, { text: '21 COLLYER QUAY', color: '#f6f2ea', glow: 1.2, font: 'sans', weight: 600 });
  // accessible ramp along the facade into a side door
  m.use(M.granite); m.box(fNorth, rd - 1, yw, 0, rd + 1, yl, 1.5, 29);
  ramp(m, fNorth, rd + 4.8, rd + 1, 0.05, 1.5, yw, yw, yl);
  doors(m, fNorth, rd, yl, 0, 1.8);

  // Lift core
  const core = F(14, -17, 34, -17);
  m.use(M.stoneWall); gb(m, 14, -24, 34, -17, yl, yc, 13);
  m.use(M.timber); m.rect(core, 0, yl, core.len, yc, 0.02);
  m.use(M.timberDark); for (let s = 0.1; s < core.len; s += 0.4) m.box(core, s, yl, 0.02, s + 0.12, yc, 0.1, 13);
  for (const c of [2, 5, 15, 18]) {
    m.use(M.graniteDark); m.box(core, c - 1.1, yl, 0, c + 1.1, yl + 3.0, 0.16);
    m.use(M.spider); m.box(core, c - 0.7, yl, 0.16, c - 0.01, yl + 2.5, 0.19); m.box(core, c + 0.01, yl, 0.16, c + 0.7, yl + 2.5, 0.19);
    m.use(M.lampSoft); m.box(core, c - 0.3, yl + 2.65, 0.16, c + 0.3, yl + 2.8, 0.19);
  }
  m.use(M.lampSoft); m.box(core, 0, yc - 0.3, 0.1, core.len, yc - 0.22, 0.3, 33);
  // reception
  const rc = F(ec + CU - 3.5, -9.5, ec + CU + 3.5, -9.5);
  m.use(M.marble); m.box(rc, 0.5, yl, -0.5, 6.5, yl + 1.1, 0.4, 31);
  m.use(M.bronze); m.box(rc, 0.45, yl + 1.1, -0.55, 6.55, yl + 1.15, 0.45, ALL);
  m.use(M.lampSoft); m.box(rc, 0.6, yl + 0.08, 0.4, 6.4, yl + 0.14, 0.42, 1);
  m.sign(rc, 2, yl + 0.45, 5, yl + 0.95, 0.42, { text: 'wework', color: '#3a3a3a', glow: 0.2, font: 'serif', weight: 600 });
  for (let i = 0; i < 6; i++) turnstile(m, F(27, -13.5, 28, -13.5), i * 1.0, 0, yl);
  // interior columns
  for (const u of [13, 18.5, 30, 35]) { m.use(M.marble); post(m, GRID, u, -7.5, 0.9, 0.9, yl, yc, 0.06); m.use(M.bronze); post(m, GRID, u, -7.5, 0.94, 0.94, yl, yl + 0.15, 0.06); }
  // seating
  for (const [u, k] of [[12.5, 0], [16, 1], [33, 2]] as const) {
    const f = F(u, -12, u + 1, -12);
    sofa(m, f, 0, 0, yl, 2.4, k === 1 ? M.fabric2 : M.fabric3); table(m, f, 0, 1.4, yl, 0.55, 0.4);
    chair(m, f, -0.6, 2.6, yl, 0.3, -1, M.fabric); chair(m, f, 0.6, 2.6, yl, -0.3, -1, M.fabric);
  }
  for (const u of [10, 18.3, 30, 36.5]) potted(m, GRID, u, -3.2, yl, 30 + u, 1.3);
  for (const u of [11.5, 15.2]) { cafeSet(m, GRID, u, -4.6, yl, M.fabric2); pendant(m, GRID, u, -4.6, yc, 2.3); }
  // feature wall behind reception
  m.use(M.marble); m.box(core, 7.5, yl, 0.1, 12.5, yc - 0.4, 0.3);
  m.sign(core, 8.2, yl + 2.6, 11.8, yl + 3.5, 0.33, { text: 'wework', color: '#f6f2ea', glow: 1.0, font: 'serif', weight: 600 });
  m.use(M.timberDark); m.rect(core, 7.9, yl + 2.3, 12.1, yl + 3.8, 0.31);
  // planter troughs
  for (const u of [9.5, 33.5]) { m.use(M.inPot); gb(m, u, -10, u + 0.6, -6, yl, yl + 0.6, 31); for (let i = 0; i < 6; i++) clump(m, W(u + 0.3, yl + 0.65, -9.6 + i * 0.65), 0.45, 14, 200 + i + u); }
  // digital totem
  const tf = F(30.2, -5.5, 31.2, -5.5);
  m.use(M.inDark); m.box(tf, 0, yl, -0.1, 1, yl + 2.1, 0.1, 31); m.use(M.display); m.rect(tf, 0.08, yl + 0.6, 0.92, yl + 2.0, 0.11);
  // ceiling coffers and linear lights
  for (let v = -4; v > -16; v -= 3) {
    m.use(M.plaster); gb(m, 9, v - 0.2, WU, v + 0.2, yc - 0.3, yc, 35);
    m.use(M.lamp); for (let u = 10; u < WU - 3; u += 4.5) flat(m, GRID, u, u + 3.5, v - 1.6, v - 1.45, yc - 0.02, true);
  }
  for (let i = 0; i < 12; i++) { const a = hash(i, 1) * 1.5, r = 3 + hash(i, 2) * 6.5; downlight(m, W(CU - Math.cos(a) * r, yc, CV + Math.sin(a) * r), 0.15); }
  // feature chandelier over reception
  for (let i = 0; i < 9; i++) pendant(m, rc, 0.5 + i * 0.75, -0.3 + (i % 3) * 0.4, yc, 1.2 + hash(i, 4) * 0.8);

  // ---------- Street edge ----------
  for (let s = A + 1; s < B - 0.5; s += 1.8) bollard(m, path.at(s, yw, 0.25));
  lights(m, G, lod);
}

function lights(m: HeroMesh, G: number, lod: Lod) {
  const warm = '#ffd2a0';
  m.light({ pos: W(24, G + 3.0, 0.2), color: warm, intensity: 1.4, range: 14, live: lod === 0 });
  m.light({ pos: W(-3, G + 4.5, -3.5), color: warm, intensity: 1.2, range: 14, live: lod === 0 });
  if (lod > 1) return;
  for (const [u, v] of [[-6.5, -27], [-6.5, -19], [12, 0], [33, 0]] as const) m.light({ pos: W(u, G + 5, v), color: warm, intensity: 0.8, range: 10 });
  if (lod > 0) return;
  for (const [u, v] of [[3, -23], [2, -8], [8, -6], [15, -6], [24, -8], [32, -8]] as const) m.light({ pos: W(u, G + 4.2, v), color: '#ffdcb4', intensity: 1.0, range: 13 });
}
