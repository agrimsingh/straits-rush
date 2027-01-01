import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import { loadCatalogue } from '../../../buildings/hero/catalogue';
import type { CrowdsService } from '../../../crowds/api';
import { landmarkIndex } from '../../../landmarks/_kit/api';
import type { Roads } from '../../../roads/sim/api';
import { modeOf as crestOf } from '../../../trackside/it/southbridge-crest/flag';
import { holder, join } from '../../../trackside/it/southbridge-crest/live';
import { Turn } from '../../../trackside/it/southbridge-crest/turn';
import type { Trackside } from '../../../trackside/types';
import { addClearance, type PlantSpec } from '../../../vegetation/core/api';
import { Corner } from '../../mm/furama-corner/corner';
import { cornerMode } from '../../mm/furama-corner/flag';
import { liveSwitch, type Dressing } from '../../mm/furama-corner/live';
import type { Stretch } from '../../stretch/build';
import { mergeBufs, type Buf, type V } from '../../stretch/dress/geo';
import { dressMaterial, loadKit, shadeMaterial } from '../../stretch/dress/material';
import { Cutter } from '../../stretch/dress/road';
import { LightField, Route, Site } from '../../stretch/dress/site';
import { finishDress, occlusionOf, placeSpectators } from '../../stretch/realism';
import { DINERS, FLAG } from '../../mm/hong-lim-market/market';
import { lightGate } from '../merchant/plan';
import { AT, AXIS_S, HOKIEN, S0, S1, SYSTEM, along, fitHook, footway, leftOf } from './plan';
import { FOOK_HAI, HONG_LIM, MARKET_D, PICKERING, PICKERING_GLASS, REFITTED, buildFronts, extendDress, leafMaterial } from './fronts';
import { TREES, bedSpec, deepenCanopy, plantStreet, treeSpec } from './plants';
import { loadScans, roadGeometry, roadMaterial, type Section } from './road';
import { loadFronts, loadLeaves, ownAtlas } from './signs';
import { dressStreet } from './street';

const OWNER = `lookdev:${SYSTEM}`;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const inR = (s: number, r: readonly [number, number]) => s > r[0] && s < r[1];

/** Drops triangles of a non-indexed mesh. */
function cutSoup(m: THREE.Mesh, box: THREE.Box3, hit: (x: number, y: number, z: number) => boolean): (() => void) | null {
  const g = m.geometry, P = g.attributes.position;
  if (!P || g.index) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingBox!.intersectsBox(box)) return null;
  const keep: number[] = [];
  for (let i = 0; i + 2 < P.count; i += 3) {
    const x = (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3, y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, z = (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3;
    if (x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z && hit(x, y, z)) continue;
    keep.push(i, i + 1, i + 2);
  }
  if (keep.length === P.count) return null;
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
  return () => g.setIndex(null);
}

export async function buildHokien(ctx: WorldContext, race: RaceSession, t: Track): Promise<Stretch | null> {
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  if (!ts?.cut) return null;
  const t0 = performance.now();
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium';
  const R = new Route(t, S0, S1), undo: (() => void)[] = [];

  // Withdraw the kit's spectators before loading; ours replace them.
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) ts.dropSpectators?.((a) => a.s0 > S0 - 4 && a.s1 < S1 + 4);

  // Clear the city ground under the new surface while assets load.
  const ring = (a: number, b: number, l: (s: number) => number, r: (s: number) => number) => {
    const L: [number, number][] = [], Rr: [number, number][] = [];
    for (let s = a; ; s = Math.min(b, s + 4)) { const p = R.p(s, l(s)), q = R.p(s, -r(s)); L.push([p[0], p[2]]); Rr.push([q[0], q[2]]); if (s >= b) break; }
    return [...L, ...Rr.reverse()];
  };
  const y0 = R.p(400, 0)[1];
  for (let a = S0 + 1; a < S1 - 1; a += 50) {
    const e = (s: number) => R.hw(s) - 0.5;
    ctx.exclusions.addMask(OWNER, { ring: ring(a, Math.min(S1 - 1, a + 51), e, e), minY: y0 - 2.5, maxY: y0 + 1.5, appliesTo: ['cutGround'] });
  }
  const e14 = () => 13;
  ctx.exclusions.addMask(OWNER, { ring: ring(296, 496, e14, e14), minY: y0 - 2, maxY: y0 + 12, appliesTo: ['props'] });
  undo.push(() => ctx.exclusions.removeOwner(OWNER));

  const [kit, scans, plates, heroes, leaves] = await Promise.all([loadKit(ctx.renderer, ctx.quality.level), loadScans(hi ? 1024 : 512, hi ? 8 : 4), loadFronts(), loadCatalogue(), loadLeaves()])
    .catch((e) => { undo.forEach((u) => u()); throw e; });
  undo.push(() => { kit.dispose(); scans.tex.dispose(); leaves?.dispose(); });
  const t1 = performance.now();
  const plated = !!plates;
  const flag = ctx.params.raw.get(FLAG), refitted = flag === '0' ? 'off' : flag === 'dev' ? 'both' : 'on';
  ownAtlas(kit, plates, refitted !== 'off');
  const authored = new Set(heroes.flatMap((h) => h.replaces ?? []));

  // ---- survey
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const hotel = !!landmarkIndex.get('parkroyal-pickering'), clad = hotel && plated && !REFITTED;
  // Where the modelled fronts stand in for the mapped footprints.
  const wall = (x: number, y: number, z: number) => {
    const s = along(HOKIEN, x, z) + AXIS_S, d = leftOf(HOKIEN, x, z);
    if (hotel && s > 301 && s < 420.5 && d < -10.2 && d > -40) return true;
    const b = blds?.buildingAt(x, z, y);
    if (!b) return false;
    if (authored.has(b.id)) return true;
    if (b.id === HONG_LIM) return d > MARKET_D;
    if (b.id === PICKERING && plated) return d < PICKERING_GLASS || s > 482;
    if (b.id === FOOK_HAI) return !!blds!.buildingAt(x + HOKIEN.fz * 1.6, z - HOKIEN.fx * 1.6, y) && !!blds!.buildingAt(x + HOKIEN.fx * 1.6, z + HOKIEN.fz * 1.6, y);
    return true;
  };
  const cache = new Map<number, number>();
  const free = (s: number, side: number) => {
    const k = Math.round(s / 2) * 2 + (side > 0 ? 1 : 0); let v = cache.get(k);
    if (v === undefined) {
      v = 10;
      for (let e = 0.25; e < 10; e += 0.25) { const p = R.out(Math.round(s / 2) * 2, side, e); if (wall(p[0], p[1] + 1, p[2])) {
        v = e;
        // The authored Fook Hai sets its walkway back from the mapped footprint.
        if (authored.has(FOOK_HAI) && blds?.buildingAt(p[0], p[2], p[1] + 1)?.id === FOOK_HAI) v = Math.max(e, 1.9);
        break;
      } }
      cache.set(k, v);
    }
    return v;
  };
  const sec: Section = {
    walk(s, side) {
      if (!footway(s, side)) return 0;
      const f = free(s, side);
      return side > 0 && s > 296 && s < 432 ? Math.max(f + 0.6, 3) : Math.min(f + 0.4, s < 296 || s > 440 ? 7 : 6);
    },
    kind(s, side) {
      if (side > 0) return s < 280 ? 2 : inR(s, AT.sideL) || inR(s, AT.laneL) ? 3 : s > 442 ? 4 : 0;
      return inR(s, AT.loadR) || inR(s, [323, 330]) || inR(s, [430, 444]) ? 3 : s > 300 && s < 480 ? 1 : 0;
    },
    painted: (s, side) => (s < 330 || s > 440 || (side < 0 && s > 370 && s < 390) ? 1 : 0),
  };

  // ---- content
  const site = new Site(R, kit.rects, hi);
  const specs: PlantSpec[] = []; let trees = 0;
  const crest = crestOf(ctx.params.raw.get('it.southbridge-crest')), turn = crest && new Turn(crest, site);
  const mode = cornerMode(ctx.params.raw), roads = ctx.world.services.get('roads') as Roads | undefined;
  const corner = (on: Site) => new Corner(on, (x, z) => {
    const h = roads?.surfaceAt(x, z, y0);
    return !h ? 0 : h.kind === 'water' ? null : Math.max(0, Math.min(0.2, h.y - y0));
  });
  const calm = mode === 'on' ? corner(site) : null;
  const paths = dressStreet(site, {
    free, walk: sec.walk, hotel, turn,
    plant(k, p, scale, rot) {
      if (TREES.includes(k)) { specs.push(treeSpec(k, p, scale)); trees++; }
      else specs.push(bedSpec(k, p, scale, rot ?? 0));
    },
  }, calm);

  fitHook.on?.plant(specs);
  const fronts = buildFronts(site, blds, y0, clad, authored, plated, refitted); undo.push(fronts.release);

  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';
  const box = new THREE.Box3();
  for (let s = S0; s <= S1; s += 6) box.expandByPoint(new THREE.Vector3(...R.p(s, 0)));
  box.expandByScalar(30);
  const within = (x: number, z: number, reach: number, pad = 0) => {
    if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) return null;
    const l = R.loc(x, z); return l.s > S0 + pad && l.s < S1 - pad && l.outside < reach ? l : null;
  };

  // ---- retire what stood here. Rails and pads live in `feature` and stay.
  undo.push(ts.cut({ layers: ['solid', 'detail', 'sign', 'fence'], box, hit: (x, y, z) => { const l = within(x, z, 14, 0.5); return !!l && y < l.y + 12 && !(l.outside <= 0 && Math.abs(l.offset) < l.halfWidth - 0.6); } }));
  // Meet the kit's road on its own vertex rows, so no half quads are left over.
  let a0 = S0, a1 = S1; const e0 = R.p(S0, 0), e1 = R.p(S1, 0);
  for (const o of ts.layers.road ?? []) {
    const g = (o as THREE.Mesh).geometry, P = g?.attributes.position, I = g?.index; if (!P || !I) continue;
    if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingBox!.intersectsBox(box)) continue;
    for (let i = 0; i < I.count; i += 3) {
      const v = I.getX(i), x = P.getX(v), z = P.getZ(v);
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      if (Math.min(Math.hypot(x - e0[0], z - e0[2]), Math.hypot(x - e1[0], z - e1[2])) > 45) continue;
      const ss3 = [0, 1, 2].map((k) => { const w = I.getX(i + k); return R.loc(P.getX(w), P.getZ(w)); });
      if (ss3.some((l) => l.outside > 3)) continue;
      const lo = Math.min(...ss3.map((l) => l.s)), hiS = Math.max(...ss3.map((l) => l.s));
      if (hiS - lo > 40) continue;
      if (lo < S0 && hiS > S0 + 0.3) a0 = Math.min(a0, lo);
      if (lo < S1 - 0.3 && hiS > S1) a1 = Math.max(a1, hiS);
    }
  }
  undo.push(ts.cut({ layers: ['road', 'overlay', 'wear', 'decal', 'shade'], box, hit: (x, _y, z) => { const l = R.loc(x, z); return l.s > a0 && l.s < a1 && l.outside < 3; } }));
  // The track's own roadside props and festoons, whichever revision of them is present.
  const cutter = new Cutter(); undo.push(() => cutter.restore());
  const seen = new WeakSet<THREE.BufferGeometry>();
  const clearOld = () => {
    race.root.getObjectByName('river-run-setpieces')?.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || seen.has(m.geometry)) return; seen.add(m.geometry);
      const hit = (x: number, _y: number, z: number) => !!within(x, z, 12);
      if (m.geometry.index) cutter.cut(m, box, hit); else { const u = cutSoup(m, box, hit); if (u) undo.push(u); }
    });
    ctx.cityRoot.getObjectByName('roads')?.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || seen.has(m.geometry) || !/^roads:(markings|wear)/.test(m.name)) return; seen.add(m.geometry);
      cutter.cut(m, box, (x, y, z) => { const l = within(x, z, 1, 2); return !!l && Math.abs(y - l.y) < 2; }, true);
    });
  };
  clearOld();
  const line: [number, number][] = []; for (let s = 300; s <= 512; s += 8) { const p = R.p(s, 0); line.push([p[0], p[2]]); }
  const vc = addClearance({ corridor: line, halfWidth: 16, affects: 'all', clearGrass: true }); undo.push(() => vc.remove());

  // ---- assemble
  const field = new LightField(site.lamps, [0.03, 0.03, 0.035]);
  kit.tune.value.set(1.2, 1.2, 1, 0);
  // Lamp light on these surfaces is baked; only headlights and effects stay live at the upper tiers.
  const mat = dressMaterial(kit, !hi, !hi); undo.push(() => mat.dispose());
  finishDress(mat, { floor: y0, wear: 0.8, fill: 1.0, sun: 1.0 });
  extendDress(mat);
  const parts: { m: THREE.Mesh; far: number }[] = [];
  const merged = new Map<string, { layer: string; b: Buf[] }>();
  for (const [key, c] of site.chunks) {
    if (!c.g.b.tris) continue;
    const k = hi ? key.split(':')[1] : 'all';
    let e = merged.get(k); if (!e) merged.set(k, (e = { layer: k, b: [] }));
    e.b.push(c.g.b);
  }
  // Barriers, boards and the linkway cast from medium up, as far as the third cascade.
  const chunks = [...merged.values()].map((c) => ({ layer: c.layer, b: mergeBufs(c.b), cast: true, far: 320 }));
  for (const c of chunks) field.bake(c.b);
  const occ = occlusionOf([fronts.solid.b], () => y0, { cell: 0.75, reach: 6 });
  for (const [layer, g, cast, far] of [['fronts', fronts.solid, true, 420], ['fine', fronts.fine, true, hi ? 200 : 150], ['far', fronts.far, true, 700]] as const) {
    if (!g.b.tris) continue;
    field.bake(g.b);
    if (layer === 'fronts') occ.apply([g.b], 0.75);
    chunks.push({ layer, b: g.b, cast, far });
  }
  let tris = 0;
  for (const { layer, b, cast, far } of chunks) {
    tris += b.tris;
    const m = new THREE.Mesh(b.geometry(), mat); m.name = `hokien-${layer}`; m.matrixAutoUpdate = false; m.receiveShadow = true;
    m.castShadow = cast && !!ctx.quality.shadows; m.userData.noReflection = true;
    m.userData.shadowCascades = layer === 'fine' ? 2 : 3;
    root.add(m); parts.push({ m, far });
  }
  const swaps: ((on: boolean) => void)[] = [];
  if (fronts.before) {
    const was = occlusionOf([fronts.before.solid], () => y0, { cell: 0.75, reach: 6 });
    for (const [layer, b] of [['fronts', fronts.before.solid], ['fine', fronts.before.fine]] as const) {
      const m = parts.find((q) => q.m.name === `hokien-${layer}`)?.m; if (!m) continue;
      field.bake(b); if (layer === 'fronts') was.apply([b], 0.75);
      const now = m.geometry, then = b.geometry();
      swaps.push((on) => { m.geometry = on ? now : then; });
      undo.push(() => { m.geometry = now; then.dispose(); });
    }
    (window as unknown as Record<string, unknown>).__hongLim = { set(on: boolean) { for (const s of swaps) s(on); } };
  }
  const lg = leaves && fronts.green.geometry();
  if (lg && leaves) {
    const lm = leafMaterial(leaves), m = new THREE.Mesh(lg, lm); m.name = 'hokien-leaves'; m.matrixAutoUpdate = false; m.receiveShadow = true; m.userData.noReflection = true;
    m.castShadow = !!ctx.quality.shadows; m.userData.shadowCascades = 2;
    root.add(m); parts.push({ m, far: 320 }); undo.push(() => lm.dispose());
  }
  if (site.shade.b.tris) { const sm = shadeMaterial(), m = new THREE.Mesh(site.shade.b.geometry(), sm); m.renderOrder = 2; root.add(m); undo.push(() => sm.dispose()); }
  if (crest && turn) {
    const held = holder(root, 'hokien-turn');
    for (const [how, set] of turn.sets) {
      const o = held.of(how);
      if (set.g.b.tris) {
        field.bake(set.g.b); tris += set.g.b.tris;
        const m = new THREE.Mesh(set.g.b.geometry(), mat); m.name = 'hokien-turn'; m.matrixAutoUpdate = false; m.receiveShadow = true;
        m.castShadow = !!ctx.quality.shadows; m.userData.noReflection = true; m.userData.shadowCascades = 3;
        o.add(m); parts.push({ m, far: 320 });
      }
      if (set.shade.b.tris) { const sm = shadeMaterial(), m = new THREE.Mesh(set.shade.b.geometry(), sm); m.renderOrder = 2; o.add(m); undo.push(() => { sm.dispose(); m.geometry.dispose(); }); }
    }
    undo.push(join(crest, held.show));
  }

  // Sky visibility and lamp light on the road. Karts, people and barriers have no way to share a dimming
  // under the crowns, so the crowns leave the road's sky light alone and shade everything through the shadow map.
  const W = 256, H = 32, SPAN = 16, data = new Uint8Array(W * H * 4), o: V = [0, 0, 0];
  for (let i = 0; i < W; i++) {
    const s = S0 + ((i + 0.5) / W) * (S1 - S0), canyon = ss(290, 320, s) * (1 - ss(480, 510, s));
    for (let j = 0; j < H; j++) {
      const d = (((j + 0.5) / H) * 2 - 1) * SPAN, p = R.p(s, d, 0.05);
      field.eval(p[0], p[1], p[2], 0, 1, 0, o);
      let vis = 1 - 0.12 * canyon;
      if (Math.abs(d) > 7) vis *= 1 - 0.35 * ss(2.5, 0, free(s, Math.sign(d)) - (Math.abs(d) - 7.25));
      vis *= 0.88 + 0.12 * ss(1, 6, Math.abs(s - AT.link));
      const k = (j * W + i) * 4;
      for (let c = 0; c < 3; c++) data[k + c] = Math.min(255, (o[c] / 4) * 255);
      data[k + 3] = 255 * Math.max(0.55, vis);
    }
  }
  const ftex = new THREE.DataTexture(data, W, H); ftex.magFilter = ftex.minFilter = THREE.LinearFilter; ftex.needsUpdate = true;
  const road = roadMaterial(scans.tex, kit.noise, ftex, new THREE.Vector4(S0, 1 / (S1 - S0), SPAN, 0));
  const rm = new THREE.Mesh(roadGeometry(t, sec, hi ? 1.5 : 2.5, a0 - 0.05, a1 + 0.05), road.mat); rm.name = 'hokien-road'; rm.receiveShadow = true; rm.matrixAutoUpdate = false;
  root.add(rm); undo.push(() => { road.dispose(); ftex.dispose(); });

  // ---- planting
  const c = box.getCenter(new THREE.Vector3()), size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const green = plantStreet(specs, clad, fronts.green.plants); undo.push(green.release);
  const canopy = deepenCanopy(ctx.scene); undo.push(canopy.release);
  fitHook.on?.settle(site.people, green.clear);
  const settle = (list: typeof site.people) => list.filter((q) => q.pos.y > y0 + 0.8 || green.clear(q.pos.x, q.pos.z));
  const settled = settle(site.people);
  const fans = calm ? calm.crowd(settled) : settled;
  // ---- people
  if (crowds) {
    const e = () => 22;
    undo.push(crowds.suppress(OWNER, { ring: ring(S0, S1, e, e) }));
    if (mode === 'dev') {
      // One mesh and one shade mesh carry whichever dressing is shown.
      const own = parts.filter((q) => !/^hokien-(fronts|fine|far|leaves|turn)$/.test(q.m.name)).map((q) => q.m);
      const shade = root.children.find((o) => !o.name) as THREE.Mesh | undefined;
      const meshes = [own[0]!, ...(shade ? [shade] : [])];
      const geo = [mergeBufs(chunks.filter((c) => own.some((m) => m.name === `hokien-${c.layer}`)).map((c) => c.b)).geometry(), ...(shade ? [shade.geometry] : [])];
      for (const m of own) m.geometry.dispose();
      for (const m of own.slice(1)) m.removeFromParent();
      const other = new Site(R, kit.rects, hi), next = corner(other);
      dressStreet(other, { free, walk: sec.walk, hotel, turn: crest && new Turn(crest, other), plant() {} }, next);
      fitHook.on?.settle(other.people, green.clear);
      const b = mergeBufs([...other.chunks.values()].map((q) => q.g.b)); field.bake(b);
      const shown: Dressing = { geo: [b.geometry(), ...(shade ? [other.shade.b.geometry()] : [])], people: next.crowd(settle(other.people)) };
      undo.push(liveSwitch(crowds, `${OWNER}:crowd`, meshes, { geo, people: fans }, shown));
    } else undo.push(placeSpectators(crowds, `${OWNER}:crowd`, fans));
    if (site.indoor.length) {
      const h = crowds.place({ id: `${OWNER}:inside`, owner: 'lookdev', count: Math.round(site.indoor.length * (hi ? 1 : 0.6)), style: 'hawker', indoor: true, inRaces: true, radius: 90, spots: site.indoor, lighting: refitted !== 'off' ? DINERS : { indoor: 0.8, skyVis: 0.4, irradiance: [0.5, 0.46, 0.42] } });
      if (h) undo.push(() => h.release());
    }
    const w = crowds.place({ id: `${OWNER}:walk`, owner: 'lookdev', count: 8, style: 'mixed', inRaces: true, radius: 120, paths });
    if (w) undo.push(() => w.release());
  }

  // This street keeps the true sun, so the neighbouring stretch's key light waits until the corner.
  lightGate.at = (x, z) => {
    if (Math.hypot(x - c.x, z - c.z) > size / 2 + 120) return 1;
    const l = R.loc(x, z);
    return Math.max(ss(505, 555, l.s), ss(40, 90, l.outside));
  };
  undo.push(() => { lightGate.at = () => 1; });
  race.root.add(root);
  const stats: Record<string, unknown> = { tris, roadTris: rm.geometry.index!.count / 3, meshes: parts.length + 1, trees, people: fans.length, texMB: Math.round((kit.bytes + scans.bytes) / 1e6), buildMs: Math.round(performance.now() - t0), loadMs: Math.round(t1 - t0) };
  let tick = 0;
  const update = (cam: THREE.Camera) => {
    if (tick++ % (ctx.params.manual ? 5 : 30) === 0) { clearOld(); canopy.scan(); }
    const p = cam.position, on = THREE.MathUtils.smoothstep(env.night, 0.05, 0.5), inv = 1 / Math.max(0.2, env.baseExposure);
    kit.env.value.set(on, inv, env.time, 0.1);
    road.tune.z = on * inv * 1.5;
    const far = p.distanceTo(c) - size / 2 > 400;
    root.visible = !far;
    if (far) return;
    for (const q of parts) { const b = q.m.geometry.boundingSphere!; q.m.visible = b.center.distanceTo(p) - b.radius < q.far; }
  };
  update(ctx.camera);
  return {
    stats, update,
    dispose() { root.removeFromParent(); for (const q of [...parts.map((x) => x.m), rm]) q.geometry.dispose(); for (const f of undo.splice(0).reverse()) f(); },
  };
}
