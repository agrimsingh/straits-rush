import { served } from '../../../crowds/shared/served';
import { Batch, PAT, type Surf } from '../../kit/batch';
import type { Rect } from '../../kit/atlas';
import { foodOf, inBowl, servedAt } from './food';
import { bin, bowl, crate, dish, foodDisc as disc, stack, stall as fitStall } from './fittings';
import { arc, batten, bbox, bcube, C, decal, decalAt, hang, lantern, rail, S, wall, wallFan, type Ctx } from './geo';
import { WALL, WING_END, type Front } from './front';
import * as L from './layout';
import { CP } from './patterns';
import { block, carry, clad, closeUp, PH, pic, ps, relief, sub, wrap } from './photo';

const { L2, HALL } = L;
const gloss = (c: number, r = 0.35) => S(c, r, CP.gloss);
const lam = (c: number) => S(c, 0.45, CP.laminate);

export const stall = (c: Ctx, s: L.Stall) => fitStall(c.b, c.g, c.gl, s, c.sg.sets[s.i], c.sg.decals);

/** Coarse stand-in shown at a distance. */
export function stallProxy(b: Batch, s: L.Stall) {
  b.at(s.x, L2, s.z, s.rot, () => {
    const hw = s.w / 2;
    b.use(C.white).box(-hw, 2.4, -s.d, hw, 3.35, 0.04, 'xXz');
    if (!s.open) { b.use(S(0x9c9a94, 0.5, PAT.shutter)).box(-hw, 0, -0.1, hw, 2.4, 0, 'xXyYz'); return; }
    b.use(S(0x8a8478, 0.6, 0, 0, 0.7)).box(-hw + 0.1, 0, -s.d, hw - 0.1, 2.4, -1.0, 'xXyYz');
    b.use(C.dull).box(-hw + 0.1, 0, -0.6, hw - 0.9, 0.9, 0.2, 'yz');
    b.use(S([0xd8d0c0, 0x2a4aa0, 0xb02a24, 0xd8b020][s.i % 4], 0.5, 0, 0, 1.2)).box(-hw + 0.1, 1.9, 0.05, hw - 0.1, 3.2, 0.27, 'yz');
  });
}

const flat = (g: Batch, r: Rect, x: number, y: number, z: number, w: number, d: number) => g.use(S(0xc0c0c0, 0.6, 0)).quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], r);
const MEALS = [0, 1, 2, 3, 5, 6, 7, 9, 11, 12, 13, 15, 16, 17, 18, 20, 21];

/** Lumpy meatball. */
function meatball(b: Batch, x: number, y: number, z: number, r: number, seed: number) {
  const n = 20, m = 12, k = b.count;
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, t = (j / m - 0.5) * Math.PI, nx = Math.cos(t) * Math.cos(a), ny = Math.sin(t), nz = -Math.cos(t) * Math.sin(a);
    const w = r * (1 + 0.05 * Math.sin(nx * 5 + seed) * Math.sin(ny * 6 + nz * 4 + seed * 2) + 0.04 * Math.sin(nz * 11 + nx * 7 + seed));
    b.vert(x + nx * w * 1.05, y + ny * w * 0.88, z + nz * w, nx, ny, nz, (nx + nz * 0.5) * 0.12 + seed, (ny + nz * 0.4) * 0.12);
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const p = k + j * (n + 1) + i; b.tri(p, p + 1, p + n + 2); b.tri(p, p + n + 2, p + n + 1); }
}

/** A tray of fishball noodles set down for one diner, built finely enough to sit in front of. */
function setMeal(c: Ctx, x: number, y: number, z: number, ry: number) {
  const { d: b, m: g } = c, r = new L.Rng(5);
  b.push(x, y, z, ry); g.push(x, y, z, ry);
  bcube(b.use(S(0x2a1c1a, 0.6, 0)), 0, 0, 0, 0.44, 0.012, 0.34, 0.03);
  for (const s of [-1, 1]) { bcube(b, 0, 0.01, s * 0.165, 0.42, 0.014, 0.012, 0.004); bcube(b, s * 0.215, 0.01, 0, 0.012, 0.014, 0.32, 0.004); }
  flat(g, c.sg.R.liner, 0, 0.0135, 0, 0.39, 0.3);
  const cx = 0.03, cz = -0.03, sy = 0.07;
  if (PH) {
    // Smooth bowl; the soup surface rises into the meatballs and greens of its photograph.
    b.use(gloss(0xe6e4dc, 0.25)).lathe(cx, 0.012, cz, [[0.05, 0], [0.055, 0.012], [0.075, 0.025], [0.092, 0.042], [0.105, 0.06], [0.113, 0.076], [0.112, 0.079], [0.108, 0.079], [0.1, 0.066], [0.094, 0.058]], 72, true);
    b.light = [0, 1, 2.0, 0.8];
    closeUp(b.use(ps(0.35, 0.7)), 'soup', cx, sy + 0.002, cz, 0.098, 0.02);
    b.light = null;
  } else {
  b.use(gloss(0xe6e4dc, 0.25)).lathe(cx, 0.012, cz, [[0.05, 0], [0.055, 0.012], [0.09, 0.04], [0.112, 0.075], [0.106, 0.076], [0.085, 0.045], [0, 0.04]], 32, true);
  b.light = [0, 1, 1.9, 1]; g.light = [0, 1, 2.3, 1];
  disc(g, cx, sy, cz, 0.096, c.sg.R.soup, 0.003);
  // A few strands breaking the surface.
  for (let i = 0; i < 12; i++) {
    const a = r.next() * 6.3, d = Math.sqrt(r.next()) * 0.06; let px = Math.cos(a) * d, pz = Math.sin(a) * d, h = r.next() * 6.3, py = sy - 0.001;
    const bend = r.range(-0.25, 0.25);
    b.use(S(r.pick([0xd8c898, 0xccbc88, 0xe0d0a4]), 0.4, 0));
    for (let k = 0; k < 10; k++) {
      h += bend + r.range(-0.15, 0.15); const qx = px + Math.cos(h) * 0.007, qz = pz + Math.sin(h) * 0.007;
      if (Math.hypot(qx, qz) > 0.088) break;
      const qy = sy - 0.001 + Math.sin((k / 9) * Math.PI) * 0.0045;
      b.tube([cx + px, py, cz + pz], [cx + qx, qy, cz + qz], 0.0017, 4); px = qx; pz = qz; py = qy;
    }
  }
  for (let i = 0; i < 40; i++) {
    const a = r.range(-1.9, 0.1), d = r.range(0.025, 0.075), s = r.range(0.005, 0.01);
    b.push(cx + Math.cos(a) * d, sy + r.range(0.003, 0.008), cz + Math.sin(a) * d, r.next() * 6, r.range(-0.4, 0.4), 0, [1, 0.12, 0.75]).use(S(r.pick([0x4e8a3a, 0x6a9a48, 0x3e7a34, 0x9ab870]), 0.5, 0)).lathe(0, 0, 0, [[s, 0], [0, s]], 6).pop();
  }
  [[-0.04, -0.03], [-0.008, -0.045], [-0.042, 0.018], [0.008, 0.045]].forEach(([fx, fz], i) => meatball(b.use(S(i % 2 ? 0xa08c7c : 0xa89484, 0.6, CP.food)), cx + fx, sy + 0.004, cz + fz, 0.019 + (i % 2) * 0.002, i * 3.1));
  b.light = g.light = null;
  }
  b.push(-0.15, 0.014, 0.02, 0.12); g.push(-0.15, 0.014, 0.02, 0.12);
  bcube(b.use(S(0xe8e6e0, 0.8)), 0, 0, 0, 0.026, 0.007, 0.22, 0.003); flat(g, c.sg.R.sleeve, 0, 0.0075, 0, 0.022, 0.21);
  b.pop(); g.pop(); b.pop(); g.pop();
}

const kitchens = L.stalls.filter((s) => s.open && s.from === 0 && s.until === 24 && foodOf(s.menu[0]));
/** A dish from one of the three stalls nearest a table. */
function nearby(x: number, z: number) {
  const d = (s: L.Stall) => Math.hypot(s.x - x, s.z - z), near = [...kitchens].sort((a, b) => d(a) - d(b));
  return servedAt(near[Math.floor(L.hash(x * 3.1 + z * 7.7) * 3)], Math.floor(L.hash(x * 5.3 - z * 1.9) * 4))!;
}

function meal(c: Ctx, x: number, y: number, z: number, ry: number, r: L.Rng) {
  // Built aside when another layer serves it, so the draws that follow stay the same.
  const { d: b, m: g } = served.elsewhere ? { d: new Batch(), m: new Batch() } : c;
  b.push(x, y, z, ry); g.push(x, y, z, ry);
  let h = 0;
  if (r.next() < 0.6) { bcube(b.use(gloss(r.pick([0x3a2420, 0x2a2a2c, 0x6a2a24]), 0.45)), 0, 0, 0, 0.42, 0.015, 0.32, 0.01); h = 0.015; flat(g, c.sg.R.trayStrip, 0, h + 0.002, 0.13, 0.36, 0.05); }
  const m = r.pick(MEALS), pic = c.sg.pics.get(m)!;
  if (PH) {
    const i = nearby(x, z);
    dish(b, i, -0.05, h, -0.02, 0.105, m);
    if (inBowl(i)) b.use(S(0x3a6a50)).tube([0.0, h + 0.068, -0.1], [0.05, h + 0.07, 0.1], 0.004, 3).tube([0.015, h + 0.068, -0.1], [0.065, h + 0.07, 0.1], 0.004, 3);
  } else if (m >= 12 && m <= 17) {
    bowl(b, -0.05, h, -0.02, 0.1, r.pick([0xe0e0d8, 0xe0e0d8, 0x8ab0a0])); disc(g, -0.05, h + 0.05, -0.02, 0.086, pic, 0.014);
    b.use(S(m === 13 ? 0xc8bca8 : 0x4a7a30, 0.5, CP.food)); for (let i = 0; i < 3; i++) b.ball(-0.05 + Math.cos(i * 2.1 + m) * 0.035, h + 0.058, -0.02 + Math.sin(i * 2.1 + m) * 0.035, 0.014, 0.8, 6);
    b.use(S(0x3a6a50)).tube([0.0, h + 0.07, -0.1], [0.05, h + 0.075, 0.1], 0.005, 3).tube([0.015, h + 0.07, -0.1], [0.065, h + 0.075, 0.1], 0.005, 3);
  } else {
    b.use(gloss(r.pick([0xdcdcd4, 0xdcdcd4, 0xa8c8a0]), 0.25)).lathe(-0.05, h, -0.02, [[0.07, 0], [0.12, 0.022], [0.08, 0.01], [0, 0.01]], 12);
    disc(g, -0.05, h + 0.014, -0.02, 0.092, pic, 0.035);
    if (m < 3) b.use(S(0xe4dcc4, 0.7, CP.food)).lathe(-0.02, h + 0.02, -0.01, [[0.04, 0], [0.03, 0.025], [0, 0.035]], 8, true);
  }
  if (r.next() < 0.5) { b.use(gloss(0xe8e6de, 0.25)).cyl(0.13, h, -0.05, 0.03, 0.08, 8, 0.04); b.use(gloss(0x6a3a1a, 0.2)).cyl(0.13, h + 0.075, -0.05, 0.036, 0.008, 8); }
  else { b.use(gloss(r.pick([0x6a3a1a, 0xc8d070, 0xd88a2a, 0x3a1a10]), 0.2)).cyl(0.13, h, -0.05, 0.03, 0.12, 8, 0.04); b.use(S(0xe0e0e0)).tube([0.13, h + 0.1, -0.05], [0.15, h + 0.19, -0.04], 0.004, 3); }
  bowl(b, 0.13, h, 0.08, 0.035, 0xe0e0d8);
  b.pop(); g.pop();
}

/** A carrier bag or tote. */
function bag(b: Batch, x: number, y: number, z: number, r: L.Rng, col?: number) {
  if (PH) {
    const q = r.next(), n = ['tote', 'pack', 'carriers', 'carriersRed'][Math.floor(q * 4)];
    b.at(x, y, z, r.next() * 3, () => carry(b, n, 0, 0, 0, n === 'pack' ? 0.38 : n === 'tote' ? 0.36 : 0.3, n === 'pack' ? 0.6 : 0.4, 10));
    return;
  }
  const c = col ?? r.pick([0xd8a0a0, 0xd8d4c8, 0x3a4a6a, 0x6a5a48, 0x2a2a2c, 0x8a3a34, 0xc8b890]);
  b.push(x, y, z, r.next() * 3, r.range(-0.08, 0.08), 0, [1.3, 1, 0.7]);
  b.use(S(c, 0.8, CP.cloth)).lathe(0, 0, 0, [[0.1, 0], [0.13, 0.08], [0.12, 0.2], [0.08, 0.26], [0, 0.24]], 8, true);
  b.tube([-0.06, 0.25, 0], [0, 0.36, 0], 0.01, 3).tube([0, 0.36, 0], [0.06, 0.25, 0], 0.01, 3);
  b.pop();
}

export function table(c: Ctx, t: L.Table, r: L.Rng) {
  const b = c.b, y = L2;
  const leg = (x: number, z: number, h: number, k: number) => {
    b.use(C.iron).cube(x, y, z, 0.22 * k, 0.015, 0.22 * k, 'y').lathe(x, y + 0.015, z, [[0.06 * k, 0], [0.035 * k, 0.05], [0.035 * k, h - 0.04], [0.08 * k, h - 0.015]], 8);
  };
  leg(t.x, t.z, 0.72, 1.3);
  if (t.round) {
    b.use(C.black).lathe(t.x, y + 0.715, t.z, [[0, 0], [t.hw, 0], [t.hw, 0.035]], 28);
    b.use(lam(t.color)).lathe(t.x, y + 0.75, t.z, [[t.hw, 0], [t.hw - 0.01, 0.01], [0, 0.01]], 28);
  } else {
    b.at(t.x, y, t.z, r.range(-0.012, 0.012), () => {
      bbox(b.use(C.black), -t.hw, 0.73, -t.hd, t.hw, 0.762, t.hd, 0.01, true, false);
      b.use(lam(t.color)).floor(-t.hw + 0.01, -t.hd + 0.01, t.hw - 0.01, t.hd - 0.01, 0.762, 4);
      b.use(C.black);
      for (const s of [-1, 1]) { b.floor(-t.hw, s > 0 ? t.hd - 0.01 : -t.hd, t.hw, s > 0 ? t.hd : -t.hd + 0.01, 0.762, 4); b.floor(s > 0 ? t.hw - 0.01 : -t.hw, -t.hd, s > 0 ? t.hw : -t.hw + 0.01, t.hd, 0.762, 4); }
    });
    b.use(C.iron).cube(t.x, y + 0.68, t.z, t.hw * 1.2, 0.035, t.hd * 1.2, 'Y');
  }
  const ti = L.tables.indexOf(t);
  flat(c.g, c.sg.R['num' + (ti % 8)], t.x + t.hw * (t.round ? 0.6 : 0.85), y + 0.765, t.z + (t.round ? 0 : t.hd * 0.85), 0.09, 0.06);
  // Stacked crockery left for clearing, and the bag that holds a seat.
  if (t.round && !t.diners.length && t.x > 15) setMeal(c, t.x, y + 0.762, t.z + 0.25, 0);
  else if (t.round && !t.diners.length && PH) c.d.at(t.x - 0.05, y + 0.762, t.z - 0.3, 0.4, () => carry(c.d, 'tote', 0, 0, 0, 0.24, 0.5, 12));
  else if (t.round && !t.diners.length) { c.d.at(t.x - 0.05, y + 0.762, t.z - 0.3, 0.4, () => { bcube(c.d.use(S(0xd8a088, 0.8, CP.cloth)), 0, 0, 0, 0.16, 0.1, 0.12, 0.03); c.d.tube([-0.05, 0.1, 0], [0, 0.17, 0], 0.008, 3).tube([0, 0.17, 0], [0.05, 0.1, 0], 0.008, 3); }); }
  else if (!t.round && ti % 9 === 2) { stack(c.d, t.x - t.hw * 0.6, y + 0.762, t.z, 0xdcdcd2, 0.26, 0.11, true); stack(c.d, t.x - t.hw * 0.6 + 0.24, y + 0.762, t.z + 0.05, 0xa83a2c, 0.2, 0.08); }
  t.seats.forEach(([sx, sz], k) => {
    leg(sx, sz, 0.43, 0.8);
    b.use(lam(t.seat)).lathe(sx, y + 0.42, sz, [[0.08, 0], [0.16, 0.005], [0.17, 0.02], [0.16, 0.04], [0, 0.042]], 14, true);
    const dx = t.round ? (sx - t.x) / 0.82 : t.along === 'x' ? 0 : Math.sign(sx - t.x), dz = t.round ? (sz - t.z) / 0.82 : t.along === 'x' ? Math.sign(sz - t.z) : 0;
    const reach = t.round ? 0.3 : 0.2, mx = t.round ? t.x + dx * reach : t.along === 'x' ? sx : t.x + dx * reach, mz = t.round ? t.z + dz * reach : t.along === 'x' ? t.z + dz * reach : sz;
    const q = r.next();
    if (t.diners.includes(k)) {
      meal(c, mx, y + 0.762, mz, Math.atan2(dx, dz) + r.range(-0.2, 0.2), r);
      // Belongings on the floor beside the stool.
      if (q < 0.18) { const bx = sx - dz * 0.3 + dx * 0.1, bz = sz + dx * 0.3 + dz * 0.1; bag(c.d, bx, y, bz, r); c.blobs.push({ x: bx, z: bz, hw: 0.08, hd: 0.08, k: 0.6 }); }
      else if (q > 0.8 && c.detail > 1) c.d.at(mx + dz * 0.2, y + 0.762, mz - dx * 0.2, r.next() * 3, () => { bcube(c.d.use(S(0xe4e2da, 0.9, CP.cloth)), 0, 0, 0, 0.08, 0.012, 0.07, 0.005); c.d.use(C.steel).cube(0.07, 0, 0, 0.03, 0.006, 0.13); });
      else if (q < 0.26) c.d.at(mx - dz * 0.24, y + 0.762, mz + dx * 0.24, r.next() * 3, () => bcube(c.d.use(gloss(0x1c1c20)), 0, 0, 0, 0.07, 0.01, 0.14, 0.004));
    } else if (t.round && !t.diners.length) return;
    else if (q < 0.14) c.d.at(mx, y + 0.762, mz, r.next() * 3, () => bcube(c.d.use(S(r.pick([0xe8e0d0, 0x7ab0d8, 0xe8a0a0]), 0.6)), 0, 0, 0, 0.1, 0.03, 0.06, 0.01));
    else if (q < 0.2 && t.diners.length) bag(c.d, sx, y + 0.46, sz, r);
  });
  if (!t.round && !t.diners.length && r.next() < 0.35) bag(c.d, t.x, y + 0.762, t.z, r);
}

function rack(c: Ctx, x: number, z: number, ry: number, r: L.Rng) {
  const b = c.b;
  b.at(x, L2, z, ry, () => {
    b.use(C.steel);
    for (let i = 0; i < 6; i++) b.cube(0, 0.15 + i * 0.26, 0, 1.1, 0.02, 0.6);
    for (const [a, e] of [[-0.54, -0.29], [0.54, -0.29], [-0.54, 0.29], [0.54, 0.29]]) b.cube(a, 0, e, 0.03, 1.6, 0.03);
    for (let i = 0; i < 6; i++) for (const o of [-0.26, 0.26]) {
      if (r.next() < 0.3) continue;
      const yy = 0.17 + i * 0.26;
      b.use(gloss(i % 2 ? 0x2f7a4a : 0x2a2a2c, 0.4)).cube(o, yy, 0.02, 0.42, i === 0 ? 0.15 : 0.02, 0.32, 'y');
      if (i > 0) { bowl(b, o - 0.07, yy + 0.02, 0.02, 0.08, 0xdcdcd2); b.use(S(0xc8b8a0)).cyl(o + 0.12, yy + 0.02, 0, 0.03, 0.11, 6, 0.04); }
    }
    b.use(S(0x1f7a44)).cube(0, 1.6, 0, 1.1, 0.26, 0.04);
    bin(b, 0.85, 0, 0x55585a, 0.22, 0.75); crate(b, -0.85, 0, 0, 0x2c5aa8); crate(b, -0.85, 0.28, 0, 0x2c5aa8);
  });
  decalAt(c.g, c.sg.R.tray, x + Math.sin(ry) * 0.015, L2 + 1.6, z + Math.cos(ry) * 0.015, ry, 1.1, 0.26, 0.4);
}

/** Clearing trolley loaded with crockery. */
function trolley(c: Ctx, x: number, z: number, ry: number, r: L.Rng) {
  const b = c.b;
  b.at(x, L2, z, ry, () => {
    b.use(C.steel);
    for (const y of [0.2, 0.55, 0.9]) bcube(b, 0, y, 0, 0.8, 0.03, 0.5, 0.01, true);
    for (const i of [-1, 1]) for (const j of [-1, 1]) { b.tube([i * 0.38, 0.08, j * 0.23], [i * 0.38, 1.0, j * 0.23], 0.014, 5); b.use(C.black).cube(i * 0.36, 0, j * 0.2, 0.08, 0.08, 0.04); b.use(C.steel); }
    b.tube([0.38, 1.0, -0.23], [0.38, 1.0, 0.23], 0.014, 5);
    crate(b, -0.15, 0.23, 0, r.pick([0x2c5aa8, 0xa82a26, 0x3a7a4a]));
    for (let i = 0; i < 5; i++) b.use(gloss(0x2a2a2c)).cube(0, 0.58 + i * 0.025, 0, 0.42, 0.02, 0.32, 'y');
    for (const o of [-0.2, 0.15]) stack(b, o, 0.93, r.range(-0.05, 0.05), r.pick([0xdcdcd2, 0xb85a48, 0x7ab098]), r.range(0.15, 0.28), 0.1);
  });
  const side = Math.abs(Math.sin(ry)) > 0.7, hw = side ? 0.25 : 0.4, hd = side ? 0.4 : 0.25;
  c.col.on(L2, x - hw, z - hd, x + hw, z + hd); c.blobs.push({ x, z, hw, hd });
}

function amenities(c: Ctx) {
  const { b, g } = c, R = c.sg.R, T = L.TOILET;
  b.use(C.white).box(T.x0, L2, T.z0, T.x1, L.ROOF, T.z1, 'yYZ');
  // Tiled toilet front: washbasins and two doors.
  b.at((T.x0 + T.x1) / 2, L2, T.z0, Math.PI, () => {
    const w = (T.x1 - T.x0) / 2;
    wall(b.use(C.tile), -w, 0.01, w, 0.01, 0, 2.4); wall(b.use(C.tilePink), -w, 0.015, w, 0.015, 1.0, 1.2);
    b.use(C.salmon).box(-w, 2.4, 0, w, 3.35, 0.08, 'z');
    for (const o of [-1.95, -0.75]) {
      b.use(C.dull).box(o - 0.5, 0, 0, o + 0.5, 2.2, 0.05, 'yz');
      b.use(S(0x8a6a50, 0.55, PAT.wood)).box(o - 0.44, 0, 0, o + 0.44, 2.14, 0.07, 'yz');
      b.use(C.steel).box(o - 0.4, 0.05, 0.07, o + 0.4, 0.3, 0.075, 'z').cube(o + 0.32, 0.95, 0.1, 0.03, 0.3, 0.03);
    }
    b.use(C.steel).cube(1.3, 0.7, 0.28, 2.0, 0.18, 0.55);
    b.use(S(0x8aa0a8, 0.06, 0, 1)).cube(1.3, 1.15, 0.02, 1.9, 0.7, 0.02);
    for (const o of [0.7, 1.3, 1.9]) { b.use(C.dull).floor(o - 0.22, 0.1, o + 0.22, 0.45, 0.882, 2); b.use(C.steel).tube([o, 1.02, 0], [o, 1.02, 0.18], 0.015).tube([o, 1.02, 0.18], [o, 0.96, 0.18], 0.015); b.use(S(0xd88aa0)).cube(o + 0.28, 1.0, 0.05, 0.08, 0.14, 0.08); }
    b.use(S(0xd8d8d4)).cube(0.05, 1.2, 0.08, 0.25, 0.35, 0.14);
    bin(b, 0.05, 0.3, 0x55585a, 0.18, 0.6);
  });
  const tm = (T.x0 + T.x1) / 2;
  decalAt(g, R.men, tm + 1.95, L2 + 1.4, T.z0 - 0.07, Math.PI, 0.3, 0.38); decalAt(g, R.women, tm + 0.75, L2 + 1.4, T.z0 - 0.07, Math.PI, 0.3, 0.38);
  c.col.on(L2, T.x0 + 0.3, T.z0 - 0.55, tm + 0.15, T.z0); c.blobs.push({ x: tm - 1.3, z: T.z0 - 0.28, hw: 1, hd: 0.28 });
  decalAt(g, R.toilet, tm - 1.3, L2 + 2.65, T.z0 - 0.08, Math.PI, 1.6, 0.4, 0.8);
  // End walls of the stall islands.
  L.BLOCKS.forEach((k, i) => {
    for (const s of [-1, 1]) {
      const x = s < 0 ? k.x0 : k.x1, z = (k.z0 + k.z1) / 2;
      if ((i === 3 && s > 0) || i === 4) continue;
      bbox(b.use(C.white), x - 0.07, L2, k.z0, x + 0.07, L2 + 2.4, k.z1, 0.02, false, false);
      b.use(C.granite).box(x - 0.08, L2, k.z0, x + 0.08, L2 + 0.12, k.z1, 'y');
      b.use(C.salmon).box(x - 0.07, L2 + 2.4, k.z0, x + 0.07, L2 + 3.35, k.z1, 'y');
      if (i === 1 || i === 2) b.use(C.salmon).box(x - 0.075, L2 + 1.0, k.z0, x + 0.075, L2 + 1.06, k.z1);
      const ry = (s * Math.PI) / 2, fx = x + s * 0.07;
      if (i === 1 || i === 2) {
        bcube(b.use(S(0x9a9c9a, 0.55, CP.paint, 0.3)), fx + s * 0.06, L2 + 0.9, z - 1.2, 0.12, 1.2, 1.3, 0.015, true);
        for (const o of [-1.6, -1.2, -0.8]) c.d.use(C.dull).tube([fx + s * 0.04, L2 + 2.1, z + o], [fx + s * 0.04, L2 + 3.6, z + o], 0.02, 5);
        for (let j = 0; j < 6; j++) c.d.use(C.black).cube(fx + s * 0.125, L2 + 1.2 + (j % 2) * 0.4, z - 1.6 + Math.floor(j / 2) * 0.4, 0.01, 0.15, 0.12);
        bcube(b.use(C.red), fx + s * 0.1, L2 + 0.8, z + 1.4, 0.2, 0.9, 0.75, 0.015, true);
        decalAt(g, R.hose, fx + s * 0.2, L2 + 1.0, z + 1.4, ry, 0.4, 0.5);
        wallFan(c, fx, L2 + 2.8, z + 0.3, ry);
        for (const o of [-0.1, 0.35]) decalAt(g, c.sg.decals.notices[o < 0 ? 7 : 3], fx, L2 + 1.35 + o * 0.2, z + o, ry, 0.3, 0.4);
        bcube(c.d.use(S(0xd8d6d0, 0.5)), fx + s * 0.03, L2 + 1.2, z + 0.75, 0.05, 0.1, 0.16, 0.01, true);
        if (s < 0) {
          bin(b, fx - 0.3, z - 2.4, 0x55585a, 0.22, 0.7, L2); crate(b, fx - 0.3, L2, z + 2.4, 0x2c4a80, 0.4, 0.28, 0.5); crate(b, fx - 0.32, L2 + 0.28, z + 2.38, 0x2c4a80, 0.4, 0.28, 0.5);
          for (const o of [-2.4, 2.4]) { c.col.on(L2, fx - 0.52, z + o - 0.25, fx, z + o + 0.25); c.blobs.push({ x: fx - 0.3, z: z + o, hw: 0.2, hd: 0.2 }); }
        }
      } else decalAt(g, R.tout, fx, L2 + 1.5, z, ry, 0.5, 0.35);
      decalAt(g, R['row' + [0, 1, 3, 5][i]], fx, L2 + 2.75, i === 1 || i === 2 ? z - 1.6 : z, ry, 1.1, 0.24, 0.3);
      if (i === 1 || i === 2) decalAt(g, R['row' + (i + 1)], fx, L2 + 2.75, z + 1.6, ry, 1.1, 0.24, 0.3);
    }
  });
  hang(c, R.down, 0, L2 + 2.55, L.TOP + 0.8, 0, 2.0, 0.38, L.ROOF, 0.6);
  hang(c, R.red, 5.9, L2 + 2.6, 19.0, -Math.PI / 2, 0.9, 0.45, L.ROOF, 0.6);
  hang(c, R.green, 7.2, L2 + 2.6, 30.2, -Math.PI / 2, 0.9, 0.45, L.ROOF, 0.6);
  hang(c, R.toilet, 3.6, L2 + 2.6, 28.6, Math.PI, 1.5, 0.38, L.ROOF, 0.6);
  hang(c, R.exit, 23.3, L2 + 2.7, 19.6, 0, 0.6, 0.24, L.ROOF, 1.4);
  hang(c, R.exit, -8.4, L2 + 2.7, 8, 0, 0.6, 0.24, L.ROOF, 1.4);
  // Service door in the far wall.
  b.use(S(0x6a7076, 0.5, 1, 0.3)).cube(L.EDGE - 0.03, L2, 7.2, 0.06, 2.2, 1.6, 'yX');
  b.use(C.steel).cube(L.EDGE - 0.08, L2 + 1.0, 7.2, 0.04, 0.04, 1.3);
  decalAt(g, R.exit, L.EDGE, L2 + 2.35, 7.2, -Math.PI / 2, 0.5, 0.2, 1.4);
}

/** A distant stall front in a frame facing +z, for views the visitor cannot reach. */
function vista(c: Ctx, x: number, z: number, ry: number, n: number, w: number, d: number, seed: number, shut = -1) {
  const { b, g } = c, open = L.stalls.filter((s) => s.open && !s.look && s.until > 20), gz = L.green(x, z), post = gz ? S(0x3c7a50, 0.6, CP.paint) : C.salmon;
  b.push(x, L2, z, ry); g.push(x, L2, z, ry);
  for (let i = 0; i < n; i++) {
    const u = (i - n / 2) * w, set = c.sg.sets[open[(seed + i * 3) % open.length].i];
    b.use(post).box(u, 0, -0.1, u + 0.1, 3.35, 0.06, 'yY').box(u + w - 0.1, 0, -0.1, u + w, 3.35, 0.06, 'yY');
    b.use(gz ? C.white : C.salmon).box(u, 2.4, -d, u + w, 3.35, 0, 'xXz');
    if (i === shut) {
      wall(b.use(S(0xa8a8a6, 0.55, PAT.shutter, 0.2)), u, 0, u + w, 0, 0, 2.4); wall(b.use(S(gz ? 0x3c7a50 : 0x8a3a32, 0.55, PAT.shutter)), u, 0.01, u + w, 0.01, 0.8, 1.05);
      continue;
    }
    b.use(C.iron).box(u + 0.1, 2.42, 0, u + w - 0.1, 3.26, 0.15, 'z');
    decal(g, set.head, u + w / 2, 2.45, 0.16, w - 0.26, 0.78, 1.5);
    decal(g, set.menu, u + w / 2, 1.95, 0.08, w - 0.3, 0.42, 1.3);
    b.light = [0.1, 1, 1.7, 0.8];
    wall(b.use(C.tile), u, -d, u + w, -d, 0, 2.4); wall(b, u, 0, u, -d, 0, 2.4); wall(b, u + w, -d, u + w, 0, 0, 2.4);
    b.use(S(0x9a9894, 0.6, CP.paint)).box(u + 0.1, 0, -0.6, u + w - 0.7, 0.9, 0, 'yz').box(u + 0.2, 1.6, -d, u + w - 0.2, 1.63, -d + 0.25);
    b.use(C.tube).cube(u + w / 2, 2.3, -d / 2, 1.2, 0.05, 0.08);
    for (let k = 0; k < 6; k++) { const h = L.hash(k + i * 9 + seed); b.use(S([0x8a4a3a, 0xb8a060, 0xc8c8c0, 0x8c8e90, 0x5a7a60][Math.floor(h * 5)], 0.4)).cyl(u + 0.4 + k * 0.33, k % 2 ? 1.63 : 0.9, k % 2 ? -d + 0.13 : -0.3, 0.06 + h * 0.08, 0.12 + h * 0.25, 6); }
    b.light = null;
  }
  b.pop(); g.pop();
}

/** Railed opening in the hall's edge with a deeper view beyond. The frame faces +z; the view lies `back` behind it. */
function opening(c: Ctx, x: number, z: number, ry: number, w: number, back: number, half: number, depth: number, seed: number, post: Surf) {
  const b = c.b, gz = L.green(x, z), h = 3.3;
  b.at(x, L2, z, ry, () => {
    b.use(C.white).box(-w / 2, h, -back, w / 2, L.H, 0, 'Y');
    for (const s of [-1, 1]) b.use(C.white).box(s < 0 ? -w / 2 - 0.3 : w / 2, 0, -back, s < 0 ? -w / 2 : w / 2 + 0.3, L.H, 0, 'yY');
    if (back > 2) batten(b, 0, 3.0, -back / 2, true, h);
    rail(b, [-w / 2, 0, -0.1], [w / 2, 0, -0.1], post, 1.05, 0.16);
  });
  c.views!.push({ x: x - Math.sin(ry) * (back - 0.03), y: L2, z: z - Math.cos(ry) * (back - 0.03), ry, w, h, half, depth, green: gz, seed });
}

/** Edges of the hall: the stair to the next level, railed views onward and the dressed green aisle. */
function* edges(c: Ctx) {
  const { b, g } = c, R = c.sg.R, E = L.EDGE, K = L.RISER, key = S(0xd8d4cc, 0.35, CP.key);
  // Stair climbing through the ceiling, built along local +x.
  const n = 20, len = K.z1 - K.z0, wd = K.x1 - K.x0, run = len / n, rise = 3.4 / n;
  b.push(K.x0, L2, K.z1, Math.PI / 2);
  for (let i = 0; i < n; i++) {
    const x = i * run, y = (i + 1) * rise;
    b.use(S(0x8e8c88, 0.5, CP.granite)).box(x, y - rise - 0.02, 0, x + run, y, wd, 'Xy');
    b.use(C.nose).box(x - 0.004, y - 0.01, 0.06, x + 0.05, y + 0.004, wd - 0.06, 'Xy');
  }
  b.use(C.white).extrude([[0, -0.05], [0.5, -0.05], [len, 3.0], [len, 3.25], [0.1, 0]], 0.01, wd - 0.01);
  for (const z of [0.03, wd - 0.03]) rail(b, [0, 0.1, z], [len, 3.4, z], C.steel, 0.95, 0.16);
  b.use(S(0x3a3836, 0.9)).floor(len - 1.6, -0.1, len + 0.6, wd + 0.1, L.H - 0.02, 9, true);
  b.use(C.white).box(len - 1.7, 3.6, -0.2, len + 0.7, L.H, -0.1).box(len - 1.7, 3.6, wd + 0.1, len + 0.7, L.H, wd + 0.2).box(len, 3.0, 0, len + 0.6, 3.4, wd);
  b.use(C.red).tube([-0.05, 0.9, 0], [-0.05, 0.9, wd], 0.02, 5);
  b.pop();
  decalAt(g, c.sg.decals.notices[4], (K.x0 + K.x1) / 2, L2 + 0.5, K.z1 + 0.07, 0, 0.3, 0.4);
  c.blobs.push({ x: (K.x0 + K.x1) / 2, z: (K.z0 + K.z1) / 2, hw: 0.7, hd: 2.4, k: 0.5 });
  yield;
  // Further stalls closing the east and front edges.
  if (PH) {
    opening(c, HALL.x0 + 1.2, 27.0, Math.PI / 2, 6.0, 1.2, 9, 22, 1, C.salmon2);
    vista(c, -14.0, HALL.z1 - 1.0, Math.PI, 1, 3.6, 1.0, 7, 0);
    opening(c, -9.4, 2.2, 0, 6.0, 1.2, 8, 26, 2, C.salmon2);
    vista(c, -4.75, 2.2, 0, 1, 3.1, 1.2, 11, 0); vista(c, 5.0, 2.2, 0, 1, 3.0, 1.2, 13, 0);
  } else {
    vista(c, HALL.x0 + 1.2, 27.0, Math.PI / 2, 2, 3.1, 1.2, 2);
    vista(c, -14.0, HALL.z1 - 1.0, Math.PI, 1, 3.6, 1.0, 7);
    vista(c, -9.4, 2.2, 0, 2, 3.1, 1.2, 4, 1); yield;
    vista(c, -4.75, 2.2, 0, 1, 3.1, 1.2, 11); vista(c, 5.0, 2.2, 0, 1, 3.0, 1.2, 13);
  }
  c.col.on(L2, HALL.x0, 23.4, HALL.x0 + 1.3, 30.2); c.col.on(L2, HALL.x0, HALL.z1 - 1.1, -11.1, HALL.z1); c.col.on(L2, -12.6, 1, -3.2, 2.3); c.col.on(L2, 3.5, 1, L.BX0, 2.3);
  decalAt(g, R.row6, HALL.x0 + 1.5, L2 + 2.7, L.BLOCKS[4].z1, 0, 1.1, 0.24, 0.3);
  yield;
  // West wall, opened at the ends of the second and third aisles.
  const gaps: L.P2[] = [[16.6, 22.6], [29.2, 34.2]];
  let z = HALL.z0;
  for (const [a, e] of [...gaps, [HALL.z1, HALL.z1]]) { wall(b.use(C.white), E, z, E, a, L2, L.ROOF); wall(b.use(C.granite), E - 0.01, z, E - 0.01, a, L2, L2 + 0.15); z = e; }
  for (const [i, [a, e]] of gaps.entries()) {
    if (PH) opening(c, E, (a + e) / 2, -Math.PI / 2, e - a, HALL.x1 - E, i ? 4.8 : 6.4, 24, 3 + i, i ? C.steel : C.salmon2);
    else {
    b.use(C.white).box(E, L2 + 3.3, a, E + 0.3, L.ROOF, e, 'Y');
    for (const q of [a - 0.3, e]) b.use(C.white).box(E, L2, q, HALL.x1, L.ROOF, q + 0.3, 'yY');
    rail(b, [E + 0.1, L2, a], [E + 0.1, L2, e], i ? C.steel : C.salmon2, 1.05, 0.16);
    vista(c, HALL.x1 - 1.0, (a + e) / 2, -Math.PI / 2, 2, (e - a) / 2, 1.0, 9 + i * 5);
    }
    decalAt(g, R.exit, E, L2 + 3.4, (a + e) / 2, -Math.PI / 2, 0.6, 0.24, 1.4);
    yield;
  }
  // Greek-key band on the green end of the last island.
  wall(b.use(key), L.BX1 + 0.08, 28.8, L.BX1 + 0.08, 26.0, L2 + 0.4, L2 + 1.2);
  // Curved tiled corner with steel doors along the back wall.
  for (const x of [10.6, 19.8, 23.0]) {
    const z0 = HALL.z1 - 0.45, w = 1.3, rr = 0.4;
    for (const [y0, y1, s] of [[0, 0.4, C.tile], [0.4, 1.2, key], [1.2, L.H, C.tile]] as [number, number, Surf][]) {
      b.use(s); wall(b, x + w, z0, x - w + rr, z0, L2 + y0, L2 + y1);
      arc(b, x - w + rr, z0 + rr, rr, -Math.PI / 2, -Math.PI, L2 + y0, L2 + y1, 1, 6, -(x - w + rr));
      wall(b, x - w, z0 + rr, x - w, HALL.z1, L2 + y0, L2 + y1); wall(b, x + w, HALL.z1, x + w, z0, L2 + y0, L2 + y1);
    }
    b.use(S(0xa8aaac, 0.45, PAT.brushed, 0.7)).box(x - 0.7, L2, z0 - 0.03, x + 0.9, L2 + 2.3, z0, 'yZ');
    b.use(C.black).box(x + 0.095, L2, z0 - 0.035, x + 0.105, L2 + 2.3, z0, 'yZ');
    b.use(S(0x8a8c8e, 0.6, PAT.slats)).box(x - 0.7, L2 + 2.4, z0 - 0.03, x + 0.9, L2 + 3.0, z0, 'Z');
    c.col.on(L2, x - w, z0, x + w, HALL.z1);
  }
  for (const x of [10.0, 18.0, 22.6]) lantern(c.d, x, L2 + 2.75, 31.8, 0.2, L.ROOF);
  bcube(b.use(S(0xd0b030, 0.5)), 21.4, L2, HALL.z1 - 0.2, 0.4, 0.7, 0.3, 0.03);
}

const CLOTH = [0xa8322e, 0x34487a, 0xd0b04a, 0xe0dcd2, 0x2a2a30, 0xc86a84, 0x4a7a64, 0x74507e, 0xc8743a, 0x7098b4];

/** Soft hanging garment: a folded sheet with sleeves. */
function garment(b: Batch, x: number, y: number, z: number, len: number, s: Surf, ph = 0) {
  b.use(s);
  if (PH) b.use(ps(0.9, 0.75));
  const T = PH ? pic(`cloth${Math.floor(ph * 10) % 6}`).r : null;
  const nu = 4, nv = 3;
  for (const side of [1, -1]) {
    const k = b.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1, v = j / nv;
      const w = j === 0 ? 0.1 : j === 1 ? 0.27 : 0.2 + v * 0.03, yy = j === 0 ? 0 : j === 1 ? 0.1 : 0.1 + ((j - 1) / (nv - 1)) * (len - 0.1);
      const fold = Math.sin(u * 7 + ph) * 0.025 * (0.4 + v) + (1 - u * u) * 0.03;
      b.vert(x + u * w, y - yy - (j === 1 ? Math.abs(u) * 0.08 : 0), z + side * (0.008 + Math.max(0, fold)), Math.cos(u * 7 + ph) * 0.5, 0.1, side, T ? T[0] + (T[2] - T[0]) * ((u + 1) / 2) : u * 0.25 + ph, T ? T[1] + (T[3] - T[1]) * (1 - v) : yy);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = k + j * (nu + 1) + i, e = a + nu + 1;
      if (side > 0) { b.tri(a, e, e + 1); b.tri(a, e + 1, a + 1); } else { b.tri(a, e + 1, e); b.tri(a, a + 1, e + 1); }
    }
  }
}
function clothesRack(c: Ctx, x: number, z: number, ry: number, r: L.Rng) {
  const b = c.b;
  b.at(x, 0, z, ry, () => {
    b.use(C.steel).tube([-0.8, 1.6, 0], [0.8, 1.6, 0], 0.015, 5);
    for (const s of [-0.8, 0.8]) b.tube([s, 0, 0], [s, 1.6, 0], 0.015, 5).cube(s, 0, 0, 0.04, 0.04, 0.5);
    for (let u = -0.72; u < 0.72; u += 0.075) { const s = S(r.pick(CLOTH), 0.9, r.next() < 0.6 ? CP.print : CP.cloth); b.at(u, 0, 0, Math.PI / 2 + r.range(-0.2, 0.2), () => garment(b, 0, 1.55, 0, r.range(0.6, 1.0), s, r.next() * 6)); }
  });
  const cs = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry)), hw = 0.8 * cs + 0.25 * sn, hd = 0.8 * sn + 0.25 * cs;
  c.col.on(0, x - hw, z - hd, x + hw, z + hd);
}

/** Pile of folded goods. */
function pile(b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, k: number) {
  const t = pic(`cloth${Math.abs(Math.floor(k * 7)) % 6}`).r;
  clad(b.use(ps(0.9, 0.6)), pic('item1').r, x, y, z, w, h, d, t);
}

/** Boxed goods each kind of shop sells, as cells of the shelf-items sheet. */
const STOCK: Record<string, number[]> = { gifts: [7, 4, 2, 0], wedding: [0, 2, 6, 0], toys: [3, 5], textiles: [1] };
const BOARD: Record<string, number> = { gifts: 0x8a7458, wedding: 0xc8b498, toys: 0x6a4c34, textiles: 0x4a3a30, bags: 0x8a8c8e };
const TINTS = [0xffffff, 0xc8c0b0, 0xa8b4c8, 0xd0a8a0];

/** One free-standing item of a shop's stock. */
function goods(b: Batch, n: string, x: number, y: number, z: number, w: number, h: number, d: number, k: number) {
  if (n === 'textiles' || n === 'clothes') { pile(b, x, y, z, w, h, d, k); return; }
  if (n === 'toys' && k % 3 === 2) { b.use(gloss([0xc83a30, 0x2a5aa8, 0xd8a828, 0x3a8a50][k % 4], 0.4)).ball(x, y + w * 0.4, z, w * 0.4, 1, 8); return; }
  if (n === 'wedding' && k % 3 === 1) { tin(b, 'item2', x, y, z, w * 0.4, h); return; }
  if (n === 'gifts' && k % 3 === 1) { tin(b, 'item7', x, y, z, w * 0.4, h); return; }
  const list = STOCK[n], t = pic(`item${list[k % list.length]}`).r;
  clad(b.use(ps(0.6, 0.65)), t, x, y, z, w, h, d, sub(t, 0.1, 0.1, 0.5, 0.5));
}
function tin(b: Batch, n: string, x: number, y: number, z: number, r: number, h: number) {
  wrap(b.use(ps(0.4, 0.65)), pic(n).r, x, y, z, r, r, h, 10);
  b.use(gloss(n === 'item2' ? 0xc8a040 : 0xd8dce4)).lathe(x, y + h, z, [[r, 0], [0, 0.01]], 10);
}

/** Shop wall: modelled shelves on the lines of the picture, with groups of goods standing out on them. */
function photoShop(b: Batch, n: string, hw: number, r: L.Rng) {
  const a = -hw + 0.16, e = hw - 0.16, m = (a + e) / 2, Y0 = 0.1, Y1 = 2.4, Y = (v: number) => Y0 + (Y1 - Y0) * v;
  b.use(C.tube).cube(0, 2.43, 0.26, hw * 2 - 0.8, 0.05, 0.06);
  if (n === 'clothes') {
    b.use(ps(0.8, 0.8));
    relief(b, n, a, 0, m, 2.5, 0.04, 0.06, [0, 0, 0.6, 1], 10, 12);
    relief(b, n, m, 0, e, 2.5, 0.04, 0.06, [0.4, 0, 1, 1], 10, 12);
    for (const y of [2.3, 1.5]) {
      b.use(C.steel).tube([a, y + 0.03, 0.24], [e, y + 0.03, 0.24], 0.012, 4);
      for (let u = a + 0.25; u < e - 0.2; u += 0.42) b.at(u, 0, 0.24, 1.0, () => garment(b, 0, y, 0, 0.68, S(0xffffff), r.next() * 6));
    }
    return;
  }
  const p = pic(n), lines = p.l!, bays = n === 'gifts' ? 3 : 2, bw = (e - a) / bays, board = S(BOARD[n], 0.6, PAT.wood);
  b.use(S(0x5a5048, 0.8)).quad([a, 0, 0.02], [e, 0, 0.02], [e, 2.5, 0.02], [a, 2.5, 0.02]);
  b.use(board).box(a, 0, 0.02, e, Y0, 0.28, 'yz');
  for (let i = 0; i <= bays; i++) b.use(board).cube(Math.min(e - 0.02, Math.max(a + 0.02, a + i * bw)), Y0, 0.17, 0.04, Y1 - Y0, 0.3, 'yz');
  for (let i = 0; i < bays; i++) {
    const x0 = a + i * bw + 0.02, x1 = x0 + bw - 0.04, u0 = n === 'gifts' ? 0 : i * 0.45, u1 = n === 'gifts' ? 1 : u0 + 0.55;
    const U = (s: number): number => (n === 'gifts' && i === 1 ? 1 - s : u0 + (u1 - u0) * s), X = (s: number) => x0 + (x1 - x0) * s;
    const keep = b.light as [number, number, number, number];
    b.light = [0, 0.8, keep[2] * 0.8, keep[3]];
    relief(b.use(ps(0.7, 0.8)), n, x0, Y0, x1, Y1, 0.03, 0, [U(0), 0, U(1), 1]);
    b.light = keep;
    lines.forEach((v0, j) => {
      const v1 = j ? lines[j - 1] - 0.015 : 1, y0 = Y(v0), rh = Y(v1) - y0;
      if (j < lines.length - 1) b.use(board).box(x0, y0 - 0.035, 0.03, x1, y0, 0.32, 'xXz');
      if (n === 'bags') {
        if (j === lines.length - 1) return;
        for (let u = x0 + 0.22, k = 0; u < x1 - 0.2; u += 0.42, k++) carry(b, (j + k) % 2 ? 'pack' : 'tote', u, y0, 0.2, Math.min(0.4, rh - 0.05), 0.4, 8, TINTS[(k + j + i) % 4]);
        return;
      }
      // The fans in the gifts picture stay on the wall.
      if (n === 'gifts' && j === 1) return;
      // Goods from the picture, pulled forward in groups to different depths under their own skyline.
      const cols = p.t!.length / lines.length, per = Math.ceil(cols / (n === 'gifts' ? 1 : 2) / 4), cnt = Math.floor(cols / (n === 'gifts' ? 1 : 2));
      let dep = 0.15;
      for (let k = 0; k < cnt; k++) {
        if (k % per === 0) dep = r.range(0.12, 0.19);
        const s0 = k / cnt, s1 = (k + 1) / cnt, col = Math.min(cols - 1, Math.floor(U((s0 + s1) / 2) * cols));
        const top = v0 + (v1 - v0) * (p.t![j * cols + col] / 99), um = U((s0 + s1) / 2);
        block(b, sub(p.r, U(s0), v0, U(s1), top), sub(p.r, um - 0.008, v0, um + 0.008, top), X(s0), y0, X(s1), Y(top), 0.03, dep);
        if (y0 > 0.7 && k % (per * 2) === ((i + j) % 2) * per && k + per <= cnt) goods(b, n, X((k + per / 2) / cnt), y0, 0.25, 0.22, Math.min(rh * 0.5, r.range(0.12, 0.2)), 0.12, k / per + j * 2 + i);
      }
    });
  }
}

/** Ground-floor shopfront in a frame facing +z, the wall at z = 0. */
function shop(c: Ctx, x: number, z: number, ry: number, w: number, kind: number, id: number, r: L.Rng) {
  const { b, g } = c, hw = w / 2, sign = c.sg.R[`shop${id}`];
  b.push(x, 0, z, ry); g.push(x, 0, z, ry);
  bbox(b.use(kind % 2 ? C.salmon : C.salmon2), -hw, 2.5, 0, hw, 3.3, 0.3, 0.02, true);
  for (const s of [-1, 1]) bcube(b.use(C.white), s * (hw - 0.08), 0, 0.15, 0.16, 2.5, 0.3, 0.02);
  decal(g, sign, 0, 2.6, 0.31, Math.min(w - 0.4, 2.9), 0.6, 0.7);
  if (kind === 0) {
    b.use(S(0xa8a69e, 0.55, PAT.shutter, 0.3)).quad([-hw + 0.16, 0, 0.1], [hw - 0.16, 0, 0.1], [hw - 0.16, 2.5, 0.1], [-hw + 0.16, 2.5, 0.1]);
    b.use(S(0x8a3a32, 0.55, PAT.shutter)).quad([-hw + 0.16, 0.9, 0.105], [hw - 0.16, 0.9, 0.105], [hw - 0.16, 1.2, 0.105], [-hw + 0.16, 1.2, 0.105]);
    b.use(C.dull).box(-hw + 0.16, 0, 0.1, hw - 0.16, 0.08, 0.14);
  } else {
    const pal = kind === 2 ? [0xb02a22, 0xd0a030, 0x8a1c1c, 0xd87a84, 0xe0c070] : CLOTH;
    b.light = [0, 1, 1.1, 0.3];
    if (PH) {
      const n = ({ 1: 'wedding', 2: 'clothes', 3: 'gifts', 4: 'textiles', 5: 'bags', 7: 'toys' } as Record<number, string>)[id];
      photoShop(b, n, hw, r);
      b.light = null;
      bcube(b.use(S(kind === 2 ? 0x8a2420 : 0x6a5a48, 0.85, CP.cloth)), 0, 0, 0.6, w - 1.2, 0.75, 0.6, 0.03);
      for (let u = -hw + 0.85, k = 0; u < hw - 0.8; u += n === 'bags' ? 0.5 : 0.36, k++) {
        if (n === 'bags') b.at(u, 0.75, 0.6, r.range(-0.4, 0.4), () => carry(b, k % 2 ? 'pack' : 'tote', 0, 0, 0, 0.34, 0.45, 8, TINTS[k % 4]));
        else for (const v of [0.47, 0.74]) b.at(u, 0.75, v, r.range(-0.15, 0.15), () => goods(b, n, 0, 0, 0, n === 'toys' || n === 'wedding' || n === 'gifts' ? 0.24 : 0.3, r.range(0.08, 0.2), 0.22, k + (v > 0.5 ? 1 : 0)));
      }
    } else {
    b.use(S(0x8a7a68, 0.8, PAT.plaster)).quad([-hw + 0.16, 0, 0.02], [hw - 0.16, 0, 0.02], [hw - 0.16, 2.5, 0.02], [-hw + 0.16, 2.5, 0.02]);
    b.use(C.tube).cube(0, 2.42, 0.22, w - 0.8, 0.05, 0.06);
    if (kind === 1) {
      for (const y of [2.3, 1.55]) {
        b.use(C.steel).tube([-hw + 0.2, y + 0.04, 0.15], [hw - 0.2, y + 0.04, 0.15], 0.012, 4);
        for (let u = -hw + 0.45; u < hw - 0.4; u += 0.3) garment(b, u, y, 0.12 + r.next() * 0.08, 0.68, S(r.pick(pal), 0.9, r.next() < 0.6 ? CP.print : CP.cloth), r.next() * 6);
      }
    } else for (let y = 0.95; y < 2.3; y += 0.36) {
      b.use(S(0xcfc8b8, 0.6)).box(-hw + 0.16, y - 0.03, 0.02, hw - 0.16, y, 0.28);
      for (let u = -hw + 0.2; u < hw - 0.5;) {
        const bw = r.range(0.1, 0.28), bh = r.range(0.12, 0.3), c = r.pick(pal);
        for (let n = 0; n < 3 && u < hw - 0.5; n++, u += bw + 0.015) {
          if (r.next() < 0.3) b.use(gloss(c, 0.4)).cyl(u + bw / 2, y, 0.15, bw / 2.2, bh, 8);
          else bcube(b.use(S(c, 0.6, r.next() < 0.3 ? CP.card : 1)), u + bw / 2, y, 0.15, bw, bh, 0.18, 0.01);
        }
      }
    }
    b.light = null;
    // Goods table in front.
    bcube(b.use(S(kind === 2 ? 0x8a2420 : 0x6a5a48, 0.85, CP.cloth)), 0, 0, 0.6, w - 1.2, 0.75, 0.6, 0.03);
    for (let u = -hw + 0.8; u < hw - 0.7; u += 0.36) for (const v of [0.46, 0.74]) b.at(u, 0.75, v, r.range(-0.15, 0.15), () => bcube(b.use(S(r.pick(pal), 0.85, CP.print)), 0, 0, 0, 0.3, r.range(0.06, 0.22), 0.24, 0.02));
    }
  }
  b.pop(); g.pop();
  const cs = Math.cos(ry), sn = Math.sin(ry), dep = kind ? 0.9 : 0.3;
  const P = (u: number, v: number) => [x + u * cs + v * sn, z - u * sn + v * cs];
  const [ax, az] = P(-hw, 0), [bx, bz] = P(hw, dep);
  c.col.on(0, ax, az, bx, bz);
}

/** Spinning stand of souvenir cards. */
function stand(c: Ctx, x: number, z: number, ry: number) {
  const { b, g } = c;
  b.use(C.dull).cyl(x, 0, z, 0.25, 0.04, 8).cyl(x, 0, z, 0.02, 1.8, 5);
  b.at(x, 0, z, ry, () => b.use(S(0xd8d4cc)).cube(0, 0.5, 0, 0.5, 1.25, 0.5));
  if (PH) for (let i = 0; i < 4; i++) b.at(x, 0, z, ry + (i * Math.PI) / 2, () => {
    const t = pic('souvenirs').r, o = (i % 2) * 0.2;
    relief(b.use(ps(0.7, 0.7)), 'souvenirs', -0.25, 0.5, 0.25, 1.75, 0.255, 0, [o, 0, o + 0.8, 1]);
    // Ledges under each row of souvenirs.
    for (const v of [0.03, 0.2, 0.4, 0.6, 0.8]) {
      const y = 0.5 + v * 1.25;
      b.use(C.steel).box(-0.25, y - 0.015, 0.25, 0.25, y, 0.3, 'z');
      for (let k = 0; k < 3; k++) { const s = k / 3; block(b, sub(t, o + s * 0.8, v, o + (s + 0.3) * 0.8, v + 0.15), sub(t, o + s * 0.8 + 0.1, v, o + s * 0.8 + 0.12, v + 0.15), -0.25 + s * 0.5, y, -0.25 + (s + 0.3) * 0.5, y + 0.1875, 0.255, 0.285, 0.7); }
    }
  });
  else for (let i = 0; i < 4; i++) { const a = ry + (i * Math.PI) / 2; decalAt(g, c.sg.R.cards, x + Math.sin(a) * 0.25, 0.52, z + Math.cos(a) * 0.25, a, 0.48, 1.2); }
  c.col.post(x, z, 0.3, 0);
}
/** Bags hung in a row from an overhead rail. */
function bagRail(b: Batch, x: number, z0: number, z1: number, r: L.Rng) {
  b.use(C.dull).tube([x, 2.75, z0], [x, 2.75, z1], 0.012, 4);
  for (const z of [z0, z1]) b.tube([x, 2.75, z], [x, L.SOFFIT, z], 0.006, 3);
  for (let z = z0 + 0.2; z < z1 - 0.1; z += 0.36) b.at(x, 2.05 + r.range(0, 0.15), z, Math.PI / 2 + r.range(-0.5, 0.5), () => {
    if (PH) { const k = Math.floor(r.next() * 4); carry(b, k % 2 ? 'pack' : 'tote', 0, 0.08, 0, 0.5, 0.3, 8, TINTS[k]); b.use(C.dull).tube([0, 0.56, 0], [0, 0.72, 0], 0.005, 3); return; }
    const s = S(r.pick(CLOTH), 0.85, r.next() < 0.5 ? CP.print : CP.cloth);
    bcube(b.use(s), 0, 0, 0, 0.3, 0.34, 0.08, 0.03, true).tube([-0.08, 0.36, 0], [0, 0.62, 0], 0.012, 3).tube([0.08, 0.36, 0], [0, 0.62, 0], 0.012, 3);
  });
}
/** Low island of folded goods. */
function island(c: Ctx, x: number, z: number, r: L.Rng) {
  const b = c.b;
  bcube(b.use(S(0xd8d4cc, 0.6)), x, 0, z, 0.8, 0.7, 1.3, 0.02);
  if (PH) for (let i = 0; i < 8; i++) pile(b, x + (i % 2 ? 0.19 : -0.19), 0.7, z - 0.48 + (i >> 1) * 0.32, 0.32, r.range(0.1, 0.3), 0.28, i + z);
  else for (let i = 0; i < 8; i++) b.use(S(r.pick(CLOTH), 0.85, CP.print)).cube(x + (i % 2 ? 0.19 : -0.19), 0.7, z - 0.48 + (i >> 1) * 0.32, 0.32, r.range(0.1, 0.35), 0.28, 'y');
  c.col.on(0, x - 0.4, z - 0.65, x + 0.4, z + 0.65);
}

export function* market(o: Ctx, F: Front) {
  const r = new L.Rng(335), c = { ...o, b: o.d }, { b, g } = c, R = c.sg.R, M = L.MARKET, D = L.SIDE, W = -Math.PI / 2;
  shop(o, M.x1, 5.9, W, 4.4, 3, 3, r); yield;
  const s0 = Math.max(4, F.v1 + 0.6);
  if (8.6 - s0 > 2.6) shop(o, (s0 + 8.6) / 2, M.z0, 0, 8.6 - s0, 1, 2, r);
  yield;
  shop(c, D.x1, 10.4, W, 4.2, 0, 6, r);
  shop(c, D.x1, 14.8, W, 4.4, 1, 4, r); yield;
  shop(c, D.x1, 19.4, W, 4.6, 2, 1, r); yield;
  shop(c, 6.2, D.z1, Math.PI, 5.2, 3, 7, r); yield;
  shop(c, D.x0, 18.6, -W, 5.0, 1, 5, r); yield;
  // Goods hung along the entrance passage.
  const r0 = F.z + WALL + 0.25, r1 = F.v0 < L.VEST.x0 - 0.01 ? 5.0 : F.link - 0.2, rm = (r0 + r1) / 2, rh = (r1 - r0) / 2;
  o.b.at(F.v0, 0, rm, -W, () => {
    o.b.use(C.steel).tube([-rh, 2.1, 0.12], [rh, 2.1, 0.12], 0.012, 4);
    for (let u = -rh + 0.2; u < rh - 0.1; u += 0.36) garment(o.b, u, 2.06, 0.1 + r.next() * 0.06, r.range(0.65, 1.1), S(r.pick(CLOTH), 0.9, CP.print), r.next() * 6);
    if (PH) for (let u = -rh + 0.25, k = 0; u < rh - 0.2; u += 0.5, k++) carry(o.b, k % 2 ? 'pack' : 'tote', u, 2.25, 0.1, 0.45, 0.3, 8, TINTS[k % 4]);
    else for (let u = -rh + 0.2; u < rh - 0.1; u += 0.5) o.b.use(S(r.pick(CLOTH), 0.85, CP.cloth)).cube(u, 2.3, 0.08, 0.34, 0.38, 0.1);
  });
  c.col.on(0, F.v0, r0, F.v0 + 0.2, r1);
  const wingW = Math.min(4.6, L.VEST.x0 - F.v0 - 0.8);
  if (wingW > 2.4) shop(o, F.v0 + 0.4 + wingW / 2, WING_END, Math.PI, wingW, 2, 1, r);
  yield;
  for (const [x, z, a] of [[7.5, 9.6, -W], [7.6, 11.6, 1.2], [7.4, 13.6, -W], [4.0, 11.2, -W], [4.1, 13.2, -W], [7.4, 17.4, -W]]) { clothesRack(c, x, z, a, r); yield; }
  island(c, 7.4, 19.6, r); island(c, 4.1, 15.0, r);
  stand(o, 4.6, 5.6, 0.3); stand(c, 7.6, 7.6, 0.8); stand(c, 7.3, 15.4, 0.5); stand(c, 4.9, 16.4, 0.1);
  bagRail(b, 7.0, 9, 21, r); bagRail(b, 4.6, 15.5, 20.5, r); bagRail(b, 8.3, 4.2, 7.8, r);
  hang(c, R.exit, 6.0, 2.7, 16, Math.PI, 0.6, 0.24, L.SOFFIT, 1.4);
  decalAt(g, R.shop8, F.v0, 2.9, rm, -W, 2.4, 0.5, 0.7);
  for (const k of [0.25, 0.75]) lantern(o.b, F.v0 + (F.v1 - F.v0) * k, 3.0, 3.2, 0.2, L.SOFFIT);
}

export function* dress(c: Ctx) {
  const r = new L.Rng(1983);
  amenities(c); yield;
  yield* edges(c); yield;
  for (const [x, z, ry] of L.RACKS) { rack(c, x, z, ry, r); const side = Math.abs(Math.sin(ry)) > 0.5; c.blobs.push({ x, z, hw: side ? 0.3 : 1, hd: side ? 1 : 0.3 }); }
  yield;
  trolley(c, 16.6, 7.2, Math.PI / 2, r); trolley(c, 23.9, 11.2, Math.PI / 2, r); trolley(c, 10.3, 31.0, 0.1, r); trolley(c, -6.6, 13.2, Math.PI / 2, r); trolley(c, -1.0, 23, Math.PI / 2, r);
}
