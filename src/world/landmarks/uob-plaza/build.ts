import { defineBuild, offsetRing, ringEdges, type Edge, type MeshBuilder, type Ring, type SignAtlas, type Surface, type Vec2, type Vec3 } from '../_kit/kit';
import bake from './bake';
import { bankingHall, bench, bin, bollard, downlights, lampPost, planter, treePit } from './base';
import { bar, front, onEdge, post, rect } from './geom';
import type { Mats } from './mats';
import { loadPhoto } from './photo';
import { faces, faceTo, ledge } from './shared-facade';
import { octo } from './shared-plan';
import { A2, BEDS, CLUMPS, CUT, GROUND, HALL, HALL_BOX, PASS, PIERS, POD, POD2, POSTS, T2, TREES } from './plan';
import { buildGeo } from './uob-geo-build';

const isAxis = (e: Edge) => Math.abs(e.n[0]) > 0.99 || Math.abs(e.n[1]) > 0.99;

/** Plain band around a ring between two heights. */
const collar = (b: MeshBuilder, s: Surface, r: Ring, y0: number, y1: number, flood = 0) => faces(b, s, r, y0, y1, { flood });

/** Mullions and transoms on a glazed strip. */
function stripFrame(b: MeshBuilder, m: Mats, e: Edge, y0: number, y1: number) {
  onEdge(b, e, () => {
    const n = Math.max(1, Math.round(e.len / 1.1));
    for (let i = 0; i <= n; i++) { const x = -e.len / 2 + (i / n) * e.len; bar(b, m.frame, x - 0.05, x + 0.05, y0, y1, 0, 0.18, false); }
    for (let y = Math.ceil(y0 / 2) * 2; y < y1; y += 2) bar(b, m.frame, -e.len / 2, e.len / 2, y - 0.08, y + 0.08, 0, 0.12);
  });
}

/** One of the four podium piers: two granite shafts with a glazed slot between them (commons-69886432). */
function podiumPier(b: MeshBuilder, m: Mats, x: number, z: number) {
  const ys = POD.soffit, { hw, hd } = PIERS, g = 0.8;
  if (b.lod === 2) { b.box(m.clad, [x - hw, -1, z - hd], [x + hw, ys, z + hd], { top: false }); return; }
  for (const s of [-1, 1]) {
    const cx = x + (s * (hw + g)) / 2, w = (hw - g) / 2;
    post(b, m.clad, cx, z, w, hd, -1, ys, 0.08);
    post(b, m.plinth, cx, z, w + 0.06, hd + 0.06, -1, 0.8, 0.08, { top: true });
    post(b, m.course, cx, z, w + 0.12, hd + 0.12, ys - 0.9, ys, 0.08, { bottom: true });
    if (b.near) for (const y of [3, 5.6, 8.2]) post(b, m.course, cx, z, w + 0.015, hd + 0.015, y, y + 0.4, 0.08);
  }
  b.box(m.reveal, [x - g, -1, z - hd + 0.4], [x + g, ys, z + hd - 0.4], { top: false });
  if (b.near) for (const s of [-1, 1]) b.at(x, 0, z + s * (hd - 0.4), s < 0 ? Math.PI : 0, () => {
    front(b, m.frost, -g, g, 1.2, ys - 1, 0.02);
    for (let y = 1.2; y < ys - 0.9; y += 2.45) bar(b, m.frame, -g, g, y - 0.1, y + 0.1, 0, 0.12);
    bar(b, m.frame, -0.05, 0.05, 1.2, ys - 1, 0, 0.1, false);
  });
}

/** Folded soffit edge over the cut corner of the banking hall (commons-628134). */
function canopy(b: MeshBuilder, m: Mats, x: number, z: number, rot: number) {
  const y = POD.soffit;
  b.at(x, 0, z, rot, () => {
    const n = 8, W = CUT * Math.SQRT2 + 1;
    const P = (i: number, d: number): Vec3 => [-W / 2 + (i / n) * W, y - (i % 2 ? 0.7 : 0.3), d];
    for (let i = 0; i < n; i++) {
      faceTo(b, m.soffit, [P(i, 0), P(i + 1, 0), P(i + 1, 3.5), P(i, 3.5)], [0, -1, 0]);
      faceTo(b, m.soffit, [P(i, 3.5), P(i + 1, 3.5), [P(i + 1, 3.5)[0], y, 3.5], [P(i, 3.5)[0], y, 3.5]], [0, 0, 1]);
      if (b.near) b.strut(m.frame, P(i, 0), P(i, 3.5), 0.06, 4);
    }
  });
}

/** Ground, piers, hall and soffit under the podium. */
function podium(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  const { x0, x1, z0, z1, soffit: ys, top } = POD;
  const slabR = rect(x0, z0, x1, z1);
  b.cap(m.roof, slabR, top);
  b.shade({ glow: 0.35, ao: 0.9 }, () => b.cap(m.soffit, slabR, ys, true));
  bankingHall(b, m, HALL, HALL_BOX, ys);
  for (const x of [PIERS.xw, PIERS.xe]) for (const z of [PIERS.zn, PIERS.zs]) podiumPier(b, m, x, z);
  // lettering on the cut corners of the hall (commons-628134)
  for (const e of ringEdges(HALL)) if (!isAxis(e)) {
    const X = (t: number) => e.mid[0] + e.n[1] * t + e.n[0] * 0.3, Z = (t: number) => e.mid[1] - e.n[0] * t + e.n[1] * 0.3;
    if (signs) {
      signs.place(1, X(0.7), 5.5, Z(0.7), e.heading, 9.6);
      signs.place(2, X(0.7), 6.6, Z(0.7), e.heading, 4.5);
    }
    onEdge(b, e, () => {
      for (let i = 0; i < 4; i++) bar(b, m.red, -5.5 + i * 0.26, -5.36 + i * 0.26, 4.9, 6.1, 0.24, 0.3, false);
      bar(b, m.red, -5.62, -4.46, 5.43, 5.57, 0.26, 0.33, false);
    });
  }
  // ground
  b.cap(m.pave, GROUND, 0.15);
  faces(b, m.plinth, GROUND, -1, 0.15);
  if (b.lod < 2) {
    // shallow arched beams across the mouths of the city room
    for (const z of [PIERS.zn, PIERS.zs]) {
      const n = b.pick(12, 6), a = PASS.x0, c = PASS.x1 + 4;
      const Y = (i: number) => ys - 1.6 + 1.3 * Math.sin((i / n) * Math.PI);
      for (let i = 0; i < n; i++) {
        const p = a + ((c - a) * i) / n, q = a + ((c - a) * (i + 1)) / n;
        faceTo(b, m.soffit, [[p, Y(i), z - 0.8], [q, Y(i + 1), z - 0.8], [q, ys, z - 0.8], [p, ys, z - 0.8]], [0, 0, -1]);
        faceTo(b, m.soffit, [[p, Y(i), z + 0.8], [q, Y(i + 1), z + 0.8], [q, ys, z + 0.8], [p, ys, z + 0.8]], [0, 0, 1]);
        faceTo(b, m.soffit, [[p, Y(i), z - 0.8], [q, Y(i + 1), z - 0.8], [q, Y(i + 1), z + 0.8], [p, Y(i), z + 0.8]], [0, -1, 0]);
      }
    }
    downlights(b, m.lamp, PASS.x0, z0 + 5, PASS.x1, z1 - 5, ys, b.pick(4.5, 9), 0.16);
    downlights(b, m.lamp, x0, z0 + 4, PASS.x0 - 7, z1 - 4, ys, 6, 0.16);
    canopy(b, m, PASS.x1 + CUT / 2, z0 + 1.6 + CUT / 2, -Math.PI * 0.75);
    canopy(b, m, PASS.x1 + CUT / 2, z1 - 1.6 - CUT / 2, -Math.PI * 0.25);
  }
  southWing(b, m);
}

function southWing(b: MeshBuilder, m: Mats) {
  faces(b, m.hall, POD2, -3, 10);
  collar(b, m.plinth, offsetRing(POD2, 0.08), -3, 0.8);
  collar(b, m.stone, POD2, 10, 15);
  faces(b, m.pod, POD2, 15, 20);
  b.cap(m.roof, POD2, 20);
  if (b.lod < 2) {
    ledge(b, m.stone, POD2, 20, 0, 0.8, 0.4); b.block(m.plant, 116, 20, 26, 8, 2.5, 8, { top: m.roof });
    for (const e of ringEdges(POD2)) if (e.len > 8) onEdge(b, e, () => {
      const n = Math.round(e.len / 6);
      for (let i = 0; i <= n; i++) { const x = -e.len / 2 + (i / n) * e.len; bar(b, m.clad, x - 0.6, x + 0.6, -1, 10, -0.2, 0.4, false); }
    });
  }
  if (b.near) for (const e of ringEdges(POD2)) if (e.len > 8) stripFrame(b, m, e, 0.8, 10);
}

function forecourt(b: MeshBuilder, m: Mats) {
  const y = 0.15;
  const apron2 = offsetRing(octo(A2, 24.6), 4.5).map(([x, z]): Vec2 => [x + T2[0], z + T2[1]]);
  b.cap(m.pave, apron2, 0.12);
  faces(b, m.plinth, apron2, -1, 0.12);
  if (b.lod === 2) return;
  for (const [x, z, w, d, r] of CLUMPS) planter(b, m, x, z, w, d, r);
  for (const [x, z, w, d] of BEDS) planter(b, m, x, z, w, d, 0, 0.45);
  POSTS.forEach(([x, z], i) => lampPost(b, m, x, y, z, i * 1.3));
  // gravel garden south of the main entrance (commons-204006425)
  const bed: Vec2[] = [[24, 12], [27, 10.5], [33, 11], [36, 14], [35.5, 22], [31, 25], [25, 24], [23.5, 18]];
  b.extrude(m.plinth, bed, -0.5, 0.45, { top: m.gravel, smooth: 0 });
  for (const [x, z] of TREES) {
    treePit(b, m, x, y, z);
    bench(b, m, x + 2.6, y, z - 1.6, 0);
  }
  if (!b.near) return;
  for (const [x, z] of [[28.5, -31.8], [67.5, -31.8], [85.5, -31.8], [40, -27]]) bench(b, m, x, y, z, 0, 0.6);
  for (const [x, z] of [[36, -28.5], [76.5, -29], [-7, -23.6]]) bin(b, m, x, y, z);
  // benches along the edges of the city room, clear of the driving line
  for (const z of [-6, 4, 14]) bench(b, m, PASS.x1 - 1.6, y, z, Math.PI / 2);
  for (const z of [-10, -2]) bench(b, m, PASS.x0 + 1.2, y, z, Math.PI / 2);
  for (let i = 0; i < 5; i++) bollard(b, m, 16 + i * 2.2, y, 31.8);
  b.detail('high', (d) => {
    // slot drains and grates
    for (const z of [POD.z0 - 0.8, POD.z1 + 0.4]) d.cap(m.darkMetal, rect(PASS.x0, z, PASS.x1, z + 0.2), y + 0.012);
    for (const [x, z] of TREES) for (let k = -1; k <= 1; k += 0.4) d.box(m.darkMetal, [x + k - 0.03, y, z - 1.3], [x + k + 0.03, y + 0.04, z + 1.3]);
    for (const [x, z, r] of [[27, 15, 0.5], [32, 20, 0.7], [29, 22, 0.4]]) d.ellipsoid(m.darkStone, [x, 0.5, z], [r * 1.3, r * 0.6, r], 8, 5);
  });
}

export const undercroft = (b: MeshBuilder, m: Mats, signs: SignAtlas | null) => { podium(b, m, signs); forecourt(b, m); };
export const SIGNS = [
  { text: 'UOB', heightM: 2.0, color: '#cfc8bc', weight: 800, glow: 1.8, spacing: 0.04 },
  { text: 'UNITED OVERSEAS BANK', heightM: 0.9, color: '#1c1d1e', weight: 700, glow: 0.3, glowColor: '#fff4e6', spacing: 0.06 },
  { text: '大華銀行', heightM: 0.9, color: '#1c1d1e', weight: 700, glow: 0.3, glowColor: '#fff4e6', spacing: 0.3 },
];

export default defineBuild({
  bake,
  async build(b, lod) {
    await loadPhoto();
    buildGeo(b, lod);
  },
});
