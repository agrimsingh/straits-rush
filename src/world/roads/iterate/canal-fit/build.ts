// Installs the fitted streetscape beside South Canal Road, South Bridge Road and Upper Hokien Street on river-run.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import type { V } from '../../../lookdev/stretch/dress/geo';
import { dressMaterial, shadeMaterial, type Kit } from '../../../lookdev/stretch/dress/material';
import { LightField, Route } from '../../../lookdev/stretch/dress/site';
import { finishDress, occlusionOf } from '../../../lookdev/stretch/realism';
import { cornerMode } from '../../../lookdev/mm/furama-corner/flag';
import { fitHook, footway } from '../../../lookdev/stretches/hokien/plan';
import { modeOf as crestOf } from '../../../trackside/it/southbridge-crest/flag';
import { CrestHost, OLD, crestBuilds } from '../../../trackside/it/southbridge-crest/host';
import { handover } from '../../../trackside/it/street-b/plan';
import { Lane, Locator, Raster, readKit, type Loc } from '../../../trackside/it/street-c/site';
import { CANAL, ROUTES, Side as Roadside, type Lay } from '../../../trackside/it/street-c/spans';
import { LAYS, type VergeSide } from '../../../trackside/it/streetfix/verge';
import type { Trackside } from '../../../trackside/types';
import { PLANS } from '../../../vegetation/avenue/plan';
import { SPECIES, addClearance, registry, trunksNear, type PlantSpec } from '../../../vegetation/core/api';
import { denseWanted } from '../../../vegetation/dense/gate';
import type { DenseLayout } from '../../../vegetation/dense/types';
import { VERGE_PACK, vergeHook, vergeLook } from '../../../vegetation/dense/verges/look';
import handPlan from '../../../vegetation/handfit/plans/river-run.json';
import type { Roads } from '../../sim/api';
import { loadFitKit } from './atlas';
import { houseCrowd } from './crowd';
import { canal, chulia, crest, hokien } from './layout';
import { TRACK, type Variant } from './plan';
import { Edge, Fit, type World, type Zone } from './site';

const OWNER = 'roads-it:canal-fit';
const WALK = 0.17;
export interface Live { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }
const ss = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);
const near = (l: [number, number, number][], x: number, z: number, r: number) => l.some(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 < (q + r) ** 2);
const tall = (sp: string) => { const k = SPECIES[sp as keyof typeof SPECIES]?.kind; return k === 'tree' || k === 'palm'; };
const inside = (zones: Zone[], l: Loc) => zones.some((q) => q.side === l.side && l.s > q.s0 && l.s < q.s1 && l.e > q.e0 && l.e < q.e1);

/** What was settled before the authored stretches were built. */
interface Claim { kit: Kit; v: Variant; street: Fit | null; moved: number; added: number; roadside: boolean; undo: (() => void)[] }
let claim: Claim | null = null;

export function release() {
  if (!claim) return;
  for (const u of claim.undo.splice(0).reverse()) u();
  claim = null;
}

/** The generic roadside keeps its stands behind the start crowd and hands the rest over. */
function roadside(c: Lay) {
  const L = new Roadside(c.L, CANAL, false), R = new Roadside(c.R, CANAL, false);
  L.stand(12, 26); L.feature(27, 40);
  R.terrace(12, 24, { tiers: 2 }); R.stand(28, 50, { tiers: 3 }); R.terrace(51, 59, { tiers: 2 });
}

/** Behind the open railings the roadside keeps its onlookers at the start and before the bend, and hands the rest over. */
function openRoadside(L: VergeSide, R: VergeSide) {
  L.fans(12, 26, 3, 4, true); L.fans(27, 40, 3, 4, true);
  R.fans(12, 24, 3, 4); R.fans(28, 50, 3, 4, true); R.fans(51, 59, 2, 4);
  R.fans(84, 94, 3, 0, true);
}

/** Trunks of the hand-fitted planting, which arrives after this streetscape is built. */
function handTrunks(): [number, number, number][] {
  const out: [number, number, number][] = [], p = handPlan.plants;
  for (let i = 0; i + 8 <= p.length; i += 8) if (tall(handPlan.species[p[i]!]!)) out.push([p[i + 2]!, p[i + 4]!, p[i + 5]! > 12 ? 0.6 : 0.35]);
  return out;
}

/** Runs before the authored stretches, so they hand over what this streetscape rebuilds. */
export async function prepare(ctx: WorldContext, t: Track, v: Variant) {
  release();
  const { raw, without } = ctx.params;
  // The beds are drawn by the roadside clump kit.
  if (!denseWanted(raw) || !vergeLook(raw.get('verges'), TRACK) || without.has('vegetation-verges') || without.has('vegetation') || !(await assetIO.has(VERGE_PACK).catch(() => false))) return;
  const kit = await loadFitKit(ctx.renderer, ctx.quality.level), hi = budgetTier(ctx.quality) !== 'medium';
  const c: Claim = (claim = { kit, v, street: null, moved: 0, added: 0, roadside: false, undo: [() => kit.dispose()] });

  const span = ROUTES[TRACK]?.spans.find((q) => q.id === 'canal');
  if (span) {
    const was = span.lay;
    span.lay = (l) => { if (l.v !== 'promenade') { was(l); return; } roadside(l); c.roadside = true; };
    c.undo.push(() => { span.lay = was; });
    const open = LAYS.canal;
    if (open) {
      LAYS.canal = (L, R) => { openRoadside(L, R); c.roadside = true; };
      c.undo.push(() => { LAYS.canal = open; });
    }
  }

  fitHook.bare = !!cornerMode(raw);
  fitHook.on = {
    plant(specs) {
      const R = new Route(t, 246, 540), y0 = R.p(460, 0)[1];
      const loc = (x: number, z: number): Loc => { const l = t.locateOn(0, x, y0, z, Math.hypot(x - R.p(460, 0)[0], z - R.p(460, 0)[2]) < 100 ? 460 : 260), side = l.offset > 0 ? 1 : -1; return { s: l.s, side, e: Math.abs(l.offset) - R.edge(l.s, side), h: 0 }; };
      const trunks: [number, number, number][] = [];
      const kept: PlantSpec[] = [];
      for (const p of specs) {
        const [x, , z] = p.position as V, l = loc(x, z);
        if (tall(p.species)) { kept.push(p); trunks.push([x, z, 0.35]); continue; }
        if ((l.side > 0 && l.s > 440 && l.s < 496) || (l.side < 0 && ((l.s > 457 && l.s < 513) || l.s < 289))) continue;
        kept.push(p);
      }
      // Race cues and lamps of the stretch.
      const cues: [number, number, number][] = ([[441, 1, 0.9], [475, 1, 0.9], [444, 1, 0.9], [460, 1, 0.9], [475, -1, 0.9], [454, -1, 0.75], [494, -1, 0.75], [492, -1, 1.3], [500, -1, 0.9], [508, -1, 0.9], [272, -1, 0.9]] as const)
        .map(([s, sd, e]) => { const p = R.out(s, sd, e); return [p[0], p[2], 0.3]; });
      const f = new Fit(R, kit.rects, hi, {
        ground: (_x, _z, s, side) => y0 + (footway(s, side) ? WALK : 0),
        solid: () => false, taken: (x, z, r) => near(cues, x, z, r), trunk: (x, z, r) => near(trunks, x, z, r),
      }, v, 'h');
      hokien(f);
      specs.splice(0, specs.length, ...kept);
      c.street = f;
    },
    settle(people, clear) {
      const f = c.street; if (!f) return;
      const R = f.route, y0 = R.p(460, 0)[1], mid = R.p(465, 0), first = R.p(278, 0);
      for (const s of f.spots) if (s.by === 'h') s.by = undefined;
      const spots = f.spots.filter((s) => s.y > y0 + 0.8 || clear(s.x, s.z));
      for (const q of people) {
        const { x, y, z } = q.pos;
        const early = Math.hypot(x - first[0], z - first[2]) < 30;
        if (q.style === 'staff' || y > y0 + 0.8 || (!early && Math.hypot(x - mid[0], z - mid[2]) > 60)) continue;
        const l = t.locateOn(0, x, y0, z, early ? 278 : 460), side = l.offset > 0 ? 1 : -1, at = { s: l.s, side, e: Math.abs(l.offset) - R.edge(l.s, side), h: 0 };
        if (!inside(f.busyGround, at) && !near(f.fixed, x, z, 0.2)) continue;
        let best = null, bd = 30 * 30;
        for (const s of spots) { if (s.by || s.side !== side) continue; const d = (s.x - x) ** 2 + (s.z - z) ** 2 + (s.own ? 150 : 0); if (d < bd) { bd = d; best = s; } }
        if (!best) continue;
        best.by = 'h'; c.moved++;
        q.pos = { x: best.x, y: best.y, z: best.z }; q.heading = best.h;
      }
      for (const s of spots) if (s.own && !s.by) { c.added++; people.push({ pos: { x: s.x, y: s.y, z: s.z }, heading: s.h, pose: 'watch', style: 'spectator' } as CrowdSpot); }
    },
  };
  c.undo.push(() => { fitHook.on = null; fitHook.bare = false; });
}

export async function buildCanalFit(ctx: WorldContext, race: RaceSession, t: Track): Promise<Live | null> {
  const c = claim, ts = ctx.services.get<Trackside>('trackside');
  if (!c || !ts) return null;
  const t0 = performance.now(), { kit, v } = c, hi = budgetTier(ctx.quality) !== 'medium';
  const undo: (() => void)[] = [];
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const cols = [...(ctx.world.colliders ?? [])].filter((q) => q.wallAt && (q.id.startsWith('landmark:') || q.id === 'transit'));
  const y0 = t.pointAt(0, 60, 0).y;
  const root = new THREE.Group(); root.name = OWNER; root.userData.perfLayer = 'roads';

  const ground = (x: number, z: number, s: number, side: number) => {
    if (c.street && s > 246 && s < 540) return y0 + (footway(s, side) ? WALK : 0);
    const h = roads?.surfaceAt(x, z, y0), g = h && Math.abs(h.y - y0) < 1 ? h.y : ctx.world.groundHeight(x, z);
    return Math.max(y0 - 0.3, Math.min(y0 + 0.4, Math.max(g, ts.madeGround?.(x, z) ?? -Infinity)));
  };
  const solid = (x: number, z: number) => {
    const b = blds?.buildingAt(x, z, y0 + 1);
    return (!!b && !b.excluded) || cols.some((q) => !!q.wallAt!({ x, y: y0 + 1, z }, 0.3));
  };

  const parts: { f: Fit; L: Locator }[] = [];
  const make = (a: number, b: number, tag: string, lay: (f: Fit) => void) => {
    const L = new Locator(t, a, b, 26), lanes: Record<number, Lane> = { 1: new Lane(a, b), [-1]: new Lane(a, b) }, posts = new Raster();
    if (handover.kit) readKit(handover.placed, handover.kit.modules, L, lanes, posts);
    const fixed: [number, number, number][] = [];
    for (const p of ts.edgeCover?.posts ?? []) { const l = L.at(p.x, y0, p.z); if (l && l.s > 182 && l.s < 246) fixed.push([p.x, p.z, Math.min(0.6, p.r)]); }
    const mid = L.box.getCenter(new THREE.Vector3()), rad = L.box.getSize(new THREE.Vector3()).length() / 2;
    const trunks: [number, number, number][] = trunksNear(mid.x, mid.z, rad).filter((q) => Math.abs(q.y - y0) < 3).map((q) => [q.x, q.z, Math.max(0.3, q.radius)]);
    for (const l of registry.plants) for (const p of l) if (p.y < y0 + 3 && tall(p.species) && Math.hypot(p.x - mid.x, p.z - mid.z) < rad && !near(trunks, p.x, p.z, 0.2)) trunks.push([p.x, p.z, 0.35]);
    if (a < 300 && ctx.params.raw.get('handfit') !== '0' && !ctx.params.without.has('vegetation-handfit')) trunks.push(...handTrunks());
    const w: World = {
      ground, solid, taken: (x, z, r) => posts.has(x, z) || near(fixed, x, z, r), trunk: (x, z, r) => near(trunks, x, z, r),
    };
    const f = new Fit(new Edge(t, a, b), kit.rects, hi, w, v, tag);
    lay(f);
    parts.push({ f, L });
  };
  const low = crestOf(ctx.params.raw.get('it.southbridge-crest'));
  // Lookups take the first part that covers a point, so the crossing goes ahead of the longer one.
  if (low) for (const [tag, lay] of crestBuilds(low, crest)) make(183, 260, tag, lay);
  make(0, 280, 'c', (f) => { if (c.roadside) canal(f); if (!low) crest(f); });
  make(1880, 2085, 'r', chulia);

  // ---- The restored avenue keeps its trees and gives its beds over.
  const plan = PLANS[TRACK];
  if (plan) {
    PLANS[TRACK] = plan.map((p) => (p.id === 'canal' ? { id: p.id, rows: p.rows.map((r) => (r.side > 0 && r.s0 > 1990 ? { ...r, lift: 0.5 } : r)) } : p));
    undo.push(() => { PLANS[TRACK] = plan; });
  }
  const fits = [...parts.map((p) => p.f), ...(c.street ? [c.street] : [])];
  const host = low ? new CrestHost(low, root, ts, parts[0]!.L) : null;
  const dropped: string[] = [];
  const relay = (l: DenseLayout): DenseLayout => {
    // Beds before OCBC Centre give way; those behind the crowd opposite stay.
    const mine = (b: DenseLayout['beds'][number]) => b.s > 1950 && b.s < 2086 && b.id.includes('L');
    for (const b of l.beds) if (mine(b)) dropped.push(b.id);
    return { ...l, beds: [...l.beds.filter((b) => !mine(b)), ...fits.flatMap((f) => f.beds)] };
  };
  const prevRelay = vergeHook.relay;
  vergeHook.relay = relay;
  undo.push(() => { if (vergeHook.relay === relay) vergeHook.relay = prevRelay; });

  // ---- What gives way.
  undo.push(() => ctx.exclusions.removeOwner(OWNER));
  const find = (x: number, y: number, z: number) => {
    if (Math.abs(y - y0) > 3.5) return null;
    for (const p of parts) { if (p.f.tag === OLD) continue; const l = p.L.at(x, y, z); if (l) return { f: p.f, l }; }
    return null;
  };
  for (const { f } of parts) {
    if (f.tag === OLD) continue;
    for (const m of f.masks) ctx.exclusions.addMask(OWNER, { ring: m.ring, appliesTo: m.what, minY: y0 - 2, maxY: y0 + 12 });
    // Strips of this form tell the hand-fitted planting that the ground is built on.
    for (const q of f.clear) for (let s = q.s0; s < q.s1; s += 20) {
      const e = Math.min(q.s1, s + 20), half = (q.e1 - q.e0) / 2, n = Math.max(1, Math.ceil((e - s) / 4)), path: [number, number][] = [];
      for (let i = 0; i <= n; i++) { const p = f.route.out(s + ((e - s) * i) / n, q.side, q.e0 + half); path.push([p[0], p[2]]); }
      const h = addClearance({ corridor: path, halfWidth: half, affects: 'understory', clearGrass: true, margin: 0, yMin: y0 - 2, yMax: y0 + 5 });
      undo.push(() => h.remove());
    }
  }
  for (const l of [...registry.plants]) {
    const kept = l.filter((p) => { if (tall(p.species)) return true; const q = find(p.x, p.y, p.z); return !q || !inside(q.f.clear, q.l); });
    if (kept.length === l.length) continue;
    registry.plants.delete(l); registry.plants.add(kept); registry.version++;
    undo.push(() => { registry.plants.delete(kept); registry.plants.add(l); registry.version++; });
  }

  // ---- Meshes.
  const mat = finishDress(dressMaterial(kit, !hi, false), { floor: y0, wear: 0.8, fill: 1.0, sun: 1.0 }), sm = shadeMaterial();
  undo.push(() => { mat.dispose(); sm.dispose(); });
  const meshes: THREE.Mesh[] = [];
  let tris = 0;
  for (const f of fits) {
    const b = f.pen.b, into = host?.parent(f) ?? root;
    if (!b.tris) continue;
    new LightField(f.lamps, [0.05, 0.05, 0.055]).bake(b);
    occlusionOf([b], () => y0, { cell: 0.5, reach: 5 }).apply([b], 0.5);
    tris += b.tris;
    const g = b.geometry(), m = new THREE.Mesh(g, mat);
    m.name = `canal-fit-${f.tag}`; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = !!ctx.quality.shadows;
    m.userData.shadowCascades = hi ? 3 : 2; m.userData.noReflection = true;
    into.add(m); meshes.push(m); undo.push(() => g.dispose());
    if (f.shade.b.tris) {
      const sg = f.shade.b.geometry(), s = new THREE.Mesh(sg, sm);
      s.name = `canal-fit-${f.tag}-shade`; s.renderOrder = 2; s.matrixAutoUpdate = false;
      into.add(s); meshes.push(s); undo.push(() => sg.dispose());
    }
  }

  // ---- People.
  const crowds = ctx.services.get<CrowdsService>('crowds');
  const taken = (x: number, y: number, z: number) => {
    const q = find(x, y, z);
    return q && (inside(q.f.busyGround, q.l) || near(q.f.fixed, x, z, 0.2)) ? q.l : null;
  };
  const crowd = !crowds ? null : host ? host.crowd(crowds, OWNER, parts.map((p) => p.f), taken) : houseCrowd(crowds, OWNER, parts.flatMap((p) => p.f.spots), taken);
  if (host) undo.push(host.start());
  else if (crowd) undo.push(() => crowd.dispose());
  race.root.add(root);

  const update = (cam: THREE.Camera) => {
    kit.env.value.set(ss(env.night, 0.05, 0.5), 1 / Math.max(0.2, env.baseExposure), env.time, 0.05);
    for (const m of meshes) { const b = m.geometry.boundingSphere!; m.visible = b.center.distanceTo(cam.position) - b.radius < 320; }
  };
  update(ctx.camera);
  return {
    stats: { v, tris, beds: fits.reduce((n, f) => n + f.beds.length, 0), dropped, crowd: crowd?.stats, moved: c.moved, added: c.added, roadside: c.roadside, placed: Object.fromEntries(fits.map((f) => [f.tag, f.placed])), buildMs: Math.round(performance.now() - t0) },
    update,
    dispose() { root.removeFromParent(); for (const u of undo.splice(0).reverse()) u(); },
  };
}
