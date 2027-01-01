// Assembles the launch infrastructure and retires what it replaces.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdHandle, CrowdsService } from '../../../crowds/api';
import { addClearance, trunksNear } from '../../../vegetation/core/api';
import type { Ctx } from '../../ctx';
import { cutTriangles } from '../../cut';
import { Geo, len, norm, sub, v3, type V3 } from '../../geo';
import type { Trackside, TracksideCut } from '../../types';
import { SYSTEM as EDGES, lent as edges, modeOf as edgesMode } from '../edgeday2/flag';
import { lent, modeOf as skyMode, type Lent } from '../leap-c/plan';
import { Batch, type Piece } from '../stunts/batch';
import { paintArt } from './art';
import { buildDeck } from './deck';
import { SYSTEM, VARIANTS, type Variant } from './flag';
import { Yard, type Part } from './kit';
import { RAMP0, buildLaunch, hoops } from './launch';
import { BAY, MEADOW0, buildMeadow, meadowEnd } from './meadow';
import { leapShader } from './shader';
import { Site, type Surround } from './site';

interface RoadsLike { surfaceAt?(x: number, z: number, y?: number): { y: number } | null; isOnRoad?(x: number, z: number, y?: number, margin?: number): boolean; isWater?(x: number, z: number): boolean }
type Kind = 'solid' | 'sign' | 'fence' | 'shade';
const PREFIX: Record<Kind, string> = { solid: 'trackside-feature', sign: 'trackside-sign', fence: 'trackside-fence', shade: 'trackside-shade' };

export interface Live { stats: Record<string, unknown>; show(v: string): Record<string, unknown>; update(): void; dispose(): void }
interface Built { root: THREE.Group; batches: { b: Batch; k: Kind; tag?: Lent; apart?: boolean }[]; crew: CrowdHandle | null; spare: CrowdHandle | null; claimSpare: (on: boolean) => void; undo: (() => void)[]; claim: (on: boolean) => void; stats: Record<string, unknown> }

const boxOf = (pts: V3[], pad: number) => { const b = new THREE.Box3(); for (const p of pts) b.expandByPoint(new THREE.Vector3(...p)); return b.expandByScalar(pad); };

export function build(ctx: WorldContext, race: RaceSession, t: Track, kit: Trackside, K: Ctx, mode: Variant | 'dev'): Live {
  const hi = K.tier >= 2;
  const roads = ctx.world.services.get('roads') as RoadsLike | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && c.id.startsWith('landmark:'));
  const mid = t.pointAt(0, 1600);
  const env: Surround = {
    ground(x, z, near) { const h = roads?.surfaceAt?.(x, z, near); return h && Math.abs(h.y - near) < 2 ? h.y : ctx.world.groundHeight(x, z); },
    blocked(x, y, z, r) {
      if (kit.site?.inBuilding?.(x, z, r) || (kit.site?.waterAt?.(x, z) ?? null) !== null) return true;
      const b = blds?.buildingAt(x, z, y + 1);
      return (!!b && !b.excluded) || cols.some((c) => !!c.wallAt!({ x, y: y + 1, z }, Math.max(0.3, r)));
    },
    onRoad: (x, z, r) => !!roads?.isOnRoad?.(x, z, undefined, r),
    trunks: trunksNear(mid.x, mid.z, 420).filter((q) => q.y < 40).map((q) => ({ x: q.x, y: q.y, z: q.z, r: q.radius + 0.8 })),
    bayfront: !!race.root.getObjectByName('baked:bayfront'),
  };
  const art = paintArt(K.atlas);
  const find = (pre: string) => { for (const l of Object.values(kit.layers)) for (const o of l) if (o.name.startsWith(pre)) return o as THREE.Mesh; return null; };
  const src: Record<Kind, THREE.Mesh | null> = { solid: find(PREFIX.solid) ?? find('trackside-solid'), sign: find(PREFIX.sign), fence: find(PREFIX.fence), shade: find(PREFIX.shade) };
  if (!src.solid) throw new Error('no kit material');
  const patched = new Set<THREE.Material>();
  const patch = (m: THREE.Material) => {
    if (patched.has(m)) return; patched.add(m);
    extendMaterial(m, { id: 'it-leap', order: 2010, apply: (s) => { s.fragmentShader = leapShader(s.fragmentShader); } });
  };

  // ---- What gives way.
  const S0 = new Site(t, K, env);
  const d = t.data, tr = d.transfers[0]!, gl = d.glides[0]!;
  const along = (a: number, b: number) => { const o: V3[] = []; for (let s = a; s <= b + 9; s += 10) o.push(S0.p(Math.min(s, b))); return o; };
  const signs: [number, number][] = [], lamps: [number, number][] = [];
  for (const p of K.edgeCover.posts ?? []) if (p.sign) signs.push([p.x, p.z]);
  for (const m of K.marks) {
    const l = S0.loc(m.x, 4, m.z);
    if (l.s < MEADOW0 - 20 || l.s > RAMP0 + 20) continue;
    if (m.kind === 'lamp' && m.r >= 0.5) lamps.push([m.x, m.z]);
    if (m.kind === 'sign' || m.kind === 'lamp') S0.kept.push([m.x, m.z, m.kind === 'sign' ? 3 : 1]);
  }
  const near = (list: [number, number][], x: number, z: number, r: number) => list.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < r * r);
  const end = meadowEnd(S0);
  const branch = S0.branch?.p.index;
  let hint = 1500;
  const loc = (x: number, y: number, z: number) => { const l = S0.loc(x, y, z, hint); hint = l.s; return l; };
  const edgeOf = (x: number, y: number, z: number) => {
    const l = loc(x, y, z);
    if (l.e > 1.5 && branch !== undefined && l.s > 1320 && l.s < 1580) {
      const q = t.locateOn(branch, x, y, z), e = Math.abs(q.offset) - q.halfWidth;
      if (e < l.e) return { s: q.mainS, e, y: q.y };
    }
    return l;
  };
  const ground = boxOf(along(MEADOW0, end), 40);
  const lip = tr.s0 - 2.6;
  const rampBox = boxOf(along(RAMP0, lip), 20);
  const flight = tr.points.slice(0, 40).map(v3), cradleBox = boxOf(flight.slice(0, 16), 16);
  const hoopList = hoops(S0), ring = gl.rings[0];
  const ramp = d.ramps.find((r) => r.glide && r.path === 0);
  const inRing = (c: V3, dir: V3, R: number, x: number, y: number, z: number) => {
    const v = sub([x, y, z], c), a = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    return Math.abs(a) < 1.5 && len(v) < R + 2.5;
  };
  const cuts: TracksideCut[] = [
    { layers: ['solid', 'detail', 'sign', 'fence'], box: ground, hit: (x, y, z) => {
      const l = edgeOf(x, y, z);
      if (l.s < MEADOW0 || l.s > end || l.e < -0.8 || l.e > 2.6 || y < l.y - 1.5 || y > l.y + 5) return false;
      if (l.e < -0.1 && y < l.y + 0.3) return false;
      return !near(signs, x, z, 0.9) && !near(lamps, x, z, 0.6);
    } },
    { layers: ['solid', 'detail', 'sign', 'fence', 'fx'], box: rampBox, hit: (x, y, z) => {
      const l = S0.loc(x, y, z, 1770);
      return l.s > RAMP0 - 0.5 && l.s < lip + 3 && l.e > -0.8 && l.e < 6 && y < l.y + 9 && !(l.e < -0.1 && y < l.y + 0.3);
    } },
    { layers: ['solid', 'detail', 'fence'], box: boxOf(along(tr.s1, gl.s0), 12), hit: (x, y, z) => {
      const l = S0.loc(x, y, z, 2280);
      return y > 190 && l.s > tr.s1 - 2 && l.e > -0.8 && l.e < 3;
    } },
    { layers: ['feature', 'fx'], box: cradleBox, hit: (x, y, z) => {
      const l = S0.loc(x, y, z, tr.s0);
      // The boost lane on the ramp stays.
      if (l.s < tr.s0 - 0.5 && l.e < 0.5 && y < l.y + 0.6) return false;
      return l.s > tr.s0 - 12 && l.s < tr.s0 + 32 && l.e < 10;
    } },
    { layers: ['feature', 'fx'], box: boxOf(hoopList.map((h) => h.c), 12), hit: (x, y, z) => hoopList.some((h) => inRing(h.c, h.dir, h.R, x, y, z)) },
  ];
  if (ring) { const c = v3(ring.pos), dir = norm(v3(ring.dir)); cuts.push({ layers: ['feature', 'fx'], box: boxOf([c], 14), hit: (x, y, z) => inRing(c, dir, ring.radius, x, y, z) }); }
  if (ramp) cuts.push({ layers: ['feature'], box: boxOf([S0.p(ramp.s), S0.p(ramp.s - ramp.length)], 9), hit: (x, y, z) => {
    const l = S0.loc(x, y, z, ramp.s - 5);
    return l.s > ramp.s - ramp.length - 0.5 && l.s < ramp.s + 1 && l.e < 1.5;
  } });
  // The route's own sculpted masts, ribs and wings, and its foam on the meadow bends.
  const own: { g: THREE.BufferGeometry; c: TracksideCut }[] = [];
  const collect = (name: string, c: TracksideCut) => kit.group.getObjectByName(name)?.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && m.geometry.attributes.aSurf) own.push({ g: m.geometry, c });
  });
  collect('skyline-setpieces', { layers: [], box: boxOf(along(1735, 1840), 30), hit: (x, y, z) => { const l = S0.loc(x, y, z, 1800); return l.s > 1735 && l.s < 1845 && l.e < 25; } });
  collect('skyline-setpieces', { layers: [], box: boxOf(along(gl.s0 - 40, gl.s0), 12), hit: (x, y, z) => y > 190 && S0.loc(x, y, z, gl.s0 - 20).s < gl.s0 });
  collect('skyline-verges', { layers: [], box: ground, hit: (x, y, z) => { const l = loc(x, y, z); return l.s > MEADOW0 - 1 && l.s < end && l.e > -0.5 && l.e < 1.6 && y < l.y + 1.4; } });
  const bay = race.root.getObjectByName('baked:bayfront');
  if (bay) {
    const c: TracksideCut = { layers: [], box: boxOf(along(BAY[0], BAY[1]), 14), hit: (x, y, z) => {
      const l = S0.loc(x, y, z, 1680);
      if (l.e < -0.3 || l.e > 0.6 || y > l.y + 1.3 || y < l.y - 0.3) return false;
      return l.side > 0 ? l.s > 1646.3 && l.s < 1689.7 : (l.s > 1654.3 && l.s < 1679.7) || (l.s > 1696.3 && l.s < 1721.7);
    } };
    bay.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.name.startsWith('baked-') && m.name !== 'baked-road' && m.name !== 'baked-ground') own.push({ g: m.geometry, c }); });
  }
  let retired: (() => void)[] | null = null;
  const retire = (on: boolean) => {
    if (on === !!retired) return;
    if (!on) { for (const f of retired!.reverse()) f(); retired = null; return; }
    retired = cuts.map((c) => kit.cut!(c));
    for (const { g, c } of own) { const r = cutTriangles(g, c); if (r) retired.push(r.undo); }
  };

  // ---- Builds.
  const sets = new Map<string, Built>();
  const share = !!edgesMode(ctx.params.raw) && !ctx.params.without.has(EDGES);
  let given = false;
  const crowds = ctx.services.get<CrowdsService>('crowds');
  const make = (v: Variant): Built => {
    const t0 = performance.now();
    const S = new Site(t, K, env); S.kept.push(...S0.kept);
    // Footings of the route's own trusses over the meadow.
    const cb = d.paths[0]!.anchors['cross-b'];
    if (cb !== undefined) for (const o of [80, 106]) { const p = S.out(cb + o, 1, 2.6); S.kept.push([p[0], p[2], 3]); }
    const y = new Yard(v, art, hi); y.lend = !!skyMode(ctx.params.raw);
    if (share) y.apart = new Yard(v, art, hi);
    buildMeadow(y, S); buildLaunch(y, S); buildDeck(y, S);
    const apart = y.apart;
    const root = new THREE.Group(); root.name = `${SYSTEM}-${v}`;
    const batches: Built['batches'] = [];
    let tris = 0, far = 0;
    const sets: Map<Lent | 'apart' | undefined, Record<Kind, Piece[]>> = new Map();
    const all: [Part, Lent | 'apart' | undefined][] = [...[...y.parts.values()].map((p): [Part, Lent | undefined] => [p, p.lent]), ...[...(apart?.parts.values() ?? [])].map((p): [Part, 'apart'] => [p, 'apart'])];
    for (const [p, key] of all) {
      let groups = sets.get(key);
      if (!groups) sets.set(key, (groups = { solid: [], sign: [], fence: [], shade: [] }));
      light(p.near, K); light(p.far, K);
      tris += p.near.triangles; far += p.far.triangles;
      groups.solid.push({ near: p.near, far: p.far });
      groups.sign.push({ near: p.sign }); groups.fence.push({ near: p.fence }); groups.shade.push({ near: p.shade });
    }
    const reach: Record<Kind, [number, number]> = { solid: [hi ? 130 : 75, 900], sign: [450, 450], fence: [220, 220], shade: [140, 140] };
    for (const [tag, groups] of sets) for (const k of Object.keys(groups) as Kind[]) {
      const s = src[k];
      if (!s || !groups[k].some((p) => p.near.idx.length)) continue;
      const b = new Batch(groups[k], s.material as THREE.Material, ...reach[k]);
      const m = b.mesh;
      m.name = `${SYSTEM}-${k}`; m.matrixAutoUpdate = false; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder;
      m.castShadow = k === 'solid' && !!ctx.quality.shadows; m.userData.shadowCascades = hi ? 3 : 2;
      m.userData.bake = { exclude: true }; m.userData.noReflection = true;
      root.add(m); batches.push(tag === 'apart' ? { b, k, apart: true } : { b, k, tag });
    }
    const undo: (() => void)[] = [], owner = `${SYSTEM}:${v}`;
    const claimer = (clear: Yard['clear'], owner: string, undo: (() => void)[]) => (on: boolean) => {
      for (const f of undo.splice(0).reverse()) f();
      if (!on) return;
      clear.forEach((c, i) => {
        if (c.y > 100) return;
        if (crowds) undo.push(crowds.suppress(`${owner}:${i}`, { ring: c.ring, minY: c.y - 3, maxY: c.y + 20 }));
        const h = addClearance({ polygon: c.ring, affects: c.trees ? 'all' : 'understory', clearGrass: false, margin: 0.3, yMin: c.y - 4, yMax: c.y + 30 });
        undo.push(() => h.remove());
        ctx.exclusions.addMask(owner, { ring: c.ring, minY: c.y - 2, maxY: c.y + 30, appliesTo: ['furniture', 'signs', 'lamps'] });
      });
      undo.push(() => ctx.exclusions.removeOwner(owner));
    };
    const claim = claimer(y.clear, owner, undo), spareUndo: (() => void)[] = [];
    const claimSpare = claimer(apart?.clear ?? [], `${owner}:apart`, spareUndo);
    const staff = (id: string, spots: Yard['crew']) => (crowds && spots.length ? crowds.place({ id, owner: 'tracks', count: spots.length, style: 'staff', fixedCount: true, spots, inRaces: true, radius: 220 }) : null);
    const crew = staff(`${owner}:crew`, y.crew), spare = staff(`${owner}:crew2`, apart?.crew ?? []);
    return { root, batches, crew, spare, claimSpare, undo, claim, stats: { variant: v, tris, far, parts: y.parts.size, crew: y.crew.length, buildMs: Math.round(performance.now() - t0) } };
  };

  const host = new THREE.Group(); host.name = SYSTEM; host.userData.perfLayer = 'tracks'; host.userData.noReflection = true;
  kit.group.add(host);
  let cur: Built | null = null, away: readonly Lent[] = [];
  const cam = new THREE.Vector3();
  const drop = (b: Built) => { b.root.removeFromParent(); b.crew?.release(); b.spare?.release(); b.claimSpare(false); for (const f of b.undo.splice(0).reverse()) f(); for (const { b: q } of b.batches) q.mesh.geometry.dispose(); };
  const live: Live = {
    stats: {},
    show(v) {
      const pick = (VARIANTS as readonly string[]).includes(v) ? (v as Variant) : null;
      if (cur && cur.stats.variant === pick) return live.stats;
      if (cur) { cur.root.visible = false; cur.crew?.setVisible?.(false); cur.claim(false); cur.spare?.setVisible?.(false); cur.claimSpare(false); }
      cur = null;
      if (pick) {
        cur = sets.get(pick) ?? null;
        if (!cur) { cur = make(pick); sets.set(pick, cur); host.add(cur.root); }
        cur.root.visible = true; cur.crew?.setVisible?.(true); cur.claim(true);
        cur.spare?.setVisible?.(!given); cur.claimSpare(!given);
      }
      retire(!!pick);
      live.update();
      return (live.stats = cur ? { ...cur.stats, near: cur.batches[0]?.b.near ?? 0 } : { variant: 'off' });
    },
    update() {
      if (!cur) return;
      host.visible = kit.isLayerVisible('solid');
      ctx.camera.getWorldPosition(cam);
      for (const { b, k, tag, apart } of cur.batches) {
        const m = src[k]!.material as THREE.Material;
        if (k === 'solid') patch(m);
        b.mesh.material = m; b.update(cam);
        if (apart) b.mesh.visible = !given && b.mesh.geometry.drawRange.count > 0;
        if (tag) b.mesh.visible = !away.includes(tag) && b.mesh.geometry.drawRange.count > 0;
      }
    },
    dispose() { lent.lend = null; edges.lend = null; for (const b of sets.values()) drop(b); sets.clear(); cur = null; retire(false); host.removeFromParent(); },
  };
  try { live.show(mode === 'dev' ? '0' : mode); } catch (e) { live.dispose(); throw e; }
  if (share) {
    edges.lend = (on) => { if (on === given) return; given = on; cur?.spare?.setVisible?.(!on); cur?.claimSpare(!on); live.update(); };
  }
  if (skyMode(ctx.params.raw)) lent.lend = (tags) => { away = tags; live.update(); };
  return live;
}

/** Baked fill from the kit's lamps, as the kit gives its own props. */
function light(g: Geo, K: Ctx) {
  const P = g.pos.a, N = g.nrm.a, Lt = g.lit.a, box = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < g.count; i += 5) box.expandByPoint(v.fromArray(P, i * 3));
  box.expandByScalar(40);
  const ls = K.lamps.filter((l) => box.containsPoint(v.set(...l.p)));
  if (!ls.length) return;
  for (let i = 0; i < g.count; i++) {
    let e = 0;
    for (const l of ls) {
      const dx = l.p[0] - P[i * 3]!, dy = l.p[1] - P[i * 3 + 1]!, dz = l.p[2] - P[i * 3 + 2]!, d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
      if (d2 > r2) continue;
      const ndl = (dx * N[i * 3]! + dy * N[i * 3 + 1]! + dz * N[i * 3 + 2]!) / (Math.sqrt(d2) || 1);
      e += l.k * (1 - d2 / r2) * (1.8 * Math.exp((-6 * d2) / r2) + 0.1) * (0.15 + 0.85 * Math.max(0, ndl));
    }
    Lt[i * 2] = 2.4 * (1 - Math.exp(-e * 0.8));
  }
}
