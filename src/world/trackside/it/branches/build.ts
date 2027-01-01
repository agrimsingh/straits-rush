// Assembles the branch dressing and retires what it replaces.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { addClearance, plant, trunksNear } from '../../../vegetation/core/api';
import type { Ctx } from '../../ctx';
import { cutTriangles } from '../../cut';
import type { Geo, V3 } from '../../geo';
import { SPONSORS } from '../../themes';
import type { Trackside, TracksideCut } from '../../types';
import { APART, nose } from '../cecil-rails/flag';
import { paintArt } from '../leap/art';
import { Batch, type Piece } from '../stunts/batch';
import { paintSigns, type Label, type Signs } from './art';
import { canRehouse, rehouse } from './crowd';
import { SCOPE, SYSTEM, VARIANTS, type Variant } from './flag';
import { Works, type Lamp } from './kit';
import { PLANS } from './plans';
import { SHIFT, branchShader, type Glow } from './shader';
import { Branch, boxOf, type Surround } from './site';

interface RoadsLike { surfaceAt?(x: number, z: number, y?: number): { y: number } | null; isOnRoad?(x: number, z: number, y?: number, margin?: number): boolean }
type Kind = 'solid' | 'sign' | 'fence' | 'shade' | 'decal' | 'fx';
const PREFIX: Record<Kind, string[]> = { solid: ['trackside-feature', 'trackside-solid'], sign: ['trackside-sign'], fence: ['trackside-fence', 'trackside-hero-fence'], shade: ['trackside-shade'], decal: ['trackside-decal'], fx: ['trackside-fx'] };

/** What one branch contributes. */
export interface Dressing {
  label: Label;
  cuts: TracksideCut[];
  /** Cuts in meshes outside the kit, found under an object of this name. */
  own?: { root: string; cut: TracksideCut }[];
  build(w: Works): void;
}
export interface Plan { glow: Glow | null; fill?: number; dress: Record<string, (B: Branch) => Dressing> }

export interface Live { stats: Record<string, unknown>; show(v: string): Record<string, unknown>; update(): void; dispose(): void; survey?(): string[] }
interface Built { root: THREE.Group; batches: { b: Batch; k: Kind; apart?: boolean }[]; claim: (on: boolean) => void; stats: Record<string, unknown> }

/** Collapse triangles of a mesh that may have no index. */
function cutAny(g: THREE.BufferGeometry, c: TracksideCut): (() => void) | null {
  if (g.index) return cutTriangles(g, c)?.undo ?? null;
  const P = g.attributes.position as THREE.BufferAttribute | undefined;
  if (!P) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = c.box;
  if (!g.boundingBox!.intersectsBox(b)) return null;
  const A = P.array as Float32Array, gone: number[] = [];
  for (let i = 0; i + 8 < A.length; i += 9) {
    const x = (A[i]! + A[i + 3]! + A[i + 6]!) / 3, z = (A[i + 2]! + A[i + 5]! + A[i + 8]!) / 3;
    if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue;
    const y = (A[i + 1]! + A[i + 4]! + A[i + 7]!) / 3;
    if (y < b.min.y || y > b.max.y || !c.hit(x, y, z, i / 3, g)) continue;
    gone.push(i, A[i + 3]!, A[i + 4]!, A[i + 5]!, A[i + 6]!, A[i + 7]!, A[i + 8]!);
    for (let k = 3; k < 9; k++) A[i + k] = A[i + (k % 3)]!;
  }
  if (!gone.length) return null;
  P.needsUpdate = true;
  return () => { for (let j = 0; j < gone.length; j += 7) for (let k = 0; k < 6; k++) A[gone[j]! + 3 + k] = gone[j + 1 + k]!; P.needsUpdate = true; };
}

/** Ground taken by the geometry of other layers inside a box, on a one-metre grid. */
function occupancy(roots: THREE.Object3D[], boxes: THREE.Box3[], floor: (x: number, z: number) => number) {
  const cells = new Set<number>(), key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192, v = new THREE.Vector3(), bb = new THREE.Box3(), M = new THREE.Matrix4();
  const mark = (x: number, y: number, z: number) => {
    for (const b of boxes) if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) {
      const k = key(Math.floor(x), Math.floor(z));
      if (cells.has(k)) return;
      const h = y - floor(x, z);
      if (h > 0.35 && h < 5) cells.add(k);
      return;
    }
  };
  const visit = (o: THREE.Object3D) => {
    if (/foliage|terrain|ground|road$|leaves|cards|banks|shade|shadow|caster|fx|decal|contact/i.test(o.name)) return;
    for (const c of o.children) visit(c);
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes.position) return;
    const g = m.geometry, inst = m as THREE.InstancedMesh;
    if (inst.isInstancedMesh) {
      for (let i = 0; i < inst.count; i++) { inst.getMatrixAt(i, M); v.setFromMatrixPosition(M).applyMatrix4(m.matrixWorld); mark(v.x, v.y + 1, v.z); }
      return;
    }
    if (!g.boundingBox) g.computeBoundingBox();
    bb.copy(g.boundingBox!).applyMatrix4(m.matrixWorld);
    if (!boxes.some((b) => b.intersectsBox(bb))) return;
    const P = g.attributes.position!, I = g.index, n = I ? I.count : P.count, e = m.matrixWorld.elements;
    for (let i = 0; i < n; i += 3) {
      const a = I ? I.getX(i) : i;
      if (I && I.getX(i + 1) === a) continue;
      const x = P.getX(a), y = P.getY(a), z = P.getZ(a);
      mark(e[0]! * x + e[4]! * y + e[8]! * z + e[12]!, e[1]! * x + e[5]! * y + e[9]! * z + e[13]!, e[2]! * x + e[6]! * y + e[10]! * z + e[14]!);
    }
  };
  for (const r of roots) visit(r);
  return (x: number, z: number, r: number) => {
    for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) if (cells.has(key(i, j))) return true;
    return false;
  };
}

export function build(ctx: WorldContext, race: RaceSession, t: Track, kit: Trackside, K: Ctx, mode: Variant | 'dev'): Live {
  const id = t.data.id, plan = PLANS[id]!, hi = K.tier >= 2, night = !!plan.glow;
  const find = (pre: string[]) => { for (const p of pre) for (const l of Object.values(kit.layers)) for (const o of l) if (o.name.startsWith(p) && (o as THREE.Mesh).isMesh) return o as THREE.Mesh; return null; };
  const src = Object.fromEntries((Object.keys(PREFIX) as Kind[]).map((k) => [k, find(PREFIX[k])])) as Record<Kind, THREE.Mesh | null>;
  if (!src.solid) throw new Error('no kit material');

  const roads = ctx.world.services.get('roads') as RoadsLike | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const crowds = ctx.services.get<CrowdsService>('crowds');
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && c.id.startsWith('landmark:'));
  const paths = K.paths.filter((p) => p?.p.branch && SCOPE[id]!.includes(p.p.id));
  const boxes = paths.map((p) => boxOf(p.p.samples.filter((_, i) => i % 4 === 0).map((q): V3 => [q.pos.x, q.pos.y, q.pos.z]), 30, 10, 20));
  const inside = (x: number, z: number) => boxes.some((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z);
  const ground = (x: number, z: number, near: number) => {
    const made = kit.madeGround?.(x, z) ?? -Infinity;
    if (made > -Infinity) return made;
    const h = roads?.surfaceAt?.(x, z, near);
    return h && Math.abs(h.y - near) < 2 ? h.y : ctx.world.groundHeight(x, z);
  };
  const water = (x: number, z: number) => kit.site?.waterAt?.(x, z) ?? null;
  race.root.updateMatrixWorld(true);
  const others = [...race.root.children.filter((o) => o !== kit.group && /^(lookdev|roads-it|it-|tracks-it)/.test(o.name)), ...kit.group.children.filter((o) => (!o.name.startsWith('trackside-') || o.name.startsWith('trackside-stunts')) && o.name !== SYSTEM && (o as THREE.Group).isGroup)];
  const busy = occupancy(others, boxes, (x, z) => water(x, z) ?? ground(x, z, boxes[0]!.min.y + 10));

  const people: { x: number; z: number }[] = [];
  for (const a of kit.spectators) for (const r of a.rows) for (const p of r.points) if (inside(p.x, p.z)) people.push(p);
  for (const o of kit.group.children) for (const s of (o.userData.fans ?? []) as CrowdSpot[]) if (inside(s.pos.x, s.pos.z)) people.push(s.pos);
  for (const a of t.data.spectators ?? []) for (const p of a.points) if (inside(p.x, p.z)) people.push(p);
  // Onlookers other layers placed, read the way the garden edges read them.
  type Def = { id: string; spots?: readonly CrowdSpot[]; parent?: unknown };
  const sim = (window as unknown as { __crowds?: { sim?: { fans?: { defs?(): Iterable<Def>; sets?: Map<string, { n: number; x: Float32Array; z: Float32Array }> }; groups?: ({ def: Def } | null)[] } } }).__crowds?.sim;
  const add = (x: number, z: number) => { if (inside(x, z)) people.push({ x, z }); };
  for (const d of [...(sim?.fans?.defs?.() ?? []), ...(sim?.groups ?? []).flatMap((g) => (g ? [g.def] : []))]) {
    const set = sim?.fans?.sets?.get(d.id);
    if (set) for (let i = 0; i < set.n; i++) add(set.x[i]!, set.z[i]!);
    else if (!d.parent) for (const q of d.spots ?? []) add(q.pos.x, q.pos.z);
  }
  const trunks = paths.flatMap((p) => { const m = t.pointAt(p.p.index, p.p.length / 2); return trunksNear(m.x, m.z, p.p.length / 2 + 30).map((q) => ({ x: q.x, y: q.y, z: q.z, r: q.radius + 0.6 })); });

  // Moored boats are instanced and move between levels of detail, so their berths come from the track.
  for (const [x, z, h] of (K.track.meta?.river as { boats?: [number, number, number][] } | undefined)?.boats ?? []) if (inside(x, z)) for (const k of [-6, 0, 6]) trunks.push({ x: x - Math.sin(h) * k, y: water(x, z) ?? 0, z: z - Math.cos(h) * k, r: 3.5 });

  const env: Surround = {
    ground, water, busy, trunks, people,
    blocked(x, y, z, r) {
      if (kit.site?.inBuilding?.(x, z, r)) return true;
      const b = blds?.buildingAt(x, z, y + 1);
      return (!!b && !b.excluded) || cols.some((c) => !!c.wallAt!({ x, y: y + 1, z }, Math.max(0.3, r)));
    },
    onRoad: (x, z, r) => !!roads?.isOnRoad?.(x, z, undefined, r),
    has: (name) => !!race.root.getObjectByName(name),
  };
  const sites = paths.map((p) => new Branch(t, K, p, env));
  const parts = sites.map((s) => plan.dress[s.id]!(s));
  const leap = id === 'skyline-glide';
  const signs: Signs = paintSigns(K.atlas, parts.map((p) => p.label), leap ? 604 : 0, K.meta.sponsors?.length ? K.meta.sponsors : SPONSORS, leap ? paintArt(K.atlas) : undefined);

  const patched = new Set<THREE.Material>();
  const patch = (m: THREE.Material) => {
    if (patched.has(m)) return; patched.add(m);
    extendMaterial(m, { id: `it-branches:${id}`, order: 2030, apply: (s) => { s.fragmentShader = branchShader(s.fragmentShader, plan.glow); } });
  };

  let retired: (() => void)[] | null = null;
  const retire = (on: boolean) => {
    if (on === !!retired) return;
    if (!on) { for (const f of retired!.reverse()) f(); retired = null; return; }
    const undo: (() => void)[] = (retired = []);
    for (const p of parts) {
      for (const c of p.cuts) undo.push(kit.cut!(c));
      for (const o of p.own ?? []) race.root.getObjectByName(o.root)?.traverse((n) => {
        const m = n as THREE.Mesh;
        if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
        const r = cutAny(m.geometry, o.cut); if (r) undo.push(r);
      });
    }
  };

  const sets = new Map<string, Built>();
  const make = (v: Variant): Built => {
    const t0 = performance.now();
    const w = new Works(v, signs, hi, night);
    w.fill = plan.fill ?? 0;
    parts.forEach((p, i) => { sites[i]!.reset(); p.build(w); });
    const root = new THREE.Group(); root.name = `${SYSTEM}-${v}`;
    const batches: Built['batches'] = [];
    let tris = 0, far = 0;
    const groups: Record<Kind, Piece[]> = { solid: [], sign: [], fence: [], shade: [], decal: [{ near: w.decal }], fx: [{ near: w.fx }] };
    const lamps: Lamp[] = night ? [...w.lamps, ...K.lamps.filter((l) => inside(l.p[0], l.p[2])).map((l) => ({ p: l.p, r: l.r, k: l.k * 0.5 }))] : K.lamps;
    const apart: Piece[] = [];
    for (const [key, p] of w.parts) {
      for (const g of [p.near, p.far]) { claimCodes(g); light(g, lamps, w.fill, night ? 1.6 : 2.4); }
      if (night) light(p.sign, lamps, 0.6, 1.6);
      tris += p.near.triangles; far += p.far.triangles;
      (key === APART ? apart : groups.solid).push({ near: p.near, far: p.far });
      groups.sign.push({ near: p.sign }); groups.fence.push({ near: p.fence }); groups.shade.push({ near: p.shade });
    }
    const reach: Record<Kind, [number, number]> = { solid: [hi ? 130 : 80, 600], sign: [350, 350], fence: [180, 180], shade: [140, 140], decal: [160, 160], fx: [400, 400] };
    for (const [k, list] of [...(Object.keys(groups) as Kind[]).map((q) => [q, groups[q]] as const), ['solid', apart] as const]) {
      const s = src[k];
      if (!s || !list.some((p) => p.near.idx.length)) continue;
      const b = new Batch(list, s.material as THREE.Material, ...reach[k]);
      const m = b.mesh;
      m.name = `${SYSTEM}-${k}`; m.matrixAutoUpdate = false; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder;
      m.castShadow = k === 'solid' && (!night || hi) && !!ctx.quality.shadows; m.userData.shadowCascades = hi ? 3 : 2;
      m.userData.bake = { exclude: true }; m.userData.noReflection = true;
      root.add(m); batches.push({ b, k, apart: list === apart });
    }
    const undo: (() => void)[] = [], owner = `${SYSTEM}:${v}`, moves = w.verges.length > 0 && canRehouse(crowds);
    const claim = (on: boolean) => {
      for (const f of undo.splice(0).reverse()) f();
      if (!on) return;
      w.clear.forEach((c, i) => {
        if (crowds && !moves) undo.push(crowds.suppress(`${owner}:${i}`, { ring: c.ring, minY: c.y - 3, maxY: c.y + 20 }));
        const h = addClearance({ polygon: c.ring, affects: c.trees ? 'all' : 'understory', clearGrass: false, margin: 0.3, yMin: c.y - 4, yMax: c.y + 30 });
        undo.push(() => h.remove());
      });
      if (w.plants.length) { const h = plant(w.plants); undo.push(() => h.remove()); }
      if (moves) undo.push(rehouse(crowds!, w.verges));
    };
    return { root, batches, claim, stats: { variant: v, tris, far, parts: w.parts.size, lamps: w.lamps.length, plants: w.plants.length, people: people.length, buildMs: Math.round(performance.now() - t0) } };
  };

  const host = new THREE.Group(); host.name = SYSTEM; host.userData.perfLayer = 'tracks'; host.userData.noReflection = true;
  kit.group.add(host);
  let cur: Built | null = null;
  const cam = new THREE.Vector3();
  const live: Live = {
    stats: {},
    show(v) {
      const pick = (VARIANTS as readonly string[]).includes(v) ? (v as Variant) : null;
      if (cur && cur.stats.variant === pick) return live.stats;
      if (cur) { cur.root.visible = false; cur.claim(false); }
      cur = null;
      if (pick) {
        cur = sets.get(pick) ?? null;
        if (!cur) { cur = make(pick); sets.set(pick, cur); host.add(cur.root); }
        cur.root.visible = true; cur.claim(true);
      }
      retire(!!pick);
      live.update();
      return (live.stats = cur ? { ...cur.stats, near: cur.batches[0]?.b.near ?? 0 } : { variant: 'off' });
    },
    update() {
      if (!cur) return;
      host.visible = kit.isLayerVisible('feature');
      ctx.camera.getWorldPosition(cam);
      for (const { b, k, apart } of cur.batches) {
        const m = src[k]!.material as THREE.Material;
        if (k === 'solid') patch(m);
        b.mesh.material = m; b.update(cam);
        if (apart) b.mesh.visible = !nose.open && b.mesh.geometry.drawRange.count > 0;
      }
    },
    dispose() {
      if (nose.apply === live.update) nose.apply = null;
      for (const b of sets.values()) { b.claim(false); for (const { b: q } of b.batches) q.mesh.geometry.dispose(); }
      sets.clear(); cur = null; retire(false); host.removeFromParent();
    },
  };
  if (mode === 'dev') live.survey = () => sites.flatMap((S) => {
    const rows = [`${S.id} len ${S.len.toFixed(0)} fork ${S.fork.toFixed(0)} join ${S.join.toFixed(0)} gate ${S.gate.toFixed(0)} gateNose ${S.gateNose} nose ${S.nose?.s.toFixed(0)} outer ${S.outer} cues ${S.cues.map((c) => `${c.s.toFixed(0)}/${c.side}/${c.dir}`).join(' ')} corners ${S.pi.corners.map((c) => `${c.s0.toFixed(0)}-${c.s1.toFixed(0)}/${c.dir}/${c.turnDeg.toFixed(0)}`).join(' ')}`];
    for (let s = 0; s < S.len; s += 6) rows.push(`${s} ` + [1, -1].map((sd) => {
      let m = '';
      for (let e = 1; e <= 12; e += 1) {
        const p = S.out(s, sd, e), [x, y, z] = p;
        m += K.onTrack(x, y, z, 0.3, undefined, 8) ? 'T' : env.water(x, z) !== null ? (env.busy(x, z, 0.3) ? 'b' : '~') : env.blocked(x, y, z, 0.3) ? 'B' : env.busy(x, z, 0.3) ? 'b' : S.watched(p, 1) ? 'c' : env.trunks.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < q.r * q.r) ? 't' : env.onRoad(x, z, 0.3) ? 'r' : Math.abs(env.ground(x, z, y) - y) > 1.2 ? 'd' : '.';
      }
      return `${sd > 0 ? 'L' : 'R'} ${m} ${(S.drop(s, sd, 1.5)).toFixed(1)} room ${S.room(s, sd, 3.4).toFixed(1)}`;
    }).join('  '));
    return rows;
  });
  if (nose.mode === 'dev') nose.apply = live.update;
  try { live.show(mode === 'dev' ? '0' : mode); } catch (e) { live.dispose(); throw e; }
  return live;
}

/** Moves borrowed pattern codes into this layer's range. */
function claimCodes(g: Geo) {
  const A = g.m4.a;
  for (let i = 2; i < g.count * 4; i += 4) if (A[i]! >= 256 && A[i]! < 304) A[i] = A[i]! + SHIFT;
}

function light(g: Geo, lamps: readonly Lamp[], fill: number, cap: number) {
  if (!g.count) return;
  const P = g.pos.a, N = g.nrm.a, L = g.lit.a, box = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < g.count; i += 3) box.expandByPoint(v.fromArray(P, i * 3));
  box.expandByScalar(2);
  const ls = lamps.filter((l) => box.distanceToPoint(v.set(...l.p)) < l.r);
  for (let i = 0; i < g.count; i++) {
    let e = 0;
    for (const l of ls) {
      const dx = l.p[0] - P[i * 3]!, dy = l.p[1] - P[i * 3 + 1]!, dz = l.p[2] - P[i * 3 + 2]!, d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
      if (d2 > r2) continue;
      const ndl = (dx * N[i * 3]! + dy * N[i * 3 + 1]! + dz * N[i * 3 + 2]!) / (Math.sqrt(d2) || 1);
      e += l.k * (1 - d2 / r2) * (1.8 * Math.exp((-6 * d2) / r2) + 0.1) * (0.2 + 0.8 * Math.max(0, ndl));
    }
    L[i * 2] = fill + cap * (1 - Math.exp(-e * 0.8));
  }
}
