// Remodelled base: a smooth fritted skin showing its posts, braces and floor edges, and an open Park Street
// frontage of clear glass, broad black piers and an escalator.
import type { MeshBuilder, Surface, Vec2 } from '../_kit/kit';
import { G } from './asia-square-geo-mats';
import { bar, flat, front, hash, run, side } from './geom';
import { M } from './mats';
import { BEDS, BUS, CH, CUBE, FOUNTAIN, GX, GZ, HX, HZ, OUTLINE, PORCHES, POTS, SOFFIT, SVC, TOP, TOWERS, X0, X1, Z0, Z1, rect } from './plan';

const WX = -58.5;
/** Glazing line on Park Street, a few metres behind the skin. */
export const PZ = 90.5;
const UPPER: Vec2[] = [...OUTLINE.slice(0, 6), [X0, SVC.z1], [SVC.x, SVC.z1], [SVC.x, SVC.z0], [X0, SVC.z0], OUTLINE[7]];
const GROUND: Vec2[] = [[WX, -GZ], [GX, -GZ], [GX, -CUBE.half], [CUBE.back, -CUBE.half], [CUBE.back, CUBE.half], [GX, CUBE.half], [GX, PZ], [WX, PZ]];
const RAMPS = [-40, -12, 4, 18, 52, 70];

const glz = (b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, cw: number, seed = 0, v0 = 0) => {
  const w = Math.max(1, Math.round((x1 - x0) / cw)) * cw;
  b.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [seed, y0 - v0, seed + w, y1 - v0]);
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, c: number, v: number) => { const t = clamp01((v - a) / (c - a)); return t * t * (3 - 2 * t); };
/** Height above the lower edge of the skin, 0..1. */
const up = (y: number) => clamp01((y - SOFFIT) / (TOP - SOFFIT));
/** Tone of the frit: clearer and darker at the foot. */
const tone = (y: number) => 1.2 * (0.4 + 0.24 * smooth(0, 0.8, up(y)));
/** How much of the structure shows through. */
const show = (y: number) => 1 - smooth(0.2, 0.9, up(y));

/** Quad in the facade frame with a tint per corner. Corners counter-clockwise. */
function tquad(b: MeshBuilder, s: Surface, p: [number, number, number][], z: number) {
  b.begin(s);
  const id = p.map(([x, y, k]) => { let i = 0; b.shade({ tint: k }, () => { i = b.vert(x, y, z, 0, 0, 1, x, y - SOFFIT); }); return i; });
  b.tri(id[0], id[1], id[2]); b.tri(id[0], id[2], id[3]);
}

/** Soft-edged member seen through the frit, from (xa, ya) to (xc, yc). */
function mark(b: MeshBuilder, xa: number, ya: number, xc: number, yc: number, w: number, k: number, z: number, segs = 1) {
  const dx = xc - xa, dy = yc - ya, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
  const at = (t: number, o: number, core: boolean): [number, number, number] => {
    const x = xa + dx * t + nx * o, y = ya + dy * t + ny * o;
    return [x, y, tone(y) * (core ? 1 + (k - 1) * show(y) : 1)];
  };
  const cols = b.near ? [-w, -w * 0.55, w * 0.55, w] : [-w * 0.7, w * 0.7];
  for (let i = 0; i < segs; i++) for (let c = 0; c < cols.length - 1; c++) {
    const t0 = i / segs, t1 = (i + 1) / segs, o0 = cols[c], o1 = cols[c + 1];
    const c0 = !b.near || c > 0, c1 = !b.near || c < cols.length - 2;
    tquad(b, G.fritMark, [at(t0, o0, c0), at(t1, o0, c0), at(t1, o1, c1), at(t0, o1, c1)], z);
  }
}

/** Horizontal band through the frit. */
function band(b: MeshBuilder, x0: number, x1: number, y0: number, y1: number, k: number, z: number, e = 0.12) {
  const rows = b.near ? [y0, y0 + e, y1 - e, y1] : [y0 + e / 2, y1 - e / 2];
  const t = (i: number) => tone(rows[i]) * (b.near && (i === 0 || i === 3) ? 1 : 1 + (k - 1) * show(rows[i]));
  for (let i = 0; i < rows.length - 1; i++) tquad(b, G.fritMark, [[x0, rows[i], t(i)], [x1, rows[i], t(i)], [x1, rows[i + 1], t(i + 1)], [x0, rows[i + 1], t(i + 1)]], z);
}

const ROWS = [0, 0.12, 0.25, 0.4, 0.55, 0.75, 1];

/** Fritted skin with the posts, braces and floor edges behind it showing through. */
function veil(b: MeshBuilder, a: Vec2, c: Vec2, y0: number, seed: number) {
  run(b, c, a, (hw) => {
    const n = Math.max(1, Math.round((hw * 2) / 3)), pw = (hw * 2) / n;
    const cuts = b.lod === 2 ? [y0, TOP] : [y0, ...ROWS.map((r) => SOFFIT + r * (TOP - SOFFIT)).filter((y) => y > y0 + 0.1), TOP];
    for (let i = 0; i < cuts.length - 1; i++) {
      const lo = cuts[i], hi = cuts[i + 1];
      b.shade({ tint: (_x, y) => tone(y) }, () => b.quad(G.frit, [-hw, lo, 0], [hw, lo, 0], [hw, hi, 0], [-hw, hi, 0], [0, lo - SOFFIT, n * 3, hi - SOFFIT]));
    }
    if (b.lod === 2) return;
    const gain = 0.85, K = (k: number) => 1 + (k - 1) * gain;
    const low = y0 < 9;
    if (low) {
      // rooms behind the clearest courses
      if (b.near) for (let i = 0; i < n; i += 3) {
        const r = hash(seed, i);
        band(b, -hw + i * pw, -hw + Math.min(n, i + 3) * pw, SOFFIT + 0.02, SOFFIT + 1.3, K(0.8 + 0.3 * r), 0.012, 0.2);
      }
      band(b, -hw, hw, SOFFIT + 1.3, SOFFIT + 2.3, K(0.84), 0.02);
      band(b, -hw, hw, SOFFIT + 2.3, SOFFIT + 2.6, K(1.2), 0.03, 0.08);
    }
    band(b, -hw, hw, SOFFIT + 6.7, SOFFIT + 7.5, K(0.86), 0.02);
    const top = SOFFIT + 11;
    for (let i = 0; i < n; i++) {
      const x = -hw + i * pw;
      if (i > 0) mark(b, x, y0 + 0.25, x, top, 0.15, K(1.55), 0.05, b.near ? 4 : 1);
      if (low) mark(b, x + 0.15, SOFFIT + 3.7, x + pw - 0.15, SOFFIT + 5.5, 0.1, K(1.5), 0.04);
    }
    if (b.near) bar(b, M.fin, -hw, hw, TOP - 0.1, TOP + 0.03, -0.3, 0.04, true, false);
  });
}

// ---------- escalator hall ----------
const DEPTH = 12, CEIL = SOFFIT - 0.2;
const inside = (b: MeshBuilder, k: number, fn: () => void) =>
  b.shade({ phase: 0.1, glow: (_x, y, z) => k * (1.15 - 0.55 * clamp01(-z / DEPTH)) * (0.8 + 0.35 * clamp01(y / 5)) }, fn);

/** Sloped slab in the facade frame. */
function ramp(b: MeshBuilder, s: Surface, xa: number, ya: number, xc: number, yc: number, h: number, z0: number, z1: number) {
  b.quad(s, [xa, ya, z1], [xc, yc, z1], [xc, yc + h, z1], [xa, ya + h, z1]);
  b.quad(s, [xc, yc, z0], [xa, ya, z0], [xa, ya + h, z0], [xc, yc + h, z0]);
  b.quad(s, [xa, ya + h, z1], [xc, yc + h, z1], [xc, yc + h, z0], [xa, ya + h, z0]);
  b.quad(s, [xa, ya, z0], [xc, yc, z0], [xc, yc, z1], [xa, ya, z1]);
}

/** Escalator descending to the right. */
function escalator(b: MeshBuilder, xa: number, xc: number, z: number) {
  const top = 5.2;
  ramp(b, G.inSteel, xa, top - 0.7, xc, -0.4, 0.7, z - 1.6, z);
  ramp(b, G.inPale, xa, top - 0.2, xc, 0.1, 1.5, z, z + 0.06);
  ramp(b, G.inPale, xa, top - 0.2, xc, 0.1, 1.5, z - 1.66, z - 1.6);
  ramp(b, G.inDark, xa, top + 1.3, xc, 1.6, 0.08, z - 0.02, z + 0.08);
  ramp(b, G.inDark, xa, top + 1.3, xc, 1.6, 0.08, z - 1.68, z - 1.58);
}

/** Modelled hall with the escalator behind clear glass. */
function escalatorBay(b: MeshBuilder, x0: number, x1: number) {
  const cx = (x0 + x1) / 2, w = x1 - x0;
  inside(b, 1, () => {
    front(b, G.inWall, x0, x1, 3, CEIL, -DEPTH);
    front(b, G.inStone, x0, x1, 0, 3, -DEPTH);
    side(b, G.inStone, x0, 0, CEIL, -DEPTH, 0, 1); side(b, G.inStone, x1, 0, CEIL, -DEPTH, 0, -1);
    for (let z = 0; z > -DEPTH; z -= 4) {
      flat(b, G.inFloor, x0, x1, 0.14, z - 4, z); flat(b, G.inCeil, x0, x1, CEIL, z - 4, z, true);
    }
    for (let x = x0 + 1.5; x < x1 - 1; x += 3) flat(b, G.inLamp, x - 0.1, x + 0.1, CEIL - 0.03, -DEPTH + 1, -1, true);
    front(b, G.inLamp, x0 + 0.3, x1 - 0.3, CEIL - 0.4, CEIL - 0.25, -DEPTH + 0.05);
    for (let x = x0 + 2; x < x1 - 1; x += 4.5) bar(b, G.inDark, x - 0.3, x + 0.3, 0.14, CEIL, -DEPTH, -DEPTH + 0.4, false);
    b.block(G.inDark, x1 - 0.6, 0.14, -6.5, 1.2, CEIL, 1.2, { top: false });
    b.block(G.inSteel, cx + 2.5, 0.14, -7, 0.9, CEIL, 0.9, { top: false });
    for (let i = -2; i <= 2; i++) b.box(G.inSteel, [cx + i * 1.1 - 0.12, 0.14, -9.7], [cx + i * 1.1 + 0.12, 1.1, -8.3]);
    escalator(b, x0 + 0.3, x1 - 1.2, -1.2);
  });
  front(b, G.clear, x0, x1, 0.1, SOFFIT, 0);
  const m = Math.max(1, Math.round(w / 2.4));
  for (let i = 1; i < m; i++) { const x = x0 + (i * w) / m; bar(b, G.mullion, x - 0.015, x + 0.015, 0.1, SOFFIT, 0, 0.05, false, false); }
  bar(b, G.mullion, x0, x1, 0.1, 0.2, 0, 0.08, true, false);
}

/** A glazed bay; gaps between bays are black piers. */
type Bay = [x0: number, x1: number, escalator?: boolean];

/** Bays along Park Street in landmark x. */
const PARK: Bay[] = [
  [-57.5, -45], [-41.5, -30.5, true], [-27.5, -19], [-16, -7.5], [-4.5, 4], [7, 15.5], [18.5, 27.5],
];
export const WESTIN_X = -43.25;
export const ENTRY_X = 11.25;

function frontage(b: MeshBuilder, a: Vec2, c: Vec2, bays: Bay[], seed: number) {
  // bays in facade coordinates
  run(b, a, c, (hw) => {
    front(b, G.black, -hw, hw, -3, 0.1, 0);
    if (!b.near) glz(b, G.lobby, -hw, hw, 0.1, SOFFIT, 0, 2.25, seed);
    let x = -hw;
    const pier = (x0: number, x1: number) => { if (x1 - x0 > 0.05) bar(b, G.black, x0, x1, 0, SOFFIT, b.near ? -0.6 : 0, 0.35, false); };
    bays.forEach(([x0, x1, open], i) => {
      pier(x, x0);
      if (b.near) { if (open) escalatorBay(b, x0, x1); else glz(b, G.lobby, x0, x1, 0.1, SOFFIT, 0, 2.25, seed + i * 9); }
      x = x1;
    });
    pier(x, hw);
  });
}

/** Evenly spaced bays for the other sides. */
function even(len: number): Bay[] {
  const n = Math.max(1, Math.round(len / 12)), w = len / n;
  return Array.from({ length: n }, (_, i): Bay => [-len / 2 + i * w + 1.1, -len / 2 + (i + 1) * w - 1.1]);
}

function shopfront(b: MeshBuilder, a: Vec2, c: Vec2, h: number, s: Surface, seed = 0) {
  run(b, a, c, (hw) => { front(b, M.stoneDark, -hw, hw, -3, 0.1, 0); glz(b, s, -hw, hw, 0.1, h, 0, 2.25, seed); });
}

function service(b: MeshBuilder) {
  // facing west: facade x runs south
  run(b, [WX, -GZ], [WX, GZ], (hw) => {
    front(b, G.service, hw, hw + PZ - GZ, -3, SOFFIT, 0);
    front(b, G.service, -hw, hw, -3, 0, 0);
    let x = -hw;
    const seg = (x0: number, x1: number) => {
      if (x1 <= x0) return;
      front(b, G.service, x0, x1, 0, 3.4, 0); front(b, M.grille, x0, x1, 3.4, SOFFIT, b.near ? -0.25 : 0);
      if (b.near) { flat(b, G.service, x0, x1, 3.4, -0.25, 0); for (let p = x0 + 3; p < x1 - 1; p += 3) { bar(b, M.dark, p - 0.06, p + 0.06, 3.4, SOFFIT, -0.25, -0.1, false); front(b, M.dark, p - 0.02, p + 0.02, 0.1, 3.4, 0.02); }
        bar(b, M.cladDark, x0, x1, 0, 0.3, 0, 0.08, true, false); }
    };
    for (const r of RAMPS) {
      seg(x, r - 3);
      const d = b.lod < 2 ? -8 : 0.05;
      front(b, M.grille, r - 3, r + 3, 4.2, SOFFIT, 0);
      front(b, M.ramp, r - 3, r + 3, 0, 4.2, d);
      if (d < 0) {
        side(b, M.ramp, r - 3, 0, 4.2, d, 0, 1); side(b, M.ramp, r + 3, 0, 4.2, d, 0, -1);
        side(b, M.cladDark, r - 3, 4.2, SOFFIT, -0.25, 0, -1); side(b, M.cladDark, r + 3, 4.2, SOFFIT, -0.25, 0, 1);
        flat(b, M.ramp, r - 3, r + 3, 4.2, d, 0, true); flat(b, M.asphalt, r - 3, r + 3, 0.13, d, 0);
        if (b.near) {
          for (const z of [-2.5, -5.5]) flat(b, M.lamp, r - 1, r + 1, 4.17, z - 0.1, z + 0.1, true);
          bar(b, M.paint, r - 2.5, r + 1, 1, 1.1, -3, -2.9);
          for (const e of [r - 3.3, r + 3]) bar(b, M.cladDark, e, e + 0.3, 0, 4.5, -0.25, 0.25, false);
          bar(b, M.cladDark, r - 3.3, r + 3.3, 4.2, 4.5, -0.25, 0.25, true, false);
          front(b, M.red, r + 3.6, r + 4.2, 2.4, 3, 0.04);
        }
      }
      x = r + 3;
    }
    seg(x, hw);
  });
  // lower podium
  b.box(M.cladDark, [X0, SOFFIT, SVC.z0], [SVC.x, SVC.h, SVC.z1], { top: M.roof });
  if (b.lod < 2) for (const z of [-45, -25, 30, 60]) b.block(M.plant, -54, SVC.h, z, 5, 1.6, 8);
}

function cube(b: MeshBuilder) {
  const { back, half, y } = CUBE;
  shopfront(b, [back, -half], [GX, -half], y, M.cubeSide, 40);
  shopfront(b, [back, half], [back, -half], y, M.cubeGlass, 80);
  shopfront(b, [GX, half], [back, half], y, M.cubeSide, 120);
  // scattered square skylights, recessed into the soffit up close
  const wells: [number, number, number][] = [];
  if (b.lod < 2) for (let i = 0; i < 11; i++) for (let j = 0; j < 9; j++) {
    if (hash(i, j + 3) > 0.62) continue;
    wells.push([back + 5 + i * 5.4, -21.6 + j * 5.4, hash(j, i) > 0.55 ? 2.1 : 1.4]);
  }
  if (b.lod < 2) flat(b, M.cubePave, back, 44, 0.13, -half, half);
  if (b.near) {
    b.cap(M.soffitCube, rect(back, -half, X1, half), y, true, wells.map(([x, z, r]) => rect(x - r, z - r, x + r, z + r)));
    for (const [x, z, r] of wells) {
      const t = y + 0.8;
      flat(b, M.skylight, x - r, x + r, t, z - r, z + r, true);
      front(b, M.well, x - r, x + r, y, t, z - r);
      side(b, M.well, x - r, y, t, z - r, z + r, 1); side(b, M.well, x + r, y, t, z - r, z + r, -1);
      b.quad(M.well, [x + r, y, z + r], [x - r, y, z + r], [x - r, t, z + r], [x + r, t, z + r]);
    }
  } else {
    flat(b, M.soffitCube, back, X1, y, -half, half, true);
    for (const [x, z, r] of wells) flat(b, M.skylight, x - r, x + r, y - 0.04, z - r, z + r, true);
  }
  // returns of the raised opening
  b.at(0, 0, -half, 0, () => front(b, M.cubeSide, GX, X1, SOFFIT, y, 0));
  b.at(0, 0, half, Math.PI, () => front(b, M.cubeSide, -X1, -GX, SOFFIT, y, 0));
  if (b.lod === 2) return;
  b.cylinder(M.column, CUBE.col[0], 0, CUBE.col[1], 0.75, y, b.pick(20, 8), { top: false });
  // LED screen on the north wall
  b.box(M.dark, [14, 9, -half], [22, 13, -half + 0.4], { bottom: true });
  front(b, M.screen, 14.2, 21.8, 9.2, 12.8, -half + 0.43);
  // fountain
  const { x, z, w, d } = FOUNTAIN;
  b.block(M.stoneDark, x, 0, z, w, 0.5, d, { bevel: 0.08 });
  flat(b, M.water, x - w / 2 + 0.5, x + w / 2 - 0.5, 0.52, z - d / 2 + 0.5, z + d / 2 - 0.5);
  if (!b.near) return;
  for (let i = 0; i < 24; i++) {
    const jx = x + (hash(i, 1) - 0.5) * (w - 2), jz = z + (hash(i, 2) - 0.5) * (d - 2);
    b.cylinder(M.jet, jx, 0.5, jz, 0.06, 0.6 + hash(i, 3) * 1.6, 5, { rTop: 0.02 });
  }
  for (const [px, pz] of POTS) {
    b.block(M.granite, px, 0, pz, 2.6, 0.9, 2.6, { top: M.soil, bevel: 0.06 });
    b.block(M.granite, px + 2.2, 0, pz, 1.6, 0.45, 2.6, { bevel: 0.05 });
  }
  for (const pz of [-21, -10, 1, 12, 21]) { b.block(M.stoneDark, 43, 0, pz, 0.5, 0.5, 0.5, { bevel: 0.03 }); b.block(M.granite, 43, 0.5, pz, 0.5, 0.4, 0.5, { bevel: 0.03 }); }
  // balcony edge across the back of the court
  b.box(M.cladDark, [back, 6.4, -half], [back + 0.6, 7.2, half], { bottom: true });
  for (let i = 0; i < 90; i++) {
    const tx = Math.round((back + 2 + hash(i, 7) * 56) / 0.6) * 0.6, tz = Math.round((hash(i, 8) - 0.5) * 48 / 0.6) * 0.6;
    flat(b, M.paveDark, tx, tx + 0.6, 0.14, tz, tz + 0.6);
  }
  // cafe tables along the back
  for (let i = 0; i < 10; i++) {
    const tz = -22 + i * 4.8; if (Math.abs(tz) < 10) continue;
    b.cylinder(M.inWood, back + 4, 0.85, tz, 0.6, 0.06, 10, { bottom: true }); b.cylinder(M.dark, back + 4, 0.1, tz, 0.06, 0.75, 6);
    for (const s of [-1, 1]) b.block(M.inDark, back + 4, 0.1, tz + s, 0.5, 0.45, 0.5);
  }
}

function grounds(b: MeshBuilder) {
  b.extrude(M.kerb, [[X0 - 2, Z0 - 1.5], [X1 + 3, Z0 - 1.5], [X1 + 3, Z1 + 3], [X0 - 2, Z1 + 3]], -3, 0.12, { top: M.pave });
  if (b.lod === 2) return;
  // drop-off lane
  flat(b, M.cubePave, 44, 52.5, 0.14, -58, 66);
  for (const z of [-56, 32, 63]) flat(b, M.cubePave, 52.5, 56.5, 0.14, z - 3, z + 3);
  flat(b, M.cubePave, 52.5, 56.5, 0.14, -CUBE.half - 2, CUBE.half + 2);
  flat(b, M.asphalt, 37, 44, 0.14, 62, 78);
  for (const [z0, z1] of [[-56, -CUBE.half], [CUBE.half, 62]]) b.box(M.kerb, [43.7, 0, z0], [44, 0.25, z1]);
  if (b.near) flat(b, M.paint, 44.3, 44.5, 0.15, -56, 62);
  // entrance porches
  for (const [z0, z1] of PORCHES) {
    b.box(M.cladDark, [GX, 5, z0], [GX + 8, 5.8, z1], { bottom: M.soffit });
    for (const z of [z0 + 1, z1 - 1]) b.cylinder(M.column, GX + 7.2, 0, z, 0.3, 5, b.pick(12, 6), { top: false });
  }
  // bus shelter on Park Street
  const { x0, x1, z } = BUS;
  b.box(G.shelter, [x0, 3.3, z - 1.8], [x1, 3.45, z + 1.6], { bottom: M.soffit });
  for (let px = x0 + 1; px <= x1; px += (x1 - x0 - 2) / 4) b.block(G.shelterPost, px, 0, z - 1.2, 0.25, 3.3, 0.25, { top: false });
  b.box(G.board, [x0 + 7, 0.4, z - 1.3], [x0 + 10.5, 2.6, z - 1.1]);
  if (b.near) for (let px = x0 + 3; px < x1 - 2; px += 11) b.block(G.shelterPost, px, 0.5, z - 0.8, 3, 0.08, 0.5, { bottom: true });
  for (const [a, c, e, f] of BEDS) b.box(M.kerb, [a, -1, c], [e, 0.3, f], { top: M.soil });
}

function roofDeck(b: MeshBuilder) {
  const holes = TOWERS.map((t) => rect(-HX + 1, t.cz - HZ + 1, HX - 1, t.cz + HZ - 1));
  b.cap(M.roof, UPPER, TOP - 0.6, false, holes);
  if (b.lod === 2) return;
  // inner face of the parapet
  for (let i = 0; i < UPPER.length; i++) {
    const a = UPPER[i], c = UPPER[(i + 1) % UPPER.length];
    run(b, a, c, (hw) => front(b, M.clad, -hw, hw, TOP - 0.6, TOP, 0.3));
    run(b, c, a, (hw) => flat(b, M.clad, -hw, hw, TOP, -0.3, 0));
  }
  // photovoltaic rows
  const rows = (x0: number, x1: number, z0: number, z1: number) => {
    for (let z = z0; z + 2 < z1; z += 3.2) {
      if (b.near) b.quad(M.pv, [x0, TOP - 0.3, z + 2.2], [x1, TOP - 0.3, z + 2.2], [x1, TOP + 0.3, z], [x0, TOP + 0.3, z], [x0, 0, x1, 2.2]);
      else flat(b, M.pv, x0, x1, TOP - 0.2, z, z + 2.2);
    }
  };
  rows(-42, 30, -24, -7); rows(-42, 30, 8, 25);
  rows(36, 46, -80, -34); rows(36, 46, 34, 84);
  rows(-43, -36, -54, -32); rows(-43, -36, 32, 70);
  for (const [x, z] of [[-50, -75], [-50, 84], [40, -28]]) b.block(M.vent, x, TOP - 0.6, z, 8, 2.4, 5, { top: M.plant });
}

export function geoBase(b: MeshBuilder) {
  grounds(b);
  roofDeck(b);
  for (let i = 0; i < UPPER.length; i++) {
    const a = UPPER[i], c = UPPER[(i + 1) % UPPER.length];
    const inNotch = (a[0] === SVC.x || c[0] === SVC.x);
    if (a[0] === X1 && c[0] === X1) {
      veil(b, a, [X1, -CUBE.half], SOFFIT, 20);
      veil(b, [X1, -CUBE.half], [X1, CUBE.half], CUBE.y, 21);
      veil(b, [X1, CUBE.half], c, SOFFIT, 22);
    } else veil(b, a, c, inNotch ? SVC.h : SOFFIT, i);
  }
  if (b.lod === 2) {
    b.extrude(M.lobby, GROUND, -3, SOFFIT, { top: false });
    b.cap(M.soffit, UPPER, SOFFIT, true);
  } else {
    const N = -CUBE.half, S = CUBE.half;
    b.cap(G.soffit, [[X0, N], [X1, N], [X1, Z0 + CH], [X1 - CH, Z0], [X0 + CH, Z0], [X0, Z0 + CH]], SOFFIT, true);
    b.cap(G.soffit, [[X0, S], [X1, S], [X1, Z1 - CH], [X1 - CH, Z1], [X0 + CH, Z1], [X0, Z1 - CH]], SOFFIT, true);
    flat(b, G.soffit, X0, WX, SOFFIT, N, S, true);
    frontage(b, [GX, -GZ], [WX, -GZ], even(GX - WX).slice(1), 200);
    frontage(b, [GX, N], [GX, -GZ], even(GZ - S), 240);
    frontage(b, [GX, PZ], [GX, S], even(PZ - S).slice(1), 280);
    const mid = (WX + GX) / 2;
    frontage(b, [WX, PZ], [GX, PZ], PARK.map(([x0, x1, f]): Bay => [x0 - mid, x1 - mid, f]), 320);
  }
  if (b.lod < 2) service(b);
  else b.box(M.cladDark, [X0, SOFFIT, SVC.z0], [SVC.x, SVC.h, SVC.z1], { top: M.roof });
  cube(b);
}
