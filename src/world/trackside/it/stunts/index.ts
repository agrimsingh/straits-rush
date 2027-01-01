// Replaces the kit's ramps, wall rides and water furniture with modelled structures that share its materials.
import * as THREE from 'three';
import type { Rail, Ramp, WallRide } from '../../contract';
import { type Ctx, type Layer, type PathInfo } from '../../ctx';
import { Geo, lerp, type V3 } from '../../geo';
import type { Trackside } from '../../types';
import { bayLane, bayRamp } from '../bayfix/course';
import { bayMode, bayNow, baySwitches, exposeBay, firstBay, inBay } from '../bayfix/flag';
import { lowLane, quietRail } from '../riverfix/course';
import { firstFix, fixMode as riverMode, switches, type Fix as RiverFix } from '../riverfix/flag';
import { can } from '../riverfix/marks';
import { built } from '../rivercombo/ground';
import { flaredAt } from '../riverfix2/course';
import { firstLook, lookMode, lookSwitches, type Look } from '../riverfix2/flag';
import { jettyJobs } from '../riverfix2/jetty';
import { riverShader } from '../riverfix2/shader';
import { fixRamp, fixWall } from '../wallfix/build';
import { exposeCalm } from '../robinson-hoarding/flag';
import { firstFix as firstWall, fixMode, fixes, isFix, type Fix } from '../wallfix/flag';
import { fixShader } from '../wallfix/shader';
import { RAMP as LANDING, firstLook as firstLanding, lookOf as landingOf, paved } from '../waterfront-landing/flag';
import { mountRise } from '../waterfront-landing/live';
import { stoneRise, type Rise } from '../waterfront-landing/ramp';
import { Batch, type Piece } from './batch';
import { VARIANTS, carried, stock, stuntsMode, type Variant } from './flag';
import { buildRamp, type Out } from './ramp';
import { stuntShader } from './shader';
import { buildWall } from './wall';
import { buildLane, buildRail, keepOut } from './water';

type Kind = 'feature' | 'decal' | 'shade' | 'fx';
interface Lamp { p: V3; r: number; k: number }
type Job = (v: Variant, o: Out, fx: Geo, lamps: Lamp[], fix: Fix | null, river: RiverFix | null, look: Look | null) => void;

/** Spans whose stunt objects stay with their owners. */
const KEEP: Record<string, [number, number][]> = { 'skyline-glide': [[970, 1310], [3890, 4150]] };

class Stunts {
  jobs: Job[] = [];
  old = new Map<Kind, Geo>();
  readonly fix: Fix | 'dev' | null;
  readonly river: RiverFix | 'dev' | null;
  readonly look: Look | 'dev' | null;
  constructor(readonly ctx: Ctx, readonly mode: Variant | 'dev') { this.fix = fixMode(ctx.track.id); this.landing = mode === 'dev' ? null : landingOf(ctx.track.id); this.river = mode === 'dev' ? null : riverMode(ctx.track.id); this.look = this.river && this.river !== 'dev' ? lookMode(ctx.track.id) : null; }
  keep?: ReturnType<typeof keepOut>;
  readonly landing: ReturnType<typeof landingOf>;
  /** The promenade jump, kept apart so its paved rebuild can replace it. */
  rise?: { job: Job; build: () => Rise };
  kept(pi: PathInfo, s: number) { const m = this.ctx.sample(pi, s).mainS; return !!KEEP[this.ctx.track.id]?.some(([a, b]) => m >= a && m <= b); }
  /** Takes over an object. `draw` builds the stock version, kept aside in dev mode. */
  take(job: Job | null, draw: () => void) {
    if (job) this.jobs.push(job);
    if (this.mode !== 'dev') return;
    const c = this.ctx, geo = c.geo;
    c.geo = (_s: number, l: Layer) => {
      const k = (l === 'decal' || l === 'shade' || l === 'fx' ? l : 'feature') as Kind;
      let g = this.old.get(k); if (!g) this.old.set(k, (g = new Geo())); return g;
    };
    try { draw(); } finally { c.geo = geo; }
  }
}

const live = new WeakMap<Ctx, Stunts | null>();
let latest: Stunts | null = null;
function of(ctx: Ctx): Stunts | null {
  let s = live.get(ctx);
  if (s === undefined) {
    const m = ctx.tier > 0 ? stuntsMode(ctx.track.id) : null;
    live.set(ctx, (s = m ? new Stunts(ctx, m) : null));
    if (s) { latest = s; stock.length = 0; }
  }
  return s;
}

/** Each hook returns true when it has taken the object over. */
export function stuntRamp(ctx: Ctx, pi: PathInfo, r: Ramp, draw: () => void, allowed = true): boolean {
  const S = of(ctx);
  if (!S || r.height <= 0.05 || r.glide || S.kept(pi, r.s)) return false;
  // River-run's own set pieces drew the ramps its kit leaves out.
  if (!allowed && !(ctx.track.id === 'river-run' && /^(wake|pontoon)/.test(String(r.id)))) return false;
  const mine = !!S.fix && fixes(r.id);
  const job: Job = (v, o, _f, lamps, fix, river) => {
    if (mine && fix === 'earlier') return;
    if (bayNow.fix && inBay(ctx.sample(pi, r.s).mainS)) bayRamp(ctx, pi, r, bayNow.fix, o);
    else if (mine && fix) fixRamp(ctx, pi, r, fix, o); else buildRamp(ctx, pi, r, v, o, river ? can : undefined);
    lamps.push({ p: ctx.pt(pi, r.s - r.length * 0.6, r.offset, 6), r: 14, k: 0.8 });
  };
  if (S.landing && r.id === LANDING) { S.rise = { job, build: () => stoneRise(ctx, pi, r) }; S.take(null, draw); } else S.take(job, draw);
  ctx.count('ramps');
  return true;
}

export function stuntWall(ctx: Ctx, pi: PathInfo, w: WallRide, parts: [number, number][], draw: () => void): boolean {
  const S = of(ctx);
  if (!S || S.kept(pi, w.s0)) return false;
  const at = (i: number) => lerp(w.s0, w.s1, i / (w.points.length - 1));
  const mine = !!S.fix && fixes(w.id);
  S.take((v, o, _f, lamps, fix) => {
    if (mine && fix === 'earlier') return;
    for (const [a, b] of parts) {
      if (mine && fix) fixWall(ctx, pi, w, at(a), at(b), fix, o, lamps); else buildWall(ctx, pi, w, at(a), at(b), v, o, lamps);
    }
  }, draw);
  ctx.claim(pi, w.side, w.s0, w.s1); ctx.count('wallRides');
  return true;
}

export function stuntRail(ctx: Ctx, pi: PathInfo, r: Rail, parts: [number, number][], draw: () => void): boolean {
  const S = of(ctx);
  if (!S || ctx.sample(pi, (r.s0 + r.s1) / 2).kind !== 'water') return false;
  S.take((v, o, _f, _l, _x, river) => { for (const [a, b] of parts) if (river) quietRail(ctx, pi, r, a, b, o); else buildRail(ctx, pi, r, a, b, v, o); }, draw);
  ctx.count('rails');
  return true;
}

export function stuntLane(ctx: Ctx, pi: PathInfo, kind: string, run: number[], draw: () => void): boolean {
  const S = of(ctx);
  if (!S || kind === 'lantern') return false;
  const step = Math.max(2, Math.round(100 / pi.p.spacing));
  for (let i = 0; i < run.length - 1; i += step) {
    const part = run.slice(i, i + step + 1);
    S.jobs.push((v, o, fx, _l, _x, river, look) => { if (river) lowLane(ctx, { pi, run: part, kind }, river, o, fx, look && pi.p.index === 0 ? flaredAt(ctx) : undefined); else if (bayNow.fix && inBay(pi.p.samples[part[0]!]!.mainS)) bayLane(ctx, { pi, run: part, kind }, bayNow.fix, o, fx, (S.keep ??= keepOut(ctx))); else buildLane(ctx, { pi, run: part, kind }, v, o, fx, ctx.theme.id === 'skyline', (S.keep ??= keepOut(ctx))); });
  }
  S.take(null, draw);
  return true;
}

/** Adds the taken-over objects to a built kit. */
export function attachStunts(kit: Trackside) {
  const S = latest; latest = null; carried.on = false;
  if (!S || !S.jobs.length) return;
  carried.on = true;
  const ctx = S.ctx, root = new THREE.Group(); root.name = 'trackside-stunts';
  kit.group.add(root);
  if (S.look) for (const job of jettyJobs(ctx)) S.jobs.push((_v, o, _f, _l, _x, _r, look) => { if (look) job(look, o); });
  const find = (pre: string) => { for (const l of Object.values(kit.layers)) for (const o of l) if (o.name.startsWith(pre)) return o as THREE.Mesh; return null; };
  const src: Record<Kind, THREE.Mesh | null> = { feature: find('trackside-feature') ?? find('trackside-solid'), decal: find('trackside-decal'), shade: find('trackside-shade'), fx: find('trackside-fx') };
  const patched = new Set<THREE.Material>();
  const patch = (m: THREE.Material) => {
    if (patched.has(m)) return; patched.add(m);
    const late = ctx.opts.host?.lateShader;
    const id = S.look ? 'it-stunts-riverfix2' : S.fix && S.fix !== 'earlier' ? 'it-stunts-wallfix' : 'it-stunts', shader = id === 'it-stunts' ? stuntShader : S.look ? (s: string) => riverShader(stuntShader(s)) : (s: string) => fixShader(stuntShader(s));
    if (late) late(m, id, shader);
    else { const prev = m.onBeforeCompile, key = m.customProgramCacheKey; m.onBeforeCompile = (s, r) => { prev.call(m, s, r); s.fragmentShader = shader(s.fragmentShader); }; m.customProgramCacheKey = () => key.call(m) + '|' + id; }
    m.needsUpdate = true;
  };
  const meshes: { m: THREE.Mesh; k: Kind }[] = [];
  const place = (m: THREE.Mesh, k: Kind, to: THREE.Object3D) => {
    const s = src[k]!;
    m.name = `stunts-${k}`; m.matrixAutoUpdate = false; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder;
    m.userData.bake = { exclude: true };
    to.add(m); meshes.push({ m, k });
  };
  const light = (g: Geo, extra: Lamp[]) => {
    const P = g.pos.a, N = g.nrm.a, L = g.lit.a, box = new THREE.Box3();
    for (let i = 0; i < g.count; i += 7) box.expandByPoint(new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
    box.expandByScalar(40);
    const ls = [...ctx.lamps, ...extra].filter((l) => box.containsPoint(new THREE.Vector3(...l.p)));
    for (let i = 0; i < g.count; i++) {
      let e = 0;
      for (const l of ls) {
        const dx = l.p[0] - P[i * 3]!, dy = l.p[1] - P[i * 3 + 1]!, dz = l.p[2] - P[i * 3 + 2]!, d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
        if (d2 > r2) continue;
        const ndl = (dx * N[i * 3]! + dy * N[i * 3 + 1]! + dz * N[i * 3 + 2]!) / (Math.sqrt(d2) || 1);
        e += l.k * (1 - d2 / r2) * (1.8 * Math.exp((-6 * d2) / r2) + 0.1) * (0.15 + 0.85 * Math.max(0, ndl));
      }
      L[i * 2] = 2.4 * (1 - Math.exp(-e * 0.8));
    }
  };

  const reach = ctx.tier >= 2 ? 140 : 90;
  const sets = new Map<string, { g: THREE.Group; batches: Batch[]; solid: Batch | undefined; tris: number; parts: number }>();
  // In wallfix dev mode the keys name its builds and '0' is the build it replaces.
  const fixDev = S.fix === 'dev' && S.mode !== 'dev';
  const bay = S.mode === 'dev' || fixDev ? null : bayMode(ctx.track.id);
  const build = (key: string, river: RiverFix | null = null, look: Look | null = null, jobs = S.jobs) => {
    bayNow.fix = key.startsWith('bay:') ? firstBay(bayMode(ctx.track.id, new URLSearchParams({ 'it.bayfix': key.slice(4) }))) : firstBay(bay);
    const v = fixDev || key.startsWith('bay:') ? S.mode : key, fix = fixDev ? (isFix(key) ? key : null) : S.fix === 'dev' ? null : S.fix;
    const g = new THREE.Group(), batches: Batch[] = []; root.add(g);
    let tris = 0, parts = 0, solid: Batch | undefined;
    if (v === '0') for (const [k, geo] of S.old) {
      if (!geo.idx.length || !src[k]) continue;
      if (k === 'feature') light(geo, []);
      place(new THREE.Mesh(geo.build(), src[k]!.material), k, g);
    } else {
      const fx = new Geo(), solids: Piece[] = [], decals: Piece[] = [], shades: Piece[] = [];
      for (const job of jobs) {
        const o = { near: new Geo(), far: new Geo(), decal: new Geo(), shade: new Geo() }, lamps: Lamp[] = [];
        job(v as Variant, o, fx, lamps, fix, river, look);
        if (!o.near.idx.length) continue;
        light(o.near, lamps); light(o.far, lamps);
        solids.push(o); decals.push({ near: o.decal }); shades.push({ near: o.shade });
        tris += o.near.triangles; parts++;
      }
      const batch = (k: Kind, list: Piece[], near: number, far = near) => {
        if (!src[k] || !list.some((p) => p.near.idx.length)) return undefined;
        const b = new Batch(list, src[k]!.material as THREE.Material, near, far);
        place(b.mesh, k, g); batches.push(b);
        return b;
      };
      solid = batch('feature', solids, reach, 900);
      // Foam has faded out by 160 m.
      batch('decal', decals, 160); batch('shade', shades, 200);
      if (fx.idx.length && src.fx) place(new THREE.Mesh(fx.build(), src.fx.material), 'fx', g);
    }
    const s = { g, batches, solid, tris, parts }; sets.set(look ?? river ?? key, s); return s;
  };
  const first = firstLanding(S.landing), apart = S.rise && (S.landing === 'dev' || !paved(first)) ? build(S.mode as Variant, null, null, [S.rise.job]) : null;
  if (apart) sets.delete(S.mode);
  const rise = S.rise && (S.landing === 'dev' || paved(first)) ? mountRise(S.rise.build(), first, S.landing === 'dev', root, src, (on) => { if (apart) apart.g.visible = on; }, (c) => kit.cut?.(c) ?? (() => {})) : null;
  const cam = new THREE.Vector3();
  let cur = build(fixDev ? firstWall() : S.mode === 'dev' ? VARIANTS[0] : S.mode, firstFix(S.river), firstLook(S.look));
  const cull = () => {
    root.visible = kit.isLayerVisible('feature');
    for (const { m, k } of meshes) { const mat = src[k]!.material as THREE.Material; if (k === 'feature') patch(mat); m.material = mat; }
    for (const p of cur.batches) p.update(cam);
    if (apart) for (const p of apart.batches) p.update(cam);
    rise?.update(cam);
    return cur.solid?.near ?? 0;
  };
  const show = (v: string) => {
    cur = sets.get(v) ?? build(v);
    for (const s of sets.values()) s.g.visible = s === cur;
    for (const o of stock) o.visible = v === (fixDev ? 'earlier' : '0');
    return { v, tris: cur.tris, near: cull(), parts: cur.parts };
  };
  const win = window as unknown as Record<string, unknown>;
  if (S.mode === 'dev' || fixDev) win.__stunts = { show };
  if (fixDev) exposeCalm(show);
  if (bay === 'dev') { baySwitches.set('stunts', (f) => show(`bay:${f ?? '0'}`)); exposeBay(); }
  if (S.river === 'dev') switches.set('stunts', (river) => {
    const v = S.mode as Variant;
    cur = sets.get(river ?? v) ?? build(v, river);
    for (const s of sets.values()) s.g.visible = s === cur;
    return { tris: cur.tris, near: cull() };
  });
  if (S.look === 'dev') lookSwitches.set('stunts', (look) => {
    const v = S.mode as Variant, river = firstFix(S.river)!;
    cur = sets.get(look ?? river) ?? build(v, river, look);
    for (const s of sets.values()) s.g.visible = s === cur;
    return { tris: cur.tris, near: cull() };
  });
  const update = kit.update, dispose = kit.dispose;
  kit.update = (dt, camera, time, simTime) => {
    update.call(kit, dt, camera, time, simTime);
    if (camera) { const c = camera as THREE.Camera; if (c.isCamera) c.getWorldPosition(cam); else { const q = camera as { x: number; y: number; z: number }; cam.set(q.x, q.y, q.z); } }
    cull();
  };
  kit.dispose = () => {
    built.afloat = null; rise?.dispose();
    for (const { m } of meshes) m.geometry.dispose();
    root.removeFromParent(); delete win.__stunts; if (S.river === 'dev') switches.delete('stunts'); if (bay === 'dev') baySwitches.delete('stunts'); if (S.look === 'dev') lookSwitches.delete('stunts'); carried.on = false; stock.length = 0; dispose.call(kit);
  };
  kit.group.userData.stunts = { tris: cur.tris, parts: cur.parts };
  cull();
}
