// Paving, stepped terraces and furniture of the Green Heart.
import { lift, ringCCW, type MeshBuilder } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';
import { BENCHES, BOLLARDS, GROUND, homeCurve, LINK, MID, officeBulge, officeCurve, PATH, PATH_W, pathX, place, PLAZA, POSTS, TERRACES, UPLIGHTS, type P2 } from './layout';
import { M } from './mats';
import { flat, sheet } from './shapes';

/** Move a closed ring outward by d (negative inward). */
function grow(r: readonly Vec2[], d: number): P2[] {
  const n = r.length;
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n], c = r[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    return [p[0] - ((c[1] - a[1]) / l) * d, p[1] + ((c[0] - a[0]) / l) * d];
  });
}
const close = <T>(r: readonly T[]) => [...r, r[0]];
function rim(b: MeshBuilder, s: typeof M.coping, A: readonly Vec2[], ya: number, B: readonly Vec2[], yb: number, hint: (i: number) => Vec3) {
  sheet(b, s, lift(close(A), ya), lift(close(B), yb), hint);
}
const outward = (r: readonly Vec2[], k = 1) => (i: number): Vec3 => {
  const n = r.length, a = r[(i + n - 1) % n], c = r[(i + 1) % n];
  return [-(c[1] - a[1]) * k, 0, (c[0] - a[0]) * k];
};

/** Strip beside the path between two offsets from its centre. */
function lane(b: MeshBuilder, s: typeof M.road, o0: number, o1: number, y: number, z0 = -92, z1 = 93) {
  const zs = [z0, ...PATH.map((p) => p[1]).filter((z) => z > z0 && z < z1), z1];
  sheet(b, s, zs.map((z) => [pathX(z) + o0, y, z] as Vec3), zs.map((z) => [pathX(z) + o1, y, z] as Vec3), () => [0, 1, 0]);
}
function kerb(b: MeshBuilder, o: number, z0: number, z1: number) {
  const zs = [z0, ...PATH.map((p) => p[1]).filter((z) => z > z0 && z < z1), z1], s = Math.sign(o), h = GROUND + 0.14;
  const at = (d: number, y: number) => zs.map((z): Vec3 => [pathX(z) + o + s * d, y, z]);
  sheet(b, M.kerb, at(0, GROUND), at(0.04, h), () => [-s, 0, 0]);
  sheet(b, M.coping, at(0.04, h), at(0.35, h), () => [0, 1, 0]);
  sheet(b, M.kerb, at(0.35, h), at(0.35, GROUND), () => [s, 0, 0]);
}

function terraces(b: MeshBuilder) {
  for (const t of TERRACES) {
    if (b.lod === 2) { if (t.ring.length > 20 && (t.step === 0 || t.top)) b.extrude(M.stone, t.ring.filter((_, i) => i % 4 === 0), -1, t.y, { top: M.soil, smooth: 40 }); continue; }
    const below = t.step ? TERRACES[TERRACES.indexOf(t) - 1].y - 0.1 : 0;
    const r = ringCCW(b.near ? t.ring : t.ring.filter((_, i) => i % 2 === 0));
    b.extrude(M.wallStone, r, below, t.y, { top: b.near ? false : M.soil, smooth: 50 });
    if (!b.near) continue;
    const lip = grow(r, 0.06), inn = grow(r, -0.35);
    rim(b, M.coping, lip, t.y - 0.1, lip, t.y + 0.05, outward(r));
    rim(b, M.coping, lip, t.y + 0.05, inn, t.y + 0.05, () => [0, 1, 0]);
    rim(b, M.coping, inn, t.y + 0.05, inn, t.y - 0.05, outward(r, -1));
    b.cap(M.soil, inn, t.y);
    if (t.step === 0) {
      // Paved apron and a concealed light line under the coping.
      rim(b, M.roadEdge, grow(r, 1.2), GROUND + 0.03, r, GROUND + 0.03, () => [0, 1, 0]);
      if (t.ring.length > 20) rim(b, M.lampSoft, grow(r, 0.02), t.y - 0.16, grow(r, 0.02), t.y - 0.12, outward(r));
    }
  }
}

function bench(b: MeshBuilder, p: P2, n: P2) {
  b.at(p[0], GROUND, p[1], Math.atan2(n[0], n[1]), () => {
    for (const x of [-1.1, 1.1]) b.box(M.wallStone, [x - 0.15, 0, -0.3], [x + 0.15, 0.38, 0.25], { top: false });
    for (let i = 0; i < 4; i++) b.box(M.wood, [-1.5, 0.38, -0.3 + i * 0.16], [1.5, 0.45, -0.17 + i * 0.16]);
  });
}

export function garden(b: MeshBuilder) {
  b.extrude(M.paving, PLAZA, -3, GROUND);
  const hw = PATH_W / 2;
  if (b.lod === 2) lane(b, M.road, -hw, hw, GROUND + 0.04);
  else {
    lane(b, M.road, -hw + 1, hw - 1, GROUND + 0.04);
    for (const s of [-1, 1]) {
      lane(b, M.roadEdge, s * (hw - 1), s * hw, GROUND + 0.04);
      lane(b, M.walk, s * hw, s * (hw + 3.5), GROUND + 0.02, -90, 90);
    }
    // Cross walk from the office link to the pool deck.
    flat(b, M.setts, LINK.x1, MID - 8, 11, MID + 8, GROUND + 0.015);
    flat(b, M.setts, 23, MID - 8, 84, MID + 8, GROUND + 0.015);
    flat(b, M.forecourt, -85, MID - 17, LINK.x0, MID + 17, GROUND + 0.02);
    for (const s of [-1, 1]) {
      const c = officeCurve(b.pick(16, 6), officeBulge(0) - 0.5), e = officeCurve(b.pick(16, 6), officeBulge(0) + 5);
      b.cap(M.walk, place([...c, ...e.reverse()], s), GROUND + 0.025);
      const hc = homeCurve(b.pick(16, 6), -2.5), he = homeCurve(b.pick(16, 6), 4);
      b.cap(M.walk, place([...hc, ...he.reverse()], s), GROUND + 0.025);
    }
  }
  terraces(b);
  if (!b.near) return;
  // Kerbs break where the cross walk meets the path.
  for (const s of [-1, 1]) { kerb(b, s * (hw + 0.05), -89, -9); kerb(b, s * (hw + 0.05), 8, 89); }
  for (const { p, n } of BENCHES) bench(b, p, n);
  for (const [x, z] of BOLLARDS) {
    b.cylinder(M.darkM, x, GROUND, z, 0.1, 0.75, 6, { top: false });
    b.cylinder(M.lamp, x, GROUND + 0.75, z, 0.09, 0.14, 6, { top: false });
    b.cylinder(M.darkM, x, GROUND + 0.89, z, 0.12, 0.06, 6);
  }
  for (const [x, z] of POSTS) {
    b.cylinder(M.darkM, x, GROUND, z, 0.08, 4.2, 6, { rTop: 0.06, top: false });
    b.cylinder(M.darkM, x, GROUND + 4.2, z, 0.4, 0.15, 10);
    b.cylinder(M.lamp, x, GROUND + 4.12, z, 0.32, 0.08, 10, { top: false, bottom: true });
  }
  for (const [x, y, z] of UPLIGHTS) b.cylinder(M.lamp, x, y, z, 0.12, 0.2, 5);
  b.detail('high', (d) => {
    // Drain gratings along the kerbs and stepping stones across the upper terraces.
    for (let z = -86; z < 88; z += 6) for (const s of [-1, 1]) {
      const x = pathX(z) + s * (hw - 0.3);
      flat(d, M.darkM, x - 0.15, z - 0.5, x + 0.15, z + 0.5, GROUND + 0.05);
    }
    for (const t of TERRACES) if (t.top && t.ring.length > 20) for (let i = 0; i < 6; i++) {
      const q = t.ring[4], k = 0.85 - i * 0.12;
      d.cylinder(M.coping, t.c[0] + (q[0] - t.c[0]) * k, t.y, t.c[1] + (q[1] - t.c[1]) * k, 0.4, 0.06, 7);
    }
    for (const [x, z] of POSTS) d.cylinder(M.darkM, x, GROUND, z, 0.16, 0.6, 8);
  });
  b.detail('ultra', (d) => {
    for (const { p, n } of BENCHES) d.at(p[0], GROUND, p[1], Math.atan2(n[0], n[1]), () => {
      for (const x of [-1.45, 1.45]) d.box(M.darkM, [x - 0.03, 0.45, -0.3], [x + 0.03, 0.65, 0.3]);
      d.cylinder(M.darkM, 2.1, 0, 0, 0.25, 0.9, 8);
    });
  });
}
