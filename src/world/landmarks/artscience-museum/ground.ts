// Paving, lily ponds and the furniture around them.
import * as THREE from 'three';
import { offsetRing, pointInRing, rng } from '../_kit/kit';
import { rgb, UP, WARM, type Geo } from './geo';
import { BENCH, DECK_Y, HALL_RING, KERB_Y, LETTERS, PLANTERS, PONDS, RAILS, shore, SITE, STAIR_BED, TERRACES, VERGE, WATER_Y } from './site';
import { M } from './surfaces';
import { add, lerp, polar, polar2, TAU, type P2, type V3 } from './vec';

export const inPond = (x: number, z: number) => PONDS.some((P) => pointInRing(x, z, P));
const v3 = (p: P2, y: number): V3 => [p[0], y, p[1]];
const along = (t0: number, t1: number, off: number, n: number) => Array.from({ length: n + 1 }, (_, i) => shore(lerp(t0, t1, i / n), off));
/** Kerb section with chamfered top edges. */
const slab = (w: number, y0: number, y1: number): P2[] => { const c = Math.min(0.03, w / 4, (y1 - y0) / 3); return [[-w, y0], [-w, y1 - c], [-w + c, y1], [w - c, y1], [w, y1 - c], [w, y0]]; };

export const WATER_NAME = 'pond-water';

/** Separate water mesh that the renderer shades with planar reflections. */
export function waterMesh() {
  const pos: number[] = [], idx: number[] = [];
  for (const P of PONDS) {
    const v = P.map((p) => new THREE.Vector2(p[0], p[1])), base = pos.length / 3;
    for (const p of v) pos.push(p.x, WATER_Y, p.y);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(v, [])) {
      const up = (v[j].y - v[i].y) * (v[k].x - v[i].x) - (v[j].x - v[i].x) * (v[k].y - v[i].y) > 0;
      idx.push(base + i, base + (up ? j : k), base + (up ? k : j));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ color: 0x0c1416, roughness: 0.08, metalness: 0.6 });
  mat.userData.owned = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = WATER_NAME;
  mesh.castShadow = false;
  return mesh;
}

export function buildGround(g: Geo) {
  g.cap(M.paving, SITE, DECK_Y, false, PONDS);
  if (g.lod < 2) g.walls(M.plinth, SITE, -3, DECK_Y);
  if (g.lod === 0) g.b.add(waterMesh());
  for (const P of PONDS) {
    g.cap(M.water, P, g.lod > 0 ? WATER_Y : WATER_Y - 0.03);
    if (g.lod === 2) continue;
    const outer = offsetRing(P, 0.45) as P2[], lip = offsetRing(P, 0.06) as P2[];
    g.walls(M.coping, outer, DECK_Y - 0.05, KERB_Y);
    g.cap(M.coping, outer, KERB_Y, false, [lip]);
    g.cap(M.kerb, lip, KERB_Y, false, [P]);
    g.walls(M.kerb, P, WATER_Y - 0.1, KERB_Y, true);
  }
  lilies(g);
  if (g.lod < 2) for (const [x, z] of SKYLIGHTS) {
    // rooflights of the lower galleries set into the pond
    g.box(M.mullion, x - 1.6, WATER_Y - 0.1, z - 1.6, x + 1.6, WATER_Y + 0.14, z + 1.6);
    g.with({ glow: 0.5 }, () => g.quad(M.strip, [x - 1.4, WATER_Y + 0.15, z - 1.4], [x + 1.4, WATER_Y + 0.15, z - 1.4], [x + 1.4, WATER_Y + 0.15, z + 1.4], [x - 1.4, WATER_Y + 0.15, z + 1.4], UP));
  }
  if (g.lod === 2) return;
  sign(g);
  furniture(g);
}

/** Square rooflights in the western pond. */
const SKYLIGHTS: P2[] = [[-27.5, -6], [-16, 34]];
interface Clump { x: number; z: number; r: number; seed: number; dense: boolean }
/** Groups of lilies: loose in the western reflecting pond, fuller in the beds around the lobby. */
const CLUMPS: Clump[] = (() => {
  const R = rng(91), out: Clump[] = [];
  for (let n = 0; n < 6000 && out.length < 140; n++) {
    const x = -34 + R() * 90, z = -58 + R() * 110, r = 1.2 + R() * 2.2;
    const k = PONDS.findIndex((P) => pointInRing(x, z, P));
    if (k < 0) continue;
    const dense = k > 0;
    if (out.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + (dense ? 0.2 : 1.0))) continue;
    out.push({ x, z, r, seed: n, dense });
  }
  return out;
})();

const GREENS = [0x46602c, 0x506a30, 0x5a7034, 0x3e562a, 0x66743a, 0x625e3a].map(rgb);

/** One lily pad; raised pads stand on a stem and cup upward. */
export function pad(g: Geo, px: number, pz: number, s: number, lift: number, R: () => number, n = 7) {
  const rot = R() * TAU, raised = lift > 0, y = WATER_Y + (raised ? lift : 0.015 + R() * 0.02);
  const col = GREENS[Math.floor(R() * R() * GREENS.length)], tilt = raised ? 0.35 : 0.03;
  const pts: V3[] = [[px, y, pz]], uv: P2[] = [[0, 0]];
  for (let i = 0; i <= n; i++) {
    const a = rot + 0.25 + (i / n) * (TAU - 0.5), ca = Math.cos(a), sa = Math.sin(a);
    pts.push([px + ca * s, y + Math.cos(a - rot) * s * tilt + (raised ? s * 0.3 : 0), pz + sa * s]); uv.push([ca, sa]);
  }
  g.with({ col, phase: R() }, () => g.poly(M.lily, pts, UP, uv));
  if (raised) g.bar(M.stem, [px, WATER_Y - 0.05, pz], [px, y, pz], 0.02);
}
const clear = (x: number, z: number, s: number) => !SKYLIGHTS.some(([a, b]) => Math.abs(a - x) < 1.7 + s && Math.abs(b - z) < 1.7 + s) && inPond(x + s, z) && inPond(x - s, z) && inPond(x, z + s) && inPond(x, z - s);

/** Scatter pads through every clump. */
export function scatter(g: Geo, density: number, seed: number, n = 7) {
  for (const c of CLUMPS) {
    const R = rng(c.seed * 7 + seed), count = Math.round(c.r * c.r * density * (c.dense ? 1.3 : 1.0)), squash = 0.6 + R() * 0.4, dir = R() * TAU;
    for (let i = 0; i < count; i++) {
      const a = R() * TAU, d = c.r * Math.pow(R(), 0.7) * (c.dense ? 1.25 : 1.6);
      const u = Math.cos(a) * d, v = Math.sin(a) * d * squash;
      const px = c.x + u * Math.cos(dir) - v * Math.sin(dir), pz = c.z + u * Math.sin(dir) + v * Math.cos(dir);
      const s = (c.dense ? 0.14 : 0.12) + 0.14 * R();
      if (!clear(px, pz, s)) continue;
      pad(g, px, pz, s, R() < 0.14 ? 0.08 + R() * 0.2 : 0, R, n);
      if (R() < 0.06) bloom(g, [px + 0.1, WATER_Y, pz + 0.08], 0.15 + R() * 0.22, R() < 0.8 ? 0x8e84c4 : 0xdcd4e4, R() * TAU);
    }
  }
}

function lilies(g: Geo) {
  if (g.lod === 0) { scatter(g, 13, 1); return; }
  // coarse patches over the same groups
  for (const c of CLUMPS) {
    const R = rng(c.seed), parts = g.lod === 1 ? 4 : 1, n = g.lod === 1 ? 7 : 5;
    for (let k = 0; k < parts; k++) {
      const cx = c.x + (parts > 1 ? (R() - 0.5) * c.r : 0), cz = c.z + (parts > 1 ? (R() - 0.5) * c.r : 0);
      if (!clear(cx, cz, 0.5)) continue;
      const r = c.r * (parts > 1 ? 0.45 : 0.75);
      const ring = Array.from({ length: n }, (_, i): P2 => {
        const a = (i / n) * TAU, q = r * (0.7 + 0.5 * R()), p: P2 = [cx + Math.cos(a) * q, cz + Math.sin(a) * q];
        return inPond(p[0], p[1]) ? p : [cx, cz];
      });
      g.poly(M.lilyBed, ring.map((p) => v3(p, WATER_Y + 0.05 + k * 0.005)), UP);
    }
  }
}

function bloom(g: Geo, p: V3, h: number, col: number, rot: number) {
  const top = add(p, [0, h, 0]);
  g.bar(M.stem, p, top, 0.02);
  g.with({ col }, () => {
    for (let i = 0; i < 8; i++) {
      const a = rot + (i / 8) * TAU, d: V3 = [Math.cos(a), 0, Math.sin(a)], s: V3 = [-d[2] * 0.035, 0, d[0] * 0.035];
      const out = i % 2 ? 0.1 : 0.13, up = i % 2 ? 0.13 : 0.08;
      const m = add(top, [d[0] * out * 0.55, up * 0.5, d[2] * out * 0.55]);
      g.quad(M.bloom, top, add(m, s), add(top, [d[0] * out, up, d[2] * out]), add(m, [-s[0], 0, -s[2]]), [d[0], 1, d[2]]);
    }
  });
  g.with({ col: 0xe0b030 }, () => g.disc(M.bloom, add(top, [0, 0.05, 0]), 0.035, 5));
}

/** Freestanding letters in the water and the curved timber bench facing them. */
function sign(g: Geo) {
  const [t0, t1, off] = LETTERS, path = along(t0, t1, off, 24), acc = [0];
  for (let i = 1; i < path.length; i++) acc.push(acc[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const total = acc[acc.length - 1];
  const place = (u: number) => {
    const d = Math.min(total - 1e-3, Math.max(0, u + total / 2));
    let i = 0; while (acc[i + 1] < d) i++;
    const A = path[i], B = path[i + 1], l = acc[i + 1] - acc[i], f = (d - acc[i]) / l;
    return { p: [lerp(A[0], B[0], f), WATER_Y + 0.35, lerp(A[1], B[1], f)] as V3, t: [(B[0] - A[0]) / l, 0, (B[1] - A[1]) / l] as V3 };
  };
  g.letters(M.letter, M.letterSide, 'ARTSCIENCE MUSEUM', 1.05, total, 0.22, place, (p) => {
    g.rod(M.rail, [p[0], WATER_Y - 0.05, p[2]], [p[0], p[1] + 0.15, p[2]], 0.03, 6);
  });
  g.light({ type: 'strip', points: along(t0, t1, off + 0.8, 6).map((p) => v3(p, WATER_Y + 1.2)), color: 0xffe6c8, intensity: 0.7, reach: 2.5, range: 8, shadows: false });

  const [b0, b1, bo] = BENCH, bench = along(b0, b1, bo, g.pick(24, 10));
  benchAlong(g, bench);
  // low seating step between bench and water
  g.sweep(M.coping, along(b0 - 0.08, b1 + 0.08, 0.78, g.pick(24, 10)), slab(0.32, DECK_Y - 0.05, KERB_Y + 0.12));
}

function benchAlong(g: Geo, path: P2[]) {
  g.sweep(M.coping, path, slab(0.36, DECK_Y - 0.05, DECK_Y + 0.38));
  if (!g.near) { g.sweep(M.timber, path, slab(0.42, DECK_Y + 0.38, DECK_Y + 0.46)); return; }
  for (let i = 0; i < 7; i++) {
    const o = -0.42 + i * 0.122;
    g.sweep(M.timber, path, [[o, DECK_Y + 0.38], [o, DECK_Y + 0.46], [o + 0.1, DECK_Y + 0.46], [o + 0.1, DECK_Y + 0.38]]);
  }
  for (const s of [-1, 1]) g.sweep(M.strip, path, s < 0 ? [[-0.37, DECK_Y + 0.32], [-0.37, DECK_Y + 0.36]] : [[0.37, DECK_Y + 0.36], [0.37, DECK_Y + 0.32]], false);
}

function railing(g: Geo, path: P2[], y: number) {
  for (let i = 0; i + 1 < path.length; i++) {
    const A = v3(path[i], y), B = v3(path[i + 1], y);
    g.bar(M.rail, add(A, [0, 1, 0]), add(B, [0, 1, 0]), 0.05);
    if (g.near) for (const h of [0.3, 0.55, 0.8]) g.bar(M.rail, add(A, [0, h, 0]), add(B, [0, h, 0]), 0.02);
    g.bar(M.rail, A, add(A, [0, 1, 0]), 0.05);
  }
  const E = v3(path[path.length - 1], y);
  g.bar(M.rail, E, add(E, [0, 1, 0]), 0.05);
}

const arcPath = (d0: number, d1: number, r: number, n: number) => Array.from({ length: n + 1 }, (_, i) => polar2((lerp(d0, d1, i / n) * Math.PI) / 180, r));

function furniture(g: Geo) {
  // bollards on the inner walk
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * TAU, p = polar(a, 21.4, DECK_Y), o = polar(a, 24.5);
    if (!inPond(o[0], o[2]) || inPond(p[0], p[2]) || pointInRing(p[0], p[2], HALL_RING)) continue;
    const n = g.pick(10, 5);
    g.post(M.mullion, p[0], p[2], DECK_Y, DECK_Y + 0.62, 0.09, n, false);
    g.post(M.lamp, p[0], p[2], DECK_Y + 0.62, DECK_Y + 0.74, 0.075, n, false);
    g.post(M.mullion, p[0], p[2], DECK_Y + 0.74, DECK_Y + 0.8, 0.095, n);
    g.light({ type: 'point', pos: add(p, [0, 0.68, 0]), color: WARM, intensity: 1.3, reach: 1.2, range: 6, shadows: false });
  }
  // seating terraces stepping down to the western pond, with railings between
  for (const [d0, d1] of TERRACES) {
    const n = g.pick(12, 5);
    g.sweep(M.coping, arcPath(d0, d1, 22.2, n), slab(0.5, DECK_Y - 0.05, DECK_Y + 0.2));
    g.sweep(M.coping, arcPath(d0 + 1, d1 - 1, 22.45, n), slab(0.28, DECK_Y + 0.2, DECK_Y + 0.42));
    g.sweep(M.timber, arcPath(d0 + 1.5, d1 - 1.5, 22.45, n), slab(0.3, DECK_Y + 0.42, DECK_Y + 0.48));
  }
  for (const [d0, d1] of RAILS) railing(g, arcPath(d0, d1, 22.9, g.pick(10, 4)), KERB_Y);
  // railings along the walk between the two western ponds
  railing(g, [[-15.6, -18.6], [-23.6, -26.5]], KERB_Y);
  railing(g, [[-11.2, -21.2], [-22.2, -31]], KERB_Y);

  for (const [x, z, r] of PLANTERS) {
    const n = g.pick(24, 10);
    g.lathe(M.coping, x, z, [[r, DECK_Y - 0.05], [r, DECK_Y + 0.45]], n);
    g.lathe(M.coping, x, z, [[r, DECK_Y + 0.45], [r - 0.2, DECK_Y + 0.45]], n);
    g.lathe(M.coping, x, z, [[r - 0.2, DECK_Y + 0.45], [r - 0.2, DECK_Y + 0.38]], n);
    g.disc(M.soil, [x, DECK_Y + 0.4, z], r - 0.19, n);
  }
  g.sweep(M.coping, VERGE, slab(1.1, DECK_Y - 0.05, DECK_Y + 0.42));
  g.sweep(M.soil, VERGE, [[-0.95, DECK_Y + 0.43], [0.95, DECK_Y + 0.43]], false);
  // planted edge behind the stair
  g.sweep(M.coping, STAIR_BED, slab(0.7, DECK_Y - 0.05, DECK_Y + 0.4));
  g.sweep(M.soil, STAIR_BED, [[-0.6, DECK_Y + 0.41], [0.6, DECK_Y + 0.41]], false);

  if (!g.near) return;
  for (const [x, z] of [[24.5, 18.5], [41.5, 1.2]]) {
    g.post(M.rail, x, z, DECK_Y, DECK_Y + 0.9, 0.25, 12);
    g.post(M.mullion, x, z, DECK_Y + 0.7, DECK_Y + 0.82, 0.26, 12, false);
  }
}
