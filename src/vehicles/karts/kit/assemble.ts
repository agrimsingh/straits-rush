import * as THREE from 'three';
import { FIT } from '../../core/fit';
import { liveEnv } from '../../core/renderBridge';
import type { BuildOpts, DriveState, KartAnchors, KartInstance, KartModelDef, Lod, VehicleEnv } from '../../core/types';
import { Builder, paintAlbedo, bakeAO, pack, toGeometry, type AoOpts, type Packed } from './builder';
import { clamp01, mix, smooth, withDetail, withHero, type V3 } from './geo';
import { BODY_FLAG, edgeMask, layoutDetail, type Finish, type Lid } from './detail';
import { DATA_BONE, DETAIL_BONE, kartMaterial } from './material';
import {
  buildFoil, buildGlider, buildLiftPoints, buildSeat, buildSteering, buildSuspension, buildUndertray, exhaustTip, foilMount, gliderLayout, headlamp, tailbar,
  type FoilStyle, type GliderStyle, type LampOpts, type SeatStyle, type SteeringStyle, type SuspensionStyle, type UndertrayStyle,
} from './parts';
import type { MaterialRef } from './roles';
import { CORNERS, buildWheels, resolveWheels, type WheelDims, type WheelStyle, type WheelStyleName } from './wheels';

/** Whole-kart budgets including kit parts. */
export const KART_BUDGET = { triangles: [30000, 8000, 2000], draws: [8, 3, 2] } as const;
/** Finer LOD 0 for the focused kart on the high and ultra tiers. */
export const HERO_DETAIL = { scale: [1, 1, 1.3, 1.5], triangles: [30000, 30000, 55000, 75000] } as const;

export interface KartRig {
  /** Transform `bone` about `pivot` (kart space), relative to the chassis. q defaults to identity. */
  pose(bone: string, pivot: V3, q?: THREE.Quaternion, offset?: V3, scale?: number): void;
  /** Level of the 'aux' emission channel. */
  aux: number;
}

export interface KartSpec {
  /** Cache key, normally the kart id. */
  id: string;
  /** Optional async preparation (e.g. loading assets) before `body`. Runs once. */
  load?(env: VehicleEnv): Promise<void>;
  /** Add body parts. Called once per LOD; helper tessellation adapts automatically. */
  body(b: Builder): void;
  wheels?: WheelStyle | WheelStyleName;
  anchors?: Partial<Omit<KartAnchors, 'wheels' | 'wheelRadius'>>;

  seat?: SeatStyle | false;
  steering?: SteeringStyle | false;
  suspension?: SuspensionStyle | false;
  undertray?: UndertrayStyle | false;
  glider?: GliderStyle | false;
  foils?: FoilStyle | false;
  /** Material for lift-point hardware, or false to model your own. */
  liftPoints?: MaterialRef | false;
  /** Default lamps and exhausts at the anchors. Pass false when `body` adds its own. */
  headlamps?: (LampOpts & { dir?: V3 }) | false;
  tailbar?: { width?: number; height?: number; curve?: number; pts?: V3[] } | false;
  exhausts?: { radius?: number; length?: number; mat?: MaterialRef } | false;

  /** Scales body motion: `gain` multiplies pitch and roll, `lag` (seconds) slows the response. */
  motion?: { gain?: number; lag?: number };
  /** Bodywork finish: clean gloss (default), even satin, used work paint or grained powder coat. */
  finish?: Finish;
  /** Hand-placed deck lids, at most one ahead of the cockpit and one behind. */
  lids?: readonly Lid[];
  /** Road grime 0..1. Default 0.2. */
  grime?: number;
  ao?: AoOpts | false;
  /** Tessellation multiplier per LOD. */
  detail?: [number, number, number];
  /** Animate custom bones each frame. */
  animate?(rig: KartRig, s: DriveState, dt: number): void;
}

interface Built { opaque: THREE.BufferGeometry; glass: THREE.BufferGeometry | null; triangles: number; ms: number }
interface Cache { detail?: Float32Array; hero?: Built; bones: string[]; lods: (Built | undefined)[]; ready?: Promise<void> }
const caches = new Map<string, Cache>();

const FIXED = ['chassis', 'steer', ...CORNERS.flatMap((c) => ['wheel' + c, 'hub' + c, 'foil' + c, 'fin' + c]), 'wingL', 'wingR', 'strutL', 'strutR', 'seatFill', 'detail'];
const OFFSET = DATA_BONE + 1;
const SPLAY = 0.06;

function layout(spec: KartSpec) {
  const wheels = resolveWheels(spec.wheels);
  const gl = gliderLayout(spec.glider || {});
  const a = spec.anchors ?? {};
  const anchors: KartAnchors = {
    exhausts: a.exhausts ?? [[-0.2, 0.3, 1.0], [0.2, 0.3, 1.0]],
    wheels: wheels.dims.map((d) => [d.c[0], 0, d.c[2]] as V3) as KartAnchors['wheels'],
    wheelRadius: wheels.dims[0].r,
    liftPoints: a.liftPoints ?? [...FIT.liftPoints],
    headlights: a.headlights ?? [[-0.3, 0.4, -0.95], [0.3, 0.4, -0.95]],
    taillights: a.taillights ?? [[0, 0.42, 1.0]],
    gliderTips: a.gliderTips ?? [[-gl.tip[0], gl.tip[1], gl.tip[2]], gl.tip],
  };
  return { wheels, gl, anchors };
}
type Layout = ReturnType<typeof layout>;

function populate(b: Builder, spec: KartSpec, L: Layout) {
  b.with({ tag: 'body' }, () => spec.body(b));
  const deck = b.recs.filter((r) => !r.glass && !r.o.noOcclude && r.bone === 0).map((r) => r.geo);
  b.with({ tag: 'lamps' }, () => {
    if (spec.headlamps !== false) for (const h of L.anchors.headlights) {
      const o = spec.headlamps || {};
      headlamp(b, h, o.dir ? [o.dir[0] * (h[0] < 0 ? -1 : 1), o.dir[1], o.dir[2]] : [0, 0, -1], o);
    }
    if (spec.tailbar !== false) {
      const o = spec.tailbar || {}, c = L.anchors.taillights[0], w = (o.width ?? 0.8) / 2;
      tailbar(b, o.pts ?? Array.from({ length: 13 }, (_, i) => { const t = i / 6 - 1; return [c[0] + t * w, c[1], c[2] - (o.curve ?? 0.06) * t * t] as V3; }), { height: o.height });
    }
    if (spec.exhausts !== false) for (const e of L.anchors.exhausts) exhaustTip(b, e, { mount: 'castMetal', ...(spec.exhausts || {}) });
  });
  if (spec.seat !== false) buildSeat(b, spec.seat || {});
  if (spec.steering !== false) buildSteering(b, spec.steering || {});
  if (spec.undertray !== false) buildUndertray(b, spec.undertray || {});
  if (spec.liftPoints !== false) buildLiftPoints(b, L.anchors.liftPoints, spec.liftPoints);
  buildWheels(b, L.wheels);
  L.wheels.dims.forEach((d: WheelDims, i) => {
    if (spec.suspension !== false) buildSuspension(b, CORNERS[i], d.c, d.w, d.rim, i > 1, spec.suspension || {});
    if (spec.foils !== false) buildFoil(b, CORNERS[i], d.c, i > 1, Math.abs(d.c[0]) + d.w / 2, spec.foils || {});
  });
  if (spec.glider !== false) buildGlider(b, spec.glider || {}, deck);
}

/** Generate one LOD's parts, shrinking tessellation if it exceeds budget. */
export function generateParts(spec: KartSpec, lod: Lod, bones: string[] = [...FIXED], L = layout(spec), hero = 0): Builder {
  let k = (spec.detail?.[lod] ?? [1, 0.45, 0.2][lod]) * (hero ? HERO_DETAIL.scale[hero] : 1);
  const budget = hero ? HERO_DETAIL.triangles[hero] : KART_BUDGET.triangles[lod];
  let b!: Builder;
  for (let i = 0; i < 5; i++) {
    b = withHero(hero > 0, () => withDetail(k, () => { const x = new Builder(lod, bones); populate(x, spec, L); return x; }));
    if (b.triangles <= budget) break;
    k *= Math.max(0.6, Math.sqrt(budget / b.triangles) * 0.97);
  }
  return b;
}

export function packParts(b: Builder, spec: Pick<KartSpec, 'ao' | 'finish' | 'lids' | 'wheels'> = {}, hero = 0): { opaque: Packed; glass: Packed | null; detail: Float32Array } {
  const detail = layoutDetail(b.recs, { finish: spec.finish, lids: spec.lids, wheel: resolveWheels(spec.wheels).dims[3] });
  if (hero) {
    for (const r of b.recs) if (!r.glass) r.edge = (r.detail ?? 0) & BODY_FLAG ? edgeMask(r.geo) : new Float32Array(r.geo.count);
  }
  const op = b.recs.filter((r) => !r.glass), gl = b.recs.filter((r) => r.glass);
  const ao = spec.ao === false ? op.map(() => null)
    : bakeAO(op.map((r) => ({ geo: r.geo, occlude: !r.o.noOcclude })), { cell: hero ? 0.018 : [0.025, 0.035, 0.05][b.lod], rays: hero ? 16 : [10, 8, 6][b.lod], ...(spec.ao || {}) }).map((a, i) => (op[i].o.noAo ? null : a));
  return { opaque: pack(op, ao, OFFSET)!, glass: pack(gl, gl.map(() => null), OFFSET), detail };
}

function ensure(spec: KartSpec): Cache {
  let c = caches.get(spec.id);
  if (!c) caches.set(spec.id, (c = { bones: [...FIXED], lods: [] }));
  return c;
}
export function clearKartCache(id?: string) { if (id) caches.delete(id); else caches.clear(); }

function built(spec: KartSpec, c: Cache, lod: Lod, L: Layout, hero = 0): Built {
  if (hero && lod === 0) {
    if (!c.hero) {
      const t = performance.now(), p = packParts(generateParts(spec, 0, c.bones, L, hero), spec, hero);
      c.detail ??= p.detail;
      c.hero = { opaque: toGeometry(p.opaque), glass: p.glass ? toGeometry(p.glass) : null, triangles: (p.opaque.index.length + (p.glass?.index.length ?? 0)) / 3, ms: performance.now() - t };
    }
    return c.hero;
  }
  let r = c.lods[lod];
  if (!r) {
    const t = performance.now(), p = packParts(generateParts(spec, lod, c.bones, L), spec);
    c.detail ??= p.detail;
    r = c.lods[lod] = { opaque: toGeometry(p.opaque), glass: p.glass ? toGeometry(p.glass) : null, triangles: (p.opaque.index.length + (p.glass?.index.length ?? 0)) / 3, ms: performance.now() - t };
  }
  return r;
}
/** Build-time stats of cached LODs. */
export const kartStats = (id: string) => caches.get(id)?.lods.map((l) => l && { triangles: l.triangles, draws: l.glass ? 2 : 1, ms: Math.round(l.ms) });
export const heroStats = (id: string) => { const l = caches.get(id)?.hero; return l && { triangles: l.triangles, draws: l.glass ? 2 : 1, ms: Math.round(l.ms) }; };

// ---------- runtime ----------
const Y = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0), ZA = new THREE.Vector3(0, 0, 1);
const STEER_AXIS = new THREE.Vector3(...FIT.wheelAxis).normalize();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _t = new THREE.Matrix4(), _v = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const PIVOT = new THREE.Vector3(0, 0.25, 0);

/** out = T(to) * R(q) * S(s) * T(-from) */
function about(out: THREE.Matrix4, from: THREE.Vector3, q: THREE.Quaternion, to: THREE.Vector3, s: THREE.Vector3 = _one) {
  return out.compose(to, q, s).multiply(_t.makeTranslation(-from.x, -from.y, -from.z));
}

/** Whether a racer is known to have no tail, so the seat opening can be closed. */
export const tailless = (r: BuildOpts['racer']) => !!r && (r.kind === 'human' || r.kind === 'automaton' || r.rig === 'wide-mount');

/** Directly driven skeleton. Only `flush` writes it, so only `flush` flags an upload. */
class KartSkeleton extends THREE.Skeleton {
  override update() {}
}

export async function assembleKart(spec: KartSpec, env: VehicleEnv, opts: BuildOpts): Promise<KartInstance> {
  const cache = ensure(spec);
  if (spec.load) await (cache.ready ??= spec.load(env));
  const L = layout(spec);
  const minLod = opts.minLod ?? 0;
  const level = Math.min(3, env.quality?.level ?? 0);
  // In the studio the lead kart stands in for the focused one.
  const hero = level >= 2 && minLod === 0 && !opts.rival && (opts.hero ?? (env.studio && !opts.seed)) ? level : 0;
  built(spec, cache, minLod, L, hero);

  const MAXB = OFFSET + Math.max(cache.bones.length, FIXED.length + 24);
  const bones = Array.from({ length: MAXB }, (_, i) => { const b = new THREE.Bone(); b.name = cache.bones[i - OFFSET] ?? ''; return b; });
  const skel = new KartSkeleton(bones, bones.map(() => new THREE.Matrix4()));
  // Shared with the bones so CPU-side queries (bounds, raycasts) see the live pose.
  const M: THREE.Matrix4[] = bones.map((_, i) => bones[i + OFFSET]?.matrixWorld ?? new THREE.Matrix4());
  const d0 = new Float32Array(16);
  (['primary', 'secondary', 'trim'] as const).forEach((k, i) => d0.set(paintAlbedo(opts.livery?.[k] ?? opts.kart?.defaultPaint[k]), i * 4));
  d0[3] = Math.max(0, Math.min(99, Math.round(opts.number ?? 0)));
  d0[15] = spec.grime ?? 0.2;
  for (const m of M) m.identity();
  const d1 = Float32Array.from(cache.detail!);

  const object = new THREE.Group(); object.name = `kart-${spec.id}`;
  const seat = new THREE.Object3D(); seat.name = 'seat'; seat.matrixAutoUpdate = false;
  object.add(seat);

  const meshes: { lod: Lod; list: THREE.SkinnedMesh[] }[] = [];
  const chassis = M[0], sphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0.2), 2.4);
  const idx = (n: string) => cache.bones.indexOf(n);
  const fill = tailless(opts.racer);
  const I = { fill: idx('seatFill'), steer: idx('steer'), wing: [idx('wingL'), idx('wingR')], strut: [idx('strutL'), idx('strutR')],
    c: CORNERS.map((c) => ({ w: idx('wheel' + c), h: idx('hub' + c), f: idx('foil' + c), fin: idx('fin' + c) })) };
  const cs = L.wheels.dims.map((d) => new THREE.Vector3(...d.c));
  const hinges = L.wheels.dims.map((d) => new THREE.Vector3(...foilMount(d.c, Math.abs(d.c[0]) + d.w / 2)));
  const tops = [-1, 1].map((s) => new THREE.Vector3(L.gl.top[0] * s, L.gl.top[1], L.gl.top[2]));
  const mounts = [-1, 1].map((s) => new THREE.Vector3(L.gl.mount[0] * s, L.gl.mount[1], L.gl.mount[2]));
  const wheelC = new THREE.Vector3(...FIT.wheelCenter);
  const maxSteer = L.wheels.s.maxSteer ?? 0.36;

  const rig: KartRig = {
    aux: 0,
    pose(bone, pivot, q, offset, scale = 1) {
      const i = idx(bone); if (i < 0) return;
      _p.set(pivot[0], pivot[1], pivot[2]);
      _v.set(_p.x + (offset?.[0] ?? 0), _p.y + (offset?.[1] ?? 0), _p.z + (offset?.[2] ?? 0));
      about(M[i], _p, q ?? _q.identity(), _v, _s.setScalar(Math.max(scale, 1e-4))).premultiply(chassis);
    },
  };

  let lastSpin = NaN, shown = 0, brake = 0, lod: Lod = minLod;
  const gain = spec.motion?.gain ?? 1, lag = spec.motion?.lag ?? 0;
  let pitch = 0, roll = 0, glide = 0, settle = 0, settleV = 0, deployed = false;
  const flush = () => {
    const bm = skel.boneMatrices!; // reallocated when the bone texture is created
    bm.set(d0, DATA_BONE * 16);
    for (let i = 0; i < cache.bones.length && i + OFFSET < MAXB; i++) M[i].toArray(bm, (i + OFFSET) * 16);
    bm.set(d1, DETAIL_BONE * 16);
    if (skel.boneTexture) skel.boneTexture.needsUpdate = true;
  };

  const apply = (dt: number, s: DriveState) => {
    // Chassis about a pivot near wheel-centre height.
    const airborne = clamp01(Math.max(s.air, s.glide));
    const follow = lag > 0 && dt > 0 ? 1 - Math.exp(-dt / lag) : 1;
    pitch += (s.pitch * gain - pitch) * follow; roll += (s.roll * gain - roll) * follow;
    _q.setFromEuler(_e.set(pitch, 0, roll, 'YXZ'));
    about(chassis, PIVOT, _q, _v.set(0, PIVOT.y + s.heave, 0));
    seat.matrix.copy(chassis); seat.matrixWorldNeedsUpdate = true;
    _q3.copy(_q);

    // Visible wheel spin is capped while blurred to avoid strobing.
    const sp = Math.abs(s.speed) * (1 - s.water * 0.8), blur = smooth(5, 16, sp);
    const ds = Number.isNaN(lastSpin) ? 0 : s.wheelSpin - lastSpin; lastSpin = s.wheelSpin;
    const capA = Math.max(dt, 1 / 120) * 24;
    shown += blur > 0 ? Math.sign(ds) * Math.min(Math.abs(ds), capA) : ds;
    const water = smooth(0, 1, s.water), tilt = (20 * Math.PI) / 180 * water;

    L.wheels.dims.forEach((d, i) => {
      const sg = Math.sign(d.c[0]), rear = i > 1, c = cs[i];
      // Planted on the ground; follows the chassis in the air.
      _p.copy(c);
      _v.copy(c).applyMatrix4(chassis);
      _p.y = _v.y + Math.max(-0.07, Math.min(0.07, _p.y - _v.y));
      _v.y -= 0.035;
      _p.lerp(_v, airborne);
      _p.y += 0.05 * water; _p.x += sg * SPLAY * water;
      _q.identity().slerp(_q3, airborne);
      const steer = rear ? 0 : s.steer * maxSteer * mix(1, 0.6, clamp01(s.speed01));
      _q.multiply(_q2.setFromAxisAngle(Y, steer)).multiply(_q2.setFromAxisAngle(ZA, -sg * tilt)); // tops lean outward
      about(M[I.c[i].h], c, _q, _p);
      about(M[I.c[i].w], c, _q.multiply(_q2.setFromAxisAngle(XA, -(shown * (cs[0].y / c.y)))), _p);
      // Foils deploy from the hub and hinge down to level.
      const hub = M[I.c[i].h], arm = M[I.c[i].f], h = hinges[i];
      const ext = smooth(0.1, 0.45, s.water), f = smooth(0.4, 1, s.water);
      about(arm, c, _q.identity(), _v.set(c.x - sg * 0.06 * (1 - ext), c.y, c.z), _s.setScalar(Math.max(1e-4, ext))).premultiply(hub);
      _q.setFromAxisAngle(ZA, sg * mix(1.5, tilt, f));
      about(M[I.c[i].fin], h, _q, h).premultiply(arm);
    });

    if (fill) M[I.fill].copy(chassis); else M[I.fill].makeScale(1e-4, 1e-4, 1e-4).setPosition(0, 0.4, 0.35).premultiply(chassis);
    about(M[I.steer], wheelC, _q.setFromAxisAngle(STEER_AXIS, s.wheelTurn), wheelC).premultiply(chassis);

    // Glider: climb behind the head, then sweep forward and open over the cockpit.
    // Deployment is paced a little slower than the drive signal, then the canopy settles on a spring.
    const target = clamp01(s.glide);
    glide = dt > 0 ? (target > glide ? Math.min(target, glide + dt / 0.4) : Math.max(target, glide - dt / 0.35)) : target;
    if (glide >= 0.98 && !deployed) { deployed = true; settleV = dt > 0 ? 1.6 : 0; } else if (glide < 0.6) deployed = false;
    if (dt > 0) { const h = Math.min(dt, 1 / 30); settleV += (-160 * settle - 9 * settleV) * h; settle += settleV * h; }
    const rise = smooth(0, 0.5, glide), fwd = smooth(0.35, 0.8, glide), open = smooth(0.35, 1, glide);
    const flex = (Math.sin(s.time * 9 + s.seed) * 0.012 + settle) * open;
    for (let k = 0; k < 2; k++) {
      const sg = k ? 1 : -1, mo = mounts[k], tp = tops[k];
      _v.set(mix(mo.x, tp.x, rise), mix(mo.y, tp.y, rise), mix(mo.z, tp.z, tp.z < mo.z ? fwd : rise));
      about(M[I.strut[k]], tops[k], _q.identity(), _v).premultiply(chassis);
      // Fold the span rearward for both halves.
      _q.setFromAxisAngle(Y, -sg * (1 - open) * 1.45).multiply(_q2.setFromAxisAngle(ZA, sg * (flex + 0.3 * (1 - open))));
      const vis = smooth(0.02, 0.4, s.glide), g = Math.max(1e-4, vis);
      about(M[I.wing[k]], tops[k], _q, _v, _s.set(g * mix(0.3, 1, open), g * mix(0.5, 1, open), g * mix(0.45, 1, open)));
      M[I.wing[k]].premultiply(chassis);
    }

    spec.animate?.(rig, s, dt);

    // Lamps.
    brake += (clamp01(s.brake) - brake) * (dt > 0 ? 1 - Math.exp(-30 * dt) : 1);
    const le = env.studio ? null : liveEnv();
    const ex = (le?.baseExposure ?? 0) > 0 ? 1 / Math.max(1, le!.baseExposure) : 1;
    const n = clamp01(s.night);
    d0[7] = mix(1.4, 3.5, n) * ex;
    // The shader spreads this over a small bright core inside a dimmer lens.
    d0[11] = (mix(0.22, 3.2, n) + brake * mix(1.8, 1.6, n)) * ex;
    d1[1] = n; d1[2] = brake;
    d0[12] = blur; d0[13] = s.boost * 3 * ex; d0[14] = rig.aux * ex;
    flush();
  };

  const rest = { heave: 0, pitch: 0, roll: 0, air: 0, glide: 0, water: 0, speed: 0, speed01: 0, wheelSpin: 0, steer: 0, wheelTurn: 0, brake: 0, boost: 0, night: env.env?.night ?? 0, time: 0, seed: opts.seed ?? 0, drift: 0, lean: 0, throttle: 0, impact: 0 } as unknown as DriveState;
  apply(0, rest); lastSpin = NaN;

  const setLod = (l: Lod) => {
    lod = Math.max(l, minLod) as Lod;
    if (!meshes.some((m) => m.lod === lod)) {
      const g = built(spec, cache, lod, L, hero), list: THREE.SkinnedMesh[] = [];
      const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean) => {
        const m = new THREE.SkinnedMesh(geo, mat);
        m.bindMode = THREE.DetachedBindMode;
        m.bind(skel, new THREE.Matrix4());
        m.boundingSphere = sphere; m.castShadow = shadow; m.receiveShadow = lod < 2;
        object.add(m); list.push(m);
        return m;
      };
      mk(g.opaque, kartMaterial(lod === 0 && !opts.rival ? (hero ? 'hero' : 'hi') : 'mid', env.materials), lod < 2);
      if (g.glass) mk(g.glass, kartMaterial('glass', env.materials), false).renderOrder = 1;
      meshes.push({ lod, list });
      flush();
    }
    for (const m of meshes) for (const x of m.list) x.visible = m.lod === lod;
  };
  setLod(minLod);
  const setLivery = (l: BuildOpts['livery']) => { (['primary', 'secondary', 'trim'] as const).forEach((k, i) => d0.set(paintAlbedo(l[k]).slice(0, 3), i * 4)); flush(); };
  return { object, seat, anchors: L.anchors, setLod, setLivery, update: apply, dispose: () => skel.dispose() };
}

/** Wrap a spec as a registrable model. */
export const defineKart = (spec: KartSpec): KartModelDef => ({
  id: spec.id,
  build: (env, o) => assembleKart(spec, env, o),
  async sample(env, o) {
    // The shared textures and the geometry each get a turn of their own.
    kartMaterial('mid', env.materials);
    await new Promise((r) => setTimeout(r, 30));
    const k = await assembleKart(spec, env, { ...o, minLod: 1 });
    k.setLod(1);
    const extra = [kartMaterial('glass', env.materials)];
    if (!o.rival) extra.push(kartMaterial('hi', env.materials));
    if (o.hero && (env.quality?.level ?? 0) >= 2) extra.push(kartMaterial('hero', env.materials, true));
    const m = k.object.children.find((c) => (c as THREE.Mesh).material === kartMaterial('mid', env.materials));
    if (m) m.userData.prewarmMaterials = extra;
    return k;
  },
});

/** Roll-hoop crossbars tagged 'hoop' may span the tail channel above this height. */
const HOOP_CLEAR = 0.85;
/** Report body vertices intruding into FIT.clearance or the tail channel. */
export function checkFit(b: Builder, tol = 0.005) {
  const hits: Record<string, { count: number; at: V3 }> = {};
  const note = (k: string, p: V3) => { (hits[k] ??= { count: 0, at: p.map((x) => +x.toFixed(3)) as unknown as V3 }).count++; };
  for (const r of b.recs) {
    if (r.o.fitExempt || r.o.tag === 'glider' || r.o.tag === 'foils') continue;
    const P = r.geo.pos, tag = `${r.o.tag ?? '?'}`;
    for (let i = 0; i < P.length; i += 3) {
      const p: V3 = [P[i], P[i + 1], P[i + 2]];
      for (const [k, bx] of Object.entries(FIT.clearance)) if ([0, 1, 2].every((a) => p[a] > bx.min[a] + tol && p[a] < bx.max[a] - tol)) note(`${k}:${tag}`, p);
      const t = FIT.tailChannel;
      if (Math.abs(p[0]) < t.halfWidth && p[2] > t.startZ && p[1] > t.floorY + tol && !(tag === 'hoop' && p[1] > HOOP_CLEAR)) note(`tail:${tag}`, p);
    }
  }
  return hits;
}
