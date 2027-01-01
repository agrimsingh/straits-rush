// Route-specific dressing for Bumboat Bend on high and up: bins, parked motorbikes, planters, signs,
// marshal points and sandbags on the footways, marker piles at the cuts, and foam around moored bumboats.
// The trackside kit draws the road, barriers, kerbs and floats.
import * as THREE from 'three';
import type { LocalLightDesc } from '../../render/lighting/shared';
import type { Track, Vec3 } from '../../sim/track';
import type { SiteInfo } from '../../world/trackside';
import { A, clump, ink, span } from './atlas';
import { BARGE_SIDE } from './decks';
import { markerPile, pennant } from './markers';
import { add, at, norm, Soup, UP, type Frame, type V } from './meshkit';
import { M } from './surface';
import type { Detail } from './tier';

const v = (p: Vec3): V => [p.x, p.y, p.z];
const up = (p: V, h: number): V => [p[0], p[1] + h, p[2]];
const atY = (p: V, y: number): V => [p[0], y, p[2]];
const scale = (a: V, k: number): V => [a[0] * k, 0, a[2] * k];
const ORANGE = 0xc2402a, YELLOW = 0xd9a514;

interface Cell { near: Soup; decal: Soup; cards: Soup; c: V }

/** True when a building, landmark or tree trunk occupies the spot. */
export type Occupied = (x: number, y: number, z: number, r: number, trees: boolean) => boolean;

export interface Edges { group: THREE.Group; triangles: number; update(cam: THREE.Vector3): void; lights: LocalLightDesc[] }

/** `bare` is a span of the main path, in metres, where an authored stretch replaces the roadside furniture. */
export function buildEdges(track: Track, site: SiteInfo | undefined, occupied: Occupied, onRoad: (x: number, y: number, z: number, r: number) => boolean, detail: Detail, water: number, ground: (x: number, z: number) => number, boats: Frame[], mat: THREE.Material, decal: THREE.Material, shadows: boolean, bare?: [number, number]): Edges {
  const d = track.data, main = d.paths[0], { seg, density } = detail;
  const cells = new Map<number, Cell>(), lights: LocalLightDesc[] = [];
  const CH = 120;
  const cell = (s: number): Cell => {
    const k = Math.floor((((s % main.length) + main.length) % main.length) / CH);
    let c = cells.get(k);
    if (!c) { c = { near: new Soup().surf(M.plain), decal: new Soup().surf(0), cards: new Soup().surf(M.card), c: v(track.pointAt(0, (k + 0.5) * CH)) }; c.near.bevel = 0.03; cells.set(k, c); }
    return c;
  };
  let seed = 4241;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), R = (a: number, b: number) => a + (b - a) * rnd();
  const use = (g: Soup, id: number, col: number, rough = 0.8, metal = 0, k = 1) => g.surf(id, rough, metal).paint(col, k);
  const frameAt = (o: V, t: V): Frame => ({ o, x: [t[2], 0, -t[0]], z: t });
  const flat = (t: Vec3): V => norm([t.x, 0, t.z]);

  /** Flat decal quad centred on p. */
  const blob = (g: Soup, p: V, ax: V, az: V, kind: number, k: number) => {
    g.surf(kind, k, 0);
    g.smooth([add(add(p, ax, -1), az, -1), add(add(p, ax, -1), az, 1), add(add(p, ax, 1), az, 1), add(add(p, ax, 1), az, -1)], [UP, UP, UP, UP], [1, 1, 1, 1], [[-1, -1], [-1, 1], [1, 1], [1, -1]]);
  };
  const ring = (g: Soup, p: V, r: number, k = 1) => blob(g, atY(p, water + 0.04), [r, 0, 0], [0, 0, r], 0, k);

  const wetAt = (x: number, z: number) => (site?.waterAt?.(x, z) ?? null) !== null;
  const clear = (p: V, r: number) => !occupied(p[0], p[1] + 0.8, p[2], r, true) && !wetAt(p[0], p[2]) && !wetAt(p[0] + r, p[2]) && !wetAt(p[0] - r, p[2]) && !wetAt(p[0], p[2] + r) && !wetAt(p[0], p[2] - r) && track.locate(p[0], p[1], p[2]).outside > r;
  const crowd = d.spectators.flatMap((c) => c.points);
  const nearCrowd = (p: V) => crowd.some((c) => Math.abs(c.x - p[0]) < 14 && Math.abs(c.z - p[2]) < 14);
  const outsideCorner = (s: number, side: number) => d.corners.some((c) => c.path === 0 && c.driftLevel > 0 && c.dir === -side && s > c.s0 - 8 && s < c.s1 + 8);

  /** Cylindrical street bin with a steel dome and a dark mouth. */
  const bin = (g: Soup, f: Frame, z: number, col: number, face: number) => {
    const o = at(f, 0, 0, z);
    use(g, M.rubber, 0x1c1c1c).round(o, [[0.2, 0], [0.2, 0.06]], seg);
    use(g, M.plain, col, 0.55).round(o, [[0.24, 0.05], [0.25, 0.08], [0.25, 1.0]], seg + 4, 0.75, 1);
    use(g, M.metal, 0xb4b8ba, 0.35, 0.8).round(up(o, 1.0), [[0.255, 0], [0.255, 0.05], [0.2, 0.09], [0.08, 0.13], [0, 0.14]], seg + 4);
    use(g, M.plain, 0x0c0c0c, 0.9);
    const Q = (i: number, y: number) => { const t = (i / 4 - 0.5) * 1.5; return at(f, face * Math.cos(t) * 0.256, y, z + Math.sin(t) * 0.256); };
    const n: V = [f.x[0] * face, 0, f.x[2] * face];
    for (let i = 0; i < 4; i++) g.face([Q(i, 0.78), Q(i + 1, 0.78), Q(i + 1, 0.94), Q(i, 0.94)], n);
    use(g, M.plain, 0xd8d8d4, 0.6).face([at(f, face * 0.256, 0.3, z - 0.03), at(f, face * 0.256, 0.3, z + 0.03), at(f, face * 0.256, 0.65, z + 0.03), at(f, face * 0.256, 0.65, z - 0.03)], n);
  };
  /** Parked underbone motorbike, leaning on its stand. */
  const bike = (g: Soup, f: Frame, col: number) => {
    const P = (x: number, y: number, z: number) => at(f, x + y * 0.08, y, z);
    for (const z of [-0.62, 0.62]) {
      use(g, M.rubber, 0x1a1a1a, 0.9).torus(P(0, 0.29, z), f.x, 0.24, 0.055, 14, 5);
      use(g, M.metal, 0x8a8c8e, 0.4, 0.8).tube(P(-0.04, 0.29, z), P(0.04, 0.29, z), 0.07, 0.07, 8, true);
      for (let i = 0; i < 5; i++) { const t = i * 1.2566; g.tube(P(0, 0.29, z), P(0, 0.29 + Math.sin(t) * 0.2, z + Math.cos(t) * 0.2), 0.015, 0.015, 3); }
    }
    use(g, M.metal, 0x9a9c9e, 0.4, 0.8);
    for (const x of [-0.08, 0.08]) { g.tube(P(x, 0.29, 0.62), P(x, 0.95, 0.42), 0.022, 0.022, 5); g.tube(P(x, 0.29, -0.62), P(x, 0.38, -0.1), 0.025, 0.025, 4); }
    use(g, M.metal, 0x3a3c3e, 0.5, 0.6).tube(P(-0.12, 0.36, 0.05), P(0.12, 0.36, 0.05), 0.14, 0.14, 8, true);
    use(g, M.metal, 0x6a6a6a, 0.4, 0.8).tube(P(0.16, 0.28, 0.1), P(0.17, 0.36, -0.7), 0.04, 0.06, 6, true);
    // Bodywork: leg shield, tank cover, tail and mudguard.
    use(g, M.vivid, col, 0.35);
    g.tube(P(0, 0.45, 0.36), P(0, 0.92, 0.44), 0.17, 0.1, 8, true);
    g.tube(P(0, 0.42, 0.36), P(0, 0.5, -0.05), 0.11, 0.12, 8);
    g.tube(P(0, 0.55, -0.05), P(0, 0.72, -0.4), 0.13, 0.17, 8, true);
    g.tube(P(0, 0.72, -0.4), P(0, 0.82, -0.85), 0.17, 0.06, 8, true);
    g.tube(P(0, 0.6, 0.5), P(0, 0.6, 0.82), 0.07, 0.04, 6, true);
    g.tube(P(-0.14, 1.02, 0.42), P(0.14, 1.02, 0.42), 0.08, 0.08, 8, true);
    use(g, M.rubber, 0x1e1e1e, 0.7).tube(P(0, 0.84, -0.05), P(0, 0.9, -0.65), 0.11, 0.1, 8, true);
    g.tube(P(-0.34, 1.04, 0.36), P(0.34, 1.04, 0.36), 0.018, 0.018, 5);
    for (const x of [-1, 1]) { g.tube(P(x * 0.22, 1.04, 0.38), P(x * 0.28, 1.22, 0.4), 0.01, 0.01, 3); g.tube(P(x * 0.28, 1.24, 0.39), P(x * 0.28, 1.24, 0.42), 0.05, 0.05, 6, true); }
    g.tube(P(-0.08, 0.35, -0.05), at(f, -0.25, 0, -0.1), 0.015, 0.015, 3);
    use(g, M.plain, 0xd8d8d0, 0.2).tube(P(0, 1.02, 0.48), P(0, 1.02, 0.52), 0.06, 0.06, 8, true);
    use(g, M.plain, 0xa02018, 0.3).tube(P(0, 0.82, -0.84), P(0, 0.82, -0.88), 0.05, 0.05, 6, true);
  };
  /** Round concrete planter with leafy shrubs. */
  const planter = (c: Cell, o: V) => {
    const g = c.near;
    use(g, M.concrete, 0xa29e96, 0.9).round(o, [[0.5, 0], [0.62, 0.55], [0.66, 0.58], [0.66, 0.66], [0.56, 0.66], [0.55, 0.58]], seg + 4, 0.7, 1);
    use(g, M.concrete, 0x3e342a, 1).round(up(o, 0.58), [[0.56, 0], [0, 0.02]], seg);
    ink(c.cards, 0.8).paint(0xffffff);
    clump(c.cards, up(o, 0.5), 1.5, 1.1, rnd() < 0.5 ? A.bloom : A.leaves, rnd() * 3, 1, 3);
  };
  /** Green direction sign on two posts, facing oncoming drivers. */
  const sign = (c: Cell, f: Frame) => {
    const g = c.near;
    use(g, M.metal, 0x9a9ea0, 0.45, 0.7);
    for (const x of [-0.7, 0.7]) g.tube(at(f, x, 0, 0.04), at(f, x, 2.9, 0.04), 0.04, 0.04, 6);
    g.box(f, 0, 2.6, 0, 2.0, 0.5, 0.03);
    ink(c.cards, 0.5, 0.2).paint(0xffffff);
    // Viewers approaching along +z see -x on their right.
    span(c.cards, at(f, 1.0, 2.35, -0.025), at(f, -1.0, 2.35, -0.025), 0.5, A.sign);
  };

  /** Soft sandbag lying along the frame's z axis. */
  const bag = (g: Soup, f: Frame, x: number, y: number, z: number) => {
    use(g, M.cloth, 0x9c8c6c, 1, 0, R(0.85, 1.1));
    const j = R(-0.04, 0.04), P = (t: number) => at(f, x + j * t, y, z + t * 0.32);
    g.tube(P(-0.7), P(-1), 0.13, 0.05, 8, true); g.tube(P(-0.7), P(0.7), 0.13, 0.13, 8); g.tube(P(0.7), P(1), 0.13, 0.05, 8, true);
  };
  /** Marshal point: extinguisher on a stand, a lidded bin and a small sign. */
  const marshal = (g: Soup, f: Frame, face: number) => {
    const e = at(f, 0, 0, -0.9);
    use(g, M.metal, 0x55585a, 0.6, 0.5).tube(e, up(e, 1.5), 0.03, 0.03, 6);
    g.round(e, [[0.25, 0], [0.25, 0.04], [0, 0.05]], seg);
    const x = add(e, f.x, 0.14);
    use(g, M.plain, 0x9a3a30, 0.5).round(up(x, 0.6), [[0.1, 0], [0.11, 0.03], [0.11, 0.5], [0.07, 0.58], [0.03, 0.6]], seg);
    use(g, M.plain, 0x222222, 0.6).tube(up(x, 1.2), up(x, 1.3), 0.03, 0.03, 6);
    g.tube(up(x, 1.26), add(up(x, 0.8), f.z, 0.16), 0.015, 0.015, 4);
    use(g, M.plain, 0x9a3a30, 0.6).box(f, 0, 1.65, -0.9, 0.04, 0.35, 0.35);
    use(g, M.plain, 0xcfcac0, 0.6).box(f, 0, 1.65, -0.9, 0.05, 0.2, 0.08);
    bin(g, f, 0.5, 0x3d5a48, face);
  };
  /** A low wall of sandbags with a cable run beside it. */
  const bags = (g: Soup, f: Frame) => {
    for (let l = 0; l < 4; l++) for (let i = 0; i < 4 - (l % 2); i++) bag(g, f, R(-0.03, 0.03), 0.12 + l * 0.22, (i - 1.5 + (l % 2) * 0.5) * 0.62);
    use(g, M.rubber, 0x1e1e1e, 0.7);
    const C = (i: number) => at(f, -0.6 + Math.sin(i * 0.9) * 0.15, 0.04, -3 + i * 0.75);
    for (let i = 0; i < 8; i++) g.tube(C(i), C(i + 1), 0.03, 0.03, 5);
  };

  function furniture(c: Cell, f: Frame, kind: number, face: number) {
    const g = c.near, o = f.o;
    blob(c.decal, up(o, 0.06), scale(f.x, 1.2), scale(f.z, 1.7), 1, 0.5);
    if (kind === 0) { bin(g, f, -0.3, 0x3d5a48, face); bin(g, f, 0.3, 0x2f4f7a, face); }
    else if (kind === 1) for (const [i, z] of [-1.1, 0, 1.1].entries()) {
      const d = norm([f.x[0] + f.z[0] * 0.5, 0, f.x[2] + f.z[2] * 0.5]);
      bike(g, frameAt(at(f, 0, 0, z), d), [0xa82a24, 0x2a4a8a, 0xc8c8c4, 0x2c2c30][(i + Math.floor(rnd() * 4)) % 4]);
    }
    else if (kind === 2) planter(c, o);
    else if (kind === 3) marshal(g, f, face);
    else if (kind === 4) bags(g, f);
    else sign(c, f);
  }

  // ---- Furniture on the footway behind the street barriers, clear of carriageways and corner signs
  let turn = 0;
  for (const side of [1, -1]) {
    let last = -99, gap = 0;
    for (let s = 6; s < main.length; s += 3) {
      if (s - last < gap) continue;
      const m = track.sampleAt(0, s);
      if (m.kind !== 'road' || !(side > 0 ? m.wallL : m.wallR) || outsideCorner(s, side)) continue;
      const e = m.halfWidth + (side > 0 ? m.shoulderL : m.shoulderR);
      let spot: V | null = null;
      for (let x = 1.8; x <= 5; x += 0.8) {
        const o = v(track.pointAt(0, s, side * (e + x))), y = ground(o[0], o[2]);
        if (Math.abs(y - o[1]) > 0.5 || !clear(o, 1.2)) break;
        if (occupied(o[0], y + 0.8, o[2], 2.2, true)) continue;
        if (onRoad(o[0], y, o[2], 1.2) || [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([a, b]) => onRoad(o[0] + a, y, o[2] + b, 0))) continue;
        spot = atY(o, y); break;
      }
      if (!spot || nearCrowd(spot)) continue;
      last = s; gap = R(12, 22) / density;
      const t = flat(m.tangent), yaw = R(-0.08, 0.08);
      const f = frameAt(spot, norm([t[0] - t[2] * yaw, 0, t[2] + t[0] * yaw]));
      // Which way along the frame's x axis faces the track.
      const face = side * (f.x[0] * m.left.x + f.x[2] * m.left.z) > 0 ? -1 : 1;
      const kind = [1, 0, 3, 2, 5, 4, 1, 2][turn++ % 8];
      // Furniture inside the span is still built and thrown away, so the rest of the route keeps its layout.
      furniture(bare && s > bare[0] && s < bare[1] ? { near: new Soup(), decal: new Soup(), cards: new Soup(), c: spot } : cell(s), f, kind, face);
    }
  }

  // ---- Marker piles where each cut leaves the main line
  for (const p of d.paths.slice(1)) {
    const barge = p.id === 'barge-cut', S = p.samples;
    const first = S.find((m) => !m.overlap);
    if (first) for (const sg of [-1, 1]) {
      const m = track.sampleAt(p.index, first.s + 12), o = atY(v(track.pointAt(p.index, m.s, sg * (m.halfWidth + (barge ? BARGE_SIDE + 1.2 : 1.4)))), water), c = cell(m.mainS);
      if (track.locate(o[0], water, o[2]).outside < 0.6) continue;
      const g = c.near, col = barge ? YELLOW : ORANGE;
      markerPile(g, o, 4.2, col, barge ? 'cross' : 'can', true, barge ? 0xffd080 : 0xffa870);
      pennant(g, up(o, 3.8), 2.0, 0.9, col, true);
      ring(c.decal, o, 0.9, 0.7);
      lights.push({ position: { x: o[0], y: water + 5.8, z: o[2] }, color: 0xffa040, preset: 'street', range: 14 });
    }
  }

  // ---- Foam around moored bumboats
  for (const f of boats) {
    const c = cell(track.locate(f.o[0], water, f.o[2]).s);
    blob(c.decal, atY(f.o, water + 0.04), scale(f.x, 3.4), scale(f.z, 9.5), 0, 0.5);
  }

  const group = new THREE.Group();
  let triangles = 0;
  const live: { c: THREE.Vector3; meshes: THREE.Object3D[] }[] = [];
  for (const c of cells.values()) {
    const meshes: THREE.Object3D[] = [];
    for (const [g, m] of [[c.near, mat], [c.cards, mat], [c.decal, decal]] as const) {
      if (!g.tris) continue;
      const mesh = new THREE.Mesh(g.geometry(), m);
      mesh.castShadow = shadows && g === c.near; mesh.receiveShadow = m !== decal; mesh.matrixAutoUpdate = false;
      mesh.userData.noReflection = true;
      if (m === decal) { mesh.userData.bake = { exclude: true }; mesh.renderOrder = 2; }
      group.add(mesh); meshes.push(mesh); triangles += g.tris;
    }
    live.push({ c: new THREE.Vector3(...c.c), meshes });
  }
  const reach = detail.reach + CH / 2;
  return { group, triangles, lights, update(cam) { for (const l of live) { const on = l.c.distanceTo(cam) < reach; for (const o of l.meshes) o.visible = on; } } };
}
