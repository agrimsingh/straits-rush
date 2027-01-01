// Swaps the rooftop barriers, rail and glide cues of skyline-glide for the race kit.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import { cutTriangles } from '../../cut';
import type { Trackside, TracksideCut } from '../../types';
import { bayMode, baySwitches, exposeBay, firstBay } from '../bayfix/flag';
import type { Kit } from '../street-b/kit';
import type { Shade } from '../street-b/layout';
import { kitMaterial } from '../street-b/material';
import { layDeck } from './deck';
import { Pen, type V3 } from './geo';
import { layLanding } from './landing';
import { LENT, SYSTEM, VARIANTS, lent, type Variant } from './plan';
import { withSigns } from './signs';
import { Site, type World } from './site';
import { laySky } from './sky';

export interface Built { stats: Record<string, unknown>; show(v: string): Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

interface Part { box: THREE.Box3; reach: number; limit: number; near: [number, number]; far: [number, number]; state: number }
/** One draw holding every chunk of a kind, each at the level its distance asks for. */
interface Batch { mesh: THREE.Mesh; parts: Part[]; full: Uint32Array }
interface Build { root: THREE.Group; batches: Batch[]; tris: number; ms: number }

export function build(ctx: WorldContext, race: RaceSession, t: Track, mode: Variant | 'dev', base: Kit): Built | null {
  const ts = ctx.services.get('trackside') as Trackside | undefined, d = t.data;
  const tr = d.transfers[0], gl = d.glides[0];
  if (!ts?.cut || !tr || !gl) return null;
  const hi = budgetTier(ctx.quality) !== 'medium', dev = mode === 'dev';
  const { kit, dispose: dropSigns } = withSigns(base);
  const { material, tune } = kitMaterial(kit.atlas, kit.rects.wear!);
  // Contact shade borrows the route's own shade material, so the kit adds no shader program.
  const sm = (ts.layers.decal?.find((o) => o.name.startsWith('trackside-shade')) as THREE.Mesh | undefined)?.material as THREE.Material | undefined;
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks'; root.userData.noReflection = true;
  race.root.add(root);

  const P = (s: number, o = 0): V3 => { const p = t.pointAt(0, s, o); return [p.x, p.y, p.z]; };
  const boxOf = (a: number, b: number, pad: number) => { const q = new THREE.Box3(); for (let s = a; s < b + 10; s += 10) q.expandByPoint(new THREE.Vector3(...P(Math.min(s, b)))); return q.expandByScalar(pad); };
  const site = ts.site, lend = lent.lend;
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && c.id.startsWith('landmark:'));
  const wet = (x: number, z: number) => (site?.waterAt ? site.waterAt(x, z) !== null : true);
  const quiet = dev ? null : bayMode(d.id, ctx.params.raw);
  const world: World = {
    shared: !!lend, clear: !!firstBay(quiet),
    ground: (x, z) => { const w = site?.waterAt?.(x, z); return w ?? ctx.world.groundHeight(x, z) + (site?.roofAt?.(x, z) ?? 0); },
    afloat: (x, z, r) => {
      const y = site?.waterAt?.(x, z) ?? 1;
      if (![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([i, j]) => wet(x + i!, z + j!))) return false;
      if (site?.inBuilding?.(x, z, r) || (site?.deckAt?.(x, z, y + 4) ?? null) !== null) return false;
      return !cols.some((c) => !!c.wallAt!({ x, y: y + 1, z }, r));
    },
  };

  // ---- what this kit replaces
  const cuts: TracksideCut[] = [], own: { g: THREE.BufferGeometry; c: TracksideCut }[] = [], hide: THREE.Object3D[] = [];
  const deckY = P(tr.s1 + 20)[1];
  const dbox = boxOf(tr.s1, gl.s0 - 1, 40); dbox.min.y = deckY - 5; dbox.max.y = deckY + 20;
  const onDeck = (x: number, y: number, z: number) => (y > deckY - 3 && y < deckY + 17 ? t.locateOn(0, x, y, z) : null);
  cuts.push({ layers: ['solid', 'detail', 'sign', 'fence'], box: dbox, hit: (x, y, z) => { const l = onDeck(x, y, z); return !!l && l.s > tr.s1 - 1 && l.s < gl.s0 + 1; } });
  const rails = d.rails.filter((r) => r.path === 0 && r.s0 > tr.s1 && r.s1 < gl.s0), lip = d.ramps.find((r) => r.glide && r.path === 0);
  cuts.push({
    layers: ['feature', 'fx'], box: dbox,
    hit: (x, y, z) => {
      const l = onDeck(x, y, z); if (!l) return false;
      if (lip && l.s > lip.s - lip.length - 0.5 && l.s < lip.s + 1.5) return true;
      return rails.some((r) => l.s > r.s0 - 4 && l.s < r.s1 + 1 && Math.abs(l.offset - r.offset) < (l.s < r.s0 + 4 && y < l.y + 0.2 ? 3.2 : 0.8));
    },
  });

  // Glide rings, guide lights, updraft and landing beacons.
  const abox = boxOf(gl.s0, gl.s1 + 10, 60); abox.min.y = -5; abox.max.y = deckY + 40;
  const nearRing = (x: number, y: number, z: number, k: number) => gl.rings.some((r) => (r.pos.x - x) ** 2 + (r.pos.y - y) ** 2 + (r.pos.z - z) ** 2 < (r.radius + k) ** 2);
  const guides: V3[] = [];
  for (let s = gl.s0 + 25; s < gl.s1 - 10; s += 30) for (const sg of [-1, 1]) { const p = P(s, sg * Math.min(gl.halfWidth, 22)); p[1] = gl.flightY + gl.flightSlope * (s - gl.s0); guides.push(p); }
  const nearGuide = (x: number, y: number, z: number) => guides.some((p) => Math.abs(p[0] - x) < 1 && Math.abs(p[1] - y) < 1 && Math.abs(p[2] - z) < 1);
  const inLift = (x: number, y: number, z: number) => gl.updrafts.some((u) => y > u.bottom - 2.5 && y < u.top + 1 && Math.hypot(x - u.x, z - u.z) < u.radius * 1.1 + 2.5);
  const q = t.sampleAt(0, gl.landing0 + 3);
  const beacons = [1, -1].map((sg) => P(gl.landing0 + 3, sg * (q.halfWidth + (sg > 0 ? q.shoulderL : q.shoulderR) + 1)));
  const nearBeacon = (x: number, y: number, z: number) => beacons.some((p) => Math.abs(p[0] - x) < 1.4 && Math.abs(p[2] - z) < 1.4 && y > p[1] - 1.5 && y < p[1] + 31);
  cuts.push({ layers: ['feature', 'fx'], box: abox, hit: (x, y, z) => nearGuide(x, y, z) || nearRing(x, y, z, 3) || inLift(x, y, z) || nearBeacon(x, y, z) });

  // Bespoke set pieces: leap gate, ring frames, airships and route arrows.
  const pieces = ts.group.getObjectByName('skyline-setpieces');
  const ships: V3[] = [];
  for (const [fr, sg, h] of [[0.54, 1, -6], [0.44, -1, 16]] as const) { const s = gl.s0 + fr * (gl.s1 - gl.s0), p = P(s, sg * (gl.halfWidth + 26)); p[1] = gl.flightY + gl.flightSlope * (s - gl.s0) + h; ships.push(p); }
  const all = abox.clone().union(dbox).expandByScalar(40);
  const pieceCut: TracksideCut = {
    box: all, layers: [],
    hit: (x, y, z) => {
      const l = onDeck(x, y, z);
      if (l && l.s > gl.s0 - 40 && l.s < gl.s0 && Math.abs(l.offset) < 20) return true;
      return nearRing(x, y, z, 4.5) || ships.some((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < 20);
    },
  };
  pieces?.traverse((o) => {
    const m = o as THREE.Mesh;
    if ((o as THREE.InstancedMesh).isInstancedMesh) hide.push(o); else if (m.isMesh) own.push({ g: m.geometry, c: pieceCut });
  });

  let undo: (() => void)[] | null = null;
  const retire = (on: boolean) => {
    if (on === !!undo) return;
    for (const o of hide) o.visible = !on;
    if (!on) { for (const f of undo!.splice(0).reverse()) f(); undo = null; return; }
    undo = cuts.map((c) => ts.cut!(c));
    for (const { g, c } of own) { const r = cutTriangles(g, c); if (r) undo.push(r.undo); }
  };

  // ---- builds
  const sets = new Map<string, Build>();
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean, to: THREE.Object3D) => {
    const me = new THREE.Mesh(g, m); me.name = `${SYSTEM}-${name}`; me.matrixAutoUpdate = false; me.receiveShadow = m === material;
    me.castShadow = cast && !!ctx.quality.shadows; me.userData.noReflection = true; me.userData.shadowCascades = hi ? 3 : 2; me.userData.bake = { exclude: true };
    to.add(me); return me;
  };
  const make = (v: Variant): Build => {
    const t0 = performance.now(), S = new Site(t, kit, v, world);
    layDeck(S); laySky(S); layLanding(S);
    const g = new THREE.Group(); root.add(g);
    const batches: Batch[] = [], pt = new THREE.Vector3();
    let tris = 0;
    for (const cast of [true, false]) {
      const pen = new Pen(kit, false), parts: Part[] = [];
      const take = (p: Pen, box: THREE.Box3): [number, number] => {
        p.bake();
        for (let i = 0; i < p.P.length; i += 3) box.expandByPoint(pt.set(p.P[i]!, p.P[i + 1]!, p.P[i + 2]!));
        const at = pen.I.length; pen.append(p); return [at, p.I.length];
      };
      for (const c of S.chunks.values()) {
        if (c.cast !== cast) continue;
        // Tethers reach the ground, so distance is judged from the far level's upper body.
        const box = new THREE.Box3(), far = take(c.far, box), near = take(c.near, new THREE.Box3());
        if (!far[1] && !near[1]) continue;
        if (!cast && box.max.y - box.min.y > 60 && box.max.x - box.min.x < 80 && box.max.z - box.min.z < 80) box.min.y = box.max.y - 50;
        tris += near[1] / 3;
        parts.push({ box, near, far, reach: c.reach * (hi ? 1.8 : 1), limit: c.limit * (hi ? 1.5 : 1), state: -1 });
      }
      const geo = pen.geometry(); if (!geo) continue;
      const full = Uint32Array.from(geo.index!.array as ArrayLike<number>);
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(full.length), 1).setUsage(THREE.DynamicDrawUsage));
      geo.setDrawRange(0, 0);
      const me = mesh(geo, material, cast ? 'deck' : 'sky', cast, g); me.frustumCulled = false;
      batches.push({ mesh: me, parts, full });
    }
    const sg = sm ? shadeGeometry(S.shades) : null;
    if (sg) mesh(sg, sm!, 'shade', false, g).renderOrder = 2;
    const set = { root: g, batches, tris, ms: Math.round(performance.now() - t0) };
    sets.set(`${v}:${world.clear}`, set); return set;
  };
  let cur: Build | null = null;
  const update = (cam: THREE.Camera) => {
    if (!cur) return;
    tune.value.w = 1 / Math.max(0.2, env.baseExposure);
    for (const b of cur.batches) {
      let changed = false;
      for (const p of b.parts) {
        const dist = p.box.distanceToPoint(cam.position), state = dist < p.reach ? 2 : dist < p.limit ? 1 : 0;
        if (state !== p.state) { p.state = state; changed = true; }
      }
      if (!changed) continue;
      const geo = b.mesh.geometry, I = geo.index!, dst = I.array as Uint32Array;
      let n = 0;
      for (const p of b.parts) { if (!p.state) continue; const [at, len] = p.state === 2 ? p.near : p.far; dst.set(b.full.subarray(at, at + len), n); n += len; }
      I.clearUpdateRanges(); I.addUpdateRange(0, Math.max(1, n)); I.needsUpdate = true;
      geo.setDrawRange(0, n); b.mesh.visible = n > 0;
    }
  };
  const show = (v: string) => {
    const want = (VARIANTS as readonly string[]).includes(v) ? (v as Variant) : null;
    cur = want ? sets.get(`${want}:${world.clear}`) ?? make(want) : null;
    for (const s of sets.values()) s.root.visible = s === cur;
    retire(!!cur);
    lend?.(want ? LENT : []);
    update(ctx.camera);
    return cur ? { v, shared: !!lend, tris: cur.tris, shade: !!sm, ms: cur.ms, drawn: cur.batches.reduce((a, b) => a + b.mesh.geometry.drawRange.count / 3, 0) } : { v: '0' };
  };
  const stats = show(dev ? VARIANTS[0] : mode);
  if (quiet === 'dev') { baySwitches.set('leap-c', (f) => { world.clear = !!f; return show(mode); }); exposeBay(); }
  return {
    stats, show, update,
    dispose() {
      retire(false); lend?.([]); if (quiet === 'dev') baySwitches.delete('leap-c');
      root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      root.removeFromParent(); material.dispose(); dropSigns();
    },
  };
}

/** Contact shade in the layout of the route's shade material: soft discs and strips, strength scaled to its peak of 0.55. */
function shadeGeometry(list: Shade[]): THREE.BufferGeometry | null {
  const P: number[] = [], U: number[] = [], M: number[] = [], I: number[] = [];
  for (const { pts, nrm, hw, a, round } of list) {
    const base = P.length / 3, n = pts.length;
    pts.forEach((p, i) => {
      const [nx, nz] = nrm[i]!, along = round ? i - 1 : 0, k = (!round && (i === 0 || i === n - 1) ? a * 0.6 : a) / 0.55;
      for (const s of [-1, 1]) { P.push(p[0] + nx * hw * s, p[1] + 0.04, p[2] + nz * hw * s); U.push(s, along); M.push(4, 1, 1, k); }
    });
    for (let i = 1; i < n; i++) {
      const q = base + i * 2, o = (q - 2) * 3;
      const ax = P[o + 3]! - P[o]!, az = P[o + 5]! - P[o + 2]!, bx = P[o + 6]! - P[o]!, bz = P[o + 8]! - P[o + 2]!;
      // The material draws front faces only.
      if (az * bx - ax * bz > 0) I.push(q - 2, q - 1, q, q - 1, q + 1, q);
      else I.push(q - 2, q, q - 1, q - 1, q, q + 1);
    }
  }
  if (!I.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(M, 4));
  g.setIndex(I); g.computeBoundingSphere();
  return g;
}
