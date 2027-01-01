// Rebuilt shell of IOI Central Boulevard Towers, measured from the leasing elevation and 2024–2026 photographs.
import { rng, type MeshBuilder, type Surf } from '../_kit/kit';
import { APRON, BEDS, DINING, EAST, GROUND, L, LOW, MAIN, outline, PLANTERS, PODIUM, PODS, rect, rounded, TRACK, WEST, WING, WING_GROUND, WING_PIERS, type P2, type Rect } from './layout';
import { all4, back, block, box4, DOWN, flat, hash, panel, quad, wall, walls, type Wall } from './ioi-rebuild-geo';
import { LV, OFFICE, PANE, PLAZA_X, SHELLS, STOREY, VENT_X, type Shell } from './ioi-rebuild-plan';
import { M } from './ioi-rebuild-skin';

const cells = (len: number, cw = PANE) => Math.max(1, Math.round(len / cw));
/** Faces the race cameras look at. */
const seen = (f: Wall) => f.out[2] < -0.5 || f.out[0] < -0.5 || (f.out[0] > 0.5 && f.p(0, 0)[0] > 50);
type Fit = readonly [number, number];

/** Glazing from y0 to y1 on a pane grid fitted to `fit`. v runs over [v0, v1] in the surface's own metres. */
function glaze(b: MeshBuilder, s: Surf, f: Wall, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, g = 1, fit: Fit = [0, f.len], d = 0, seed = 0) {
  if (u1 - u0 < 0.05 || y1 - y0 < 0.05) return;
  const [a, c] = fit, k = (cells(c - a) * PANE) / (c - a), e = 0.002;
  b.shade({ glow: g, phase: seed }, () => panel(b, s, f, u0, u1, y0, y1, d, [(u0 - a) * k, v0 + e, (u1 - a) * k, v1 - e]));
}

/** Lit run [from, to, level]. Levels of 10 and up are optional runs, 20 and up extra ones. */
type Run = readonly [number, number, number];
/** A storey lit in authored runs given as shares of [u0, u1]. */
function storey(b: MeshBuilder, s: Surf, f: Wall, y0: number, y1: number, h: number, row: number, runs: readonly Run[], u0 = 0, u1 = f.len, fit: Fit = [u0, u1], seed = 0) {
  const st = (fit[1] - fit[0]) / cells(fit[1] - fit[0]);
  const snap = (t: number) => Math.min(u1, Math.max(u0, fit[0] + Math.round((u0 + t * (u1 - u0) - fit[0]) / st) * st));
  const put = (a: number, c: number, g: number) => glaze(b, s, f, a, c, y0, y1, row * h, (row + 1) * h, g, fit, 0, seed);
  let u = u0;
  for (const [a, c, lv] of [...runs].sort((p, q) => p[0] - q[0])) {
    const s0 = Math.max(u, snap(a)), s1 = snap(c);
    if (s1 <= s0 || lv <= 0) continue;
    put(u, s0, 0); put(s0, s1, lv);
    u = s1;
  }
  put(u, u1, 0);
}

/** Square column with chamfered corners. */
function post(b: MeshBuilder, s: Surf, x: number, z: number, w: number, y0: number, y1: number) {
  const h = w / 2, c = 0.08;
  const ring: P2[] = b.near ? [[x - h + c, z - h], [x + h - c, z - h], [x + h, z - h + c], [x + h, z + h - c], [x + h - c, z + h], [x - h + c, z + h], [x - h, z + h - c], [x - h, z - h + c]] : rect(x - h, z - h, x + h, z + h);
  b.extrude(s, ring, y0, y1, { top: false, rows: 1, smooth: 0 });
}

// ---------------------------------------------------------------- towers

/** Lit runs read off commons-156456036 for the lowest floors of the west face, left to right. */
const WEST_RUNS: Record<number, Run[]> = {
  0: [[0.05, 0.38, 0.85]],
  1: [],
  2: [],
  3: [[0.82, 0.98, 0.4]],
  4: [[0.08, 0.9, 1]],
  5: [],
  6: [[0.55, 0.8, 0.7]],
  7: [[0.05, 0.25, 0.7], [0.65, 0.8, 0.7]],
  8: [[0.45, 0.85, 0.75]],
  9: [],
  10: [],
  11: [],
  12: [[0.3, 0.9, 0.8]],
  13: [],
  14: [[0.4, 0.65, 0.65]],
};
/** East Tower floors lit in the night photos from 2024 to 2026: share of the face, by floor. */
const EAST_RUNS: Record<number, number> = { 0: 0.5, 2: 0.95, 3: 0.9, 5: 0.6, 8: 0.8 };
function towerRuns(sh: Shell, k: number, side: number, west: boolean): Run[] {
  if (west && WEST_RUNS[k]) return WEST_RUNS[k];
  const r = rng(`ioi-runs-${sh.t.id}-${k}-${side}`);
  const lv = 0.7 + 0.3 * r();
  if (sh.t === EAST) {
    // The same floors tend to be lit around the tower, each face over its own stretch.
    const share = (EAST_RUNS[k] ?? 0) * (0.6 + 0.4 * r());
    if (share <= 0) return [];
    const a = r() * (1 - share);
    return [[a, a + share, lv]];
  }
  // West Tower: about one floor in three carries a run, a fifth of the glazing overall.
  const floorK = hash(k, 3), group = hash(Math.floor(k / 4), 5);
  const p = 0.35 + 1.3 * (0.6 * floorK + 0.4 * group);
  if (r() / p >= 0.32) return [];
  if (r() < 0.5) { const a = r() * 0.3; return [[a, Math.min(1, a + 0.5 + r() * 0.4), lv]]; }
  const a = r() * 0.25, c = 0.55 + r() * 0.2;
  return [[a, a + 0.15 + r() * 0.15, lv], [c, c + 0.12 + r() * 0.2, lv - 0.1]];
}

function towerFace(b: MeshBuilder, sh: Shell, f: Wall, i: number) {
  const west = sh.t === WEST, main = f.len > 20;
  const shaded = Math.abs(f.out[2]) > 0.5; // north and south faces carry paired sunshades
  const rich = b.near && (seen(f) || !west);
  const westFace = west && f.out[0] < -0.9 && main;
  glaze(b, west ? M.westCrown : M.eastCrown, f, 0, f.len, sh.crown, sh.top, 0, sh.top - sh.crown);
  if (b.lod === 2 || (!b.near && !seen(f) && west)) {
    glaze(b, west ? M.farWest : M.farEast, f, 0, f.len, sh.base, sh.crown, 0, sh.floors.length * sh.fh, 1, [0, f.len], 0, i * 7);
    return;
  }
  const skin = !main ? (west ? M.westNotch : M.eastNotch) : west ? (shaded ? M.westShade : M.west) : shaded ? M.eastShade : M.east;
  for (const s of sh.floors) {
    if (main) storey(b, skin, f, s.y, s.y + s.h, sh.fh, s.i, towerRuns(sh, s.i, i, westFace), 0, f.len, [0, f.len], i * 7);
    else glaze(b, skin, f, 0, f.len, s.y, s.y + s.h, s.i * sh.fh, (s.i + 1) * sh.fh);
    if (!main || !rich) continue;
    // Paired thin sunshades at the head and foot of the spandrel.
    const y0 = s.y + s.h * 0.26;
    if (shaded) for (const y of [s.y + 0.1, y0 - 0.06]) block(b, M.shade, f, -0.25, f.len + 0.25, y, y + 0.12, 0, 0.5, 'fb');
    else if (!west) block(b, M.shade, f, 0, f.len, y0 - 0.06, y0 + 0.06, 0, 0.35, 'fb');
  }
  block(b, M.shade, f, 0, f.len, sh.base - 0.2, sh.base + 0.15, -0.3, 0.12, 'fb');
  if (!main) return;
  for (const u of [0, f.len - 0.25]) block(b, M.shade, f, u, u + 0.25, sh.base, sh.top, 0, 0.15, 'fs');
  block(b, M.shade, f, 0, f.len, sh.top - 0.35, sh.top, 0, 0.2, 'fb');
}

function tower(b: MeshBuilder, sh: Shell) {
  const t = sh.t;
  walls(outline(t)).forEach((f, i) => towerFace(b, sh, f, i));
  b.cap(M.coffer, outline(t), sh.base, true);
  b.cap(M.roof, outline(t), sh.top);
  for (const f of all4(t.core)) panel(b, M.core, f, 0, f.len, LV.deck, sh.base);
  for (const [x, z] of t.cols) post(b, M.column, x, z, 1.4, LV.deck, sh.base);
  if (b.lod === 2) return;
  const cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2;
  const units: Rect[] = t === EAST ? [[cx - 22, cz + 9, cx - 8, cz + 15], [cx + 4, cz + 9, cx + 18, cz + 15], [cx - 10, cz - 15, cx + 6, cz - 9]] : [[cx - 12, cz - 22, cx + 12, cz - 14], [cx - 10, cz + 14, cx + 4, cz + 22]];
  for (const u of units) b.box(M.plant, [u[0], sh.top, u[1]], [u[2], sh.top + 2.2, u[3]], { top: M.roof });
  for (const [x, z] of [[t.x0 + t.nx + 1, t.z0 + 1], [t.x1 - t.nx - 1, t.z0 + 1], [t.x0 + t.nx + 1, t.z1 - 1], [t.x1 - t.nx - 1, t.z1 - 1]]) b.block(M.beacon, x, sh.top, z, 0.5, 0.7, 0.5);
}

// ---------------------------------------------------------------- main podium

type Zone = readonly [number, number, Surf, number];

function podiumSkin(b: MeshBuilder, f: Wall, zones: Zone[], runs: Run[][], seed: number) {
  if (b.lod === 2 || !seen(f)) {
    const foot = zones[0][3];
    glaze(b, M.farSkin, f, 0, f.len, foot, LV.office, foot, LV.office, 1, [0, f.len], 0, seed);
    glaze(b, M.farOffice, f, 0, f.len, LV.office, LV.deck, 0, 2 * OFFICE, 1, [0, f.len], 0, seed);
    return;
  }
  for (const [u0, u1, s, foot] of zones) {
    glaze(b, s, f, u0, u1, foot, LV.office, foot, LV.office, 1, [0, f.len], 0, seed);
    block(b, M.dark, f, u0, u1, foot - 0.1, foot + 0.02, -0.4, 0.02, 'fb');
  }
  for (let k = 0; k < 2; k++) storey(b, M.office, f, LV.office + k * OFFICE, LV.office + (k + 1) * OFFICE, OFFICE, k, runs[k], 0, f.len, [0, f.len], seed);
  block(b, M.shade, f, 0, f.len, LV.deck - 0.2, LV.deck + 0.25, -0.4, 0.25, 'ftb');
}

/** Kinds of frontage bay: 0 shop, 1 service doors, 2 entrance, 3 dim shop. */
const FRONTAGE = [0, 0, 3, 1, 0, 0, 3, 2, 0, 1, 0, 0];

/** Recessed frontage in bays of about 9 m; entrances sit deeper. */
function shops(b: MeshBuilder, f: Wall, y1: number, seed: number, entry = -1) {
  const n = Math.max(1, Math.round(f.len / 9)), st = f.len / n;
  const s = y1 > 5.2 ? M.frontTall : y1 > 4.5 ? M.frontWing : M.front;
  const rich = b.near && seen(f);
  for (let i = 0; i < n; i++) {
    let kind = FRONTAGE[(i + seed) % FRONTAGE.length];
    if (i === entry) kind = 2; else if (entry >= 0 && kind === 2) kind = 0;
    const a = i * st, c = (i + 1) * st, u = (i + seed) * 9, d = rich && kind === 2 ? -1.4 : 0;
    b.shade({ phase: kind }, () => panel(b, s, f, a, c, 0, y1, d, [u + 0.002, 0, u + 8.998, y1]));
    if (d < 0) {
      quad(b, M.dark, f.p(a, 0, 0), f.p(a, 0, d), f.p(a, y1, d), f.p(a, y1, 0), f.dir);
      quad(b, M.dark, f.p(c, 0, 0), f.p(c, 0, d), f.p(c, y1, d), f.p(c, y1, 0), back(f));
    }
    if (rich && i % 2 === 0 && i > 0) block(b, M.jamb, f, a - 0.4, a + 0.4, 0, y1, 0, 0.3, 'fs');
  }
}

function mainPodium(b: MeshBuilder) {
  const s = box4(MAIN), g = box4(GROUND);
  // North wall runs west from x = 80.
  const n = cells(s.n.len), st = s.n.len / n, snap = (x: number) => Math.round((MAIN[2] - x) / st) * st;
  const plaza = snap(PLAZA_X), vent = snap(VENT_X), px = MAIN[2] - plaza;
  podiumSkin(b, s.n, [
    [0, plaza, M.skinRaised, LV.raised], [plaza, vent, M.skin, LV.foot], [vent, s.n.len, M.skinHigh, LV.foot],
  ], [[[0.6, 0.75, 0.75]], [[0.02, 0.5, 0.85]]], 0);
  podiumSkin(b, s.e, [[0, s.e.len, M.skinRaised, LV.raised]], [[], [[0.25, 0.9, 0.85]]], 11);
  const south = wall(MAIN[0], MAIN[3], LOW[2], MAIN[3], 0, 1), tail = wall(LOW[2], MAIN[3], MAIN[2], MAIN[3], 0, 1);
  glaze(b, M.farOffice, south, 0, south.len, LV.office, LV.deck, 0, 2 * OFFICE, 1, [0, south.len], 0, 23);
  podiumSkin(b, tail, [[0, tail.len, M.skinRaised, LV.raised]], [], 29);

  if (b.lod === 2) { for (const f of [s.n, s.e, tail]) panel(b, M.dark, f, 0, f.len, -2, LV.raised); }
  else {
    flat(b, M.under, [MAIN[0], MAIN[1], px, MAIN[3]], LV.foot, true);
    flat(b, M.under, [px, MAIN[1], MAIN[2], MAIN[3]], LV.raised, true);
    const step = wall(px, MAIN[3], px, MAIN[1], 1, 0);
    panel(b, M.dark, step, 0, step.len, LV.foot, LV.raised);
    const gw = wall(px, GROUND[1], GROUND[0], GROUND[1], 0, -1), ge = wall(GROUND[2], GROUND[1], px, GROUND[1], 0, -1);
    // The entrance bay sits under the open glass.
    const bay = gw.len / Math.round(gw.len / 9), k = Math.floor((px - 23) / bay);
    shops(b, gw, LV.foot, 0, k); shops(b, ge, LV.raised, 5); shops(b, g.e, LV.raised, 4);
    panel(b, M.dark, tail, 0, tail.len, -2, LV.raised);
    const piers: P2[] = [-10, 2, 14].map((z): P2 => [MAIN[2] - 1.2, z]);
    for (let x = -22; x < 80; x += 12) if (x < 12 || x > 32) piers.push([x, MAIN[1] + 1.2]);
    for (const [x, z] of piers) post(b, M.pier, x, z, 1.2, -1, x > px ? LV.raised : LV.foot);
    // Landing of the link bridge from Marina Bay Suites.
    const u = MAIN[2] + 20.5;
    block(b, M.dark, s.n, u, u + 8.2, 5, 10.5, 0, 0.6);
    glaze(b, M.dining, s.n, u + 1, u + 7.2, 5.4, 9.6, 0, 4.2, 1, [u + 1, u + 7.2], 0.63);
  }

  // Lower wing on Commerce Street.
  const w = box4(LOW);
  b.cap(M.lawn, rect(...LOW), L.low);
  for (const f of [w.s, w.e]) {
    glaze(b, M.farSkin, f, 0, f.len, LV.foot, L.low, LV.foot, L.low, 1, [0, f.len], 0, 31);
    if (b.lod === 2) { panel(b, M.dark, f, 0, f.len, -2, LV.foot); continue; }
    glaze(b, M.shop, f, 0, f.len, 0, LV.foot, 0, LV.foot, 0.6);
    panel(b, M.dark, f, 0, f.len, -2, 0);
    block(b, M.shade, f, 0, f.len, L.low - 0.15, L.low + 0.25, -0.4, 0.25, 'ft');
  }
}

// ---------------------------------------------------------------- west wing

type WingKind = 'north' | 'corner' | 'south' | 'plain';

/** Lit runs per storey, bottom to top and left to right. On the west face the middle storey is one continuous
 * ribbon; the north face stays nearly dark (commons-172200800). */
const WING_RUNS: Record<WingKind, Run[][]> = {
  south: [[], [], [[0, 1, 1]], [[0.66, 0.94, 0.85]], [[0.02, 0.24, 0.8]]],
  corner: [[], [], [[0, 1, 1]], [], []],
  north: [[], [], [], [[0.3, 0.55, 0.45]], []],
  plain: [[], [], [[0.05, 0.5, 0.6]], [], [[0.6, 0.85, 0.5]]],
};

/** Share of a wall-wide run list that falls inside [u0, u1]. */
const within = (runs: Run[], len: number, u0: number, u1: number): Run[] =>
  runs.map(([a, c, g]): Run => [(a * len - u0) / (u1 - u0), (c * len - u0) / (u1 - u0), g]).filter(([a, c]) => c > 0 && a < 1);

function wingSkin(b: MeshBuilder, f: Wall, kind: WingKind, seed: number) {
  if (b.lod === 2) { glaze(b, M.farWing, f, 0, f.len, -2, LV.deck, -2 - LV.wing, 5 * STOREY, 1, [0, f.len], 0, seed); return; }
  const n = cells(f.len), st = f.len / n, at = (t: number) => Math.round(t * n) * st;
  const fit: Fit = [0, f.len];
  let spans: (readonly [number, number, Surf])[];
  switch (kind) {
    case 'north': spans = [[0, f.len, M.wingTaper]]; break;
    case 'south': spans = [[0, at(0.28), M.wingBroad], [at(0.28), at(0.5), M.wingLed], [at(0.5), f.len, M.wingAtrium]]; break;
    case 'corner': spans = [[0, f.len, M.wingBroad]]; break;
    case 'plain': spans = [[0, f.len, M.wingPlain]]; break;
    default: { const never: never = kind; return never; }
  }
  for (const [u0, u1, s] of spans) {
    for (let k = 0; k < 5; k++) {
      const y = LV.wing + k * STOREY;
      storey(b, s, f, y, y + STOREY, STOREY, k, within(WING_RUNS[kind][k], f.len, u0, u1), u0, u1, fit, seed);
    }
  }
  block(b, M.dark, f, 0, f.len, LV.wing - 0.1, LV.wing + 0.04, -0.4, 0.02, 'fb');
  block(b, M.shade, f, 0, f.len, LV.deck - 0.15, LV.deck + 0.25, -0.4, 0.15, 'ftb');
}

function westWing(b: MeshBuilder) {
  walls(WING).forEach((f, i) => {
    const [x, , z] = f.p(f.len / 2, 0);
    if (f.out[0] > 0.9 && x > -30) {
      const e = wall(-28.7, 34.7, -28.7, 21.1, 1, 0);
      glaze(b, M.farOffice, e, 0, e.len, LV.office, LV.deck, 0, 2 * OFFICE);
      return;
    }
    const kind: WingKind = f.out[0] < -0.9 ? (z < -10 ? 'corner' : 'south') : f.out[2] < -0.9 && f.len > 20 ? 'north' : f.len < 8 ? 'corner' : 'plain';
    wingSkin(b, f, kind, i * 5);
  });
  if (b.lod === 2) return;
  b.cap(M.under, WING, LV.wing, true);
  for (const f of walls(WING_GROUND)) {
    if (f.out[0] > 0.9) continue;
    if (seen(f)) shops(b, f, LV.wing, 70);
    else glaze(b, M.shopTall, f, 0, f.len, 0, LV.wing, 0, LV.wing, 0.6);
  }
  for (const [x, z] of WING_PIERS) post(b, M.pier, x, z, 1.6, -1, LV.wing);
  b.box(M.dark, [-29.2, -1, -19.2], [-28.5, LV.wing, -15.8]);
}

// ---------------------------------------------------------------- garden and street

function garden(b: MeshBuilder) {
  const y = LV.deck;
  b.cap(b.lod === 2 ? M.lawn : M.deck, PODIUM, y);
  for (const f of all4(DINING)) glaze(b, M.dining, f, 0, f.len, y, y + 4.2, 0, 4.2);
  const roof: Rect = [DINING[0] - 1.2, DINING[1] - 1.2, DINING[2] + 1.2, DINING[3] + 1.2];
  b.box(M.canopy, [roof[0], y + 4.2, roof[1]], [roof[2], y + 5, roof[3]], { bottom: b.lod < 2 ? M.under : false });
  if (b.lod === 2) return;
  const { x0, z0, x1, z1, r, w } = TRACK;
  b.cap(M.track, rounded(x0, z0, x1, z1, r), y + 0.04, false, [rounded(x0 + w, z0 + w, x1 - w, z1 - w, r - w)]);
  BEDS.forEach(([a, c, d, e], i) => {
    const k = Math.min(1.8, (d - a) / 3, (e - c) / 3);
    b.extrude(M.kerb, rounded(a, c, d, e, k, 3), y, y + 0.4, { top: i % 2 ? M.leaf : M.gold });
    if (b.near && d - a > 4 && e - c > 4) {
      const q = rng(`ioi-bed-${i}`);
      for (let j = 0; j < Math.min(10, (d - a + e - c) / 5); j++) {
        const s = Math.min(1.1, d - a, e - c) * (0.5 + 0.4 * q());
        b.ellipsoid(q() < 0.4 ? M.gold : M.leaf, [a + s + q() * (d - a - 2 * s), y + 0.45, c + s + q() * (e - c - 2 * s)], [s * 1.3, s * 0.6, s], 6, 3);
      }
    }
  });
  for (const p of PODS) {
    for (const f of all4(p)) glaze(b, M.dining, f, 0, f.len, y, y + 3.4, 0, 4.2);
    b.box(M.canopy, [p[0] - 0.5, y + 3.4, p[1] - 0.5], [p[2] + 0.5, y + 3.9, p[3] + 0.5], { bottom: M.under });
  }
  if (!b.near) return;
  for (const f of walls(PODIUM)) {
    if (!seen(f)) continue;
    b.beam(M.lip, f.p(0, y + 1.2, -0.2), f.p(f.len, y + 1.2, -0.2), 0.08, 0.06);
  }
  for (const z of [-12, -6, 6, 12]) b.block(M.timber, 70.4, y, z, 0.6, 0.45, 3);
}

function street(b: MeshBuilder) {
  if (b.lod === 2) return;
  b.extrude(M.paving, APRON, -2, 0.06);
  for (const p of PLANTERS) b.extrude(M.kerb, rect(...p), 0, 0.5, { top: M.gold });
  if (!b.near) return;
  // Pale dashes set into the paving along Central Boulevard.
  const r = rng('ioi-dashes');
  for (let i = 0; i < 200; i++) {
    const x = -28 + r() * 108, z = -27 + r() * 7;
    flat(b, M.dash, [x, z, x + 0.15, z + 0.9], 0.075);
  }
}

export function rebuild(b: MeshBuilder) {
  street(b);
  mainPodium(b);
  westWing(b);
  garden(b);
  for (const sh of SHELLS) tower(b, sh);
}
