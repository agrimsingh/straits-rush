// Seats the colonnade in the grove stretch, builds its three levels of detail and switches between them.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { env } from '../../../../render/lighting/shared';
import { addGardenLamps } from '../../../../render/lighting/step/night-field/api';
import type { Track } from '../../../../sim/track';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { Rng } from '../../../trackside/it/garden/geo';
import type { Trackside } from '../../../trackside/types';
import { SPECIES, addClearance, plant, registry, type PlantSpec, type ResolvedPlant, type SpeciesId } from '../../../vegetation/core/api';
import { denseWanted } from '../../../vegetation/dense/gate';
import type { Lamp } from '../../stretch/nature/field';
import { Leaf, type NatureAssets } from '../../stretch/nature/assets';
import type { Mesh } from '../../stretch/nature/mesh';
import type { U } from '../../stretch/nature/shading';
import { ss } from '../../stretch/nature/site';
import { glowMesh } from '../../stretches/causeway/fx';
import { Kit, P, bake, type Fit, type Seated } from './kit';
import { makeMaterial } from './material';
import { HALL, LAMP, buildRun, flora, level } from './model';
import { APRON, Footprint, SYSTEM, TOP, plan, treeFate, type XZ } from './plan';
import { makeTextures } from './textures';

/** What the grove stretch asks while it lays out its ground. */
export class Ground {
  readonly foot = new Footprint();
  seated: Seated[] = [];

  /** Metres outside the forecourt paving. */
  paved(x: number, z: number) {
    const q = this.foot.at(x, z);
    return q ? this.foot.dist(x, z, q.run.def.court, 1) : 1e3;
  }
  /** Whether fittings or people of radius r must keep off. */
  taken(x: number, z: number, r = 0) { return this.foot.dist(x, z, APRON + 0.4 + r, r + 0.5) < 0; }

  seat(ground: (x: number, z: number) => number, t: Track) {
    const clear = (x: number, z: number) => t.locateOn(0, x, 5, z).outside;
    const room = (x: number, z: number) => {
      let e = 1e3;
      for (const p of t.data.paths) { const l = t.locateOn(p.index, x, 5, z); if (l.y < 16) e = Math.min(e, l.outside); }
      return e;
    };
    this.seated = plan().map((run) => {
      const n = Math.ceil(run.length / 4), dist = Array.from({ length: n + 1 }, (_, i) => clear(...run.xz((run.length * i) / n, -2.5)));
      return { run, y: (s: number) => run.y(s), near: (s: number) => dist[Math.max(0, Math.min(n, Math.round((s / run.length) * n)))] < 32, ground, clear, room };
    });
  }

  /** Ground height eased to meet the floor in front and tucked under it inside. `track` is metres from the route. */
  level(x: number, z: number, y: number, track: number) {
    const q = this.foot.at(x, z);
    if (!q) return y;
    const e = this.foot.dist(x, z, APRON + 1, 0);
    if (e > 16) return y;
    const f = q.run.y(q.s);
    if (e < -0.5) return Math.min(y, f - 0.3);
    return y + (f - 0.05 - y) * (1 - ss(2, 16, e)) * ss(0.5, 6, track);
  }

  /** Whether a stock plant of the stretch makes way. */
  clears(x: number, z: number, species: string) {
    const s = SPECIES[species as SpeciesId];
    if (this.foot.dist(x, z) > 45) return false;
    if (s && (s.kind === 'tree' || s.kind === 'palm')) return !!treeFate(x, z, s.crown, false);
    return this.paved(x, z) < 0.5;
  }

  /** Drop the stretch's own fittings that stand inside the footprint. */
  trim(m: Mesh) {
    const keep: number[] = [];
    for (let i = 0; i < m.idx.length; i += 3) {
      const v = m.idx[i] * 3;
      if (this.foot.dist(m.p[v], m.p[v + 2], APRON, 0.5) > 0) keep.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]);
    }
    m.idx = keep;
  }
}

export interface Live { root: THREE.Group; stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

/** Distance from the nearest run at which each level gives way to the next. */
const LOD_AT = [150, 320, 900];

export function prepare(G: Ground, assets: NatureAssets, hostLamps: Lamp[]) {
  const t0 = performance.now(), F = flora(assets.cells), kits = [0, 1, 2].map((l) => new Kit(l));
  for (const K of kits) for (const S of G.seated) buildRun(K, S, F);
  const lamps: Fit[] = [...kits[0].lamps];
  // The stretch's own masts reach the outside of the colonnade.
  for (const l of hostLamps) {
    if (G.foot.dist(l.x, l.z) > l.range) continue;
    const p: [number, number, number] = [l.x, l.y, l.z];
    if (l.aim) {
      const d = new THREE.Vector3(l.aim[0] - l.x, l.aim[1] - l.y, l.aim[2] - l.z).normalize();
      lamps.push({ p, c: l.c, I: l.power * 0.05, r: l.range, dir: [d.x, d.y, d.z], cone: (l.cone ?? 0.8) - 0.25, soft: 12, leaf: 0.6, zone: 0 });
    } else lamps.push({ p, c: l.c, I: l.power * 0.05, r: l.range, soft: 2, zone: 0 });
  }
  // Spill from under the deck onto the forecourt, for the stretch's own ground.
  const spill: Lamp[] = [];
  for (const S of G.seated) for (let b = 0; b < S.run.bays; b++) {
    const hall = S.run.isHall(b), k = hall ? 1.2 : level(S, b), s = (b + 0.5) * S.run.bay;
    const [x, y, z] = P(S, s, -APRON - 0.4, 3.0), c = hall ? HALL : LAMP, m = Math.max(...c);
    // Keep the route's own light as it is.
    const room = ss(3, 12, S.clear!(x, z));
    spill.push({ x, y, z, c: [c[0] / m, c[1] / m, c[2] / m], power: 34 * k * (0.35 + 0.65 * room), range: 6 + 4 * room, kind: 1 });
  }
  return { kits, lamps, spill, core: F.C[Leaf.Hedge]['core.murraya'], ms: performance.now() - t0 };
}

export function install(ctx: WorldContext, G: Ground, B: ReturnType<typeof prepare>, u: U, kit: Trackside, crowds: CrowdsService | undefined): Live {
  const t0 = performance.now(), undo: (() => void)[] = [];
  const T = makeTextures(), { m, u: own } = makeMaterial(u, T.tex, T.cast, B.core);
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';
  const lods = B.kits.map((K, i) => {
    const me = new THREE.Mesh(bake(K, B.lamps), m);
    me.name = `grove-1-lod${i}`; me.matrixAutoUpdate = false; me.userData.noReflection = true;
    me.receiveShadow = true; me.castShadow = i === 0; me.visible = i === 0;
    root.add(me); return me;
  });
  const gEnv = { value: new THREE.Vector4(1, 0.2, 1, 1) }, glow = glowMesh(B.kits[0].glows, gEnv);
  glow.name = 'grove-1-glow'; glow.userData.noReflection = true; glow.userData.bake = { exclude: true };
  root.add(glow);
  undo.push(addGardenLamps(B.spill, G.seated[0].ground!));

  // ---- make room
  const box = new THREE.Box3();
  for (const S of G.seated) {
    const r = S.run, ring = r.outline(-2.5, r.def.depth + 1, 1.5);
    for (const [x, z] of ring) box.expandByPoint(new THREE.Vector3(x, 8, z));
    const c = addClearance({ polygon: ring, affects: 'all', clearGrass: true, yMax: 30 });
    const v = addClearance({ polygon: r.outline(-(r.def.court + 14), -2), affects: 'trees', clearGrass: false, yMax: 30 });
    undo.push(() => { c.remove(); v.remove(); });
    ctx.exclusions.addMask(SYSTEM, { ring, appliesTo: ['furniture', 'lamps', 'props'], maxY: 16 });
  }
  undo.push(() => ctx.exclusions.removeOwner(SYSTEM));
  box.expandByScalar(8);
  if (kit.cut) undo.push(kit.cut({ layers: ['solid', 'detail'], box, hit: (x, _y, z) => G.taken(x, z, 0.5) }));

  // Planting other layers placed on the same ground.
  const seen = new Set<ResolvedPlant[]>();
  const gone = (q: ResolvedPlant) => {
    const s = SPECIES[q.species], tall = s.kind === 'tree' || s.kind === 'palm';
    return tall ? G.foot.dist(q.x, q.z) < 45 && !!treeFate(q.x, q.z, s.crown * q.scale, false) : G.taken(q.x, q.z, 0.3);
  };
  const weed = () => {
    for (const list of [...registry.plants]) {
      if (seen.has(list)) continue;
      seen.add(list);
      if (!list.some(gone)) continue;
      const keep = list.filter((q) => !gone(q));
      registry.plants.delete(list); seen.add(keep); registry.plants.add(keep); registry.version++;
      undo.push(() => { registry.plants.delete(keep); registry.plants.add(list); registry.version++; });
    }
  };
  weed();

  // Trees over the deck where the dense kit does not draw them, and bougainvillea over the food hall's edge.
  const back: PlantSpec[] = [], R = new Rng(31), dense = denseWanted(ctx.params.raw);
  for (const S of G.seated) {
    const r = S.run;
    if (!dense) for (let s = 5; s < r.length - 3; s += 9) {
      const [x, z] = r.xz(s, r.def.depth + R.r(1, 5));
      back.push({ species: R.pick(['angsana', 'tembusu', 'sea-almond', 'mahogany']), position: [x, ctx.world.groundHeight(x, z) - 0.1, z], height: R.r(16, 20) });
    }
    for (let s = r.hall[0] * r.bay + 1; s < r.hall[1] * r.bay - 1; s += R.r(2.5, 6)) {
      const f = r.at(s);
      back.push({ species: 'bougainvillea-drape', position: P(S, s, -1.2, TOP + 0.2), heading: Math.atan2(-f.tz, f.tx), scale: R.r(0.7, 0.95) });
    }
  }
  const before = new Set(registry.plants), veg = plant(back);
  for (const l of registry.plants) if (!before.has(l)) seen.add(l);
  undo.push(() => veg.remove());

  if (crowds && B.kits[0].seats.length) {
    G.seated.forEach((S) => {
      const spots: CrowdSpot[] = B.kits[0].seats.filter((q) => { const l = S.run.locate(q.p[0], q.p[2]); return l && l.s > -1 && l.s < S.run.length + 1 && Math.abs(l.d) < 14; })
        .map((q) => ({ pos: { x: q.p[0], y: q.p[1], z: q.p[2] }, heading: Math.atan2(-q.face[0], -q.face[2]), pose: q.pose, ...(q.seat ? { seatHeight: q.seat } : {}) }));
      if (!spots.length) return;
      const h = crowds.place({ id: `${SYSTEM}:${S.run.def.id}`, owner: 'lookdev', count: spots.length, style: 'visitor', spots, radius: 180, inRaces: true, seed: 11, lighting: { skyVis: 0.6, irradiance: [1.1, 0.85, 0.55] } });
      undo.push(() => h.release());
    });
  }

  const probes: XZ[] = G.seated.flatMap((S) => Array.from({ length: Math.ceil(S.run.length / 10) + 1 }, (_, i) => S.run.xz(Math.min(S.run.length, i * 10), 0)));
  const stats: Record<string, unknown> = { lod: B.kits.map((K) => K.tris), draws: 2, lamps: B.lamps.length, people: B.kits[0].seats.length, texMB: +(T.bytes / 1e6).toFixed(1), buildMs: Math.round(B.ms + performance.now() - t0), shown: 0 };
  const forced = Number(ctx.params.raw.get('grove1Lod') ?? -1);
  const win = window as unknown as Record<string, unknown>;
  win.__grove1 = { stats, u: own, root };
  let tick = 0, version = registry.version;
  return {
    root, stats,
    update(cam) {
      if (++tick % 60 === 0 && version !== registry.version) { weed(); version = registry.version; }
      let d = 1e9;
      for (const [x, z] of probes) d = Math.min(d, Math.hypot(cam.position.x - x, cam.position.z - z));
      const l = forced >= 0 ? forced : LOD_AT.findIndex((a) => d < a);
      lods.forEach((me, i) => { me.visible = i === l; });
      stats.shown = l;
      const on = u.nFill.value.w;
      own.cK.value.z = 1 / (Math.max(env.baseExposure, 0.5) * 2 ** -0.9);
      gEnv.value.y = 0.5 * own.cK.value.z * on;
      glow.visible = on > 0.01 && l >= 0 && l < 2;
    },
    dispose() {
      root.removeFromParent(); delete win.__grove1;
      undo.reverse().forEach((f) => f());
      for (const me of [...lods, glow]) me.geometry.dispose();
      (glow.material as THREE.Material).dispose(); m.dispose(); T.tex.dispose(); T.cast.dispose();
    },
  };
}
