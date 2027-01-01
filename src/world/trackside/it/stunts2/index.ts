// Replaces ramps and a wall ride that `stunts` leaves alone with structures built from modules.
import * as THREE from 'three';
import type { Ramp, WallRide } from '../../contract';
import { type Ctx, type Layer, type PathInfo } from '../../ctx';
import { Geo, lerp } from '../../geo';
import type { Trackside } from '../../types';
import { lookOf } from '../boulevard-wall/flag';
import { mount, rampJob, wallJob, type Job as StreetJob } from '../boulevard-wall/live';
import { beds, rampLook, type Bed } from '../rampfix/flag';
import { gardenRamp, type Grown } from '../rampfix/ramp';
import { Batch, type Piece } from '../stunts/batch';
import { SCOPE, VARIANTS, carried, modeOf, stock, type Variant } from './flag';
import { buildRamp, type Out } from './ramp';
import { moduleShader, type Look } from './shader';
import { buildWall } from './wall';

type Kind = 'feature' | 'decal' | 'shade' | 'fx';
type Job = (v: Variant, o: Out) => void;

const TINT: Record<string, [number, number, number]> = { 'marina-night': [1.0, 0.95, 0.88], 'supertree-loop': [1.0, 0.93, 0.84] };

class Layer2 {
  jobs: Job[] = [];
  /** Fittings that belong on a wall ride another owner draws. */
  riding: Job[] = [];
  /** The same wall ride rebuilt for its street. */
  street: StreetJob[] = [];
  old = new Map<Kind, Geo>();
  constructor(readonly ctx: Ctx, readonly mode: Variant | 'dev') {}
  get scope() { return SCOPE[this.ctx.track.id]!; }
  take(job: Job, draw: () => void) {
    this.jobs.push(job);
    if (this.mode !== 'dev') return;
    const c = this.ctx, geo = c.geo;
    c.geo = (_s: number, l: Layer) => {
      const k = (l === 'decal' || l === 'shade' || l === 'fx' ? l : 'feature') as Kind;
      let g = this.old.get(k); if (!g) this.old.set(k, (g = new Geo())); return g;
    };
    try { draw(); } finally { c.geo = geo; }
  }
}

const live = new WeakMap<Ctx, Layer2 | null>();
let latest: Layer2 | null = null;
function of(ctx: Ctx): Layer2 | null {
  let s = live.get(ctx);
  if (s === undefined) {
    const m = ctx.tier > 0 ? modeOf(ctx.track.id) : null;
    live.set(ctx, (s = m ? new Layer2(ctx, m) : null));
    if (s) { latest = s; stock.length = 0; }
  }
  return s;
}

/** Each hook returns true when it has taken the object over. The kit keeps its own wall ride and ramp, which the wall's owner cuts away. */
export function moduleRamp(ctx: Ctx, pi: PathInfo, r: Ramp, draw: () => void): boolean {
  const S = of(ctx);
  if (!S || !S.scope.ramps.includes(String(r.id))) return false;
  const look = rampLook(ctx.track.id);
  const job: Job = look === 'path' || look === 'paved' ? (_v, o) => gardenRamp(ctx, pi, r, look, o) : (v, o) => buildRamp(ctx, pi, r, v, o);
  if (S.scope.walls?.some((w) => String(r.id).startsWith(w))) { S.riding.push(job); if (lookOf(ctx.track.id)) S.street.push(rampJob(ctx, pi, r)); return false; }
  S.take(job, draw);
  ctx.count('ramps');
  return true;
}

export function moduleWall(ctx: Ctx, pi: PathInfo, w: WallRide, parts: [number, number][]) {
  const S = of(ctx);
  if (!S || !S.scope.walls?.includes(String(w.id))) return;
  const at = (i: number) => lerp(w.s0, w.s1, i / (w.points.length - 1));
  S.riding.push((v, o) => { for (const [a, b] of parts) buildWall(ctx, pi, w, at(a), at(b), v, o); });
  if (lookOf(ctx.track.id)) for (const [a, b] of parts) S.street.push(wallJob(ctx, pi, w, at(a), at(b)));
}

/** Bakes the light of a structure's own fittings into its vertices. */
function light(g: Geo, lamps: { p: readonly number[]; r: number; k: number }[], fill: number, cap = 1.6) {
  const P = g.pos.a, N = g.nrm.a, L = g.lit.a;
  for (let i = 0; i < g.count; i++) {
    let e = 0;
    for (const l of lamps) {
      const dx = l.p[0]! - P[i * 3]!, dy = l.p[1]! - P[i * 3 + 1]!, dz = l.p[2]! - P[i * 3 + 2]!, d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
      if (d2 > r2) continue;
      const ndl = (dx * N[i * 3]! + dy * N[i * 3 + 1]! + dz * N[i * 3 + 2]!) / (Math.sqrt(d2) || 1);
      e += l.k * (1 - d2 / r2) * (1.8 * Math.exp((-6 * d2) / r2) + 0.1) * (0.2 + 0.8 * Math.max(0, ndl));
    }
    L[i * 2] = fill + cap * (1 - Math.exp(-e * 0.8));
  }
}

export function attachModules(kit: Trackside) {
  const S = latest; latest = null; carried.on = false; beds.list = [];
  if (!S || !(S.jobs.length + S.riding.length)) return;
  carried.on = true;
  const ctx = S.ctx, root = new THREE.Group(); root.name = 'trackside-stunts2';
  kit.group.add(root);
  const find = (pre: string) => { for (const l of Object.values(kit.layers)) for (const o of l) if (o.name.startsWith(pre)) return o as THREE.Mesh; return null; };
  const src: Record<Kind, THREE.Mesh | null> = { feature: find('trackside-feature') ?? find('trackside-solid'), decal: find('trackside-decal'), shade: find('trackside-shade'), fx: find('trackside-fx') };
  const look: Look = { water: ctx.track.water?.[0]?.y ?? 1, tint: TINT[ctx.track.id] ?? [1, 1, 1] };
  let bare = false;
  const id = `it-stunts2:${look.water}:${look.tint.join(',')}`, patcher = (s: string) => (bare ? s : moduleShader(s, look));
  const patched = new Set<THREE.Material>();
  const patch = (m: THREE.Material) => {
    if (patched.has(m)) return; patched.add(m);
    const late = ctx.opts.host?.lateShader;
    if (late) late(m, id, patcher);
    else { const prev = m.onBeforeCompile, key = m.customProgramCacheKey; m.onBeforeCompile = (s, r) => { prev.call(m, s, r); s.fragmentShader = patcher(s.fragmentShader); }; m.customProgramCacheKey = () => key.call(m) + '|' + id; }
    m.needsUpdate = true;
  };
  const meshes: { m: THREE.Mesh; k: Kind }[] = [];
  const place = (m: THREE.Mesh, k: Kind, to: THREE.Object3D) => {
    const s = src[k]!;
    m.name = `stunts2-${k}`; m.matrixAutoUpdate = false; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder;
    m.userData.bake = { exclude: true };
    to.add(m); meshes.push({ m, k });
  };
  const reach = ctx.tier >= 2 ? 140 : 90;
  const sets = new Map<string, { g: THREE.Group; batches: Batch[]; solid: Batch | undefined; tris: number; parts: number }>();
  let dressed = false;
  const grown: Bed[] = [];
  const riding: THREE.Group[] = [];
  const from = { feature: src.feature, fence: find('trackside-fence'), shade: src.shade };
  const rebuild = S.street.length && from.feature && from.fence ? lookOf(ctx.track.id) : null;
  let kept = true;
  const build = (v: string) => {
    const g = new THREE.Group(), batches: Batch[] = []; root.add(g);
    let tris = 0, parts = 0, solid: Batch | undefined;
    if (v === '0') for (const [k, geo] of S.old) {
      if (!geo.idx.length || !src[k]) continue;
      if (k === 'feature') light(geo, ctx.lamps, 0, 2.4);
      place(new THREE.Mesh(geo.build(), src[k]!.material), k, g);
    } else {
      const group = (jobs: Job[], to: THREE.Group) => {
        const fx = new Geo(), solids: Piece[] = [], decals: Piece[] = [], shades: Piece[] = [];
        for (const job of jobs) {
          const o: Grown = { near: new Geo(), far: new Geo(), decal: new Geo(), shade: new Geo(), fx, lamps: [], fill: 0 };
          job(v as Variant, o);
          if (!o.near.idx.length) continue;
          light(o.near, o.lamps, o.fill); light(o.far, o.lamps, o.fill);
          if (o.bed) grown.push(o.bed);
          solids.push(o); decals.push({ near: o.decal }); shades.push({ near: o.shade });
          tris += o.near.triangles; parts++;
        }
        const batch = (k: Kind, list: Piece[], near: number, far = near) => {
          if (!src[k] || !list.some((p) => p.near.idx.length)) return undefined;
          const b = new Batch(list, src[k]!.material as THREE.Material, near, far);
          place(b.mesh, k, to); batches.push(b);
          return b;
        };
        solid = batch('feature', solids, reach, 700) ?? solid;
        batch('decal', decals, 160); batch('shade', shades, 200);
        if (fx.idx.length && src.fx) place(new THREE.Mesh(fx.build(), src.fx.material), 'fx', to);
      };
      group(S.jobs, g);
      // Built up front with the rest, so later passes over the scene see it too.
      if (S.riding.length && (!rebuild || rebuild === 'dev')) { const r = new THREE.Group(); r.visible = dressed; g.add(r); riding.push(r); group(S.riding, r); }
    }
    const s = { g, batches, solid, tris, parts }; sets.set(v, s); return s;
  };
  const cam = new THREE.Vector3();
  let cur = build(S.mode === 'dev' ? VARIANTS[0] : S.mode);
  const cull = () => {
    root.visible = kit.isLayerVisible('feature');
    for (const { m, k } of meshes) { const mat = src[k]!.material as THREE.Material; if (k === 'feature') patch(mat); m.material = mat; }
    for (const p of cur.batches) p.update(cam);
    street?.update(cam);
    return cur.solid?.near ?? 0;
  };
  const show = (v: string) => {
    cur = sets.get(v) ?? build(v);
    for (const s of sets.values()) s.g.visible = s === cur;
    for (const o of stock) o.visible = v === '0';
    return { v, tris: cur.tris, near: cull(), parts: cur.parts };
  };
  carried.dressed = (on) => { dressed = on; for (const r of riding) r.visible = on && kept; };
  const street = rebuild ? mount(rebuild, S.street, root, from, reach, (on) => { kept = on; carried.dressed(dressed); }, (k) => {
    const m = from[k]!.material as THREE.Material; if (k === 'feature') patch(m); return m;
  }) : null;
  beds.list = grown;
  const win = window as unknown as Record<string, unknown>;
  // Swaps in the unpatched kit shader so cost runs include the price of the added code.
  const keys = new Map<THREE.Material, () => string>();
  const plain = (on: boolean) => {
    bare = on;
    for (const m of patched) {
      const key = keys.get(m) ?? m.customProgramCacheKey; keys.set(m, key);
      m.customProgramCacheKey = on ? () => key.call(m) + '|bare' : key; m.needsUpdate = true;
    }
  };
  if (S.mode === 'dev') win.__stunts2 = { show, plain };
  const update = kit.update, dispose = kit.dispose;
  kit.update = (dt, camera, time, simTime) => {
    update.call(kit, dt, camera, time, simTime);
    if (camera) { const c = camera as THREE.Camera; if (c.isCamera) c.getWorldPosition(cam); else { const q = camera as { x: number; y: number; z: number }; cam.set(q.x, q.y, q.z); } }
    cull();
  };
  kit.dispose = () => {
    for (const { m } of meshes) m.geometry.dispose();
    street?.dispose();
    root.removeFromParent(); delete win.__stunts2; carried.on = false; carried.dressed = () => {}; beds.list = []; stock.length = 0; dispose.call(kit);
  };
  kit.group.userData.stunts2 = { tris: cur.tris, parts: cur.parts };
  cull();
}
