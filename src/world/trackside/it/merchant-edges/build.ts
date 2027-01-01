// Swaps the earlier dressing of Merchant Road for the fitted one in a running race.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { clearanceMask, trackOf } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdsService } from '../../../crowds/api';
import { G, Rng, type V } from '../../../lookdev/stretch/dress/geo';
import { HIDDEN } from '../../../lookdev/stretches/merchant/fronts';
import { Run, type Survey } from '../../../lookdev/stretches/merchant/layout';
import { SURVEY, SYSTEM as STRETCH } from '../../../lookdev/stretches/merchant/plan';
import type { Roads } from '../../../roads/sim/api';
import { SPECIES, plant, registry, trunksNear, type PlantSpec, type ResolvedPlant } from '../../../vegetation/core/api';
import type { Trackside } from '../../types';
import { handover } from '../street-b/plan';
import { streetfix } from '../streetfix/plan';
import { Rehousing, place, type Loc, type Place } from './crowd';
import { layEdges, type Band, type Site } from './edges';
import { LEFT, RIGHT, SYSTEM, takes } from './flag';
import { drawBridge, drawGantry, paintLegend, spanOf, inSpan } from './spans';

const GRASS = 3, GREEN_FENCE = 6, SOIL = 8, LAWN = 12;

/** Most spectators on the left stood at the far end; this spreads them back along the lawn and keeps the corner fullest. */
const SPREAD: [number, number][] = [[710, 698], [724, 722], [760, 723], [770, 740], [780, 770], [807, 805]];
function along(s: number) {
  for (let i = 1; i < SPREAD.length; i++) {
    const [a, u] = SPREAD[i - 1]!, [b, v] = SPREAD[i]!;
    if (s <= b || i === SPREAD.length - 1) return u + ((v - u) * Math.max(0, Math.min(1, (s - a) / (b - a))));
  }
  return s;
}

/** Collapses triangles of a mesh in place, and again whenever another layer swaps its index buffer. */
class Cut {
  private done = new Map<THREE.BufferAttribute, number[]>();
  on = false;
  constructor(private m: THREE.Mesh, private drop: (a: number, b: number, c: number) => boolean) {}
  tend() {
    const idx = this.m.geometry.index;
    if (!this.on || !idx || this.done.has(idx)) return;
    const A = idx.array as Uint32Array | Uint16Array, saved: number[] = [];
    for (let i = 0; i + 2 < A.length; i += 3) {
      const a = A[i]!, b = A[i + 1]!, c = A[i + 2]!;
      if (a === b || !this.drop(a, b, c)) continue;
      saved.push(i, b, c); A[i + 1] = a; A[i + 2] = a;
    }
    this.done.set(idx, saved);
    if (saved.length) idx.needsUpdate = true;
  }
  set(on: boolean) {
    this.on = on;
    if (on) { this.tend(); return; }
    for (const [idx, s] of this.done) {
      const A = idx.array as Uint32Array | Uint16Array;
      for (let i = 0; i < s.length; i += 3) { A[s[i]! + 1] = s[i + 1]!; A[s[i]! + 2] = s[i + 2]!; }
      if (s.length) idx.needsUpdate = true;
    }
    this.done.clear();
  }
}

export async function build(ctx: WorldContext, race: RaceSession, kit: Trackside) {
  const t = trackOf(race.track), host = race.root.getObjectByName(STRETCH);
  const structures = host?.getObjectByName('merchant-structures') as THREE.Mesh | undefined;
  if (!t || !host || !structures || !handover.on || !streetfix.on) return null;
  const survey = await assetIO.tryJson<Survey>(SURVEY);
  if (!survey) return null;
  const run = new Run(t, survey), rich = budgetTier(ctx.quality) !== 'medium';
  const mask = clearanceMask(t);
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;

  const box = new THREE.Box3();
  for (let s = RIGHT[0] - 4; s <= LEFT[1] + 4; s += 6) for (const sd of [1, -1]) box.expandByPoint(new THREE.Vector3(...run.out(s, sd, 16)));
  box.expandByScalar(6);
  const near = (x: number, z: number) => x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z;
  const scratch = t.locateOn(0, 0, 0, 0, 720);
  const loc = (x: number, y: number, z: number, hint = 720): Loc => {
    const l = t.locateOn(0, x, y, z, hint, scratch), side = l.offset > 0 ? 1 : -1, q = run.at(l.s);
    return { s: l.s, side, e: Math.abs(l.offset) - (side > 0 ? q.l : q.r), h: y - q.y };
  };
  const centre = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() / 2;

  // ---- What stands beside the road.
  const posts: [number, number, number][] = trunksNear(centre.x, centre.z, rad).filter((q) => Math.abs(q.y - 4) < 5).map((q) => [q.x, q.z, q.radius + 0.2]);
  for (const f of kit.footprints ?? []) if (f.kind === 'lamp' && near(f.x, f.z)) posts.push([f.x, f.z, 0.3]);
  for (const c of survey.cars ?? []) if (near(c[0]!, c[1]!)) posts.push([c[0]!, c[1]!, 2.2]);
  const span = spanOf(run, (x, z) => mask.distance(x, z, 20));
  for (const x of span.piers) { const p = span.f.p(x, 0, 0); posts.push([p[0], p[2], 0.8]); }
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && (c.id.startsWith('landmark:') || c.id === 'transit'));
  const wall = (p: V) => {
    const b = blds?.buildingAt(p[0], p[2], p[1] + 1);
    return (!!b && !b.excluded && !HIDDEN.includes(b.id)) || cols.some((c) => !!c.wallAt!({ x: p[0], y: p[1] + 1, z: p[2] }, 0.3));
  };
  const taken = (p: V, r: number) => posts.some(([x, z, q]) => (x - p[0]) ** 2 + (z - p[2]) ** 2 < (q + r) ** 2) || wall(p);
  const spec = (s: number, side: number) => survey.edges.find((q) => q.side === side && s >= q.s[0] && s <= q.s[1]);
  const site: Site = {
    run, rich, taken, walled: wall,
    dy(s, side, e) {
      const q = spec(s, side);
      if (q && e < q.width + (q.path ? 1.8 : 0)) return q.kerb !== 'none' ? 0.17 : 0.02;
      const p = run.out(s, side, e), h = roads?.surfaceAt(p[0], p[2], p[1]);
      const y = h && Math.abs(h.y - p[1]) < 1.2 ? h.y : ctx.world.groundHeight(p[0], p[2]);
      return Math.max(-0.3, Math.min(0.4, y - p[1]));
    },
    free: (p) => !taken(p, 0.3) && mask.distance(p[0], p[2], 2) > 0.5,
  };

  // ---- What gives way.
  const cutAt = (m: THREE.Mesh, hit: (x: number, y: number, z: number, v: number) => boolean) => {
    const P = m.geometry.attributes.position!;
    return new Cut(m, (a, b, c) => {
      const x = (P.getX(a) + P.getX(b) + P.getX(c)) / 3, z = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3;
      return near(x, z) && hit(x, (P.getY(a) + P.getY(b) + P.getY(c)) / 3, z, a);
    });
  };
  const meshes = (name: string) => (race.root.getObjectByName(name)?.children ?? []).filter((c) => (c as THREE.Mesh).isMesh && c.name.includes('merchant')) as THREE.Mesh[];
  const inside = (x: number, y: number, z: number) => { const l = loc(x, y, z); return takes(l.s, l.side) && l.e < 16; };
  const common = [
    ...meshes('it-street-c').map((m) => cutAt(m, inside)),
    ...meshes('it-street-b').filter((m) => m.name.endsWith('shade')).map((m) => cutAt(m, inside)),
  ];
  const SP = structures.geometry.attributes.position!;
  const noSpan = new Cut(structures, (a, b, c) => [a, b, c].every((v) => inSpan(span, SP.getX(v), SP.getY(v), SP.getZ(v))));
  const noFence = host.children.filter((c) => c.name === 'merchant-edges').map((c) => {
    const m = c as THREE.Mesh, kind = m.geometry.attributes.aKind;
    return cutAt(m, (x, y, z, v) => { const k = kind?.getX(v); if (k !== GREEN_FENCE && k !== SOIL) return false; const l = loc(x, y, z, 760); return l.side < 0 && takes(l.s, -1); });
  });

  // The lawn on the left takes a deeper green.
  const lawns = host.children.filter((c) => c.name === 'merchant-edges').map((c) => {
    const G0 = (c as THREE.Mesh).geometry, kind = G0.attributes.aKind as THREE.BufferAttribute | undefined, P = G0.attributes.position!, N = G0.attributes.normal!;
    const vs: number[] = [];
    if (kind) for (let i = 0; i < kind.count; i++) {
      if (kind.getX(i) !== GRASS || N.getY(i) < 0.95 || !near(P.getX(i), P.getZ(i))) continue;
      const l = loc(P.getX(i), P.getY(i), P.getZ(i), 750);
      if (l.side > 0 && l.s > LEFT[0] && l.s < LEFT[1] + 4 && l.e < 4.2) vs.push(i);
    }
    return (on: boolean) => { if (!kind || !vs.length) return; for (const i of vs) kind.setX(i, on ? LAWN : GRASS); kind.needsUpdate = true; };
  });

  // Planting of the earlier verges: every low plant of the roadside layer here, the stretch's own hedge and its
  // shrubs behind the path on the left.
  const swaps: [ResolvedPlant[], ResolvedPlant[]][] = [];
  for (const l of registry.plants) {
    const kept = l.filter((p) => {
      const k = SPECIES[p.species]?.kind;
      if (k === 'tree' || k === 'palm' || !near(p.x, p.z)) return true;
      const q = loc(p.x, p.y, p.z);
      if (!takes(q.s, q.side) || q.e < 0 || q.h > 3) return true;
      return q.e > (q.side > 0 && q.s > 704 && q.s < 800 ? 8.5 : 6);
    });
    if (kept.length < l.length) swaps.push([l, kept]);
  }

  // ---- What takes its place.
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks';
  host.add(root);
  const atlas = host.userData.signs as THREE.Texture | undefined;
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const find = (x: number, y: number, z: number) => {
    if (!near(x, z)) return null;
    const l = loc(x, y, z);
    return takes(l.s, l.side) && l.e > -0.5 && l.e < 14 && l.h > -1 && l.h < 4 ? l : null;
  };
  const placesOf = (bands: Band[]) => {
    const out: Place[] = [], rng = new Rng(77);
    for (const B of bands) for (let r = 0; r < B.rows; r++) for (let s = B.a + rng.r(0, 0.8); s < B.b; s += rng.r(0.7, 1.0)) {
      const e = B.e + r * (B.gap ?? 0.8) + rng.r(-0.1, 0.15), p = run.out(s, B.side, e, site.dy(s, B.side, e));
      if (!site.free(p)) continue;
      const c = run.p(s - rng.r(2, 10), 0), h = Math.atan2(p[0] - c[0], p[2] - c[2]) + rng.r(-0.25, 0.25);
      // Loose knots of people, the front row first.
      const cost = B.loose ? r * 4 + rng.r(0, 6) + 4 * Math.sin(s * 0.5) : r * 1.5;
      out.push(place(p, h, s, B.side, cost));
    }
    return out;
  };
  const g = new G(), plants: PlantSpec[] = []; g.q = rich ? 1 : 0.6;
  drawBridge(g, span, rich, plants);
  if (atlas) drawGantry(g, run);
  const laid = layEdges(g, site);
  plants.push(...laid.plants);
  const m = new THREE.Mesh(g.b.geometry(), structures.material);
  m.name = `${SYSTEM}-street`; m.matrixAutoUpdate = false; m.receiveShadow = structures.receiveShadow; m.castShadow = structures.castShadow;
  m.userData = { ...structures.userData }; m.visible = false; root.add(m);
  const crowd = new Rehousing(crowds, placesOf(laid.bands), find, (l) => (l.side > 0 ? along(l.s) : l.s)), tris = g.b.tris;

  let undo: (() => void)[] = [], cuts: Cut[] = [], shown = false;
  const cut = (c: Cut) => { c.set(true); cuts.push(c); undo.push(() => c.set(false)); };
  const set = (on: boolean) => {
    for (const u of undo.splice(0).reverse()) u();
    cuts = []; shown = on;
    if (!on) return { on: false };
    for (const c of common) cut(c);
    if (handover.hide) undo.push(handover.hide((it) => it.at > RIGHT[0] - 1 && it.at < LEFT[1] + 1 && takes(it.at, loc(it.x, it.y, it.z, it.at).side)));
    cut(noSpan); for (const c of noFence) cut(c);
    for (const l of lawns) { l(true); undo.push(() => l(false)); }
    const legend = atlas && paintLegend(atlas); if (legend) undo.push(legend);
    for (const [l, kept] of swaps) { registry.plants.delete(l); registry.plants.add(kept); undo.push(() => { registry.plants.delete(kept); registry.plants.add(l); registry.version++; }); }
    registry.version++;
    const h = plant(plants); undo.push(() => h.remove());
    m.visible = true; undo.push(() => { m.visible = false; });
    crowd.set(true); undo.push(() => crowd.set(false));
    return { on: true, tris, plants: plants.length, moved: crowd.moved };
  };
  const stats = set(true);
  return {
    stats,
    set,
    update(cam: THREE.Camera) {
      for (const c of cuts) c.tend();
      if (!shown) return;
      crowd.tend();
      m.visible = centre.distanceTo(cam.position) < 450; m.material = structures.material;
    },
    dispose() { set(false); m.geometry.dispose(); root.removeFromParent(); },
  };
}
export type Live = NonNullable<Awaited<ReturnType<typeof build>>>;
