import type { HeroMesh } from '../../api';
import type { Vec2 } from '../../../core/types';
import { arcClad, arcGlass, crown, letters, sideClad, sideGlass } from './facade';
import { BOX, F, hash, louvres, P, post, rounded, SIDES, tube, W } from './kit';
import type { Lod, Run } from './kit';
import { GLASS_DARK, H, M } from './look';

// Corners in grid space, counter-clockwise from above. Side 0 south, 1 east, 2 north, 3 west, 4 south-west.
const CORNERS: Vec2[] = [[34.4, -27.6], [0.1, -25.7], [0, 0], [40.3, 0], [40.3, -19.7]];
const RADII = [1.2, 1.8, 2.8, 1.4, 1.2];
const EAST = 1, NORTH = 2;

export function towerPlan(lod: Lod) {
  const segs = lod === 0 ? [3, 6, 8, 5, 3] : lod === 1 ? [2, 3, 4, 2, 2] : [1, 2, 2, 1, 1];
  return rounded(CORNERS.map(([u, v]) => P(u, v)), RADII, segs);
}

export function buildTower(m: HeroMesh, lod: Lod, G: number) {
  const { path, runs } = towerPlan(lod);
  const y0 = G + H.base, y1 = G + H.crown0, y2 = G + H.crown1;

  transfer(m, lod, G, runs, path);
  const REC = 0.12;
  // Cladding claims the shared light samples before the glazing behind it.
  for (const r of runs) if (r.kind === 'side') sideClad(m, lod, r, y0);
  for (const r of runs) if (r.kind === 'arc') arcClad(m, r, y0);
  for (const r of runs) if (r.kind === 'side') sideGlass(m, lod, r, y0); else arcGlass(m, lod, r, y0);

  // Crown
  const lip = 0.42;
  m.use(M.trim);
  if (lod === 0) path.sweep(m, [[-REC, y1 - 0.05], [lip + 0.06, y1 - 0.05], [lip + 0.1, y1], [lip + 0.1, y1 + 0.24], [lip + 0.06, y1 + 0.28], [lip, y1 + 0.28]]);
  else path.sweep(m, [[-REC, y1], [lip + 0.08, y1], [lip + 0.08, y1 + 0.28], [lip, y1 + 0.28]]);
  const c0 = y1 + 0.28, c1 = y2 - 0.45;
  crown(m, lod, runs, c0, c1, lip);
  m.use(M.trim);
  if (lod === 0) path.sweep(m, [[lip, c1], [lip + 0.08, c1], [lip + 0.12, c1 + 0.05], [lip + 0.12, y2 - 0.05], [lip + 0.07, y2], [-0.1, y2], [-0.12, y2 - 0.08]]);
  else path.sweep(m, [[lip, c1], [lip + 0.1, c1], [lip + 0.1, y2], [-0.1, y2]]);
  m.use(M.concrete); path.wall(m, y2 - 0.05, G + H.roof, -0.1);
  m.use(M.roof); m.cap(path.ringAt(-0.1), G + H.roof);

  // Pipes flanking the NE corner
  if (lod === 0) {
    const arc = runs.find((r) => r.kind === 'arc' && r.i === 2)!;
    for (const s of [arc.s0 - 2.6, arc.s1 + 2.6]) {
      const p = path.pt(s, 0.24);
      m.use(M.pipe); m.cyl(p[0], p[1], 0.06, y0 - 0.3, y1, 8, 0.06, false);
      const f = path.frameAt(s); m.use(M.trimDark);
      for (let i = 0; i < H.floors; i++) { const h = y0 + i * H.storey + 1.0; m.box(f, -0.07, h, 0, 0.07, h + 0.06, 0.31, BOX); }
    }
  }

  // Signs
  const east = runs.find((r) => r.kind === 'side' && r.i === EAST)!.f, north = runs.find((r) => r.kind === 'side' && r.i === NORTH)!.f;
  const mid = (c0 + c1) / 2, d = lip + 0.3;
  letters(m, lod, east, east.len / 2, mid, 15, d);
  letters(m, lod, north, north.len - 10, mid, 15, d);

  roofPlant(m, lod, G + H.roof);
}

function transfer(m: HeroMesh, lod: Lod, G: number, runs: Run[], path: ReturnType<typeof towerPlan>['path']) {
  const yb = G + H.deck, yt = G + H.base, ins = 2.2;
  m.use(M.concrete); path.sweep(m, [[-ins, yt - 0.5], [0.05, yt - 0.5], [0.05, yt - 0.02]]);
  m.cap(path.ringAt(-ins + 0.05), yt - 0.5, true);
  m.use(M.concreteDark); path.wall(m, yb, yt - 0.5, -ins);
  for (const r of runs) {
    if (r.kind !== 'side') continue;
    const f = r.f, n = Math.max(1, Math.round(f.len / 3.75)), w = f.len / n, front = r.i === EAST || r.i === NORTH;
    for (let i = 0; i <= n; i++) {
      const s = Math.min(f.len - 0.4, Math.max(0.4, i * w));
      m.use(M.concrete);
      if (lod === 0) post(m, f, s, -0.45, 0.7, 0.7, yb, yt - 0.5, 0.05);
      else if (lod === 1) m.box(f, s - 0.35, yb, -0.8, s + 0.35, yt - 0.5, -0.1, SIDES.front | SIDES.left | SIDES.right);
      if (i === n || lod === 2 || (!front && lod === 1)) continue;
      const a = i * w + 0.5, b = (i + 1) * w - 0.5;
      if (i % 3 === 1) {
        m.use(M.void); m.rect(f, a, yb + 1.2, b, yt - 0.8, -ins + 0.03);
        if (lod === 0 && front) { m.use(M.louvre); louvres(m, f, a, yb + 1.2, b, yt - 0.8, -ins + 0.2, 0.2); }
        else { m.use(M.louvreTex); m.rect(f, a, yb + 1.2, b, yt - 0.8, -ins + 0.06); }
      } else {
        m.pane(f, a, yb + 1.3, b, yt - 0.9, -ins + 0.04, { room: 'office', tint: GLASS_DARK, lit: hash(i, r.i, 77) < 0.35 ? 0.6 : 0, kelvin: 3200, blind: 0.3, seed: 900 + i + r.i * 20 });
        if (lod === 0 && front) { m.use(M.mullion); m.box(f, (a + b) / 2 - 0.04, yb + 1.3, -ins, (a + b) / 2 + 0.04, yt - 0.9, -ins + 0.12); m.box(f, a - 0.1, yb + 1.2, -ins, b + 0.1, yb + 1.3, -ins + 0.15); }
      }
    }
  }
}

/** Grid-aligned solid. */
function gbox(m: HeroMesh, u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, sides: number = SIDES.outer | SIDES.back) {
  m.box(F(0, 0, 1, 0), u0, h0, v0, u1, h1, v1, sides);
}
/** The four outward faces of a grid rectangle: east, north, west, south. */
export const faces4 = (u0: number, v0: number, u1: number, v1: number) => [F(u0, v0, u0, v1), F(u0, v1, u1, v1), F(u1, v1, u1, v0), F(u1, v0, u0, v0)];

/** Louvred enclosure with framed bays. */
export function enclosure(m: HeroMesh, lod: Lod, u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, skin = M.clad[0], detail = 2) {
  const fs = faces4(u0, v0, u1, v1);
  if (lod > 0) {
    m.use(skin); gbox(m, u0, v0, u1, v1, h0, h1);
    if (lod === 1) { m.use(M.louvreTex); for (const f of fs) m.rect(f, 0.6, h0 + 0.8, f.len - 0.6, h1 - 0.8, 0.03); }
    return;
  }
  m.use(M.void); gbox(m, u0 + 0.25, v0 + 0.25, u1 - 0.25, v1 - 0.25, h0, h1 - 0.3, 15);
  m.use(M.roof); gbox(m, u0, v0, u1, v1, h1 - 0.3, h1 - 0.25, SIDES.top);
  fs.forEach((f, i) => {
    const n = Math.max(1, Math.round(f.len / 2.4)), w = f.len / n, fine = i < detail;
    m.use(skin);
    m.box(f, 0, h0, -0.3, f.len, h0 + 0.7, 0); m.box(f, 0, h1 - 0.7, -0.3, f.len, h1, 0, BOX);
    m.use(M.trim); m.box(f, -0.06, h1, -0.36, f.len + 0.06, h1 + 0.12, 0.06, BOX | SIDES.back);
    for (let k = 0; k <= n; k++) { m.use(skin); m.box(f, Math.max(0, k * w - 0.15), h0 + 0.7, -0.3, Math.min(f.len, k * w + 0.15), h1 - 0.7, 0, 13); }
    for (let k = 0; k < n; k++) {
      if (fine) { m.use(M.louvre); louvres(m, f, k * w + 0.15, h0 + 0.72, (k + 1) * w - 0.15, h1 - 0.7, -0.06, 0.18, 0.16); }
      else { m.use(M.louvreTex); m.rect(f, k * w + 0.15, h0 + 0.7, (k + 1) * w - 0.15, h1 - 0.7, -0.1); }
    }
  });
}

export function fan(m: HeroMesh, u: number, v: number, h: number, r: number) {
  const [x, , z] = W(u, h, v);
  m.use(M.plant); m.cyl(x, z, r, h, h + 0.5, 14, r * 0.95, false);
  m.use(M.void); m.cyl(x, z, r * 0.95, h, h + 0.42, 14);
  m.use(M.plantDark); m.cyl(x, z, r * 0.2, h + 0.42, h + 0.55, 8);
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; tube(m, [x, h + 0.47, z], [x + Math.cos(a) * r * 0.85, h + 0.47, z + Math.sin(a) * r * 0.85], 0.05, 4); }
}

function roofPlant(m: HeroMesh, lod: Lod, y: number) {
  // Lift overrun and plant penthouse toward the west
  enclosure(m, lod, 17, -18, 31, -8, y, y + 4.6, M.plant);
  m.use(M.plant); gbox(m, 22, -16, 28, -10.5, y + 4.4, y + 6.0);
  m.use(M.trim); gbox(m, 21.9, -16.1, 28.1, -10.4, y + 6.0, y + 6.2, BOX | SIDES.back);
  // Cooling towers
  for (let i = 0; i < 3; i++) {
    const u = 8, v = -21 + i * 5.2;
    m.use(M.concrete); gbox(m, u - 0.2, v - 0.2, u + 4.2, v + 4.2, y, y + 0.4);
    if (lod === 0) {
      enclosure(m, lod, u, v, u + 4, v + 4, y + 0.4, y + 2.8, M.plant, 2);
      fan(m, u + 2, v + 2, y + 2.55, 1.5);
    } else { m.use(M.plant); gbox(m, u, v, u + 4, v + 4, y + 0.4, y + 2.9); }
  }
  // Mast
  if (lod < 2) {
    const [x, , z] = W(25, y, -13);
    m.use(M.pipe); m.cyl(x, z, 0.1, y + 6.2, y + 8.5, 6, 0.06);
    m.use(M.red); m.cyl(x, z, 0.15, y + 8.5, y + 8.8, 6);
  }
  if (lod > 0) return;
  // Ducts
  m.use(M.alu);
  gbox(m, 12, -15, 17, -13.8, y + 0.6, y + 1.6, BOX | SIDES.back);
  gbox(m, 12.6, -20, 13.6, -10, y + 0.6, y + 1.5, BOX | SIDES.back);
  gbox(m, 20, -8, 21.2, -4, y + 0.5, y + 1.4, BOX | SIDES.back);
  for (let i = 0; i < 4; i++) { m.use(M.plant); gbox(m, 22.5 + i * 2.4, -5.5, 24.3 + i * 2.4, -3.8, y, y + 1.5); fan(m, 23.4 + i * 2.4, -4.65, y + 1.5, 0.6); }
  m.use(M.pipe);
  for (let i = 0; i < 3; i++) tube(m, W(12, y + 0.3, -22.5 + i * 0.3), W(30, y + 0.3, -22.5 + i * 0.3), 0.1, 6);
  // Building maintenance unit rails and cradle
  m.use(M.plantDark);
  gbox(m, 3, -2.6, 37, -2.45, y, y + 0.15); gbox(m, 3, -4.0, 37, -3.85, y, y + 0.15);
  m.use(M.plant); gbox(m, 6, -4.2, 9, -2.2, y + 0.15, y + 2.4);
  tube(m, W(7.5, y + 2.4, -3.2), W(7.5, y + 3.6, -3.2), 0.25, 8);
  tube(m, W(5.5, y + 3.5, -3.2), W(12, y + 3.8, -3.2), 0.18, 6, 0.14, true);
  // Parapet fixtures
  for (let i = 0; i < 6; i++) { m.use(M.trim); gbox(m, 5 + i * 6, -0.9, 5.6 + i * 6, -0.2, y, y + 2.05); }
  for (let i = 0; i < 4; i++) { m.use(M.trim); gbox(m, 0.2, -22 + i * 5.5, 0.9, -21.4 + i * 5.5, y, y + 2.05); }
  // Door on the overrun
  const f = faces4(17, -18, 31, -8)[0];
  m.use(M.plantDark); m.box(f, 4.9, y, -0.2, 6.1, y + 2.2, 0.08);
  m.use(M.lampSoft); m.box(f, 5.3, y + 2.4, 0, 5.7, y + 2.55, 0.2, BOX);
}
