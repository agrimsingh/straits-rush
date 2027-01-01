// Assembles the corner set pieces of a route.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import { clearanceMask, type Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { dressMaterial, shadeMaterial, type Kit } from '../../../lookdev/stretch/dress/material';
import { finishDress, occlusionOf } from '../../../lookdev/stretch/realism';
import { inExit } from '../../../lookdev/stretches/meadows/survey';
import { HIDDEN } from '../../../lookdev/stretches/merchant/fronts';
import { SURVEY } from '../../../lookdev/stretches/merchant/plan';
import type { Roads } from '../../../roads/sim/api';
import { SPECIES, addClearance, plant, registry, trunksNear, type PlantSpec } from '../../../vegetation/core/api';
import { cutTriangles } from '../../cut';
import { citySite } from '../../host';
import type { Trackside } from '../../types';
import { SITE, type Look } from '../straits-corner/flag';
import { lowCorner } from '../straits-corner/low';
import { edgeAt } from '../street-b/layout';
import { handover } from '../street-b/plan';
import { Locator, Raster } from '../street-c/site';
import { begin as beginCommerce, finish as finishCommerce } from '../commerce-corner/live';
import { paintAtlas } from './atlas';
import { seatCrowd } from './crowd';
import { Corner, inPlot, type Ground } from './layout';
import { Yard, type Plot } from './parts';
import { SYSTEM, type Variant } from './plan';
import { ROUTES } from './sites';

export interface Built { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

/** Kit modules that give way where a set piece stands. */
const LOOSE = new Set(['fence', 'crowd', 'flag', 'mast', 'cabinet', 'stack1', 'cone', 'sandbag', 'boardhi', 'bleacher']);
/** Dressing of authored stretches that gives way. */
const GIVES = /^(hokien-(all|\d+)|it-street-c-.*)$/;
/** Dressing of other layers that stays. */
const STAYS = /structures|merchant-race|meadows-(barrier|props|overhead)/;

export async function buildCorners(ctx: WorldContext, race: RaceSession, t: Track, v: Variant, open: Look | null = null): Promise<Built | null> {
  const route = ROUTES[t.data.id], ts = ctx.services.get('trackside') as Trackside | undefined;
  if (!route || !ts?.cut) return null;
  const t0 = performance.now(), hi = budgetTier(ctx.quality) !== 'medium';
  beginCommerce(ctx.params.raw);
  // Kept for rebuilds, with any arguments other corner fixes add. Read here, since minifiers may inline the callee.
  const given = Array.from(arguments) as Parameters<typeof buildCorners>;
  const host = (id: string) => race.root.getObjectByName(`lookdev-stretch-${id}`);
  const [tex, city, survey] = await Promise.all([loadHeroTextures(ctx.renderer, ctx.quality.level), ts.site ?? citySite(ctx, t),
    host('merchant') ? assetIO.tryJson<{ cars?: number[][] }>(SURVEY) : null]);
  const all = t.data.corners.filter((c) => c.path === 0 && c.turnDeg > 40);
  const sites = route.sites.map((s) => ({ ...s, c: all.find((c) => s.at > c.s0 && s.at < c.s1)! })).filter((s) => s.c);
  const { t: atlas, rects } = paintAtlas(route.title, sites.map((s) => s.turn)), noise = noiseTexture();
  const kit: Kit = { tex, atlas, rects: {}, noise, grain: noise, env: { value: new THREE.Vector4(0, 0.3, 0, 0.1) }, tune: { value: new THREE.Vector4(1, 1, 1, 0) }, bytes: 0, dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); } };
  const undo: (() => void)[] = [() => kit.dispose()];
  const y0 = t.sampleAt(0, sites[0]!.at).pos.y;
  const mat = finishDress(dressMaterial(kit, !hi, false), { floor: y0, wear: 1.0, fill: route.fill, sun: route.sun }), sm = shadeMaterial();
  undo.push(() => { mat.dispose(); sm.dispose(); });

  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && (c.id.startsWith('landmark:') || c.id === 'transit'));
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const mask = clearanceMask(t), owner = `it:${SYSTEM}`;
  undo.push(() => ctx.exclusions.removeOwner(owner));
  const wall = (x: number, y: number, z: number) => {
    const b = blds?.buildingAt(x, z, y + 1);
    if (b && !b.excluded && !HIDDEN.includes(b.id)) return true;
    if (!blds && city?.inBuilding?.(x, z, 0)) return true;
    if (inExit(x, z, 3)) return true;
    if ((city?.waterAt?.(x, z) ?? null) !== null) return true;
    return cols.some((c) => !!c.wallAt!({ x, y: y + 1, z }, 0.3));
  };
  const known = new Set(Object.values(ts.layers).flat());
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks'; root.userData.noReflection = true;
  const parts: { m: THREE.Mesh; far: number }[] = [];
  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean, far: number) => {
    const me = new THREE.Mesh(geo, m); me.name = name; me.matrixAutoUpdate = false; me.receiveShadow = true;
    me.castShadow = cast && !!ctx.quality.shadows; me.userData.noReflection = true; me.userData.shadowCascades = hi ? 2 : 1;
    root.add(me); parts.push({ m: me, far }); undo.push(() => geo.dispose()); return me;
  };

  const taken: { box: THREE.Box3; plots: Plot[]; y: number }[] = [];
  const inside = (x: number, y: number, z: number, pad = 0.3, low = pad) => {
    for (const q of taken) if (x > q.box.min.x && x < q.box.max.x && z > q.box.min.z && z < q.box.max.z && y > q.y - 2 && y < q.y + 12) for (const p of q.plots) if (inPlot(p, x, z, p.tall ? pad : low)) return true;
    return false;
  };
  const people: CrowdSpot[] = [], log: string[] = [];
  let tris = 0;
  const grown: PlantSpec[] = [];

  sites.forEach((S, n) => {
    const c = S.c, side = -c.dir, a = c.s0 - 30, b = c.s1 + 20;
    const L = new Locator(t, a, b, 26), mid = L.box.getCenter(new THREE.Vector3()), rad = L.box.getSize(new THREE.Vector3()).length() / 2;
    const yb = t.sampleAt(0, S.at).pos.y;
    const solid = new Raster(), cues: [number, number][] = [];
    const scan = (o: THREE.Object3D) => { const m = o as THREE.Mesh; if (m.isMesh) solid.mesh(m, L.box, yb + 0.5, yb + 5); };
    for (const o of ts.layers.feature ?? []) scan(o);
    for (const o of ts.group.children) if (!known.has(o) && !o.name.startsWith('trackside')) o.traverse(scan);
    for (const id of ['merchant', 'meadows']) host(id)?.traverse((o) => { if (STAYS.test(o.name)) scan(o); });
    for (const o of race.root.children) if (o.name.startsWith('roads-it:')) o.traverse((m) => { if (!/shade|foliage/.test(m.name)) scan(m); });
    for (const q of survey?.cars ?? []) solid.disc(q[0]!, q[1]!, 2.4);
    for (const [x, z, r] of handover.taken) if (r > 1) solid.disc(x, z, Math.min(r, 3));
    const kitHere = handover.placed.filter((it) => it.at > a - 10 && it.at < b + 10);
    if (kitHere.length) for (const it of kitHere) {
      if (it.m === 'chevron' || it.m === 'dist') cues.push([it.x, it.z]);
      else if (it.m === 'trussleg') solid.disc(it.x, it.z, 1.5);
    }
    else for (const f of ts.footprints ?? []) if (f.kind === 'sign' && L.box.containsPoint(new THREE.Vector3(f.x, mid.y, f.z))) cues.push([f.x, f.z]);
    for (const f of ts.footprints ?? []) if (f.kind === 'lamp' && f.x > L.box.min.x && f.x < L.box.max.x && f.z > L.box.min.z && f.z < L.box.max.z) solid.disc(f.x, f.z, 0.5);
    for (const st of ts.spectators) if (st.kind === 'stand' && st.s1 > a && st.s0 < b) for (let s = st.s0 - 3; s < st.s1 + 3; s += 2) for (let e = 3; e < 18; e += 2) {
      const p = t.pointAt(0, s, st.side * (edgeAt(t, s, st.side) + e), 0); solid.disc(p.x, p.z, 1.8);
    }
    const trunks: [number, number, number][] = trunksNear(mid.x, mid.z, rad).filter((q) => Math.abs(q.y - yb) < 5).map((q) => [q.x, q.z, q.radius]);
    for (const l of registry.plants) for (const p of l) {
      const k = SPECIES[p.species]?.kind;
      if ((k === 'tree' || k === 'palm') && p.x > L.box.min.x && p.x < L.box.max.x && p.z > L.box.min.z && p.z < L.box.max.z) trunks.push([p.x, p.z, 0.35]);
    }
    const near = (l: readonly (readonly number[])[], x: number, z: number) => { let d = 99; for (const q of l) { const e = Math.hypot(q[0]! - x, q[1]! - z) - (q[2] ?? 0); if (e < d) d = e; } return d; };
    const G: Ground = {
      solid: (x, y, z) => solid.has(x, z) || wall(x, y, z) || near(cues, x, z) < 1.6,
      off: (x, z) => mask.distance(x, z, 6),
      y: (x, z, y) => {
        const h = roads?.surfaceAt(x, z, y), g = Math.max(h && Math.abs(h.y - y) < 1.2 ? h.y : ctx.world.groundHeight(x, z), ts.madeGround?.(x, z) ?? -Infinity);
        return y + Math.max(-0.3, Math.min(0.4, g - y));
      },
      trunk: (x, z) => near(trunks, x, z),
      cue: (x, z, r) => near(cues, x, z) < r,
    };
    const Y = new Yard(rects, hi, 700 + n * 31, c.dir > 0, S.k);
    const C = new Corner(t, Y, G, c.s0, c.s1, side, 't' + n);
    if (open && S.id === SITE) grown.push(...lowCorner(C, open)); else S.lay(C, v);
    log.push(`${S.id}: ${C.log.join(' ')}`);
    const buf = Y.g.b;
    if (!buf.tris) return;
    for (let i = 0; i < buf.n * STRIDE; i += STRIDE) { buf.a[i + 16] = buf.a[i + 16]! + 0.05; buf.a[i + 17] = buf.a[i + 17]! + 0.05; buf.a[i + 18] = buf.a[i + 18]! + 0.055; }
    occlusionOf([buf], () => yb, { cell: 0.5, reach: 5 }).apply([buf], 0.6);
    tris += buf.tris;
    const m = mesh(buf.geometry(), mat, `${SYSTEM}-${S.id}`, true, 380);
    if (Y.shade.b.tris) mesh(Y.shade.b.geometry(), sm, `${SYSTEM}-${S.id}-shade`, false, 110).renderOrder = 2;
    people.push(...Y.people);
    const box = m.geometry.boundingBox!.clone().expandByScalar(2), plots = [...Y.plots];
    taken.push({ box, plots, y: yb });

    // What stood on this ground gives way.
    const hit = (x: number, y: number, z: number) => inside(x, y, z, 0.2);
    undo.push(ts.cut!({ layers: ['solid', 'detail', 'fence', 'fx'], box, hit: (x, y, z) => hit(x, y, z) && mask.distance(x, z, 2) > 0.6 }));
    race.root.traverse((o) => {
      const q = o as THREE.Mesh;
      if (!q.isMesh || !GIVES.test(q.name)) return;
      const r = cutTriangles(q.geometry, { layers: [], box, hit: (x, y, z) => hit(x, y, z) && mask.distance(x, z, 2) > 0.75 });
      if (r) undo.push(r.undo);
    });
    Y.plots.forEach((q, i) => {
      const ring = [[q.x0, q.z1], [q.x1, q.z1], [q.x1, q.z0], [q.x0, q.z0]].map(([x, z]): [number, number] => { const p = q.f.p(x!, 0, z!); return [p[0], p[2]]; });
      const cl = addClearance({ polygon: ring, yMin: yb - 4, yMax: yb + 14, affects: q.tall ? 'all' : 'understory', clearGrass: false, margin: 0.3 }); undo.push(() => cl.remove());
      ctx.exclusions.addMask(owner, { ring, minY: yb - 2, maxY: yb + 8, appliesTo: ['furniture', 'signs'] });
      if (crowds) undo.push(crowds.suppress(`${owner}:${S.id}:${i}`, { ring }));
    });
  });

  if (handover.hide) undo.push(handover.hide((it) => LOOSE.has(it.m) && inside(it.x, it.y, it.z, it.m === 'fence' ? 1.6 : 0.8)));
  for (const l of [...registry.plants]) {
    const kept = l.filter((p) => !inside(p.x, p.y, p.z, 0.3));
    if (kept.length === l.length) continue;
    registry.plants.delete(l); registry.plants.add(kept); registry.version++;
    undo.push(() => { registry.plants.delete(kept); registry.plants.add(l); registry.version++; });
  }
  if (grown.length) { const h = plant(grown); undo.push(() => h.remove()); }
  if (crowds && taken.length) undo.push(seatCrowd(crowds, open ? `${owner}:fans:${open}` : `${owner}:fans`, people, (x, y, z) => inside(x, y, z, 0.4, 0.2)));

  race.root.add(root);
  const update = (cam: THREE.Camera) => {
    kit.env.value.set(THREE.MathUtils.smoothstep(env.night, 0.05, 0.5), 1 / Math.max(0.2, env.baseExposure), env.time, route.bounce);
    for (const p of parts) { const s = p.m.geometry.boundingSphere!; p.m.visible = s.center.distanceTo(cam.position) - s.radius < p.far; }
  };
  update(ctx.camera);
  return finishCommerce({
    stats: { variant: v, tris, fans: people.length, meshes: parts.length, buildMs: Math.round(performance.now() - t0), log: log.join(' | ') },
    update, dispose() { root.removeFromParent(); for (const f of undo.splice(0).reverse()) f(); },
  }, undo, () => buildCorners(...given));
}
