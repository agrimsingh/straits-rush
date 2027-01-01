// Dressing along the route: the meadow event ground, promenade furniture, bay marks and tree care.
import * as THREE from 'three';
import type { ModuleInstance, WorldContext } from '../../core/world-types';
import { addLights, type LocalLightDesc } from '../../render/lighting/shared';
import { createDecalBatch, type DecalBatch, type DecalSpec } from '../../render/materials/pbr';
import type { Track, TrackSample } from '../../sim/track';
import type { SiteInfo, Trackside } from '../../world/trackside';
import { paving as lent } from '../../world/trackside/it/waterfront-landing/flag';
import { addClearance, plant, trunksNear, type PlantSpec, type Trunk, type VegHandle } from '../../world/vegetation/api';
import type { CrowdsService } from '../../world/crowds/api';
import { buildFoam, buildPaving, buildPavingRelief } from './edges';
import { Blobs, rng, Soup, up, v, type V } from './mesh';
import { ownedGround, ownedS, OWNED } from './owned';
import { plantVerges } from './planting';
import { banner, beacon, bin, C, cabin, cableRamp, crate, extinguisher, Frame, marquee, sign } from './props';
import { Deep, deepBanner, deepBench, deepCabin, deepMarquee, deepPlanter, flightCase } from './relief';
import type { Footing } from './setpieces';
import { detailTier } from './tier';

interface RoadsLike { surfaceKind?(x: number, z: number): string | null; isOnRoad?(x: number, z: number, y?: number, margin?: number): boolean; isWater?(x: number, z: number): boolean }

export function buildVerges(t: Track, kit: Trackside, ctx: WorldContext, site: SiteInfo | undefined, mats: { surf: THREE.Material; glow: THREE.Material }, feet: Footing[]): ModuleInstance {
  const d = t.data, A = d.paths[0].anchors, root = new THREE.Group();
  root.name = 'skyline-verges';
  const tier = detailTier(ctx.quality), rich = tier >= 2, R = rng(505);
  const roads = ctx.world.services.get('roads') as RoadsLike | undefined;
  const gh = (x: number, z: number) => ctx.world.groundHeight(x, z);
  const P = (s: number, o: number, h = 0) => { const p = t.pointAt(0, s, o, h); return v(p.x, p.y, p.z); };
  const cells = new Map<number, { g: Soup; glow: Soup }>();
  const cell = (s: number) => { const k = rich ? Math.floor(s / 500) : 0; let c = cells.get(k); if (!c) cells.set(k, (c = { g: new Soup(), glow: new Soup() })); return c; };
  const blobs = new Blobs(), plants: PlantSpec[] = [], handles: VegHandle[] = [], lights: LocalLightDesc[] = [];

  // ---- occupancy
  const taken: Footing[] = [...feet];
  const crowd: [number, number][] = kit.spectators.flatMap((a) => [...a.footprint, ...a.rows.flatMap((r) => r.points.map((q) => [q.x, q.z] as [number, number]))]);
  for (const l of kit.lights) if (l.position.y < 30) taken.push([l.position.x, l.position.z, 0.6]);
  const grid = new Map<number, TrackSample[]>(), key = (i: number, j: number) => i * 4096 + j;
  for (const p of d.paths) for (let i = 0; i < p.samples.length; i += Math.max(1, Math.round(3 / p.spacing))) {
    const m = p.samples[i];
    if (!m.solid || m.pos.y > 50) continue;
    const k = key(Math.floor(m.pos.x / 50), Math.floor(m.pos.z / 50)), list = grid.get(k);
    if (list) list.push(m); else grid.set(k, [m]);
  }
  const nearest = (x: number, z: number) => {
    let best: TrackSample | undefined, gap = Infinity;
    const i0 = Math.floor(x / 50), j0 = Math.floor(z / 50);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++)
      for (const m of grid.get(key(i, j)) ?? []) { const e = Math.hypot(m.pos.x - x, m.pos.z - z) - m.halfWidth; if (e < gap) { gap = e; best = m; } }
    return { m: best, gap };
  };
  const open = (x: number, z: number, r: number) => !site?.blocked?.(x, z, r) && !roads?.isWater?.(x, z) && !roads?.isOnRoad?.(x, z, undefined, r);
  const owned = ownedGround(t);
  /** Set while the earlier dressing of the owned stretch is rebuilt. */
  let legacy = true;
  const free = (x: number, z: number, r: number, gap = r) =>
    (legacy || !owned(x, z, r)) && open(x, z, r) && !taken.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r) &&
    !crowd.some(([a, b]) => Math.hypot(a - x, b - z) < r + 1.5) && nearest(x, z).gap >= gap &&
    !trunksNear(x, z, r + 0.8).some((q) => Math.abs(q.y - gh(x, z)) < 4);
  const spot = (s: number, side: number, back: number) => { const p = P(s, side * (t.sampleAt(0, s).halfWidth + back)); p.y = gh(p.x, p.z); return p; };
  /** Frame whose front (-X) faces the track. */
  const frame = (s: number, side: number, p: V, turn = 0) => new Frame(cell(s).g, p, t.poseAt(0, s).heading + (side > 0 ? Math.PI : 0) + turn, rich, R);
  // Fine relief is grouped in short cells and drawn only near the camera.
  const fines = new Map<number, Soup>();
  const near = (s: number) => { const k = Math.floor(s / (rich ? 60 : 100)); let g = fines.get(k); if (!g) fines.set(k, (g = new Soup())); return g; };
  const deep = (s: number, side: number, p: V, turn = 0) => new Deep(cell(s).g, near(s), p, t.poseAt(0, s).heading + (side > 0 ? Math.PI : 0) + turn, rich, R);
  /** First free spot near s. */
  const find = (s: number, side: number, back: number, r: number, reach = 16, gap = r + 1.5) => {
    for (let k = 0; k <= reach; k += 4) for (const ds of k ? [k, -k] : [0]) for (const db of [0, 2.5]) {
      const p = spot(s + ds, side, back + db);
      if (free(p.x, p.z, r, gap)) return { s: s + ds, p };
    }
    return null;
  };
  const claim = (p: V, r: number) => { taken.push([p.x, p.z, r]); handles.push(addClearance({ corridor: [[p.x - 0.3, p.z], [p.x + 0.3, p.z]], halfWidth: r * 0.8, affects: 'understory', margin: 0 })); };
  const shade = (f: Frame, x: number, z: number, w: number, l: number, k = 0.45) => blobs.add(f.p(x, 0, z), w, l, f.yaw, k);

  const tints = [C.navy, C.sage, C.brick, C.ochre];
  // ---- the earlier event ground, kept as it was inside the owned stretch
  const camp = (s: number, side: number, kind: number) => {
    const hit = find(s, side, 6.5, 3.4, 24);
    if (!hit) return;
    claim(hit.p, 4.5);
    const f = frame(hit.s, side, hit.p, (R() - 0.5) * 0.12), tint = tints[kind % 4];
    if (kind % 3 === 2) { cabin(f, tint); shade(f, 0, 0, 4.2, 7.8, 0.55); } else { marquee(f, tint, 1 + (kind % 2)); shade(f, 0, 0, 6.6, 6.6, 0.4); }
    if (!rich) return;
    extinguisher(f, -2.2, 3.8); shade(f, -2.2, 3.8, 0.9, 0.9);
    bin(f, -2.4, -3.7); shade(f, -2.4, -3.7, 1.1, 1.1);
    if (kind % 2) { crate(f, 0.5, 0, 4.3, 0.7, 0.3); shade(f, 0.5, 4.3, 1.6, 1.8); } else sign(f, -2.6, 5.2, tint);
  };
  if (tier) {
    const spots: [number, number][] = [[1225, 1], [1265, 1], [1085, 1], [1010, 1], [1165, 1], [1300, 1]];
    spots.forEach(([s, side], i) => { if (rich || i < 4) camp(s, side, i); });
    for (let s = 990, i = 0; s <= OWNED.s1; s += rich ? 38 : 76, i++) {
      const side = i % 2 ? -1 : 1, hit = find(s, side, 3.2, 0.8, 8);
      if (hit) { taken.push([hit.p.x, hit.p.z, 1]); const f = frame(hit.s, side, hit.p, R() * 0.6 - 0.3); banner(f, tints[i % 4]); shade(f, 0, 0, 1.4, 1.4, 0.35); }
    }
    if (rich) for (const s of [1190, 1240]) { const hit = find(s, 1, 3.4, 1.5, 8); if (hit) { const f = frame(hit.s, 1, hit.p); cableRamp(f, 0, 0, 4); f.cable([[0, 0.03, -6], [0.2, 0.03, -3], [0, 0.03, 0], [0.1, 0.03, 3], [1.5, 0.03, 6]]); } }
  }
  legacy = false;
  for (const f of kit.footprints ?? []) taken.push([f.x, f.z, Math.min(f.r, 6)]);

  buildFoam(t, (s) => cell(s).g, near, rich);
  if (tier) buildPavingRelief(t, near, rich);
  const zones: [number, number][][] = [];
  const keep = (s0: number, s1: number, side: number, b0: number, b1: number) => {
    if (ownedS(s0) || ownedS(s1)) return;
    const ring: [number, number][] = [], n = Math.max(1, Math.ceil((s1 - s0) / 10));
    for (let i = 0; i <= n; i++) { const p = spot(s0 + ((s1 - s0) * i) / n, side, b0); ring.push([p.x, p.z]); }
    for (let i = n; i >= 0; i--) { const p = spot(s0 + ((s1 - s0) * i) / n, side, b1); ring.push([p.x, p.z]); }
    zones.push(ring);
  };

  // ---- event ground: a few dense clusters of tents, a cabin and their clutter
  const cluster = (s: number, side: number, n: number, kind: number) => {
    const hit = find(s, side, 8.5, 3.2, 20);
    if (!hit) return;
    const tint = tints[kind % 4];
    let last = hit.s;
    for (let i = 0; i < n; i++) {
      const q = hit.s + i * 5.6, p = spot(q, side, 8.5);
      if (i && !free(p.x, p.z, 2.2, 4.5)) break;
      taken.push([p.x, p.z, 3]);
      handles.push(addClearance({ corridor: [[p.x - 0.3, p.z], [p.x + 0.3, p.z]], halfWidth: 3.5, affects: 'understory', margin: 0 }));
      const f = deep(q, side, p, (R() - 0.5) * 0.04);
      deepMarquee(f, tints[(kind + i) % 4], i === 0 || i === n - 1 ? 2 : 1); shade(f, 0, 0, 7, 7, 0.6);
      last = q;
      if (rich && i % 2 === 0) { bin(f, -3, 2.6); shade(f, -3, 2.6, 1.1, 1.1); }
      if (rich && i === 0) { extinguisher(f, -3, -2.4); shade(f, -3, -2.4, 0.9, 0.9); sign(f, -3.4, -4.6, tint); }
    }
    // Onlookers keep the strip between the barrier and the tents.
    keep(hit.s - 4, last + 4, side, 5.8, 18);
    // Cabin beside the row, where the chase camera sees it, or behind the row.
    for (const [q, back] of [[hit.s - 8, 8.5], [last + 8, 8.5], [hit.s + 4, 15.5]]) {
      const p = spot(q, side, back);
      if (!free(p.x, p.z, 3.2, 5)) continue;
      claim(p, 4.2);
      keep(q - 4, q + 4, side, back - 2.7, back + 2);
      const f = deep(q, side, p, (R() - 0.5) * 0.2);
      deepCabin(f, tint); shade(f, 0, 0, 4.6, 8.2, 0.65);
      flightCase(f, -1.8, 0, -3.9, 0.8); shade(f, -1.8, -3.9, 1.8, 2);
      if (rich) { flightCase(f, -1.8, 0.64, -3.9, 0.6); flightCase(f, -0.6, 0, -4.2, 0.7); }
      break;
    }
    for (let i = 0; i < (rich ? 4 : 2); i++) {
      const q = hit.s - 5 + i * (rich ? 6.5 : 12), p = spot(q, side, 5.6);
      if (!free(p.x, p.z, 0.5, 2.5)) continue;
      taken.push([p.x, p.z, 0.8]);
      const f = deep(q, side, p, 1.2 + (R() - 0.5) * 0.3); deepBanner(f, tints[(kind + i) % 4]); shade(f, 0, 0, 1.4, 1.4, 0.35);
    }
    if (rich) {
      const p = spot(hit.s + 6, side, 12.2);
      if (open(p.x, p.z, 1) && !owned(p.x, p.z, 7)) { const f = deep(hit.s + 6, side, p); cableRamp(f, 0, 0, 3); f.cable([[0, 0.03, -7], [0.2, 0.03, -3], [0, 0.03, 0], [0.1, 0.03, 3], [1.5, 0.03, 6]]); }
    }
  };
  if (tier) {
    const spots: [number, number, number][] = [[1418, 1, 4], [672, 1, 3], [1492, 1, 3], [830, 1, 3], [1368, 1, 3]];
    spots.forEach(([s, side, n], i) => { if (rich || i < 3) cluster(s, side, rich ? n : 3, i); });
  }

  // ---- promenade: raised planters behind the onlookers at the railing
  if (tier) for (let s = A['shore-in'] + 2, i = 0; s < A.plaza - 45; s += rich ? 14 : 18, i++) for (const side of [1, -1]) {
    const hit = find(s + (side > 0 ? 0 : 6), side, 5.6, 1.0, 4, 5.2);
    if (!hit) continue;
    claim(hit.p, 4.2);
    const back = 5.6 + spot(hit.s, side, 5.6).distanceTo(hit.p);
    keep(hit.s - 4.2, hit.s + 4.2, side, back - 1.3, back + 1.3);
    const f = deep(hit.s, side, hit.p);
    deepPlanter(f, 7.2); shade(f, 0, 0, 3.4, 8.8, 0.65);
    for (let z = -3; z <= 3.01; z += rich ? 0.75 : 1.2) {
      const q = f.p((R() - 0.5) * 0.5, 0.86, z), k = Math.abs(z) < 1.6;
      plants.push({ species: k ? (i % 2 ? 'heliconia' : 'broadleaf-cluster') : z < 0 ? 'ixora' : 'ornamental-grass', position: [q.x, q.y, q.z], height: (k ? 1.6 : 1.3) * (0.9 + R() * 0.25) });
    }
    const q = f.p(0.1, 0.86, i % 2 ? 1.2 : -1.2);
    plants.push({ species: 'frangipani', position: [q.x, q.y, q.z], height: 4.2 + R() });
    const b = rich ? find(hit.s + 8, side, 5.4, 1.0, 4, 5) : null;
    if (b) { const bb = 5.4 + spot(b.s, side, 5.4).distanceTo(b.p); keep(b.s - 3.5, b.s + 3.5, side, bb - 0.8, bb + 0.8); taken.push([b.p.x, b.p.z, 2.4]); const g = deep(b.s, side, b.p); deepBench(g); shade(g, 0, 0, 1.2, 4.6); bin(g, 0.1, 2.8); shade(g, 0.1, 2.8, 1, 1); }
  }

  // ---- planting on the remaining grass
  if (tier) plantVerges(t, {
    fits: (x, z, r, gap) => roads?.surfaceKind?.(x, z) === 'grass' && free(x, z, r, gap),
    height: gh, claim: (x, z, r) => { taken.push([x, z, r]); }, soup: (s) => cell(s).g, plants, keep,
  }, tier);

  // ---- bay marks
  const water = d.water[0]?.y ?? 1;
  const mark = (s: number, side: number, k: number) => {
    const p = P(s, side * (t.sampleAt(0, s).halfWidth + 5)).setY(water);
    if (![[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].every(([x, z]) => roads?.isWater?.(p.x + x, p.z + z) ?? true) || site?.inBuilding?.(p.x, p.z, 4) || nearest(p.x, p.z).gap < 3) return;
    const lamp = beacon(frame(s, side, p), k);
    cell(s).glow.lathe(up(lamp, -0.12 * k), [[0, 0], [0.1 * k, 0], [0.1 * k, 0.22 * k], [0, 0.25 * k]], 0xffc040, 10);
    if (tier >= 3) lights.push({ position: lamp, preset: 'neon', color: 0xffc040, range: 14 });
  };
  const g = d.glides[0];
  if (g && tier) {
    for (const side of [1, -1]) mark(g.s1 + 70, side, 1.2);
    for (const k of d.corners) if (!k.path && k.s0 > g.s1 + 150 && t.sampleAt(0, k.apex).kind === 'water') mark(k.apex, -k.dir, 1.1);
  }

  // ---- a few shared decals on the promenade paving
  let decals: DecalBatch | null = null;
  if (rich) {
    const list: DecalSpec[] = [];
    for (let s = A['shore-in'] + 4; s < A.plaza - 40; s += 9) {
      const m = t.sampleAt(0, s), side = R() < 0.5 ? 1 : -1;
      list.push({ kind: 'drain-grate', pos: P(s, side * (m.halfWidth - 0.7)), up: v(m.tangent.x, 0, m.tangent.z), size: [0.6, 1] });
      if (R() < 0.6) list.push({ kind: 'stain', pos: P(s + 4, (R() - 0.5) * m.halfWidth * 1.4), angle: R() * 6, size: [2.5, 2.5], opacity: 0.7 });
    }
    decals = createDecalBatch(list, { offset: 0.06 });
    decals.mesh.userData.noReflection = true;
    root.add(decals.mesh);
  }

  // ---- assemble
  let tris = 0;
  const groups: THREE.Group[] = [];
  for (const c of cells.values()) {
    if (!c.g.tris) continue;
    const grp = new THREE.Group();
    for (const [soup, mat, lit] of [[c.g, mats.surf, true], [c.glow, mats.glow, false]] as const) {
      if (!soup.tris) continue;
      tris += soup.tris;
      const mesh = new THREE.Mesh(soup.geometry(), mat);
      mesh.castShadow = lit && rich && ctx.quality.shadows; mesh.receiveShadow = lit; mesh.matrixAutoUpdate = false;
      grp.add(mesh);
    }
    root.add(grp); groups.push(grp);
  }
  const details: THREE.Mesh[] = [];
  for (const g of fines.values()) {
    if (!g.tris) continue;
    tris += g.tris;
    const mesh = new THREE.Mesh(g.geometry(), mats.surf);
    mesh.castShadow = rich && ctx.quality.shadows; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    mesh.userData.noReflection = true;
    root.add(mesh); details.push(mesh);
  }
  const paving = buildPaving(t);
  if (paving) { root.add(paving); tris += paving.geometry.index!.count / 3; lent.lend(paving.material as THREE.Material); }
  const shadow = blobs.idx.length ? blobs.mesh() : null;
  if (shadow) root.add(shadow);
  if (plants.length) handles.push(plant(plants));
  const release = lights.length ? addLights(lights) : () => {};

  // ---- move only the trunks that touch a barrier or a footing
  const moved = new Set<string>();
  let tended = 0;
  const tend = () => {
    const again: PlantSpec[] = [];
    const move = (q: Trunk, x: number, z: number) => {
      const id = `${q.x.toFixed(1)},${q.z.toFixed(1)}`;
      if (moved.has(id)) return;
      moved.add(id);
      handles.push(addClearance({ corridor: [[q.x - 0.05, q.z], [q.x + 0.05, q.z]], halfWidth: 0.1, margin: 0, affects: 'trees' }));
      if (open(x, z, 1) && nearest(x, z).gap > 2.5) again.push({ species: q.species, position: [x, gh(x, z), z], height: q.height });
    };
    for (const p of d.paths) for (let s = 0; s < p.length; s += 80) {
      const c = t.sampleAt(p.index, s + 40);
      if (c.pos.y > 50 || c.kind === 'water') continue;
      for (const q of trunksNear(c.pos.x, c.pos.z, 60)) {
        if (Math.abs(q.y - c.pos.y) > 6) continue;
        const l = t.locateOn(p.index, q.x, q.y, q.z, c.s), m = t.sampleAt(p.index, l.s), side = l.offset > 0 ? 1 : -1;
        const out = Math.abs(l.offset) - m.halfWidth;
        if (!m.solid || m.kind === 'water' || !(side > 0 ? m.wallL : m.wallR) || out < -0.5 || out > 1.1 + q.radius) continue;
        const o = t.pointAt(p.index, l.s, side * (m.halfWidth + 4 + q.radius));
        move(q, o.x, o.z);
      }
    }
    for (const [x, z, r] of feet) for (const q of trunksNear(x, z, r)) {
      const { m } = nearest(x, z);
      if (!m || Math.abs(q.y - m.pos.y) > 6) continue;
      const dx = x - m.pos.x, dz = z - m.pos.z, n = Math.hypot(dx, dz) || 1;
      move(q, x + (dx / n) * (r + 3), z + (dz / n) * (r + 3));
    }
    if (again.length) handles.push(plant(again));
  };
  tend();
  let quiet: (() => void)[] | null = null;
  const hush = () => {
    const svc = ctx.services.get<CrowdsService>('crowds');
    if (svc && !quiet) quiet = zones.map((ring, i) => svc.suppress(`skyline-verge-${i}`, { ring }));
  };
  hush();

  const reach = 450 * Math.max(0.8, ctx.quality.distanceScale);
  const close = (rich ? 160 : 90) * Math.max(0.8, ctx.quality.distanceScale);
  const cull = () => {
    for (const grp of groups) { const b = (grp.children[0] as THREE.Mesh).geometry.boundingSphere!; grp.visible = b.center.distanceTo(ctx.camera.position) - b.radius < reach; }
    for (const m of details) { const b = m.geometry.boundingSphere!; m.visible = b.center.distanceTo(ctx.camera.position) - b.radius < close; }
  };
  cull();
  return {
    object: root, triangles: tris, plants: plants.length, get moved() { return moved.size; },
    update(f) {
      if (f.frame % 10 === 0) { cull(); if (!quiet) hush(); }
      // Vegetation may finish loading after the track.
      if (tended < 3 && f.frame % 60 === 30) { tended++; tend(); }
    },
    dispose() {
      if (paving) { lent.lend(null); paving.geometry.dispose(); (paving.material as THREE.Material).dispose(); }
      quiet?.forEach((q) => q());
      release(); handles.forEach((h) => h.remove()); decals?.dispose();
      for (const m of details) m.geometry.dispose();
      for (const grp of groups) for (const o of grp.children) (o as THREE.Mesh).geometry.dispose();
      if (shadow) { shadow.geometry.dispose(); shadow.material.dispose(); }
    },
  };
}
