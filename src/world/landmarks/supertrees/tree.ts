// One Supertree: planted trunk, core funnel with green ribs, dish and branching canopy.
import { rng } from '../_kit/kit';
import { TILE } from './atlas';
import { apronR, BED_Y, BEDS, doorAngle, plazaDist, ringR } from './beds';
import { buildCanopy, canopyExtras, ROOTS } from './canopy';
import { buildDoor, nearDoor } from './doors';
import { fern, frame, mass, planting, rosette, spray, vine, type Planting } from './foliage';
import { LAMP_UV, sf } from './look';
import { polar, type Emit, type P3 } from './mesh';
import { GRIND } from './ride';
import { ROAD } from './route';
import { DECK_R, DECK_Y, envelopeR, flare, SHAPES, SKYWAY_Y, type TreeShape } from './shape';
import { SITES, type TreeSite } from './sites';

const steel = { scan: 'metal-painted', scanStrength: 0.5, roughness: 0.72, metalness: 0, variation: 0.2, grime: 0 } as const;
const BRANCH = 0x74405a;
function mats() {
  return {
    branch: sf('branch', { ...steel, color: BRANCH, bake: false }),
    branchFar: sf('branchFar', { color: BRANCH, roughness: 0.72, metalness: 0, grime: 0, bake: false }),
    tube: sf('plain', { ...steel, color: 0x8a3e66, bake: false }),
    core: sf('core', { color: 0xccc8c0, roughness: 0.85, scan: 'fabric', grime: 0.1, bake: { light: 0.3 } }),
    rib: sf('rib', { ...steel, color: 0x74985a, bake: false }),
    ribDark: sf('rib', { ...steel, color: 0x66785a, bake: false }),
    dishTop: sf('top', { color: 0xb8b4aa, roughness: 0.8, variation: 0.2, scan: 'membrane' }),
    pv: sf('top', { color: 0x3c4654, roughness: 0.3, metalness: 0.2, pattern: 'tiles', cell: [1, 0.6], variation: 0.3, relief: 0.2 }),
    concrete: sf('core', { color: 0x8e8a84, roughness: 0.9, scan: 'concrete', scanStrength: 0.6, grime: 0.3 }, 1),
    dark: sf('plain', { color: 0x34363a, roughness: 0.65, metalness: 0.2, scan: 'metal-painted', bake: false }),
    shell: sf('shell', { color: 0x70485e, roughness: 0.75, variation: 0.1, grime: 0 }),
    spark: sf('spark', { color: 0x4a4044, roughness: 0.5, bake: { density: 0, opacity: 0 } }),
    kerb: sf('stone', { color: 0x55575a, roughness: 0.7, scan: 'granite', grime: 0.2 }),
    paving: sf('paving', { color: 0xb4a88e, color2: 0x6e6054, roughness: 0.88, scan: 'granite', scanStrength: 0.5, grime: 0.1, bake: { density: 0.5 } }),
    soil: sf('plain', { color: 0x3a3a26, roughness: 0.95, scan: 'concrete', scanStrength: 1.5 }),
    door: sf('glass', { color: 0x24282a, color2: 0x2e3032, pattern: 'curtain', coated: true, roughness: 0.16, cell: [1.0, 2.7], fill: [0.9, 0.92], glow: { mode: 'emit', color: 0xffd7a0, intensity: 0.08 } }),
    glass: sf('glass', { color: 0x3c484a, color2: 0x4a5254, pattern: 'curtain', coated: true, roughness: 0.14, cell: [1.6, 4.2], fill: [0.94, 0.9], reflect: 0.7, glow: { mode: 'windows', color: 0xffd0a0, lit: 0.7, intensity: 0.45, cluster: 4 } }),
    canopyGlass: sf('plain', { color: 0x3e464c, roughness: 0.25, metalness: 0.3, bake: false }),
    deck: sf('plain', { color: 0x48484a, color2: 0x343436, pattern: 'planks', cell: [2, 0.15], roughness: 0.8, scan: 'timber' }),
    turf: sf('plain', { color: 0x4e6a34, roughness: 0.95, scan: 'fabric', scanStrength: 1.5 }),
    uplight: sf('plain', { color: 0x6e7072, roughness: 0.6, metalness: 0.2, bake: false }),
    parapet: sf('plain', { color: 0x8e8e8c, roughness: 0.8, scan: 'concrete', scanStrength: 0.5, bake: false }),
    cable: sf('plain', { color: 0x8a8a8c, roughness: 0.6, metalness: 0.3, bake: false }),
    steel: sf('plain', { color: 0xa8aaac, roughness: 0.45, metalness: 0.5, scan: 'metal-brushed', bake: false }),
    purple: sf('plain', { color: 0x4a2c5e, roughness: 0.7, bake: false }),
    art: sf('art', { color: 0xffffff, roughness: 0.7, variation: 0, grime: 0, bake: false }),
    mesh: sf('mesh', { color: 0x6a6864, roughness: 0.6, variation: 0, grime: 0, bake: false }),
    fitting: sf('plain', { color: 0x8a8478, roughness: 0.6, glow: { mode: 'emit', color: 0xffd7a0, intensity: 1.6 }, bake: false }),
  };
}
export type Mats = ReturnType<typeof mats>;
let M_: Mats | undefined;
export const makeMats = () => (M_ ??= mats());

const hint = (p: P3): P3 => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] / l, -0.8, p[2] / l]; };

/** Cone of the core under the dish: [r, y] at u in 0..1. Deep and nearly straight. */
function funnel(s: TreeShape, u: number): [number, number] {
  const top = s.dishY - 0.5, base = Math.max(s.plant - 1.5, top - s.dishR * 1.55), r0 = s.core + 0.25;
  return [r0 + (s.dishR - 0.5 - r0) * (0.85 * u + 0.15 * u * u), base + (top - base) * u];
}

/** Camera-facing lamp; the vertex shader spreads the corners (see look.ts). */
function sparkPoint(e: Emit, p: P3, z: number, seed: number) {
  const c = (x: number, y: number) => e.v(p[0], p[1], p[2], 0, 1, 0, LAMP_UV + seed * 10 + x, Math.round(z * 10) * 10 + y);
  e.quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1));
}

/** Direction from a tree toward the nearest stretch of road or skyway, and the gap to it. */
export function roadSide(t: TreeSite): { a: number; gap: number } {
  let best = Infinity, a = 0;
  const see = (x: number, z: number, half: number) => {
    const d = Math.hypot(x - t.x, z - t.z) - half;
    if (d < best) { best = d; a = Math.atan2(t.z - z, x - t.x); }
  };
  for (const p of ROAD) see(p[0], p[1], p[2]);
  for (const p of GRIND) see(p[0], p[2], 2);
  return { a, gap: best };
}

/** Radius of the planted cladding. It swells outside the structural trunk, which alone sets the colliders. */
function cladding(s: TreeShape, big: boolean) {
  const swell = big ? 0.4 : 0.3 + 0.1 * s.r;
  return (y: number) => envelopeR(s, y) + swell * Math.min(1, Math.max(0.3, y / 5)) * (1 - 1.2 * Math.min(1, Math.max(0, (y - s.y0 + 2) / (s.plant - s.y0 + 2.5))));
}
const UPRIGHT = [TILE.nest, TILE.air, TILE.nest, TILE.bromeliad];
const FLAT = [TILE.bromeliad, TILE.air, TILE.ferns];
/** Rib pairs around the core. */
const ribs = (big: boolean) => (big ? 16 : 12);
const ribAt = (s: TreeShape, u: number): [number, number] => { const [r, y] = funnel(s, u); return [r + 0.35 + 0.25 * Math.sin(u * 3.1), y]; };

/** detail: 0 full (beside the route), 1 reduced, 2 distant LOD, 3 skyline LOD. */
export function buildTree(e: Emit, M: Mats, t: TreeSite, idx: number, detail: number) {
  const s = SHAPES[t.h], R = rng(t.id);
  const pick = <T,>(...v: T[]) => v[detail];
  const near = detail < 2, far = detail === 3;
  e.ox = t.x; e.oz = t.z; e.id = idx;
  const rot = R() * Math.PI * 2;
  const big = t.h >= 42, obs = t.h === 50;
  const P = planting(t.cluster, idx);
  const skin = sf('skin', { color: P.base, color2: P.drift, roughness: 0.9, variation: 0.2, relief: 0, grime: 0, bake: { ao: 0.6, density: 0.6 } }, P.keep);
  const seg = pick(big ? 28 : 16, big ? 20 : 12, big ? 12 : 8, big ? 8 : 6);
  const scale = s.R / 17.6, cols = ROOTS[t.h] * 8;
  const pv = t.cluster === 'grove' && s.pv;

  // ---- planted cladding
  const clad = cladding(s, big);
  const inset = pick(0.4, 0.35, 0.15, -0.2);
  const rows = pick(10, 8, 5, 3);
  const prof: number[][] = [[clad(0) - inset, -3, 0, 0.2, 0.5]];
  for (let i = 0; i <= rows; i++) {
    const y = -0.3 + ((s.plant + 0.3) * i) / rows;
    prof.push([clad(y) - inset, y, y / s.plant, 1, i === 0 ? 0.6 : 0.9]);
  }
  if (!far) prof.push([s.core, s.plant + 0.3, 1, 0.5, 0.6]);
  e.use(skin);
  e.rev(prof, seg, { jit: near ? (a, j) => 0.12 * Math.sin(a * 5 + j * 1.7 + idx) + 0.08 * Math.sin(a * 9 - j) : far ? undefined : (a, j) => 0.2 * Math.sin(a * 4 + j * 1.9 + idx) });

  const blocked = (a: number, y: number) => nearDoor(t, s, a, y, 0.4) || (t.h === 42 && y > SKYWAY_Y - 1 && y < SKYWAY_Y + 2.6);
  const species = (a: number, y: number) => {
    // Species run in tall drifts down the bays.
    const d = Math.sin(a * 4 + idx + y * 0.06) + Math.sin(a * 7 - y * 0.15 + idx * 2) * 0.8 + (R() - 0.5) * 1.2;
    return Math.min(3, Math.max(0, Math.floor(((d + 2.3) / 5.2) * 4)));
  };

  if (!far) {
    const road = roadSide(t).a;
    const area = Math.PI * 2 * s.r * s.plant;
    // Keep plants in the strips between columns.
    const bay = () => rot + ((Math.floor(R() * cols) + 1 + (R() - 0.5) * (big ? 0.95 : 1.0)) / cols) * Math.PI * 2;
    const spot = (bias: number, facing: number): [number, number] => {
      // The top of the planting is ragged.
      const y = 0.6 + Math.pow(R(), bias) * (s.plant + 0.2);
      let a = bay();
      if (Math.cos(a - road) < 0 && R() < facing) a += Math.PI;
      return [a, y];
    };
    // Many small masses; the flared foot of the big trees gets extra cover.
    const nM = Math.round(area * pick(big ? 2.9 : 2.3, 1.2, 0.42));
    for (let i = 0; i < nM; i++) {
      const [a, y] = spot(big ? 1.3 : 1.1, 0.3);
      if (blocked(a, y) || y > s.plant - 0.6 + 1.3 * Math.sin(a * 5 + idx)) continue;
      e.pr = Math.min(1, y / s.plant);
      const sz = pick(0.55, 0.85, 1.5) * (0.7 + 0.6 * R()) * (y > s.plant - 3 ? 0.8 : 1);
      const mode = detail === 0 && y < 10 ? (i % 4 === 0 ? 2 : 1) : 0;
      mass(e, R, P, P.tiles[species(a, y)], frame(a, clad(y) - inset, y), sz, inset * (big ? 0.95 : 1) + (R() - 0.4) * 0.35, mode);
    }
    if (near) {
      const k = (detail === 0 ? 1 : 0.35) * Math.sqrt(area / 200);
      const each = (n: number, bias: number, fn: (a: number, y: number, r: number) => void) => {
        for (let i = 0; i < n * k; i++) {
          const [a, y] = spot(bias, 0.7);
          if (blocked(a, y)) continue;
          e.pr = Math.min(1, y / s.plant);
          fn(a, y, clad(y) + 0.1);
        }
      };
      each(8, 3, (a, y, r) => rosette(e, R, P, frame(a, r + 0.1, y), 0.35 + 0.15 * R(), false));
      each(60, 1.4, (a, y, r) => mass(e, R, P, FLAT[Math.floor(R() * 3)], frame(a, r, y), 0.35 + 0.2 * R(), 0.15, 0));
      each(24, 1.8, (a, y, r) => fern(e, R, P, frame(a, r, y), 0.5 + 0.3 * R(), 3));
      each(60, 1.1, (a, y, r) => vine(e, R, P, frame(a, r, Math.max(2.5, y)), 1.4 + 1.6 * R(), species(a, y) % 2 ? TILE.trail : TILE.vine));
      each(40, 1.4, (a, y, r) => spray(e, R, P, UPRIGHT[Math.floor(R() * 4)], frame(a, r, y), 0.3 + 0.18 * R()));
      trunkLamps(e, M, R, s, clad, blocked, Math.round(area * (detail === 0 ? 1.0 : 0.5)));
    }
    e.pr = 0;
  }

  if (!far) buildFoot(e, M, t, s, P, seg, detail, R);
  if (big && near) buildDoor(e, M, t, s);

  // ---- core
  if (obs) buildObservatory(e, M, s, seg, far ? 2 : near ? 0 : 1);
  else {
    const fn = pick(4, 3, 2, 1);
    const fp: number[][] = [];
    for (let i = 0; i <= fn; i++) { const u = i / fn, [r, y] = funnel(s, u); fp.push([r, y, u, 1, 0.75 + 0.25 * u]); }
    e.use(M.core); e.rev(fp, seg);
    // Thick rounded lip.
    const lip = 0.45 + 0.25 * scale;
    e.rev(far ? [[s.dishR, s.dishY - lip, 1, 1], [s.dishR, s.dishY, 1, 1]] : [[s.dishR - 0.7, s.dishY - lip - 0.15, 1, 0.8], [s.dishR - 0.15, s.dishY - lip, 1, 0.8], [s.dishR, s.dishY - lip * 0.6, 1, 0.6], [s.dishR - 0.05, s.dishY - 0.08, 1, 0.6], [s.dishR - 0.2, s.dishY, 1, 0.6], [s.dishR - 0.6, s.dishY, 1, 0.6]], seg);
    // Bare neck of the concrete core between the planting and the cone.
    if (!far) { e.use(M.concrete); e.rev([[s.core + 0.2, s.plant - 1, 0, 0.15, 0.6], [s.core + 0.2, fp[0][1] + 0.1, 0, 0.3, 0.8]], Math.max(6, seg >> 1)); }
    e.use(M.dishTop); e.rev([[s.dishR - (far ? 0 : 0.6), s.dishY, 0, 1, 1], [0.6, s.dishY - 0.7, 0, 1, 0.75]], seg, { plan: true });
    const nr = ribs(big);
    if (pv && !far) {
      e.use(M.pv);
      const lift = near ? 0.1 : 0.25;
      for (let i = 0; i < nr; i++) {
        const a0 = rot + (i / nr) * Math.PI * 2 + 0.05, a1 = rot + ((i + 1) / nr) * Math.PI * 2 - 0.05;
        const q = (r: number) => s.dishY - 0.7 * ((s.dishR - 0.6 - r) / (s.dishR - 1.2)) + lift;
        const pt = (r: number, a: number) => { const p = polar(r, a, q(r)); return e.v(p[0], p[1], p[2], 0, 1, 0, p[0], p[2]); };
        e.k = 0.9 + 0.2 * (((i * 7 + idx * 3) % 11) / 10);
        e.quad(pt(s.dishR * 0.28, a0), pt(s.dishR - 0.75, a0), pt(s.dishR - 0.75, a1), pt(s.dishR * 0.28, a1));
      }
      e.k = 1;
    }
    if ((t.cluster === 'silver' || t.id === 'golden-south') && !far) {
      // Exhaust flues: the three Silver Garden trees vent the domes; the chimney is assumed in the tall Golden Garden tree.
      e.use(M.dark); e.rev([[s.core + 0.1, s.dishY - 1], [s.core + 0.1, s.dishY + 0.4], [s.core - 0.2, s.dishY + 0.4], [s.core - 0.2, s.dishY - 1, 0, 0, 0.2]], 10, { flat: true });
    }
    // Pairs of green ribs rise from the neck and hook over the lip.
    e.use(t.cluster === 'grove' ? M.rib : M.ribDark);
    const n = far ? 0 : near ? nr : nr / 2, rw = 0.24 * Math.max(0.85, scale);
    for (let i = 0; i < n; i++) for (const sd of detail === 0 ? [-1, 1] : [0]) {
      const a = rot + (i / n) * Math.PI * 2, st = detail === 0 ? 3 : 2;
      const P_ = (r: number, y: number) => polar(r, a + (sd * 0.22) / r, y);
      const pts: P3[] = [P_(s.core + 0.45, s.plant - 0.5)];
      for (let j = 0; j <= st; j++) { const [r, y] = ribAt(s, j / st); pts.push(P_(r, y)); }
      if (near) pts.push(P_(s.dishR + 0.25, s.dishY - 0.1), P_(s.dishR - 0.4, s.dishY + 0.12));
      if (near && sd <= 0) pts.push(polar(s.dishR * 0.25, a, s.dishY - 0.42));
      e.member(pts, sd ? rw : rw * 1.5, sd ? rw * 0.85 : rw * 1.2, detail === 0 ? 3 : near ? 2 : 1, 0, 1, hint, 0.8 + 0.3 * (((i * 3 + idx) % 5) / 4));
    }
    e.k = 1;
  }

  // ---- columns and canopy
  if (far) {
    e.use(M.shell);
    const ts = big ? [0, 0.3, 0.55, 0.8, 1] : [0, 0.4, 0.7, 1];
    e.rev(ts.map((q) => { const [r, y] = flare(s, q); return [r, y, q, 1.2, 1]; }), big ? 12 : 10, { uTurns: true });
    return;
  }
  e.use(near ? M.branch : M.branchFar);
  const nc = near ? cols : 8, cw = (near ? (big ? 0.26 : 0.17) : 0.24) * (0.8 + 0.2 * scale);
  // Columns stand proud of the planting on the large trunks and sink into it on the small ones.
  const colR = (y: number) => { const f = Math.min(1, y / s.y0); return clad(y) + (envelopeR(s, y) - clad(y)) * f * f * f + (big ? 0.12 : -0.15) * (1 - f * f) + (near ? 0 : 0.25); };
  const colA = (i: number) => rot + ((i + 0.5) / nc) * Math.PI * 2;
  for (let i = 0; i < nc; i++) {
    const a = colA(i);
    const y0 = nearDoor(t, s, a, 1, 0.3) ? 5.5 : 0;
    const st = near ? 4 : 2, pts: P3[] = [];
    for (let j = 0; j <= st; j++) { const y = y0 + ((s.y0 - y0) * j) / st; pts.push(polar(colR(y), a, y)); }
    e.ao = 0.9; e.k = near ? 1.1 : 0.7;
    e.member(pts, cw, cw * 0.85, detail === 0 ? 3 : near ? 2 : 1, 0, 0, hint, 0.3, 0.25);
    // Long diagonals brace neighbouring columns.
    if (near && (big || i % 2 === 0)) {
      const h = big ? 7 : 5.5;
      for (let y = (i % 3) * 1.7 + (y0 ? 6 : 0.5), k = i; y + h < s.y0; y += h * (big ? 1.6 : 2.4), k++) {
        const b = colA(i + (k % 2 ? 1 : -1));
        if (nearDoor(t, s, b, y, 0.3)) continue;
        e.member([polar(colR(y), a, y), polar(colR(y + h), b, y + h)], cw * 0.7, cw * 0.7, detail === 0 ? 2 : 1, 0, 0, hint, 0.3, 0.25);
      }
    }
  }
  e.k = 1; e.ao = 1;
  const lamps = buildCanopy(e, R, s, t.h, rot, detail);
  e.use(M.spark);
  for (const p of lamps) { e.glow = 0.6 + 0.6 * R(); sparkPoint(e, [p[0], p[1] - 0.25, p[2]], 0.2, Math.floor(R() * 90)); }
  e.glow = 1;
}

/** Show lamps scattered in loose clusters over the trunk. */
function trunkLamps(e: Emit, M: Mats, R: () => number, s: TreeShape, clad: (y: number) => number, blocked: (a: number, y: number) => boolean, n: number) {
  e.use(M.spark);
  for (let i = 0; i < n; i++) {
    const y = 1.5 + R() * (s.plant - 2), a = R() * 6.283;
    if (blocked(a, y)) continue;
    e.pr = y / s.plant; e.glow = 0.5 + 0.6 * R();
    sparkPoint(e, polar(clad(y) + 0.55, a, y), 0.1, Math.floor(R() * 90));
  }
  e.glow = 1; e.pr = 0;
}

/** Additive detail for the high and ultra tiers. */
export function treeExtras(e: Emit, M: Mats, t: TreeSite, idx: number, ultra: boolean) {
  const s = SHAPES[t.h], R = rng(`${t.id}:${ultra ? 'ultra' : 'high'}`), big = t.h >= 42;
  e.ox = t.x; e.oz = t.z; e.id = idx;
  const rot = rng(t.id)() * Math.PI * 2;
  const P = planting(t.cluster, idx), clad = cladding(s, big), road = roadSide(t).a;
  const blocked = (a: number, y: number) => nearDoor(t, s, a, y, 0.5) || (t.h === 42 && y > SKYWAY_Y - 1 && y < SKYWAY_Y + 2.6);
  const area = Math.PI * 2 * s.r * s.plant, k = Math.sqrt(area / 200);
  const each = (n: number, bias: number, fn: (a: number, y: number, r: number) => void) => {
    for (let i = 0; i < n * k; i++) {
      const y = 0.6 + Math.pow(R(), bias) * (s.plant - 0.4);
      let a = R() * 6.283;
      if (Math.cos(a - road) < 0 && R() < 0.6) a = 2 * road + Math.PI - a;
      if (blocked(a, y)) continue;
      e.pr = Math.min(1, y / s.plant);
      fn(a, y, clad(y) + 0.2);
    }
  };
  if (!ultra) {
    each(260, 1.3, (a, y, r) => mass(e, R, P, P.tiles[Math.floor(R() * 4)], frame(a, r - 0.3, y), 0.32 + 0.2 * R(), 0.4, 1));
    each(20, 2.5, (a, y, r) => rosette(e, R, P, frame(a, r, y), 0.32 + 0.15 * R(), y < 8));
    each(40, 1.8, (a, y, r) => fern(e, R, P, frame(a, r, y), 0.45 + 0.3 * R(), 5));
    each(40, 1.3, (a, y, r) => spray(e, R, P, UPRIGHT[Math.floor(R() * 4)], frame(a, r, y), 0.3 + 0.18 * R()));
  } else {
    each(20, 2.2, (a, y, r) => rosette(e, R, P, frame(a, r + 0.1, y), 0.28 + 0.2 * R(), true));
    each(40, 1.6, (a, y, r) => fern(e, R, P, frame(a, r + 0.1, y), 0.4 + 0.3 * R(), 6));
    each(50, 1.2, (a, y, r) => vine(e, R, P, frame(a, r, Math.max(2.5, y)), 1.2 + 1.5 * R(), R() < 0.5 ? TILE.trail : TILE.vine));
    if (t.h !== 50) {
      // Brackets tying the ribs back to the cone.
      const nr = ribs(big);
      e.use(M.ribDark);
      for (let i = 0; i < nr; i++) for (const u of [0.3, 0.55, 0.8]) {
        const a = rot + (i / nr) * Math.PI * 2, [r, y] = ribAt(s, u);
        e.member([polar(funnel(s, u)[0] - 0.05, a, y), polar(r, a, y)], 0.12, 0.12, 3, u, u, hint);
      }
    }
  }
  e.pr = 0;
  trunkLamps(e, M, R, s, clad, blocked, Math.round(area * 0.15));
  e.use(M.branch);
  const lamps = canopyExtras(e, R, s, t.h, rot, ultra);
  e.use(M.spark);
  for (const p of lamps) { e.glow = 0.6 + 0.6 * R(); sparkPoint(e, [p[0], p[1] - 0.25, p[2]], 0.2, Math.floor(R() * 90)); }
  e.glow = 1;
}

/** Raised planter with a dark seat kerb and uplights. */
export function buildFoot(e: Emit, M: Mats, t: TreeSite, s: TreeShape, P: Planting, seg: number, detail: number, R: () => number) {
  const fr = ringR(t), grove = t.cluster === 'grove', big = t.h >= 42;
  if (t.cluster !== 'golden') {
    // Leave the ring open in front of an entrance.
    const gap = big ? (t.h === 50 ? 0.9 : Math.asin(2.3 / fr)) : 0, arc = { from: doorAngle(t) + gap, to: doorAngle(t) + Math.PI * 2 - gap };
    const h = grove ? 0.45 : 0.3, w = grove ? 1.0 : 0.5;
    e.use(M.kerb);
    e.rev(detail < 2 ? [[fr, -3, 0, 0, 0.6], [fr, h - 0.05, 0, 0, 1], [fr - 0.06, h], [fr - w, h], [fr - w, h - 0.15]] : [[fr, -3], [fr, h], [fr - w, h - 0.1]], seg, { flat: true, ...arc });
    if (big && detail < 2) for (const [a, sg] of [[arc.from, -1], [arc.to, 1]]) {
      // Close the open ends of the kerb.
      const c = (r: number, y: number) => { const p = polar(r, a, y); return e.v(p[0], y, p[2], -Math.sin(a) * sg, 0, -Math.cos(a) * sg, r, y); };
      const q = [c(fr, -1), c(fr, h), c(s.foot - 1, h), c(s.foot - 1, -1)];
      if (sg > 0) q.reverse();
      e.quad(q[0], q[1], q[2], q[3]);
    }
    e.use(M.soil); e.rev([[fr - w, h - 0.1, 0, 0, 0.8], [s.foot - 0.9, 0.6, 0, 0, 0.4]], seg, { plan: true, ...arc });
    if (!grove) {
      e.use(M.paving);
      const out = apronR(t);
      const py = 0.05 + (e.id % 3) * 0.012;
      e.rev([[out + 0.6, -0.04], [out, py], [fr, py]], detail < 2 ? 28 : 12, { plan: true });
    }
  }
  if (detail > 1) return;
  // Grey box uplights.
  const nl = big ? 8 : 5;
  for (let i = 0; i < nl; i++) {
    const a = (i / nl) * Math.PI * 2 + 0.3, p = polar(s.foot + 0.6, a, 0.4);
    if (big && Math.cos(a - doorAngle(t)) > 0.7) continue;
    e.kit((k) => { k.block(M.uplight, p[0], 0.4, p[2], 0.5, 0.45, 0.4, { rotY: a, bevel: 0.04 }); k.block(M.fitting, p[0], 0.85, p[2], 0.36, 0.02, 0.26, { rotY: a }); }, 0, 0.6);
  }
  if (detail === 0) for (let i = 0; i < fr * 5; i++) {
    const a = R() * 6.283;
    if (big && Math.cos(a - doorAngle(t)) > (t.h === 50 ? 0.6 : 0.9)) continue;
    e.pr = 0.02;
    const r = s.foot + 0.1 + R() * Math.max(0.1, fr - s.foot - 1.6);
    if (i % 3) spray(e, R, P, UPRIGHT[i % 4], frame(a, r, 0.6), 0.5 + 0.25 * R());
    else fern(e, R, P, frame(a, r - 0.2, 0.8), 0.8, 3);
  }
  e.pr = 0;
}

/** Asphalt plaza of the grove. Each culling cell owns the squares nearest its trees; the shader draws the rings and trims the edge. */
function buildPlaza(e: Emit, M: Mats, trees: number[], detail: number) {
  if (SITES[trees[0]].cluster !== 'grove') return;
  const G = detail < 2 ? 5 : 10;
  e.ox = 0; e.oz = 0; e.use(M.paving); e.glow = 0;
  const own = (x: number, z: number) => { let b = 0, d = 1e9; for (let i = 0; i < 12; i++) { const q = Math.hypot(x - SITES[i].x, z - SITES[i].z); if (q < d) { d = q; b = i; } } return b; };
  const cache = new Map<number, number>();
  const v = (i: number, j: number) => {
    const key = i * 1000 + j;
    let q = cache.get(key);
    if (q === undefined) { const x = i * G, z = j * G; q = e.v(x, 0.05, z, 0, 1, 0, plazaDist(x, z), 0); cache.set(key, q); }
    return q;
  };
  for (let i = -80 / G; i < 90 / G; i++) for (let j = -90 / G; j < 100 / G; j++) {
    const x = (i + 0.5) * G, z = (j + 0.5) * G;
    if (plazaDist(x, z) > G * 0.75 || !trees.includes(own(x, z))) continue;
    e.id = trees[0];
    e.quad(v(i, j), v(i, j + 1), v(i + 1, j + 1), v(i + 1, j));
  }
  e.glow = 1;
}

/** Kerbed islands between the trees; their shrubs come from planting.ts. */
export function buildBeds(e: Emit, M: Mats, trees: number[], detail: number) {
  buildPlaza(e, M, trees, detail);
  const seg = detail < 2 ? 20 : 10;
  for (const [x, z, r, i] of BEDS) {
    if (!trees.includes(i)) continue;
    e.ox = x; e.oz = z; e.id = i;
    e.use(M.kerb);
    e.rev(detail < 2 ? [[r, -2, 0, 0, 0.6], [r, BED_Y + 0.05], [r - 0.05, BED_Y + 0.1], [r - 0.3, BED_Y + 0.1], [r - 0.3, BED_Y]] : [[r, -2], [r, BED_Y + 0.1]], seg, { flat: true });
    e.use(M.soil); e.rev([[r - 0.25, BED_Y, 0, 0, 0.7], [0.01, BED_Y + 0.15]], seg, { plan: true });
  }
}

function buildObservatory(e: Emit, M: Mats, s: TreeShape, seg0: number, lod: number) {
  const seg = lod === 0 ? 36 : lod === 1 ? 20 : Math.max(10, seg0);
  const lowDeck = 43.6, glassTop = 47.9;
  // Service drum and the banded underside of the lower deck.
  e.use(M.concrete);
  e.rev([[4.2, s.plant - 1, 0.1, 0.15, 0.6], [4.3, 35, 0.25, 0.25, 0.8], [4.8, 38.5, 0.4, 0.45, 0.9]], seg);
  e.use(M.core);
  e.rev([[4.8, 38.5, 0.4, 0.9, 0.8], [6.8, 40.8, 0.6, 1, 0.85], [11.2, lowDeck - 0.8, 0.9, 1, 0.9]], seg);
  e.use(M.dark);
  e.rev([[11.2, lowDeck - 0.8], [11.6, lowDeck - 0.5], [11.6, lowDeck], [8.5, lowDeck]], seg, { flat: true });
  // Glazed gallery under a thin roof.
  e.kit((k) => k.lathe(M.glass, [[8.8, 0], [9.6, glassTop - lowDeck - 0.2]], 0, lowDeck, 0, seg), 0, 1, 0.85);
  e.use(M.dark);
  e.rev([[9.6, glassTop - 0.3], [10.4, glassTop], [10.4, glassTop + 0.3], [8.2, DECK_Y - 0.4]], seg, { flat: true });
  // Green ring beam carrying the PV.
  e.use(M.rib);
  e.rev([[11.6, glassTop, 1, 1], [12.0, glassTop, 1, 1], [12.0, glassTop + 0.4, 1, 1], [11.6, glassTop + 0.4, 1, 0.6]], seg, { flat: true });
  if (lod > 0) { e.use(M.pv); e.rev([[13.2, glassTop + 0.6, 0], [11.0, glassTop + 0.8, 0]], seg, { plan: true }); }
  // Dark fascia, low parapet, decking and a turf mound.
  e.use(M.dark);
  e.rev([[8.2, DECK_Y - 0.7], [8.2, DECK_Y + 0.1], [7.9, DECK_Y + 0.1]], seg, { flat: true });
  e.use(M.parapet);
  e.rev([[8.2, DECK_Y + 0.1], [8.2, DECK_Y + 0.5], [7.9, DECK_Y + 0.5], [7.9, DECK_Y]], seg, { flat: true });
  e.use(M.deck); e.rev([[DECK_R + 0.3, DECK_Y], [2.0, DECK_Y]], seg, { plan: true });
  e.use(M.turf); e.rev([[3.0, DECK_Y - 0.05], [2.2, DECK_Y + 0.35], [1.2, DECK_Y + 0.75], [0.01, DECK_Y + 0.9]], Math.max(8, seg >> 1), { plan: true });
  if (lod === 2) return;
  // Glass balustrade: handrail and posts; the panes themselves are clear.
  e.use(M.steel); e.rev([[8.05, DECK_Y + 1.25], [8.05, DECK_Y + 1.35]], seg);
  e.use(M.dark);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; e.member([polar(8.05, a, DECK_Y), polar(8.05, a, DECK_Y + 1.3)], 0.14, 0.14, 2, 0, 0, hint); }
  const nr = 16;
  e.use(M.rib);
  for (let i = 0; i < nr; i++) {
    const a = (i / nr) * Math.PI * 2;
    const path: [number, number][] = [[4.7, 27], [5.2, 33], [6.0, 37.5], [7.8, 40.7], [11.8, 42.7], [13.2, 44.4], [13.6, 46.6], [12.8, 48.2], [10.6, 48.9], [8.3, 49.2]];
    const pts = (lod === 0 ? path : path.filter((_, j) => j % 2 === 0 || j === 9)).map(([r, y]) => polar(r, a, y));
    e.ao = 0.9;
    e.member(pts, 0.5, 0.4, lod === 0 ? 4 : 2, 0, 1, hint);
    e.ao = 1;
  }
  if (lod === 0) {
    // Rectangular PV panels laid almost flat over the ring beam, between the ribs.
    e.use(M.pv);
    for (let i = 0; i < nr; i++) {
      const a = ((i + 0.5) / nr) * Math.PI * 2;
      const pt = (r: number, o: number) => { const x = Math.cos(a) * r - Math.sin(a) * o, z = -Math.sin(a) * r - Math.cos(a) * o; return e.v(x, glassTop + 0.9 - (r - 10.8) * 0.12, z, 0, 1, 0, x, z); };
      e.quad(pt(10.8, -1.6), pt(13.2, -1.6), pt(13.2, 1.6), pt(10.8, 1.6));
    }
    // Lower gallery balustrade and the dark bands under it.
    e.use(M.steel); e.rev([[11.4, lowDeck + 1], [11.4, lowDeck + 1.12]], seg);
    e.use(M.dark);
    for (const [r, y] of [[6.0, 39.9], [8.0, 41.35], [9.8, 42.15]]) e.rev([[r - 0.5, y - 0.1], [r + 0.15, y - 0.1], [r + 0.15, y + 0.2]], seg, { flat: true });
    // Joints between the precast rings of the drum.
    for (const y of [31.5, 34, 36.5]) { const r = y < 35 ? 4.3 : 4.3 + ((y - 35) / 3.5) * 0.5; e.rev([[r + 0.04, y], [r + 0.06, y + 0.15]], seg); }
  }
}
