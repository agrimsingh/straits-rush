import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { addLights, env, type LocalLightDesc } from '../../../../render/lighting/shared';
import { pbrActive } from '../../../../render/materials';
import type { Track } from '../../../../sim/track';
import type { CrowdsService } from '../../../crowds/api';
import { hosts, type Host } from '../../../trackside/it/circuit-b/record';
import type { Trackside } from '../../../trackside/types';
import { plant } from '../../../vegetation/core/api';
import { G, STRIDE, mergeBufs, type Buf, type V } from '../../stretch/dress/geo';
import { dressMaterial, loadKit } from '../../stretch/dress/material';
import { LightField, Route, Site } from '../../stretch/dress/site';
import { bakeFlood, fixtures, irradiance, type Flood } from './flood';
import { fenceMaterial, glowMesh } from './fx';
import { Deck, S0, S1, SYSTEM, TRUSS_H, TRUSS_OUT } from './plan';
import { KARTS, roadGeometry, roadMaterial, type RoadUniforms } from './road';
import { buildWorks } from './works';

export interface Causeway { stats: Record<string, unknown>; update(): void; dispose(): void }

const GAIN = 3.0;

/** Bake the truss light into vertices. */
function bakeWorks(D: Deck, list: Flood[], bufs: Buf[], gain: number) {
  // Deck irradiance just inside each barrier, along the route.
  const n = S1 - S0 + 21, left = new Float32Array(n), right = new Float32Array(n);
  for (let i = 0; i < n; i++) { const s = S0 - 10 + i, hw = D.hw(s); left[i] = irradiance(list, s, hw - 4); right[i] = irradiance(list, s, -hw + 1.5); }
  // Coarse locator: nearest centreline sample.
  const C: { s: number; p: V; l: V }[] = [];
  for (let s = S0 - 10; s <= S1 + 10; s += 2) { const p = D.p(s, 0), q = D.p(s, 1); C.push({ s, p, l: [q[0] - p[0], 0, q[2] - p[2]] }); }
  const memo = new Map<number, number>();
  for (const b of bufs) {
    const a = b.a;
    for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
      const x = a[i], y = a[i + 1], z = a[i + 2], key = (Math.floor(x / 2) + 2000) * 4096 + Math.floor(z / 2) + 2000;
      let k = memo.get(key);
      if (k === undefined) { let best = 1e9; k = 0; for (let c = 0; c < C.length; c++) { const dd = (C[c].p[0] - x) ** 2 + (C[c].p[2] - z) ** 2; if (dd < best) { best = dd; k = c; } } memo.set(key, k); }
      const c = C[k], d = (x - c.p[0]) * c.l[0] + (z - c.p[2]) * c.l[2], h = y - c.p[1], j = c.s - (S0 - 10);
      const nd = a[i + 3] * c.l[0] + a[i + 5] * c.l[2], ny = a[i + 4], hw = D.hw(c.s);
      const inward = d > 0 ? -nd : nd, behind = Math.max(0, Math.abs(d) - hw - 0.6);
      let e: number;
      if (d > 0) {
        // Under the truss: tops and the upper fence catch it, road-facing walls take spill and bounce.
        e = left[j] * (0.3 + 0.45 * Math.max(0, ny) + 0.25 * Math.max(0, inward));
        // Spill around the heads themselves.
        const r = Math.hypot(d - (hw + TRUSS_OUT - 1), h - (TRUSS_H - 0.8));
        e += 1.6 / (1 + r * r * 0.5) + (h > 2 ? 0.35 : 0);
      } else {
        // Across the deck the light strikes walls almost head on.
        e = right[j] * (0.35 + 1.5 * Math.max(0, inward) + 0.9 * Math.max(0, ny));
      }
      if (behind > 0 && h < 1.1) e *= 0.55;
      e *= gain * a[i + 11];
      a[i + 16] += e; a[i + 17] += e * 0.97; a[i + 18] += e * 0.92;
    }
  }
}

function spot(from: V, to: V, lux: number, range = 40): LocalLightDesc {
  const d = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]), d2 = d.lengthSq(), r2 = range * range, w = (1 - (d2 / r2) ** 2) ** 2;
  d.normalize();
  return { position: { x: from[0], y: from[1], z: from[2] }, color: 0xfff1e0, intensity: (lux * (d2 + 0.0081 * r2)) / (w * Math.max(0.35, -d.y)), range, preset: 'window', mode: 'night', direction: { x: d.x, y: d.y, z: d.z }, cone: 1.4, ownerBaked: true };
}

export async function buildCauseway(ctx: WorldContext, race: RaceSession, t: Track): Promise<Causeway | null> {
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  if (!ts?.cut) return null;
  const t0 = performance.now();
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium';
  const kit = await loadKit(ctx.renderer, ctx.quality.level);
  const t1 = performance.now();
  const undo: (() => void)[] = [() => kit.dispose()];
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';
  const D = new Deck(t);
  const water = ts.site?.waterAt, inB = ts.site?.inBuilding;
  D.survey((x, z) => (!water || water(x, z) !== null) && !inB?.(x, z, 1));
  const site = new Site(new Route(t, S0, S1), kit.rects, hi);
  const W = buildWorks(D, site, !!ctx.services.get('vegetation'));

  // Clear the kit's barriers, kerb lamps and markings.
  const box = new THREE.Box3();
  for (let s = S0; s <= S1; s += 5) box.expandByPoint(new THREE.Vector3(...D.p(s, 0)));
  box.expandByScalar(30);
  const loc = (x: number, y: number, z: number) => {
    const l = t.locateOn(0, x, y, z, 1440);
    return l.s > S0 + 0.5 && l.s < S1 - 0.5 ? { s: l.s, o: Math.abs(l.offset) - l.halfWidth, side: l.offset > 0 ? 1 : -1, h: y - l.y, d: l.offset } : null;
  };
  const onHop = (s: number) => !!D.hop && s > D.hop.s0 - 1.2 && s < D.hop.s1 + 0.6;
  const onPad = (s: number, d: number) => D.pads.some((p) => s > p.s0 - 0.5 && s < p.s1 + 0.5 && Math.abs(d - p.d) < p.hw + 0.6);
  let cut = 0; const taken = (_g: THREE.BufferGeometry, gone: number[]) => { cut += gone.length / 3; };
  undo.push(ts.cut({ layers: ['solid', 'detail', 'fence', 'sign'], box, taken, hit: (x, y, z) => {
    const l = loc(x, y, z); if (!l || l.h > 16) return false;
    if (onHop(l.s) && l.o < 1.5 && l.h > -0.4) return true;
    return l.o > -1.2 && l.o < 5 && l.h > -0.15 && D.walled(l.s, l.side) && !onPad(l.s, l.d);
  } }));
  undo.push(ts.cut({ layers: ['feature', 'fx', 'shade'], box, taken, hit: (x, y, z) => {
    const l = loc(x, y, z); if (!l || l.h > 16) return false;
    if (onHop(l.s) && l.o < 1.5) return true;
    return l.o > -0.8 && l.o < 5 && l.h > -0.2 && D.walled(l.s, l.side) && !onPad(l.s, l.d);
  } }));
  undo.push(ts.cut({ layers: ['overlay', 'decal', 'wear', 'shade'], box, taken, hit: (x, y, z) => { const l = loc(x, y, z); return !!l && l.o < 1 && Math.abs(l.h) < 2; } }));
  // Drop the tarmac hidden under the new deck, keeping a margin at both ends and around the pads.
  undo.push(ts.cut({ layers: ['road'], box, taken, hit: (x, y, z) => {
    const l = loc(x, y, z);
    return !!l && l.s > S0 + 9 && l.s < S1 - 9 && l.o < -0.3 && Math.abs(l.h) < 0.3 && !D.pads.some((p) => l.s > p.s0 - 8 && l.s < p.s1 + 8);
  } }));
  ts.dropSpectators?.((a) => a.s0 > S0 && a.s1 < S1);

  const list = fixtures(D);
  const cEnv = { value: new THREE.Vector4(1, 0.3, GAIN, 1) };
  const map = bakeFlood(D, list);
  const u: RoadUniforms = { cMap: { value: map }, cNoise: { value: kit.noise }, cGrain: { value: kit.grain }, cEnv, cKart: { value: Array.from({ length: KARTS }, () => new THREE.Vector4()) }, cKartB: { value: Array.from({ length: KARTS }, () => new THREE.Vector4()) } };
  const rm = roadMaterial(u, D.hop ? [D.hop.s0, D.hop.s1] : [0, 0], !hi, pbrActive());
  const road = new THREE.Mesh(roadGeometry(D), rm); road.name = 'causeway-road'; road.receiveShadow = true; road.matrixAutoUpdate = false; road.userData.noReflection = true;
  root.add(road); undo.push(() => { rm.dispose(); map.dispose(); });

  kit.tune.value.set(1, 1.2, 1, 0.3);
  const mat = dressMaterial(kit, !hi, false); undo.push(() => mat.dispose());
  const field = new LightField(site.lamps, [0.03, 0.03, 0.035]);
  let chunks = [...site.chunks.values()].filter((c) => c.g.b.tris);
  const host: Host | null = W.swap ? {
    ranges: new Map(), cues: W.cues, out: (s, side, e) => D.out(s, side, e),
    deck: { runs: D.runs, rise: (s) => D.rise(s), light: (s, side) => (side > 0 ? irradiance(list, s, D.hw(s) - 4) * 0.55 : irradiance(list, s, -D.hw(s) + 1.5) * 1.85) },
  } : null;
  const merged = W.swap && !hi ? W.swap.merged(chunks.map((c) => c.g.b)) : null;
  if (host) { hosts.add(host); undo.push(() => hosts.delete(host)); }
  if (!hi) { const all = new G(); all.b = mergeBufs(chunks.map((c) => c.g.b)); chunks = [{ layer: 'barrier', g: all }]; }
  const bufs = chunks.map((c) => c.g.b);
  for (const b of bufs) field.bake(b);
  bakeWorks(D, list, bufs, GAIN * 1.0);
  const parts: { m: THREE.Mesh; far: number }[] = [];
  let tris = road.geometry.index!.count / 3;
  for (const { layer, g } of chunks) {
    tris += g.b.tris;
    const m = new THREE.Mesh(g.b.geometry(), mat); const swap = merged ?? W.swap?.of.get(g.b); if (swap) host!.ranges.set(m.geometry, swap);
    m.name = `causeway-${layer}`; m.matrixAutoUpdate = false; m.receiveShadow = true;
    m.castShadow = !!ctx.quality.shadows && layer !== 'ground' && layer !== 'detail';
    if (layer === 'overhead') m.userData.shadowAlways = true; else m.userData.shadowCascades = 2;
    root.add(m); parts.push({ m, far: layer === 'props' || layer === 'detail' ? 260 : 700 });
  }
  const fm = fenceMaterial(cEnv, true), fence = new THREE.Mesh(W.fence.b.geometry(), fm); fence.receiveShadow = true;
  host?.ranges.set(fence.geometry, [[0, W.fence.b.n]]);
  fence.name = 'causeway-fence'; fence.renderOrder = 3; fence.matrixAutoUpdate = false; fence.userData.noReflection = true;
  const glow = glowMesh(W.glows, cEnv); glow.userData.noReflection = true;
  root.add(fence, glow); undo.push(() => { fm.dispose(); (glow.material as THREE.Material).dispose(); });

  // Real lights for karts, planting and people.
  const lights = W.spots.filter((_, i) => hi || i % 3 === 0 || i >= W.spots.length - 3).map((s) => spot(s.from, s.to, hi ? 1.0 : 1.6));
  undo.push(addLights(lights));
  if (site.plants.length) { const h = plant(site.plants); undo.push(() => h.remove()); }
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) {
    const staff = site.people.filter((p) => p.style === 'staff').map((p) => ({ ...p, pinned: true })), fans = site.people.filter((p) => p.style !== 'staff');
    const paths = W.paths.map((l) => ({ points: l.map(([x, y, z]) => ({ x, y, z })), width: 0.6, both: true }));
    for (const g of [
      { id: SYSTEM + ':marshals', count: staff.length, style: 'staff', fixedCount: true, spots: staff },
      { id: SYSTEM + ':fans', count: fans.length, style: 'spectator', fixedCount: true, spots: fans },
      { id: SYSTEM + ':walkers', count: paths.length * (hi ? 5 : 3), style: 'visitor', paths },
    ]) {
      if (!g.count) continue;
      const h = crowds.place({ ...g, owner: 'lookdev', inRaces: true, radius: 200 });
      if (h) undo.push(() => h.release());
    }
  }
  race.root.add(root);

  // Kart shadows move into the deck shader while the karts are on this stretch.
  let blobs: THREE.InstancedMesh | null = null;
  const centre = new THREE.Vector3(...D.p((S0 + S1) / 2, 0));
  const near: { x: number; y: number; z: number; fx: number; fz: number; k: number; d: number }[] = [];
  const karts = (cam: THREE.Vector3) => {
    if (!blobs?.parent) blobs = (race.root.getObjectByName('contactshadow') as THREE.InstancedMesh | undefined) ?? null;
    near.length = 0;
    let others = false;
    if (blobs?.instanceColor) {
      const M = blobs.instanceMatrix.array, C = blobs.instanceColor.array;
      for (let i = 0; i < blobs.count; i++) {
        const o = i * 16, k = C[i * 3];
        if (k <= 0.005 || (M[o] === 0 && M[o + 1] === 0 && M[o + 2] === 0)) continue;
        const x = M[o + 12], y = M[o + 13], z = M[o + 14], d = Math.hypot(x - cam.x, z - cam.z);
        const l = Math.hypot(x - centre.x, z - centre.z) < 200 ? t.locateOn(0, x, y, z, 1440) : null;
        if (l && l.s > S0 + 1 && l.s < S1 - 1 && l.outside < 10) {
          const fl = Math.hypot(M[o + 8], M[o + 10]) || 1;
          near.push({ x, y, z, fx: -M[o + 8] / fl, fz: -M[o + 10] / fl, k, d });
        } else if (d < 60) others = true;
      }
      blobs.visible = others || !near.length;
    }
    near.sort((a, b) => a.d - b.d);
    for (let i = 0; i < KARTS; i++) {
      const k = near[i];
      if (!k) { u.cKartB.value[i].x = 0; continue; }
      const l = t.locateOn(0, k.x, k.y, k.z, 1440), src = D.out(l.s, 1, TRUSS_OUT), dx = k.x - src[0], dz = k.z - src[2], dl = Math.hypot(dx, dz) || 1, th = (0.45 * dl) / TRUSS_H;
      u.cKart.value[i].set(k.x, k.z, k.fx, k.fz); u.cKartB.value[i].set(k.k, k.y, (dx / dl) * th, (dz / dl) * th);
    }
  };
  undo.push(() => { if (blobs) blobs.visible = true; });

  const update = () => {
    const cam = ctx.camera.position, on = THREE.MathUtils.smoothstep(env.night, 0.05, 0.5), inv = 1 / Math.max(0.2, env.baseExposure);
    kit.env.value.set(on, inv, env.time, 0.1);
    cEnv.value.set(on, inv, GAIN, 1);
    root.visible = cam.distanceTo(centre) < 900;
    glow.visible = on > 0.01;
    for (const p of parts) { const b = p.m.geometry.boundingSphere!; p.m.visible = b.center.distanceTo(cam) - b.radius < p.far; }
    karts(cam);
  };
  update();
  return {
    stats: { tris, cut, meshes: root.children.length, lights: lights.length, plants: site.plants.length, people: site.people.length, paths: W.paths.length, texMB: Math.round(kit.bytes / 1e6), loadMs: Math.round(t1 - t0), buildMs: Math.round(performance.now() - t1) },
    update,
    dispose() {
      root.removeFromParent();
      root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      for (const f of undo.splice(0).reverse()) f();
    },
  };
}
