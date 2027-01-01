// Replaces the kit's boost pads, grind rails and remaining ramps with built objects that share its materials.
// The stock objects are still generated, so every other system sees the same kit, and are hidden at runtime.
import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { Pad, Rail, Ramp } from '../../contract';
import { type Ctx, type LodCell, type PathInfo } from '../../ctx';
import { lerp, type Geo } from '../../geo';
import type { Trackside, TracksideCut } from '../../types';
import { mineRail, recordOf } from '../circuit-b/record';
import { RAIL as HELD_RAIL, held, modeOf } from '../eutongsen-edges/flag';
import { Batch, type Piece } from '../stunts/batch';
import { dimming } from '../stunts-d2/flag';
import { VARIANTS, builtMode, type Variant } from './flag';
import { out, type Out } from './kit';
import { buildPad } from './pad';
import { buildRail, railRun, type RailRun } from './rail';
import { buildRamp } from './ramp';
import { builtShader } from './shader';

type Job = (v: Variant, o: Out) => void;
type Span = [number, number];

const inside = (list: Span[] | undefined, s: number) => !!list?.some(([a, b]) => s >= a && s <= b);
/** Spans left to other owners. */
const KEEP: Record<string, Span[]> = { 'skyline-glide': [[1310, 2500]] };
/** Pads another stretch removes at night. */
const KEEP_PADS: Record<string, Span[]> = { 'marina-night': [[2690, 3190]] };
/** Rails another layer already rebuilt. */
const KEEP_RAILS: Record<string, Span[]> = { 'marina-night': [[1037, 1293], [1990, 2690], [3184, 3540]] };
/** Rails their track dresses itself. */
const OWN_RAILS = new Set(['shore-rail']);

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

class Built {
  jobs: Job[] = [];
  /** The rail `eutongsen-edges` redraws, built apart so it can be swapped. */
  apart: { R: RailRun; parts: Span[]; jobs: Job[] } | null = null;
  stock = new Set<string>();
  box = new THREE.Box3();
  rails = new Set<Rail>();
  constructor(readonly ctx: Ctx, readonly mode: Variant | 'dev') {}
  main(pi: PathInfo, s: number) { return this.ctx.sample(pi, s).mainS; }

  private note(g: Geo, from: number) {
    const P = g.pos.a, v = new THREE.Vector3();
    for (let i = from; i < g.count; i++) {
      const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
      this.stock.add(key(x, y, z)); this.box.expandByPoint(v.set(x, y, z));
    }
  }
  /** Runs a stock builder and remembers what it drew. */
  record(draw: () => void) {
    const c = this.ctx, seen = new Map<Geo, number>(), cells = new Map<LodCell, number>();
    const watch = (g: Geo | undefined) => { if (g && !seen.has(g)) seen.set(g, g.count); };
    const cell = (l: LodCell) => { if (!cells.has(l)) { cells.set(l, l.jobs.length); watch(l.far); } };
    const geo = c.geo, lod = c.lod;
    c.geo = (s, l) => { const g = geo.call(c, s, l); watch(g); return g; };
    c.lod = (t) => { const l = lod.call(c, t); cell(l); return l; };
    try { draw(); } finally { delete (c as Partial<Ctx>).geo; delete (c as Partial<Ctx>).lod; }
    for (const [g, n] of seen) this.note(g, n);
    for (const [l, n] of cells) for (let i = n; i < l.jobs.length; i++) {
      const job = l.jobs[i]!;
      l.jobs[i] = (g) => { const k = g.count; job(g); this.note(g, k); };
    }
  }
}

const live = new WeakMap<Ctx, Built | null>();
let latest: Built | null = null;
function of(ctx: Ctx): Built | null {
  let s = live.get(ctx);
  if (s === undefined) {
    const m = ctx.tier > 0 ? builtMode(ctx.track.id) : null;
    live.set(ctx, (s = m ? new Built(ctx, m) : null));
    latest = s;
  }
  return s;
}

/** Each hook draws the stock object itself and returns true when it has taken it over. */
export function builtRamp(ctx: Ctx, pi: PathInfo, r: Ramp, draw: () => void): boolean {
  const S = of(ctx);
  if (!S || ctx.track.id !== 'marina-night' || r.height <= 0.05 || ctx.sample(pi, r.s - 0.5).kind === 'water') return false;
  S.record(draw);
  S.jobs.push((v, o) => buildRamp(ctx, pi, r, v, o));
  return true;
}

export function builtPad(ctx: Ctx, pi: PathInfo, p: Pad, draw: () => void): boolean {
  const S = of(ctx);
  if (!S) return false;
  const m = S.main(pi, p.s);
  if (inside(KEEP[ctx.track.id], m) || inside(KEEP_PADS[ctx.track.id], m) || ctx.sample(pi, p.s).kind === 'water') return false;
  S.record(draw);
  S.jobs.push((v, o) => buildPad(ctx, pi, p, v, o));
  return true;
}

export function builtRail(ctx: Ctx, pi: PathInfo, r: Rail, parts: [number, number][], draw: () => void): boolean {
  const S = of(ctx);
  if (!S || r.closed || OWN_RAILS.has(r.name)) return false;
  const id = ctx.track.id, n = r.points.length, L = r.s1 - r.s0, at = (i: number) => lerp(r.s0, r.s1, i / (n - 1));
  const m0 = S.main(pi, r.s0), m1 = S.main(pi, r.s1);
  if (mineRail(r) && recordOf(ctx)) return false;
  if (inside(KEEP[id], m0) || KEEP_RAILS[id]?.some(([a, b]) => m1 >= a && m0 <= b)) return false;
  for (let i = 0; i < n; i++) { const q = ctx.sample(pi, at(i)); if (!q.solid || q.kind === 'water') return false; }
  const spans: Span[] = parts.map(([a, b]) => [at(a) - r.s0, at(b) - r.s0]);
  S.record(draw);
  S.rails.add(r);
  const R = railRun(ctx, pi, r);
  const jobs = r.name === HELD_RAIL && S.mode !== 'dev' && modeOf(id) ? (S.apart = { R, parts: spans, jobs: [] }).jobs : S.jobs;
  for (const [a, b] of spans) {
    const k = Math.max(1, Math.round((b - a) / 30));
    for (let i = 0; i < k; i++) jobs.push((v, o) => buildRail(R, lerp(a, b, i / k), lerp(a, b, (i + 1) / k), v, o));
  }
  return true;
}

/** Draws extras that another builder adds to a rail, hiding them with the stock rail when it was taken over. */
export function builtRailExtra(ctx: Ctx, r: Rail, draw: () => void) {
  const S = live.get(ctx);
  if (S?.rails.has(r)) S.record(draw); else draw();
}

type Kind = 'feature' | 'shade' | 'fx';

const patched = new WeakSet<THREE.Material>();
/** Splices the built patterns into a kit material, after every other layer sharing it. */
export function patchBuilt(ctx: Ctx, m: THREE.Material) {
  if (patched.has(m)) return; patched.add(m);
  if (ctx.opts.host?.lateShader) extendMaterial(m, { id: 'it-stunts-d', order: 2020, uniforms: { sdDim: dimming }, apply: (s) => { s.fragmentShader = builtShader(s.fragmentShader); } });
  else { const prev = m.onBeforeCompile, k = m.customProgramCacheKey; m.onBeforeCompile = (s, r) => { prev.call(m, s, r); s.uniforms.sdDim = dimming; s.fragmentShader = builtShader(s.fragmentShader); }; m.customProgramCacheKey = () => k.call(m) + '|it-stunts-d'; }
  m.needsUpdate = true;
}

/** Adds the taken-over objects to a built kit. */
export function attachBuilt(kit: Trackside) {
  const S = latest; latest = null;
  if (!S || !(S.jobs.length || S.apart) || !kit.cut) return;
  const ctx = S.ctx, cut = kit.cut.bind(kit), root = new THREE.Group(); root.name = 'trackside-stunts-d';
  const find = (pre: string) => { for (const l of Object.values(kit.layers)) for (const o of l) if (o.name.startsWith(pre)) return o as THREE.Mesh; return null; };
  const src: Record<Kind, THREE.Mesh | null> = { feature: find('trackside-feature') ?? find('trackside-solid'), shade: find('trackside-shade'), fx: find('trackside-fx') };
  if (!src.feature) return;
  kit.group.add(root);

  const hide: TracksideCut = {
    layers: ['feature', 'fx', 'solid', 'detail'], box: S.box.clone().expandByScalar(1),
    hit: (_x, _y, _z, v, g) => { const P = g.attributes.position!; return S.stock.has(key(P.getX(v), P.getY(v), P.getZ(v))); },
  };
  let unhide: (() => void) | null = null;
  const setHidden = (on: boolean) => { if (on && !unhide) unhide = cut(hide); else if (!on && unhide) { unhide(); unhide = null; } };

  const patch = (m: THREE.Material) => patchBuilt(ctx, m);
  const floor = ctx.theme.id === 'night-circuit' ? 1.1 : 0.35;
  const light = (g: Geo) => {
    const P = g.pos.a, N = g.nrm.a, L = g.lit.a, box = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < g.count; i += 5) box.expandByPoint(v.fromArray(P, i * 3));
    box.expandByScalar(45);
    const ls = ctx.lamps.filter((l) => box.containsPoint(v.set(...l.p)));
    for (let i = 0; i < g.count; i++) {
      let e = 0;
      for (const l of ls) {
        const dx = l.p[0] - P[i * 3]!, dy = l.p[1] - P[i * 3 + 1]!, dz = l.p[2] - P[i * 3 + 2]!, d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
        if (d2 > r2) continue;
        const ndl = (dx * N[i * 3]! + dy * N[i * 3 + 1]! + dz * N[i * 3 + 2]!) / (Math.sqrt(d2) || 1);
        e += l.k * (1 - d2 / r2) * (1.8 * Math.exp((-6 * d2) / r2) + 0.1) * (0.15 + 0.85 * Math.max(0, ndl));
      }
      L[i * 2] = Math.max(floor * (0.7 + 0.3 * Math.max(0, N[i * 3 + 1]!)), 2.4 * (1 - Math.exp(-e * 0.8)));
    }
  };

  const meshes: { m: THREE.Mesh; k: Kind }[] = [];
  const reach = ctx.tier >= 2 ? 120 : 70;
  const sets = new Map<string, { g: THREE.Group; batches: Batch[]; solid: Batch | undefined; tris: number }>();
  const build = (v: string, jobs = S.jobs) => {
    const g = new THREE.Group(), batches: Batch[] = []; root.add(g);
    let tris = 0, solid: Batch | undefined;
    if (v !== '0') {
      const lists: Record<Kind, Piece[]> = { feature: [], shade: [], fx: [] };
      for (const job of jobs) {
        const o = out(); job(v as Variant, o);
        if (!o.near.idx.length) continue;
        light(o.near); light(o.far);
        lists.feature.push(o); lists.shade.push({ near: o.shade }); lists.fx.push({ near: o.fx });
        tris += o.near.triangles;
      }
      const batch = (k: Kind, near: number, far = near) => {
        const s = src[k];
        if (!s || !lists[k].some((p) => p.near.idx.length)) return undefined;
        const b = new Batch(lists[k], s.material as THREE.Material, near, far), m = b.mesh;
        m.name = `stunts-d-${k}`; m.matrixAutoUpdate = false; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder;
        m.userData.bake = { exclude: true };
        g.add(m); meshes.push({ m, k }); batches.push(b);
        return b;
      };
      solid = batch('feature', reach, 600);
      batch('shade', 120); batch('fx', 200);
    }
    const s = { g, batches, solid, tris }; if (jobs === S.jobs) sets.set(v, s); return s;
  };
  const first = ctx.paths[0]!.p.samples[0]!.pos, cam = new THREE.Vector3(first.x, first.y, first.z);
  // Dev mode starts on the stock objects, so cuts by other systems land first.
  let cur = build(S.mode === 'dev' ? '0' : S.mode);
  setHidden(S.mode !== 'dev');
  const apart = S.apart && S.mode !== 'dev' ? build(S.mode, S.apart.jobs) : null;
  if (S.apart && apart?.solid) {
    const of = (k: Kind) => (apart.g.getObjectByName(`stunts-d-${k}`) as THREE.Mesh | undefined) ?? null;
    held.rail = { R: S.apart.R, parts: S.apart.parts, solid: apart.solid.mesh, shade: of('shade'), root, light, hide: (on) => { apart.g.visible = !on; } };
  }
  const cull = () => {
    root.visible = kit.isLayerVisible('feature');
    for (const { m, k } of meshes) { const mat = src[k]!.material as THREE.Material; if (k === 'feature') patch(mat); m.material = mat; }
    for (const b of cur.batches) b.update(cam);
    if (apart?.g.visible) for (const b of apart.batches) b.update(cam);
    return cur.solid?.near ?? 0;
  };
  const show = (v: string) => {
    cur = sets.get(v) ?? build(v);
    for (const s of sets.values()) s.g.visible = s === cur;
    setHidden(v !== '0');
    return { v, tris: cur.tris, near: cull(), parts: S.jobs.length };
  };
  const win = window as unknown as Record<string, unknown>;
  if (S.mode === 'dev') win.__stuntsD = { show, root };
  const update = kit.update, dispose = kit.dispose;
  kit.update = (dt, camera, time, simTime) => {
    update.call(kit, dt, camera, time, simTime);
    if (camera) { const c = camera as THREE.Camera; if (c.isCamera) c.getWorldPosition(cam); else { const q = camera as { x: number; y: number; z: number }; cam.set(q.x, q.y, q.z); } }
    cull();
  };
  kit.dispose = () => {
    for (const { m } of meshes) m.geometry.dispose();
    if (apart) held.rail = null;
    root.removeFromParent(); delete win.__stuntsD; dispose.call(kit);
  };
  kit.group.userData.stuntsD = { tris: cur.tris, parts: S.jobs.length };
  cull();
}
