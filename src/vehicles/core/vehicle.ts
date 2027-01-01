import * as THREE from 'three';
import { castOnlyAloft } from '../hero/heroa/shadow';
import { loadGuard } from '../../core/loadGuard';
import { disposeObject } from '../../core/materials';
import { createAnimator } from '../rig';
import { DEFAULT_KART, DEFAULT_RACER, KARTS, RACERS, kartInfo, liveryFor, racerInfo } from './catalog';
import { Drive } from './drive';
import type { V3 } from './fit';
import { proxyKart, proxyRacer } from './proxies';
import { LOD_BUDGET, type CreateVehicleOpts, type KartInstance, type KartModelDef, type Lod, type ModelInstance, type RacerInstance, type RacerModelDef, type VehicleEnv, type VehicleView, type Animator } from './types';

function collect<T extends { id: string }>(mods: Record<string, { default: T | T[] }>): Map<string, T> {
  const map = new Map<string, T>();
  for (const k of Object.keys(mods).sort()) for (const d of [mods[k].default].flat() as T[]) if (d) map.set(d.id, d);
  return map;
}

// Eager so the list of available models is known synchronously. Keep model entry files light:
// load heavy geometry inside build().
export const kartModels = collect(import.meta.glob<{ default: KartModelDef | KartModelDef[] }>('../karts/**/*.model.ts', { eager: true }));
export const racerModels = collect(import.meta.glob<{ default: RacerModelDef | RacerModelDef[] }>('../racers/**/*.model.ts', { eager: true }));

/** Resolve a requested id to a model that exists, keeping the real livery of the request. */
export function resolveRacer(id: string, slot = 0): string {
  if (id === 'proxy' || racerModels.has(id)) return id;
  let ids = [...racerModels.keys()];
  if (!ids.length) return 'proxy';
  // Stand in with the closest available kind.
  const kind = racerInfo(id)?.kind;
  const same = ids.filter((x) => racerInfo(x)?.kind === kind);
  if (same.length) ids = same;
  return ids[Math.abs(slot) % ids.length];
}
export function resolveKart(id: string): string {
  if (id === 'proxy' || kartModels.has(id)) return id;
  return kartModels.has(DEFAULT_KART) ? DEFAULT_KART : [...kartModels.keys()][0] ?? 'proxy';
}
/** Like resolveKart, spreading missing karts over the available ones. */
export function standInKart(id: string, slot: number): string {
  if (kartModels.has(id) || !kartModels.size) return id;
  const ids = [...kartModels.keys()];
  return ids[Math.abs(slot) % ids.length];
}

export function lodForDistance(d: number, cur: Lod, scale = 1, min: Lod = 0): Lod {
  const [a, b] = LOD_BUDGET.distances;
  const h = 0.1;
  let l = cur;
  if (l === 0 && d > a * scale * (1 + h)) l = 1;
  if (l <= 1 && d > b * scale * (1 + h)) l = 2;
  if (l === 2 && d < b * scale * (1 - h)) l = 1;
  if (l === 1 && d < a * scale * (1 - h)) l = 0;
  return Math.max(l, min) as Lod;
}

const qM = new THREE.Quaternion(), eM = new THREE.Euler(0, 0, 0, 'YXZ'), vM = new THREE.Vector3();
const qY = new THREE.Quaternion(), qZ = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export class Vehicle implements VehicleView {
  readonly root = new THREE.Group();
  /** Body pivot for flips, centred on the vehicle. */
  readonly pivot = new THREE.Group();
  readonly drive: Drive;
  readonly carry = { active: false, lift: 0, sway: 0 };
  lod: Lod = 0;
  fixedLod: Lod | null = null;
  /** Base world placement before reaction offsets. */
  readonly basePos = new THREE.Vector3();
  readonly baseQuat = new THREE.Quaternion();
  private acc = 0;
  private frame = 0;

  constructor(
    public id: number, readonly racerId: string, readonly kartId: string, readonly livery: VehicleView['livery'],
    readonly kart: KartInstance, readonly racer: RacerInstance | null, private anim: Animator | null, readonly minLod: Lod, seed: number,
  ) {
    this.drive = new Drive(seed);
    this.drive.wheelRadius = kart.anchors.wheelRadius;
    this.root.name = `vehicle-${id}`;
    this.root.userData.perfLayer = 'vehicles';
    this.pivot.position.y = 0.5;
    const inner = new THREE.Group();
    inner.position.y = -0.5;
    inner.add(kart.object);
    if (racer) (kart.seat ?? kart.object).add(racer.object);
    this.pivot.add(inner);
    this.root.add(this.pivot);
    this.applyLod(minLod);
  }
  get state() { return this.drive.s; }
  get anchors() { return this.kart.anchors; }

  toWorld(p: V3 | THREE.Vector3Like, out: THREE.Vector3) {
    if ('x' in p) out.set(p.x, p.y, p.z); else out.set(p[0], p[1], p[2]);
    return out.applyMatrix4(this.kart.object.matrixWorld);
  }
  trigger(e: VehicleView['state']['emote'], duration?: number) { this.drive.trigger(e, duration); }
  setLod(l: Lod | null) { this.fixedLod = l; if (l !== null) this.applyLod(l); }
  applyLod(l: Lod) {
    this.lod = l;
    this.drive.s.lod = l;
    this.restoreCasting();
    // Hand shadow casting back so the limits below see every mesh.
    if (this.kart.object.userData.contact) castOnlyAloft(this.root, true);
    this.kart.setLod(l);
    this.racer?.setLod(l);
    if (this.shadowCascades) this.limitShadows();
    if (this.dayCascades) this.castByDay();
  }

  /** When set, kart and driver cast their full silhouette into this many cascades. */
  dayCascades = 0;
  driverCasts = false;
  private held = new Map<THREE.Object3D, [boolean, unknown]>();
  setDayCasting(cascades: number, driver: boolean) {
    this.restoreCasting();
    this.dayCascades = cascades; this.driverCasts = driver;
    if (cascades) this.castByDay();
  }
  private restoreCasting() {
    for (const [m, [cast, n]] of this.held) {
      m.castShadow = cast;
      if (n === undefined) delete m.userData.shadowCascades; else m.userData.shadowCascades = n;
    }
    this.held.clear();
  }
  private castByDay() {
    const driver = this.racer?.object;
    const visit = (o: THREE.Object3D, own: boolean) => {
      if (!o.visible && o !== driver) return;
      own ||= o === driver;
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
        // Models switch casting off at different levels; by day the vehicle decides.
        const solid = !!mat && !mat.transparent && mat.colorWrite !== false && !(mat as THREE.ShaderMaterial).isShaderMaterial;
        this.held.set(m, [m.castShadow, m.userData.shadowCascades]);
        m.castShadow = solid && this.lod < 2 && (!own || this.driverCasts);
        if (m.castShadow) m.userData.shadowCascades = this.dayCascades;
      }
      for (const c of o.children) visit(c, own);
    };
    visit(this.root, false);
  }

  /** When set, only one kart mesh casts, into this many cascades. */
  shadowCascades = 0;
  private limitShadows() {
    this.racer?.object.traverse((o) => { o.castShadow = false; });
    let body = false;
    this.kart.object.traverseVisible((o) => {
      if (!o.castShadow) return;
      o.userData.shadowCascades = this.shadowCascades;
      if (body) o.castShadow = false;
      body = true;
    });
  }

  step(dt: number, animate = true) {
    const d = this.drive;
    d.step(dt);
    this.root.position.copy(this.basePos);
    this.root.quaternion.copy(this.baseQuat).multiply(qY.setFromAxisAngle(Y, d.yaw + d.spin));
    if (d.movePitch || d.moveRoll || d.shift) {
      this.root.position.add(vM.set(d.shift, 0, 0).applyQuaternion(this.root.quaternion));
      this.root.quaternion.multiply(qM.setFromEuler(eM.set(d.movePitch, 0, d.moveRoll)));
    }
    this.pivot.position.y = 0.5 + d.lift + (this.carry.active ? this.carry.lift : 0);
    this.pivot.quaternion.copy(qZ.setFromAxisAngle(Z, d.flip + (this.carry.active ? this.carry.sway : 0)));
    d.impact?.place(this.root, this.pivot, this.baseQuat, d.yaw + d.spin);
    this.acc += dt;
    this.frame++;
    const every = this.lod === 2 ? 3 : this.lod === 1 && !this.drive.s.focus ? 2 : 1;
    if (animate && (this.frame % every === 0 || this.fixedLod !== null)) {
      const h = Math.min(this.acc, 0.1);
      this.acc = 0;
      this.kart.update?.(h, d.s);
      if (this.racer) {
        this.racer.update?.(h, d.s);
        if (!this.racer.customAnimation) this.anim?.update(h, d.s);
        this.racer.postAnimate?.(h, d.s);
      }
    } else if (!animate) this.acc = 0;
    this.root.updateMatrixWorld(true);
  }

  dispose() {
    const drop = (m: ModelInstance | null) => { if (!m) return; if (m.dispose) { m.object.removeFromParent(); m.dispose(); } else disposeObject(m.object); };
    drop(this.racer); drop(this.kart);
    this.root.removeFromParent();
  }
}

async function orStandIn<T>(label: string, make: () => T | Promise<T>, standIn: () => T | Promise<T>): Promise<T> {
  try { return await make(); } catch (err) {
    console.warn(`${label}: ${(err as Error)?.message ?? err}; using proxy`);
    return standIn();
  }
}

export async function createVehicle(env: VehicleEnv, o: CreateVehicleOpts = {}, sample = false): Promise<Vehicle> {
  const seed = o.seed ?? 0;
  const wantRacer = o.racerId === undefined ? DEFAULT_RACER : o.racerId;
  const wantKart = o.kartId ?? racerInfo(wantRacer ?? '')?.favoredKarts[0] ?? DEFAULT_KART;
  const kid = resolveKart(wantKart);
  const rid = wantRacer === null ? null : resolveRacer(wantRacer, seed);
  const kInfo = kartInfo(kid) ?? kartInfo(wantKart) ?? KARTS[0];
  const rInfo = rid === null ? null : racerInfo(rid) ?? racerInfo(wantRacer!) ?? RACERS[0];
  // A stand-in for a racer that is not built yet keeps the requested racer's colours on the kart.
  const paintRacer = o.stockPaint ? null : racerInfo(wantRacer ?? '')?.id ?? rInfo?.id ?? null;
  const livery = { ...liveryFor(kInfo.id, paintRacer), ...o.livery };
  const opts = { livery, number: racerInfo(wantRacer ?? '')?.number ?? rInfo?.number ?? 1, minLod: o.minLod ?? 0, rival: o.rival, hero: o.hero, seed, kart: kInfo, racer: rInfo };
  const makeKart = () => (sample && kartModels.get(kid)?.sample?.(env, opts)) || (kartModels.get(kid) ?? proxyKart).build(env, opts);
  const makeRacer = () => (rid === null ? null : (racerModels.get(rid) ?? proxyRacer).build(env, opts));
  // In live play a model that fails to load must not take every kart with it.
  const [kart, racer] = await Promise.all(loadGuard.on && !env.studio ? [
    orStandIn(`kart ${kid}`, makeKart, () => proxyKart.build(env, opts)),
    orStandIn(`racer ${rid}`, makeRacer, () => proxyRacer.build(env, opts)),
  ] as const : [makeKart(), makeRacer()] as const);
  const anim = racer && !racer.customAnimation ? createAnimator(racer, rInfo!) : null;
  return new Vehicle(seed, rid ?? '', kid, livery, kart, racer, anim, opts.minLod, seed);
}
