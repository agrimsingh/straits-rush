// Assembles the layered roadside behind the street-race kit.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import { clearanceMask, type Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdsService } from '../../../crowds/api';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { dressMaterial, loadKit, shadeMaterial } from '../../../lookdev/stretch/dress/material';
import { finishDress, occlusionOf } from '../../../lookdev/stretch/realism';
import { inExit } from '../../../lookdev/stretches/meadows/survey';
import { HIDDEN } from '../../../lookdev/stretches/merchant/fronts';
import { SURVEY } from '../../../lookdev/stretches/merchant/plan';
import type { Roads } from '../../../roads/sim/api';
import { SPECIES, addClearance, plant, registry, trunksNear } from '../../../vegetation/core/api';
import { citySite } from '../../host';
import type { Trackside } from '../../types';
import { edgeAt } from '../street-b/layout';
import { handover } from '../street-b/plan';
import { streetfix } from '../streetfix/plan';
import { layVerge } from '../streetfix/verge';
import { ownAtlas } from './atlas';
import { Edge, Out, type Probe, type Strip } from './edge';
import { Housing, addFans, knownFans, type Slot } from './hold';
import { SYSTEM, type Variant } from './plan';
import { Lane, Locator, Raster, readKit } from './site';
import { ROUTES } from './spans';

export interface Built { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

const ss = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);
interface EdgeSpec { s: [number, number]; side: number; kerb: string; width: number; path?: string }

export async function buildRoadside(ctx: WorldContext, race: RaceSession, t: Track, v: Variant): Promise<Built | null> {
  const route = ROUTES[t.data.id], ts = ctx.services.get('trackside') as Trackside | undefined, raceKit = handover.kit;
  if (!route || !ts || !raceKit || !handover.placed.length) return null;
  const t0 = performance.now(), hi = budgetTier(ctx.quality) !== 'medium';
  const host = (id: string) => race.root.getObjectByName(`lookdev-stretch-${id}`);
  const [kit, city, survey] = await Promise.all([loadKit(ctx.renderer, ctx.quality.level), ts.site ?? citySite(ctx, t),
    host('merchant') ? assetIO.tryJson<{ edges: EdgeSpec[]; cars?: number[][] }>(SURVEY) : null]);
  ownAtlas(kit, route.title, route.streets);
  const undo: (() => void)[] = [() => kit.dispose()];
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && (c.id.startsWith('landmark:') || c.id === 'transit'));
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const mask = clearanceMask(t);
  const owner = `it:${SYSTEM}`;
  undo.push(() => ctx.exclusions.removeOwner(owner));

  const y0 = t.sampleAt(0, route.spans[0]!.s0 + 10).pos.y;
  const mat = finishDress(dressMaterial(kit, !hi, false), { floor: y0, wear: 0.9, fill: route.fill, sun: route.sun });
  const sm = shadeMaterial();
  undo.push(() => { mat.dispose(); sm.dispose(); });
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks'; root.userData.noReflection = true;
  const parts: { m: THREE.Mesh; far: number }[] = [];
  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean, far: number) => {
    const me = new THREE.Mesh(geo, m); me.name = name; me.matrixAutoUpdate = false; me.receiveShadow = true;
    me.castShadow = cast && !!ctx.quality.shadows; me.userData.noReflection = true; me.userData.shadowCascades = hi ? 2 : 1;
    root.add(me); parts.push({ m: me, far }); undo.push(() => geo.dispose()); return me;
  };
  const hitAt = (x: number, z: number, y: number) => { const h = roads?.surfaceAt(x, z, y); return h && Math.abs(h.y - y) < 1.2 ? h : null; };
  const wall = (x: number, y: number, z: number) => {
    const b = blds?.buildingAt(x, z, y + 1);
    if (b && !b.excluded && !HIDDEN.includes(b.id)) return true;
    if (!blds && city?.inBuilding?.(x, z, 0)) return true;
    if (inExit(x, z, 1)) return true;
    return cols.some((c) => !!c.wallAt!({ x, y: y + 1, z }, 0.3));
  };

  const fans = crowds ? knownFans(crowds) : [];
  if (host('meadows')) for (const f of handover.fans) fans.push(f.pos);
  const known = new Set(Object.values(ts.layers).flat());
  const taken: ((x: number, y: number, z: number) => boolean)[] = [];
  const housing = new Housing((x, y, z) => taken.some((f) => f(x, y, z)));
  let tris = 0, plants = 0, folk = 0, strips = 0;
  const log: string[] = [];

  for (const span of route.spans) {
    if (span.host && !host(span.host)) continue;
    const reach = span.reach ?? 12, o = new Out(kit.rects, hi);
    const L = new Locator(t, span.s0, span.s1, reach);
    const mid = L.box.getCenter(new THREE.Vector3()), rad = L.box.getSize(new THREE.Vector3()).length() / 2;
    const lanes: Record<number, Lane> = { 1: new Lane(span.s0, span.s1), [-1]: new Lane(span.s0, span.s1) };
    const solid = new Raster(), posts = new Raster();
    const limbs: [number, number, number][] = [];
    readKit(handover.placed, raceKit.modules, L, lanes, posts, limbs);

    // Fixtures that stay. Those near the barrier are posts to build around; deeper ones end the free ground.
    const seen = new Raster();
    const scan = (c: THREE.Object3D) => { const m = c as THREE.Mesh; if (m.isMesh) seen.mesh(m, L.box, y0 + 0.4, y0 + 4.5); };
    for (const k of ['solid', 'detail', 'sign', 'fence', 'feature']) for (const c of ts.layers[k] ?? []) scan(c);
    for (const c of ts.group.children) if (!known.has(c) && !c.name.startsWith('trackside')) c.traverse(scan);
    if (span.host) host(span.host)!.traverse((c) => { if (/structures|meadows-(barrier|props|overhead)/.test(c.name)) scan(c); });
    for (const c of survey?.cars ?? []) solid.disc(c[0]!, c[1]!, 2.2);

    const trunks: [number, number, number][] = [];
    // Mature trees lean and fork a few metres up, so roofs keep well off their trunks.
    const tree = (x: number, z: number, r: number, sp: string, h: number) => {
      trunks.push([x, z, r]);
      const info = SPECIES[sp as keyof typeof SPECIES], k = h / (info?.height || h || 1);
      const wide = sp === 'angsana' || sp === 'rain-tree' || sp === 'hero-spreading-tree';
      limbs.push([x, z, r + (info?.kind === 'palm' ? 0.8 : wide ? Math.min(3.4, 0.7 + (info?.crown ?? 12) * k * 0.16) : 0.5)]);
    };
    for (const q of trunksNear(mid.x, mid.z, rad)) if (Math.abs(q.y - y0) < 5) tree(q.x, q.z, q.radius, q.species, q.height);
    for (const l of registry.plants) for (const p of l) {
      const k = SPECIES[p.species]?.kind;
      if ((k === 'tree' || k === 'palm') && L.box.containsPoint(new THREE.Vector3(p.x, mid.y, p.z)) && !trunks.some((q) => Math.abs(q[0] - p.x) + Math.abs(q[1] - p.z) < 0.5)) tree(p.x, p.z, 0.3, p.species, SPECIES[p.species].height);
    }
    for (const [x, z, r] of trunks) posts.disc(x, z, r + 0.35);
    if (span.host === 'meadows') for (const [x, z, r] of handover.taken) if (r <= 3) posts.disc(x, z, Math.min(r, 1.2));
    for (const a of ts.spectators) if (a.kind === 'stand' && a.s1 > span.s0 && a.s0 < span.s1) for (let s = a.s0 - 4; s < a.s1 + 4; s += 2) for (let e = 2; e < 14; e += 2) {
      const p = t.pointAt(0, s, a.side * (edgeAt(t, s, a.side) + e), 0); solid.disc(p.x, p.z, 1.6);
    }
    for (const p of fans) {
      if (p.x < L.box.min.x || p.x > L.box.max.x || p.z < L.box.min.z || p.z > L.box.max.z) continue;
      const l = L.at(p.x, p.y, p.z); if (!l || Math.abs(l.h) > 2.5) continue;
      lanes[l.side]!.fan(l.s, l.e);
    }
    // The kit's own lines spread back from their front row.
    if (span.host !== 'merchant') for (const a of ts.spectators) if (a.kind === 'line' && a.s1 > span.s0 && a.s0 < span.s1) for (const r of a.rows) {
      const p = r.points[0]!, l = L.at(p.x, p.y, p.z); if (!l) continue;
      for (let k = 0; k < 4; k++) { lanes[l.side]!.fan(l.s + k, l.e + 1, 2); lanes[l.side]!.fan(l.s + k, l.e + 2, 2); }
    }

    const rooms = new Map<number, number>(), dys = new Map<number, number>();
    const spec = (s: number, side: number) => survey?.edges.find((q) => q.side === side && s >= q.s[0] && s <= q.s[1]);
    const P: Probe = {
      room(s, side) {
        const q = Math.round(s), k = q * 2 + (side > 0 ? 1 : 0);
        let d = rooms.get(k);
        if (d === undefined) {
          d = reach; const e0 = edgeAt(t, q, side);
          for (let e = 1; e < reach; e += 0.5) {
            const p = t.pointAt(0, q, side * (e0 + e), 0);
            if (wall(p.x, p.y, p.z) || solid.has(p.x, p.z) || (e > 3.5 && seen.has(p.x, p.z)) || (e > 1.5 && mask.distance(p.x, p.z, 2) < 0.3)) { d = e - 0.5; break; }
          }
          rooms.set(k, d);
        }
        return d;
      },
      dy(s, side, e) {
        if (span.host === 'merchant') { const q = spec(s, side); if (q && e < q.width + (q.path ? 1.8 : 0)) return q.kerb !== 'none' ? 0.16 : 0.01; }
        const q = Math.round(s / 2) * 2, f = Math.round(e), k = (q * 2 + (side > 0 ? 1 : 0)) * 64 + f;
        let d = dys.get(k);
        if (d === undefined) {
          const p = t.pointAt(0, q, side * (edgeAt(t, q, side) + f), 0), h = hitAt(p.x, p.z, p.y);
          d = Math.max(-0.3, Math.min(0.4, Math.max(h ? h.y : ctx.world.groundHeight(p.x, p.z), ts.madeGround?.(p.x, p.z) ?? -Infinity) - p.y));
          dys.set(k, d);
        }
        return d;
      },
      trunk(p) { let d = 99; for (const [x, z, r] of trunks) { const q = Math.hypot(x - p[0], z - p[2]) - r; if (q < d) d = q; } return d; },
      post(p) { return posts.has(p[0], p[2]) || seen.has(p[0], p[2]); },
      sky(p) { for (const [x, z, r] of limbs) if ((x - p[0]) ** 2 + (z - p[2]) ** 2 < r * r) return false; return true; },
    };
    const left = new Edge(t, 1, P, o, lanes[1]!), right = new Edge(t, -1, P, o, lanes[-1]!);
    if (!streetfix.on || !layVerge(span.id, left, right)) span.lay({ L: left, R: right, v });
    left.lift = right.lift = 0;

    // ---- Ground taken.
    const by: Record<number, Strip[]> = { 1: o.strips.filter((q) => q.side > 0), [-1]: o.strips.filter((q) => q.side < 0) };
    const inside = (x: number, y: number, z: number) => {
      const l = L.at(x, y, z);
      return !!l && l.h > -1.5 && l.h < 4 && by[l.side]!.some((q) => l.s > q.a - 0.3 && l.s < q.b + 0.3 && l.e > q.e0 - 0.3 && l.e < q.e1 + 0.3);
    };
    taken.push(inside);
    strips += o.strips.length;
    for (const st of o.strips) {
      log.push(`${st.side > 0 ? 'L' : 'R'}${st.a.toFixed(0)}-${st.b.toFixed(0)}@${st.e0.toFixed(1)}-${st.e1.toFixed(1)}`);
      const E = st.side > 0 ? left : right, path: [number, number][] = [], n = Math.max(1, Math.ceil((st.b - st.a) / 5)), half = (st.e1 - st.e0) / 2;
      for (let i = 0; i <= n; i++) { const p = E.at(st.a + ((st.b - st.a) * i) / n, st.e0 + half); path.push([p[0], p[2]]); }
      const h = addClearance({ corridor: path, halfWidth: half, affects: 'understory', clearGrass: true, margin: 0 }); undo.push(() => h.remove());
      ctx.exclusions.addMask(owner, { corridor: { path, halfWidth: half }, minY: y0 - 1.5, maxY: y0 + 6, appliesTo: ['furniture', 'signs'] });
    }
    for (const l of [...registry.plants]) {
      const kept = l.filter((p) => { const k = SPECIES[p.species]?.kind; return k === 'tree' || k === 'palm' || !inside(p.x, p.y, p.z); });
      if (kept.length === l.length) continue;
      registry.plants.delete(l); registry.plants.add(kept); registry.version++;
      undo.push(() => { registry.plants.delete(kept); registry.plants.add(l); registry.version++; });
    }
    if (o.plants.length) { const h = plant(o.plants); undo.push(() => h.remove()); plants += o.plants.length; }

    // ---- Geometry.
    const b = o.g.b, tone = span.tone ?? 1;
    for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
      if (tone !== 1 && b.a[i + 12] !== 44) for (let k = 8; k < 11; k++) b.a[i + k] = b.a[i + k]! * tone;
      b.a[i + 16] = b.a[i + 16]! + 0.04; b.a[i + 17] = b.a[i + 17]! + 0.04; b.a[i + 18] = b.a[i + 18]! + 0.045;
    }
    if (b.tris) {
      occlusionOf([b], () => y0, { cell: 0.5, reach: 5 }).apply([b], 0.6);
      tris += b.tris;
      mesh(b.geometry(), mat, `${SYSTEM}-${span.id}`, true, 320);
    }
    if (o.shade.b.tris) mesh(o.shade.b.geometry(), sm, `${SYSTEM}-${span.id}-shade`, false, 90).renderOrder = 2;

    // ---- People.
    // Overflow places on open ground just behind what was built.
    for (const E of [left, right]) for (let s = span.s0 + 1; s < span.s1 - 1; s += 0.9) {
      const u = E.lane.used[E.lane.i(s)]!; if (!u) continue;
      for (const e of [u + 0.8, u + 1.6]) {
        if (e > E.room(s) - 0.5 || E.fans(s - 1, s + 1, e - 1, e + 1) || !E.clear(s, e, e + 0.1)) continue;
        const n = o.slots.length; E.slot(s, e, P.dy(s, E.side, e), false); if (o.slots.length > n) o.slots[n]!.spare = true;
      }
    }
    for (const s of o.slots) housing.add(s);
    if (crowds && o.folk.length) {
      const h = crowds.place({ id: `${owner}:${span.id}:folk`, owner: 'tracks', count: o.folk.length, fixedCount: true, style: 'visitor', inRaces: true, radius: 160, spots: o.folk });
      if (h) undo.push(() => h.release());
      folk += o.folk.length;
    }
  }
  let own: Slot[] = [];
  if (crowds) {
    undo.push(housing.attach(crowds, owner));
    own = housing.claim(`${owner}:fans`);
    const off = addFans(crowds, `${owner}:fans`, own); if (off) undo.push(off);
  }

  race.root.add(root);
  const update = (cam: THREE.Camera) => {
    kit.env.value.set(ss(env.night, 0.05, 0.5), 1 / Math.max(0.2, env.baseExposure), env.time, 0.06);
    for (const p of parts) { const b = p.m.geometry.boundingSphere!; p.m.visible = b.center.distanceTo(cam.position) - b.radius < p.far; }
  };
  update(ctx.camera);
  const stats = { variant: v, tris, plants, strips, fans: own.length, folk, meshes: parts.length, buildMs: Math.round(performance.now() - t0),
    get moved() { return housing.moved; }, get lost() { return housing.lost; }, log: ctx.params.raw.has('it.street-c.log') ? log.join(' ') : undefined };
  return { stats, update, dispose() { root.removeFromParent(); for (const f of undo.splice(0).reverse()) f(); } };
}
