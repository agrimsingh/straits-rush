import * as THREE from 'three';
import { isExcluded } from '../../../../core/masks';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { addLights, env, type LocalLightDesc } from '../../../../render/lighting/shared';
import type { Track, TrackSample } from '../../../../sim/track';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { citySite } from '../../../trackside/host';
import type { DressingMeta, SpectatorArea, Trackside, TracksideCut } from '../../../trackside/types';
import { SPECIES, addClearance, trunksNear } from '../../../vegetation/core/api';
import { GARDEN_TRACK, SYSTEM, gardenSpan } from '../plan';
import type { Share } from '../dress/build';
import { Scan, shareAssets } from './assets';
import { raceEvent, type Hardware } from './event';
import { LightField, type Lamp } from './field';
import { addGardenLamps } from '../../../../render/lighting/step/night-field/api';
import { bedAt, plantHeritage } from './heritage';
import { Mesh, Rng, scanCode, v3, type C3 } from './mesh';
import { paved, planTexture } from './plan';
import { Signs } from './props';
import { Scatter, type Inst } from './scatter';
import { makeUniforms, plantMaterials, solidMaterial, terrainMaterial, trackMaterial } from './shading';
import { Corridor, edgeOf, fbm, pt, ss } from './site';
import { buildModels } from './species';
import { roadFrom } from './strip';

interface Roads { surfaceKind?(x: number, z: number, y?: number): string | null }

export interface Tier { name: string; leaf: number; scan: number; detail: number; density: number; tall: number[]; low: number[]; shadow: number; lite: boolean; field: number }
export function tierFor(ctx: WorldContext): Tier {
  const l = budgetTier(ctx.quality);
  if (l === 'cinematic') return { name: 'cinematic', leaf: 2048, scan: 1024, detail: 1.3, density: 1.2, tall: [70, 140, 320], low: [40, 110], shadow: 110, lite: false, field: 512 };
  if (l === 'ultra') return { name: 'ultra', leaf: 2048, scan: 1024, detail: 1, density: 1, tall: [40, 100, 280], low: [26, 90], shadow: 100, lite: false, field: 448 };
  if (l === 'high') return { name: 'high', leaf: 1024, scan: 1024, detail: 0.6, density: 0.8, tall: [28, 75, 240], low: [18, 70], shadow: 70, lite: false, field: 320 };
  return { name: 'medium', leaf: 512, scan: 512, detail: 0.3, density: 0.45, tall: [0, 35, 180], low: [0, 45], shadow: 40, lite: true, field: 224 };
}

export interface Garden { update(cam: THREE.Camera): void; dispose(): void; stats: Record<string, unknown> }

export async function buildGarden(ctx: WorldContext, race: RaceSession, t: Track, share?: Share): Promise<Garden | null> {
  const tier = tierFor(ctx);
  const garden = t.data.id === GARDEN_TRACK;
  const main = t.data.paths[0];
  let s0: number, s1: number;
  if (garden) [s0, s1] = gardenSpan(main.anchors);
  else if (share) ({ s0, s1 } = share);
  else return null;
  const inS = (s: number) => s >= s0 && s <= s1;
  const samples = main.samples.filter((q) => inS(q.s));
  if (samples.length < 4) return null;

  const t0 = performance.now();
  const undo: (() => void)[] = [];
  const kit = ctx.services.get<Trackside>('trackside');
  if (garden && !kit?.cut) return null;
  // Onlookers would stand sunk in the raised beds, so they are placed again on top. Registered before loading, since they are laid out on the first frames.
  const crowds = garden ? ctx.services.get<CrowdsService>('crowds') : undefined;
  if (crowds) undo.push(crowds.suppress(`${SYSTEM}:nature`, { ring: [[1030, -100], [1310, -100], [1310, 180], [1030, 180]] }));
  const [assets, site] = await Promise.all([shareAssets(ctx, tier.leaf, tier.scan), kit?.site ?? citySite(ctx, t)]).catch((e) => { undo.forEach((f) => f()); throw e; });
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z);
  const root = new THREE.Group(); root.name = `${SYSTEM}:nature`;
  const disposables: { dispose(): void }[] = [assets];

  // Region around the stretch.
  let ax = 1e9, az = 1e9, bx = -1e9, bz = -1e9;
  for (const q of samples) { ax = Math.min(ax, q.pos.x); az = Math.min(az, q.pos.z); bx = Math.max(bx, q.pos.x); bz = Math.max(bz, q.pos.z); }
  const REACH = garden ? 75 : 45, size = garden ? 280 : Math.ceil(Math.max(bx - ax, bz - az) + REACH * 2 + 20);
  const x0 = garden ? 1030 : (ax + bx) / 2 - size / 2, z0 = garden ? -100 : (az + bz) / 2 - size / 2;
  const cor = new Corridor(t, x0, z0, size, 1, REACH + 10, ground);
  const base = ground((ax + bx) / 2, (az + bz) / 2);
  const field = new LightField(x0, z0, size, garden ? tier.field : 64, base);
  const plan = planTexture(x0, z0, size, garden ? (tier.lite ? 280 : 560) : 1, garden);
  disposables.push(field.tex, plan);

  const masks = ctx.exclusions.all().filter((m) => ctx.world.meta.has(m.owner) && (m.appliesTo.includes('vegetation') || m.appliesTo.includes('props')));
  const circles = ((t.data.meta?.dressing as DressingMeta | undefined)?.exclude ?? []).filter(([x, z]) => x > x0 - 20 && x < x0 + size + 20 && z > z0 - 20 && z < z0 + size + 20);
  const crowd: [number, number, number][] = [];
  const sunk = (a: SpectatorArea) => !!crowds && a.kind === 'line' && inS(a.s0);
  if (crowds) kit?.dropSpectators?.(sunk);
  const areas = (kit?.spectators ?? []).filter((a) => !sunk(a));
  for (const a of areas) for (const r of a.rows) for (const p of r.points) crowd.push([p.x, p.z, a.kind === 'stand' ? 6 : 3.5]);
  for (const a of areas) for (let i = 0; i + 1 < a.footprint.length; i++) {
    const [p, q] = [a.footprint[i], a.footprint[i + 1]];
    for (let k = 0; k < 6; k++) crowd.push([p[0] + ((q[0] - p[0]) * k) / 6, p[1] + ((q[1] - p[1]) * k) / 6, 3]);
  }
  const stands = areas.filter((a) => a.kind === 'stand' && a.path === main.id);
  const nearCrowd = (x: number, z: number, r = 0) => crowd.some(([cx, cz, cr]) => (cx - x) ** 2 + (cz - z) ** 2 < (cr + r) ** 2);
  const nearMark = (x: number, z: number, r = 0) => circles.some(([cx, cz, cr]) => Math.hypot(cx - x, cz - z) < cr * 0.6 + r) || isExcluded(masks, x, z);
  const kind = (x: number, z: number) => roads?.surfaceKind?.(x, z, ground(x, z)) ?? null;
  const land = (x: number, z: number) => site?.waterAt?.(x, z) == null && kind(x, z) !== 'water' && kind(x, z) !== 'footbridge';
  const region = (x: number, z: number) => {
    const s = cor.sAt(x, z);
    return garden ? s >= s0 - 10 && s <= s1 + 40 && cor.at(x, z) < REACH && x > x0 + 4 && z > z0 + 4 && x < x0 + size - 4 && z < z0 + size - 4 : inS(s) && cor.at(x, z) < REACH;
  };

  // The deck rides about a metre above the park, so the ground beside it is raised to meet it.
  const relief = (x: number, z: number) => {
    const d = cor.at(x, z), g = ground(x, z);
    const lift = Math.max(0, cor.roadY(x, z) - g) * (1 - ss(6, 40, d));
    let h = lift + 0.35 * fbm(x * 0.06 + 3, z * 0.06) * ss(3, 12, Math.min(d, paved(x, z)));
    if (nearCrowd(x, z, 1)) h = lift;
    if (nearMark(x, z, 2)) h *= 0.2;
    return g + 0.06 + h;
  };

  const R = new Rng(1234);
  const placed = new Map<string, Inst[]>();
  const add = (k: string, x: number, y: number, z: number, s: number, rot = R.r(0, 6.283), tint?: C3, sy = 1) => {
    let l = placed.get(k); if (!l) placed.set(k, (l = []));
    l.push({ x, y, z, rot, s, sy, tint, seed: R.next() });
  };
  const lamps: Lamp[] = [], real: LocalLightDesc[] = [];
  const solid = new Mesh(), signs = new Signs();
  const beside = (s: number, side: number, out: number) => {
    const q = t.sampleAt(0, s), p = t.pointAt(0, s, side * (edgeOf(q, side) + out));
    return { x: p.x, z: p.z, y: q.pos.y, walled: !!(side > 0 ? q.wallL : q.wallR) };
  };
  const free = (x: number, z: number, gap: number, r = 1) => cor.at(x, z) >= gap && land(x, z) && !site?.inBuilding?.(x, z, r) && !nearMark(x, z, r) && !nearCrowd(x, z, r);

  let inGravel = (_x: number, _z: number) => false;
  let fans: CrowdSpot[] = [];
  const hardware: Hardware[] = [];
  root.userData.hardware = hardware;
  if (garden) {
    ({ inGravel } = plantHeritage({ event: (H, k) => { fans = raceEvent(H, t, k, hardware); }, R, density: tier.density, s0, s1, x0, z0, size, solid, signs, lamps, real, add, y: relief, track: (x, z) => cor.at(x, z), free, region, beside, occlude: (x, z, r, k) => field.occlude(x, z, r, k) }));
  } else if (share) {
    const grow = (species: string, x: number, y: number, z: number, height: number) => {
      const info = SPECIES[species as keyof typeof SPECIES], palm = species === 'fan-palm';
      if (height < 7 || !(palm || (info?.kind === 'tree' && info.crown >= 10))) return false;
      const k = palm ? 'palmyra' : species === 'yellow-flame' ? 'flame' : info.crown > 20 ? 'rain0' : 'angsana';
      add(k, x, y, z, THREE.MathUtils.clamp(height / (palm ? 10 : k === 'flame' ? 14 : 17), 0.55, 1.2));
      return true;
    };
    // On the circuit, regrow the trees that already stand here. Nothing is added and the understory stays.
    if (share.regrow) for (const tr of trunksNear(x0 + size / 2, z0 + size / 2, size * 0.7)) {
      if (!region(tr.x, tr.z) || !grow(tr.species, tr.x, tr.y, tr.z, tr.height)) continue;
      const h = addClearance({ polygon: [[tr.x - 1, tr.z - 1], [tr.x + 1, tr.z - 1], [tr.x + 1, tr.z + 1], [tr.x - 1, tr.z + 1]], affects: 'trees', clearGrass: false });
      undo.push(() => h.remove());
    }
  }

  if (!garden && !placed.size) { for (const d of disposables) d.dispose(); return null; }

  // ---- replace kit dressing and surface
  const own = garden;
  const u = makeUniforms(assets, field, plan);
  if (!garden) u.nTune3.value.y = 1;
  const addMesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast = false) => {
    const me = new THREE.Mesh(g, m); me.name = name; me.receiveShadow = true; me.castShadow = cast; me.matrixAutoUpdate = false; me.userData.noReflection = true;
    root.add(me); disposables.push(g, m); return me;
  };
  if (garden && kit?.cut) {
    const box = new THREE.Box3(new THREE.Vector3(ax - 30, -1e3, az - 30), new THREE.Vector3(bx + 30, 1e3, bz + 30));
    const trim = (layers: string[], hit: TracksideCut['hit'], taken?: TracksideCut['taken']) => undo.push(kit.cut!({ layers, box, hit, taken }));
    const nearMain = (x: number, y: number, z: number) => {
      if (x < ax - 30 || x > bx + 30 || z < az - 30 || z > bz + 30) return null;
      const l = t.locateOn(0, x, y, z);
      return inS(l.s) ? l : null;
    };
    trim(['road'], (x, y, z, v, g) => {
        const UV = g.attributes.aUv, M = g.attributes.aMat;
        const id = M.getY(v), s = UV.getY(v);
        if (!(id === 0 || id === 7 || id === 10 || id === 11) || M.getX(v) < 6 || !inS(s)) return false;
        return !!nearMain(x, y, z);
      }, (g, gone) => addMesh(roadFrom(g, gone), trackMaterial(u), 'nature-track'));
    {
      // The garden's own chevron boards replace the kit's.
      trim(['sign'], (x, y, z) => {
          const l = nearMain(x, y, z);
          return !!l && l.outside <= 6 && y <= l.y + 9;
        });
      for (const L of ['solid', 'detail', 'fx', 'decal', 'shade']) {
        trim([L], (x, y, z, v, g) => {
          const l = nearMain(x, y, z);
          if (!l || l.outside > 6 || y > l.y + 9) return false;
          if (stands.some((a) => a.side === Math.sign(l.offset) && l.s > a.s0 - 4 && l.s < a.s1 + 4)) return false;
          const q = t.sampleAt(0, l.s);
          if (!(l.offset > 0 ? q.wallL : q.wallR)) return false;
          if (L === 'decal' || L === 'fx' || L === 'shade') return true;
          const code = g.attributes.aMat.getZ(v);
          return !(code === 6 || code === 3);
        });
      }
    }

  }

  // ---- low concrete kerb, as on the real path
  if (garden) {
    const wallH = 0.1;
    for (const side of [1, -1]) {
      let run: TrackSample[] = [];
      const flush = () => {
        if (run.length > 1) {
          const prof: [number, number, number][] = [[0, -1.8, 0.45], [0, wallH - 0.03, 0.95], [0.03, wallH, 1], [0.18, wallH, 1], [0.18, wallH - 0.4, 0.6]];
          for (let f = 0; f < prof.length - 1; f++) {
            const b = solid.count;
            solid.code = scanCode(Scan.Paving); solid.tint = [1, 1, 1];
            const [o0, h0, a0] = prof[f], [o1, h1, a1] = prof[f + 1];
            for (const q of run) {
              const e = edgeOf(q, side), P = (o: number, h: number) => { const p = pt(q, side * (e + o), h); return v3(p.x, p.y, p.z); };
              const out = v3(-Math.cos(q.heading) * side, 0, Math.sin(q.heading) * side);
              const n = out.multiplyScalar(-(h1 - h0)).add(v3(0, o1 - o0, 0)).normalize();
              solid.vert(P(o0, h0), n, q.s * 0.5, (h0 + o0) * 0.5, a0);
              solid.vert(P(o1, h1), n, q.s * 0.5, (h1 + o1) * 0.5, a1);
            }
            const st = solid.idx.length; solid.grid(b, run.length, 2);
            fixWinding(solid, st);
          }
          // Apron bridging the kerb to the terrain grid.
          const b = solid.count;
          solid.code = scanCode(Scan.Grass); solid.tint = [0.6, 0.6, 0.6];
          for (const q of run) {
            const e = edgeOf(q, side);
            for (const o of [0.15, 1.6, 3.2]) {
              const p = pt(q, side * (e + o));
              const y = o < 1 ? p.y + 0.06 : relief(p.x, p.z) - (o > 3 ? 0.25 : -0.02);
              solid.vert(v3(p.x, y, p.z), v3(0, 1, 0), p.x * 0.46, p.z * 0.46, 0.8);
            }
          }
          const st = solid.idx.length; solid.grid(b, run.length, 3); fixWinding(solid, st);
        }
        run = [];
      };
      for (const q of samples) {
        const e = pt(q, side * (edgeOf(q, side) + 0.5));
        if ((side > 0 ? q.wallL : q.wallR) && paved(e.x, e.z) > 0.5) run.push(q); else flush();
      }
      flush();
    }
  }
  // ---- bake field
  for (let j = 0; j < field.n; j++) for (let i = 0; i < field.n; i++) {
    const x = x0 + (i + 0.5) * field.cell, z = z0 + (j + 0.5) * field.cell, d = cor.at(x, z);
    field.high[(j * field.n + i) * 4 + 3] = (d < 0 ? cor.roadY(x, z) : ground(x, z) + (garden ? Math.max(0, cor.roadY(x, z) - ground(x, z)) * (1 - ss(6, 40, d)) : 0)) - base;
  }
  for (const l of lamps) field.lamp(l);
  field.upload();

  // ---- terrain mesh
  if (garden) {
    const cell = tier.lite ? 2 : 1.25, N = Math.floor(size / cell) + 1;
    const pos = new Float32Array(N * N * 3), mixA = new Float32Array(N * N * 4), ok = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = x0 + i * cell, z = z0 + j * cell, k = j * N + i, d = cor.at(x, z);
      let y = ground(x, z) - 0.3;
      if (region(x, z) && land(x, z) && !site?.inBuilding?.(x, z, 0)) {
        ok[k] = 1;
        const pd = paved(x, z);
        y = d < 0.2 ? cor.roadY(x, z) - (d > -1.6 ? 0.04 : 0.6) : relief(x, z);
        const fi = (Math.min(field.n - 1, Math.floor((z - z0) / field.cell)) * field.n + Math.min(field.n - 1, Math.floor((x - x0) / field.cell))) * 4;
        const vis = field.low[fi + 3], bed = bedAt(x, z, Math.min(d, pd));
        mixA.set([0, bed, (0.6 + 0.4 * vis) * (1 - 0.3 * bed), inGravel(x, z) ? 1 : 0], k * 4);
      }
      pos.set([x, y, z], k * 3);
    }
    const idx: number[] = [];
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
      if (!(ok[a] || ok[b] || ok[c] || ok[d])) continue;
      if (cor.at(pos[a * 3], pos[a * 3 + 2]) < -3) continue;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aMix', new THREE.BufferAttribute(mixA, 4));
    g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    addMesh(g, terrainMaterial(u, own), 'nature-terrain');
  }
  let sign: ReturnType<Signs['build']> | null = null;
  if (solid.count) {
    addMesh(solid.build(), solidMaterial(u, own), 'nature-solid', !tier.lite);
    if (signs.idx.length) { sign = signs.build(); root.add(sign.mesh); disposables.push(sign); }
  }

  // ---- plants
  let scatter: Scatter | null = null, trees = 0;
  {
    const models = buildModels(assets.cells, tier.detail, garden);
    for (const m of Object.values(models)) {
      disposables.push(...m.lods);
      if (m.tall) trees += placed.get(m.name)?.length ?? 0;
    }
    const { m, d } = plantMaterials(u, own, tier.lite); disposables.push(m, d);
    scatter = new Scatter(models, placed, m, d, tier);
    root.add(scatter.root);
  }
  // Clear the old vegetation where ours stands.
  if (garden) {
    const line: [number, number][] = main.samples.filter((q, i) => q.s >= s0 && q.s <= s1 + 25 && i % 4 === 0).map((q) => [q.pos.x, q.pos.z]);
    const clear = (affects: 'trees' | 'understory', hw: number) => { const h = addClearance({ corridor: line, halfWidth: hw, affects, clearGrass: affects !== 'trees' }); undo.push(() => h.remove()); };
    clear('trees', REACH + 8);
    clear('understory', REACH);
  }

  if (crowds && fans.length) { const h = crowds.place({ id: `${SYSTEM}:fans`, owner: 'lookdev', count: fans.length, style: 'spectator', inRaces: true, radius: 180, spots: fans }); if (h) undo.push(() => h.release()); }
  if (real.length) undo.push(addLights(real));
  undo.push(addGardenLamps(lamps, relief));

  race.root.add(root);
  const tune = { fill: garden ? 0.018 : 0, daySky: garden ? 1.4 : 1.3, nightSky: 1.1, sun: garden ? 1.3 : 1.1 };
  const stats: Record<string, unknown> = { tier: tier.name, buildMs: Math.round(performance.now() - t0), compressed: assets.compressed, texMB: Math.round((assets.bytes + field.n * field.n * 24) / 1e6), plants: [...placed.values()].reduce((a, l) => a + l.length, 0), trees, lamps: lamps.length, spectators: fans.length };
  const update = (cam: THREE.Camera) => {
    const lamp = ss(0.12, -0.04, env.sunDir.y);
    const f = tune.fill * lamp;
    u.nFill.value.set(f * 0.7, f * 0.8, f * 1.05, lamp);
    u.nTune.value.y = tune.daySky + (tune.nightSky - tune.daySky) * lamp;
    u.nTune3.value.x = tune.sun + (1 - tune.sun) * lamp;
    sign?.gain.set(0.25 / Math.max(0.2, env.baseExposure) * (1 - 0.9 * lamp), 0.6 * lamp / Math.max(0.2, env.baseExposure), 0.55 * (1 - lamp));
    cam.updateMatrixWorld();
    scatter?.update(cam);
    stats.tris = scatter?.tris ?? 0;
  };
  return {
    update, stats,
    dispose() { scatter?.dispose(); root.removeFromParent(); undo.reverse().forEach((f) => f()); disposables.forEach((d) => d.dispose()); },
  };
}

function fixWinding(m: Mesh, from: number) {
  if (from >= m.idx.length) return;
  const P = (i: number, A: number[]) => v3(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]);
  const [a, b, c] = [m.idx[from], m.idx[from + 1], m.idx[from + 2]];
  const n = P(b, m.p).sub(P(a, m.p)).cross(P(c, m.p).sub(P(a, m.p)));
  if (n.dot(P(a, m.n)) < 0) for (let i = from; i < m.idx.length; i += 3) [m.idx[i + 1], m.idx[i + 2]] = [m.idx[i + 2], m.idx[i + 1]];
}

