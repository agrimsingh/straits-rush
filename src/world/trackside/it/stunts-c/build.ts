import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdHandle, CrowdsService } from '../../../crowds/api';
import type { Stretch } from '../../../lookdev/stretch/build';
import { addClearance } from '../../../vegetation/core/api';
import { Geo } from '../../geo';
import type { Trackside, TracksideCut } from '../../types';
import { bayMode, baySwitches, exposeBay, firstBay, inBay, type Fix as BayFix } from '../bayfix/flag';
import { CLEARED, baySeats } from '../bayfix/seats';
import { firstFix, fixMode, switches, type Fix } from '../riverfix/flag';
import { Batch, type Piece } from '../stunts/batch';
import { carried } from '../stunts/flag';
import { LAND } from '../stunts/kit';
import { promenade } from '../waterfront-landing/beds';
import { RAMP as LANDING, expose as exposeLanding, firstLook, lookOf, switches as landingSwitches, unexpose, type Look as Landing } from '../waterfront-landing/flag';
import { drawAtlas } from './atlas';
import { RAILS, RAMPS, SYSTEM, VARIANTS, type Mode, type Variant } from './flag';
import { Build, LOOKS } from './kit';
import { extendSet, toKit, type Light } from './material';
import { bend, entry, landRamp, waterRail, waterRamp } from './pieces';

/** A region of the main route in route coordinates. */
interface Zone { s0: number; s1: number; d0: number; d1: number; y0: number; y1: number; box: THREE.Box3 }

interface RiverMeta { boats?: [number, number, number][]; bridges?: { c: [number, number]; d: [number, number]; half: number; width: number; skew?: number }[] }

const atlasU = { value: null as unknown as THREE.Texture };

export async function buildSetPieces(ctx: WorldContext, race: RaceSession, t: Track, mode: Mode): Promise<Stretch | null> {
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  // These structures dress the stunt layer's ramps and share its material.
  const host = carried.on ? (ts?.group.getObjectByName('stunts-feature') as THREE.Mesh | undefined) : undefined;
  if (!ts?.cut || !host) return null;
  // The opened river keeps its banks clear of set pieces.
  const fix = mode === 'dev' ? null : fixMode(t.data.id, ctx.params.raw);
  if (fix && fix !== 'dev') return null;
  const t0 = performance.now();
  const D = t.data, id = D.id, hi = budgetTier(ctx.quality) !== 'medium', bay = id === 'skyline-glide';
  const ramps = D.ramps.filter((r) => r.path === 0 && RAMPS[id]?.includes(r.id));
  const rails = D.rails.filter((r) => r.path === 0 && RAILS[id]?.includes(r.name));
  const water = D.water.find((w) => w.path === 0), wy = water?.y ?? 1;
  const night = D.timeOfDay > 18.5 || D.timeOfDay < 6.5;
  const kit = drawAtlas(D.name);
  atlasU.value = kit.atlas;

  const zone = (s0: number, s1: number, d0: number, d1: number, y0 = -1, y1 = 12): Zone => {
    const box = new THREE.Box3();
    for (let s = s0; s <= s1 + 2; s += 2.5) for (const d of [d0, d1]) { const p = t.pointAt(0, Math.min(s, s1), d); box.expandByPoint(new THREE.Vector3(p.x, p.y + y0, p.z)); box.expandByPoint(new THREE.Vector3(p.x, p.y + y1, p.z)); }
    return { s0, s1, d0, d1, y0, y1, box: box.expandByScalar(0.5) };
  };
  const inZone = (zs: Zone[], x: number, y: number, z: number) => {
    for (const q of zs) {
      const b = q.box;
      if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z || y < b.min.y || y > b.max.y) continue;
      const l = t.locateOn(0, x, y, z, (q.s0 + q.s1) / 2);
      if (l.s >= q.s0 && l.s <= q.s1 && l.offset >= q.d0 && l.offset <= q.d1 && y - l.y >= q.y0 && y - l.y <= q.y1) return true;
    }
    return false;
  };
  const union = (zs: Zone[]) => zs.reduce((b, q) => b.union(q.box), new THREE.Box3());
  const edge = (s: number, side: number) => { const q = t.sampleAt(0, s); return q.halfWidth + (side > 0 ? q.shoulderL : q.shoulderR); };
  const beside = (s0: number, s1: number, side: number, e0: number, e1: number, y0 = -1, y1 = 12) => {
    const a = side * (edge((s0 + s1) / 2, side) + e0), b = side * (edge((s0 + s1) / 2, side) + e1);
    return zone(s0, s1, Math.min(a, b), Math.max(a, b), y0, y1);
  };

  // ---- Room beside the course.
  const site = ts.site, blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const river = (D.meta?.river ?? {}) as RiverMeta;
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && c.id.startsWith('landmark:'));
  const marks: { x: number; z: number; r: number }[] = [];
  for (const h of D.hazards) marks.push({ x: h.pos.x, z: h.pos.z, r: (h.motion?.sweep ?? 0) + h.radius + 6 });
  const gl = D.glides[0];
  if (gl && bay) {
    const mark = (s: number, side: number) => { const p = t.pointAt(0, s, side * (t.sampleAt(0, s).halfWidth + 5)); marks.push({ x: p.x, z: p.z, r: 5 }); };
    for (const side of [1, -1]) mark(gl.s1 + 70, side);
    for (const c of D.corners) if (!c.path && c.s0 > gl.s1 + 150) mark(c.apex, -c.dir);
  }
  const blocked = (x: number, z: number, y: number, wet: boolean) => {
    if (wet) {
      if (site?.waterAt) { const w = site.waterAt(x, z); if (w === null || Math.abs(w - y) > 0.6) return true; }
      if (site?.inBuilding?.(x, z, 0.5)) return true;
      if (site?.deckAt && [3, 6, 10].some((h) => site.deckAt!(x, z, y + h) !== null)) return true;
      for (const [bx, bz, h] of river.boats ?? []) {
        const fx = -Math.sin(h), fz = -Math.cos(h), a = (x - bx) * fx + (z - bz) * fz, b = (x - bx) * fz - (z - bz) * fx;
        if (Math.abs(a) < 8 && Math.abs(b) < 2.8) return true;
      }
      for (const b of river.bridges ?? []) {
        const rx = x - b.c[0], rz = z - b.c[1], across = rz * b.d[0] - rx * b.d[1], along = rx * b.d[0] + rz * b.d[1] - (b.skew ?? 0) * across;
        if (Math.abs(across) < b.width / 2 + 5 && Math.abs(along) < b.half + 15) return true;
      }
      return marks.some((m) => Math.hypot(m.x - x, m.z - z) < m.r);
    }
    const b = blds?.buildingAt(x, z, y + 1.5);
    if (b && !b.excluded) return true;
    if (!blds && site?.inBuilding?.(x, z, 0.3)) return true;
    if (site?.waterAt && site.waterAt(x, z) !== null) return true;
    return cols.some((c) => !!c.wallAt!({ x, y: y + 1.5, z }, 0.3));
  };
  // Course samples on a coarse grid, to keep structures off branches and other legs of the route.
  const grid = new Map<number, typeof D.paths[0]['samples']>(), cell = (x: number, z: number) => (Math.floor(x / 32) + 512) * 1024 + Math.floor(z / 32) + 512;
  for (const p of D.paths) for (const q of p.samples) if (q.solid) { const k = cell(q.pos.x, q.pos.z); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(q); }
  const onCourse = (x: number, y: number, z: number, s: number) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get(cell(x + i * 32, z + j * 32)) ?? []) {
      if ((q.path === 0 && Math.abs(q.s - s) < 40) || Math.abs(q.pos.y - y) > 8) continue;
      const r = q.halfWidth + Math.max(q.shoulderL, q.shoulderR) + 2;
      if ((q.pos.x - x) ** 2 + (q.pos.z - z) ** 2 < r * r) return true;
    }
    return false;
  };
  const cache = new Map<number, number>();
  const room = (s: number, side: number) => {
    const k = Math.round(s) * 2 + (side > 0 ? 1 : 0); let v = cache.get(k);
    if (v !== undefined) return v;
    const q = t.sampleAt(0, Math.round(s)), wet = q.kind === 'water', e = edge(s, side);
    v = 0;
    const open = wet && !(side > 0 ? q.wallL : q.wallR);
    if (!open && q.style !== 'underpass') {
      v = wet && bay ? 24 : 14;
      const max = v;
      for (let o = 0.5; o < max; o += 0.75) {
        const p = t.pointAt(0, Math.round(s), side * (e + o));
        if (onCourse(p.x, p.y, p.z, s) || blocked(p.x, p.z, p.y, wet)) { v = Math.max(0, o - 0.75); break; }
      }
    }
    cache.set(k, v); return v;
  };

  // On Cross Street the right side leads the eye to a chevron board and a distance board, so it stays open.
  const kept: [number, number, number][] = id === 'chinatown-sprint' ? [[240, 298, -1], [310, 340, -1]] : [];

  // ---- Assemble.
  const noCrowd = ctx.params.raw.get('it.stunts-c.crowd') === '0';
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks';
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const street: Light[] = night ? ts.lights.map((l) => ({ p: [l.position.x, l.position.y, l.position.z], r: Math.min(30, l.range), k: 0.6 })) : [];
  const patched = new Set<THREE.Material>();
  const material = () => {
    const m = host.material as THREE.Material;
    if (!patched.has(m)) { patched.add(m); extendSet(m, atlasU); }
    return m;
  };

  interface Live { grown?: () => (() => void)[]; batch: Batch; cuts: TracksideCut[]; K: Build; tris: number; off: (() => void)[]; people: CrowdHandle[] }
  const builds = new Map<string, Live>();
  const quiet = mode === 'dev' ? null : bayMode(id, ctx.params.raw);
  let bayFix: BayFix | null = firstBay(quiet);
  const landing = mode === 'dev' ? null : lookOf(id, ctx.params.raw);
  let shore: Landing | null = firstLook(landing);
  const make = (v: Variant): Live => {
    const K = new Build(t, LOOKS[v], kit.rects, hi, night, room, (x, z) => ctx.world.groundHeight(x, z));
    // Platforms moor outside the stunt layer's floating edge.
    K.gap = bay ? 3.3 : 2.7;
    K.kept = kept.slice();
    for (const r of ramps) {
      const q = t.sampleAt(0, r.s - 0.5);
      if (r.width >= q.halfWidth * 2 - 0.5) K.kept.push([r.s - 4, r.s + 3, 1], [r.s - 4, r.s + 3, -1]);
    }
    // The open bay has no other spectators, and bringing the crowd renderer in there costs several milliseconds.
    const afloat = bay && !hi;
    let grown: Live['grown'];
    ramps.forEach((r, i) => {
      if (t.sampleAt(0, r.s - 0.5).kind === 'water') { K.baked = afloat; if (!(bayFix && inBay(r.s))) waterRamp(K, r, i); }
      else if (shore && r.id === LANDING) { K.baked = false; grown = promenade(K, r, shore, crowds, (c) => ts.cut!(c)); }
      else { K.baked = false; landRamp(K, r, i); }
    });
    K.baked = afloat;
    for (const r of rails) waterRail(K, r);
    if (water && bayFix) { baySeats(K, bayFix, ramps.filter((r) => inBay(r.s)), water); K.baked = afloat; }
    else if (water) {
      const bends = D.corners.filter((c) => c.path === 0 && c.turnDeg > 40 && c.apex > water.s0 + 60 && c.apex < water.s1 - 40);
      bends.forEach((c, i) => bend(K, c.apex + 34, -c.dir, i));
      if (bay) entry(K, water.s0 + 100);
    }
    if (noCrowd) { K.people.length = 0; for (const p of K.pieces) p.figs = []; }

    let tris = 0;
    const lights = [...street, ...K.lamps];
    const pieces: Piece[] = K.pieces.filter((p) => p.g.b.tris).map((p, i) => {
      const near = new Geo(), far = new Geo(), w = p.wet ? wy : LAND, seed = (i % 7) * 1.3;
      const a = p.g.b.a, ls = lights.filter((l) => Math.hypot(l.p[0] - a[0], l.p[2] - a[2]) < l.r + 40);
      for (const out of [near, far]) toKit(p.g.b, out, w, seed, ls);
      toKit(p.fine.b, near, w, seed, ls);
      if (p.figs.length) { toKit(K.figures(p, true).b, near, w, seed, ls); toKit(K.figures(p, false).b, far, w, seed, ls); }
      tris += near.idx.length / 3;
      return { near, far };
    });
    const batch = new Batch(pieces, material(), hi ? 140 : 90, 600), mesh = batch.mesh;
    mesh.name = `${SYSTEM}-body`; mesh.matrixAutoUpdate = false; mesh.receiveShadow = host.receiveShadow; mesh.renderOrder = host.renderOrder;
    mesh.userData.bake = { exclude: true };
    mesh.castShadow = hi && !!ctx.quality.shadows && !night;
    if (!hi || !water) mesh.userData.noReflection = true;

    const taken = [...K.taken, ...(bayFix ? CLEARED : [])].flatMap(([a, b, sd]) => {
      if (t.sampleAt(0, (a + b) / 2).kind !== 'water') return [beside(a, b, sd, 1.0, 8, -1, 10)];
      const out: Zone[] = [];
      for (let s = a - 4; s < b + 4; s += 6) out.push(beside(s, Math.min(b + 4, s + 6), sd, K.gap - 0.6, 16, -1.5, 8));
      return out;
    });
    const cuts: TracksideCut[] = [];
    if (taken.length) cuts.push({ layers: ['feature', 'fx', 'detail', 'decal', 'solid', 'sign'], box: union(taken), hit: (x, y, z) => inZone(taken, x, y, z) });
    const L: Live = { grown, batch, cuts, K, tris, off: [], people: [] };
    builds.set(`${v}:${bayFix}:${shore}`, L); return L;
  };

  let cur: Live | null = null;
  const cam = new THREE.Vector3();
  const update = (c: THREE.Camera) => {
    if (!cur) return;
    root.visible = ts.isLayerVisible('feature');
    cur.batch.mesh.material = material();
    cur.batch.update(c.getWorldPosition(cam));
  };
  const hide = () => {
    if (!cur) return;
    cur.off.splice(0).reverse().forEach((f) => f());
    for (const p of cur.people) p.setVisible ? p.setVisible(false) : p.release();
    if (cur.people.some((p) => !p.setVisible)) cur.people = [];
    cur.batch.mesh.removeFromParent(); cur = null;
  };
  const show = (v: string) => {
    hide();
    if (!(VARIANTS as readonly string[]).includes(v)) return { v: '0' };
    const L = builds.get(`${v}:${bayFix}:${shore}`) ?? make(v as Variant);
    cur = L; root.add(L.batch.mesh);
    for (const c of L.cuts) L.off.push(ts.cut!(c));
    if (L.grown) L.off.push(...L.grown());
    for (const ring of L.K.clear) { const c = addClearance({ polygon: ring }); L.off.push(() => c.remove()); }
    if (crowds && L.K.people.length) {
      if (L.people.length) L.people.forEach((p) => p.setVisible!(true));
      else { const h = crowds.place({ id: shore ? `${SYSTEM}:${v}:${shore}` : `${SYSTEM}:${v}`, owner: 'tracks', count: L.K.people.length, style: 'spectator', inRaces: true, radius: hi ? 200 : 140, spots: L.K.people }); if (h) L.people.push(h); }
    }
    update(ctx.camera);
    return { v, tris: L.tris, meshes: 1, people: L.K.people.length, baked: L.K.pieces.reduce((n, p) => n + p.figs.length, 0), taken: L.K.taken.map((q) => q.map(Math.round).join(':')).join(' ') };
  };
  race.root.add(root);
  const stats = show(firstFix(fix) ? '0' : mode === 'dev' ? VARIANTS[0] : mode);
  if (fix === 'dev') switches.set('stunts-c', (f: Fix | null) => { const r = show(f ? '0' : mode) as { tris?: number; people?: number }; return { tris: r.tris ?? 0, people: r.people ?? 0 }; });
  if (landing === 'dev') { landingSwitches.set('stunts-c', (l) => { shore = l; return show(mode); }); exposeLanding(); }
  if (quiet === 'dev') { baySwitches.set('stunts-c', (f) => { bayFix = f; return show(mode); }); exposeBay(); }
  const win = window as unknown as Record<string, unknown>;
  const info = { ...stats, buildMs: Math.round(performance.now() - t0) };
  win.__stuntsC = mode === 'dev' ? { ...info, show, crowd: (on: boolean) => cur?.people.forEach((p) => p.setVisible?.(on)), room: (a: number, b: number) => { const o: string[] = []; for (let s = a; s <= b; s += 5) o.push(`${s}:${room(s, 1).toFixed(1)}/${room(s, -1).toFixed(1)}`); return o.join(' '); } } : info;
  return {
    stats: info, update,
    dispose() {
      hide(); root.removeFromParent(); delete win.__stuntsC; if (fix === 'dev') switches.delete('stunts-c'); if (quiet === 'dev') baySwitches.delete('stunts-c'); if (landing === 'dev') unexpose('stunts-c');
      for (const L of builds.values()) { L.people.forEach((p) => p.release()); L.batch.mesh.geometry.dispose(); }
      kit.atlas.dispose();
    },
  };
}
