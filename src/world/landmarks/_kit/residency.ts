// Keeps built landmark levels resident within a byte budget and frees the least recently used hidden ones.
import type * as THREE from 'three';
import { objectBytes, objectTextureBytes } from '../../engine/meshData';
import type { BudgetLease, StreamBudget } from '../../engine/stream/budget';
import { bakeStats } from './bake/live';
import { lodDistancesFor, type Lod } from './pure';
import type { LandmarkInstance } from './runtime';
import { lmLoad } from '../../../perf/mem/loaders/lmpack';
import { CREDIT, creditOpen, extUniforms, packCredit, textureBytes } from './texpack';

const MB = 1048576;
/** Budget when the engine offers no shared pool. */
const FALLBACK = 250 * MB;
/** Levels hidden more recently than this stay, so a boundary crossing cannot thrash. */
const GRACE_S = 5;
/** A hidden finer level goes after this long once the camera is well outside its range. */
const AWAY_S = 0.5;
/** ...and after this long anywhere outside it. Levels rebuilt on the main thread are kept longer. */
const IDLE_S = 20, IDLE_MAIN_S = 60;

export interface LevelBytes { geometry: number; texture: number; textures?: { src: object; bytes: number }[] }
export function levelBytes(root: THREE.Object3D): LevelBytes {
  const claimed: object[] = [];
  const texture = objectTextureBytes(root, false, { taken: new WeakSet(), claimed });
  // Sign atlases and glb maps are shared between levels; remember each so the total counts it once.
  const textures = claimed.map((src) => ({ src, bytes: claimed.length === 1 ? texture : objectTextureBytes(root, false, { taken: new WeakSet(claimed.filter((c) => c !== src)), claimed: [] }) }));
  // Textures that extensions read through their own uniforms.
  const own = new Set<object>(claimed);
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined, u = m && !Array.isArray(m) ? extUniforms(m) : undefined;
    if (u) for (const k in u) {
      const t = u[k].value as THREE.Texture | null;
      if (t?.isTexture && !own.has(t.source)) { own.add(t.source); textures.push({ src: t.source, bytes: textureBytes(t) }); }
    }
  });
  return { geometry: objectBytes(root), texture, textures };
}

export class Residency {
  private lease: BudgetLease | null;
  private pool: StreamBudget | null;
  private clock = 0;
  private frames = 0;
  readonly counters = { freed: 0, builds: 0, rebuilds: 0 };
  private freedBytes = 0;
  private seen = new Set<string>();

  constructor(private all: () => Iterable<LandmarkInstance>, pool?: StreamBudget | null, private fixed = FALLBACK) {
    this.pool = pool ?? null;
    lmLoad.busy = () => this.settling;
    this.lease = pool?.join('landmarks', { reclaim: (bytes) => { this.reclaim(bytes); } }) ?? null;
  }
  get detailScale() { return this.lease?.detailScale ?? 1; }
  /** True while the engine lifts limits for loading or settling. */
  get settling() { return !!this.pool?.unlimited; }
  get limit() { return this.lease ? this.lease.limit || this.lease.share : this.fixed; }

  built(i: LandmarkInstance, lod: Lod) {
    const k = i.def.id + ':' + lod;
    this.counters.builds++;
    if (this.seen.has(k)) this.counters.rebuilds++; else this.seen.add(k);
    this.report();
  }
  /** Textures waiting for compression count at their expected size; `credit` is what that leaves out. */
  usage() {
    let geometry = 0, texture = bakeStats.gpuBytes, credit = 0;
    const seen = new Set<object>(), open = creditOpen();
    for (const i of this.all()) for (const l of i.levels) if (l?.bytes) {
      geometry += l.bytes.geometry;
      if (!l.bytes.textures) texture += l.bytes.texture;
      else for (const t of l.bytes.textures) if (!seen.has(t.src)) { seen.add(t.src); texture += t.bytes; credit += packCredit(t.src, t.bytes, open); }
    }
    credit = Math.min(credit, CREDIT.maxCredit);
    texture -= credit;
    return { geometry, texture, total: geometry + texture, credit };
  }
  report() { const u = this.usage(); this.lease?.report(u.total, u.texture); return u.total; }

  /** Where the camera is and the scale on LOD distances. When set, finer levels left behind are freed. */
  view: (() => { cam: THREE.Vector3; bias: number }) | null = null;

  /** Advance the residency clock and trim when over budget. */
  tick(dt: number) {
    this.clock += dt;
    if (this.frames++ % 15) return;
    if (this.view && !this.settling) this.trim();
    const used = this.report();
    // Stay below the pressure threshold so idle cache never costs detail distance.
    const cap = this.limit * 0.9;
    if (used > cap) this.reclaim(used - cap);
  }
  now() { return this.clock; }

  private size(i: LandmarkInstance, lod: Lod) {
    const l = i.levels[lod]!, b = l.bytes;
    return (b ? b.geometry + b.texture : 0) + (l.root.userData.lmBakeBytes ?? 0);
  }
  private free(i: LandmarkInstance, lod: Lod, size: number) {
    i.release(lod); this.counters.freed++; this.freedBytes += size;
  }

  /** Free hidden levels finer than the one shown, once the camera has left them behind. */
  trim() {
    const { cam, bias } = this.view!();
    for (const i of this.all()) for (let l = 0; l < i.current; l++) {
      const lod = l as 0 | 1;
      if (!i.canRelease(lod)) continue;
      const idle = this.clock - i.idleSince(lod);
      if (idle < AWAY_S) continue;
      const away = i.distance(cam) / bias > lodDistancesFor(i.def)[lod] * 1.25 + 50;
      const cheap = !!i.offload && i.offloads?.() !== false;
      if ((away && (cheap || idle >= GRACE_S)) || idle >= (cheap ? IDLE_S : IDLE_MAIN_S)) this.free(i, lod, this.size(i, lod));
    }
  }

  /** Free hidden levels, oldest first. Returns the bytes freed. */
  reclaim(bytes: number): number {
    const idle: { i: LandmarkInstance; lod: Lod; at: number; size: number }[] = [];
    for (const i of this.all()) for (let l = 0; l < 3; l++) {
      const lod = l as Lod;
      if (!i.canRelease(lod)) continue;
      const at = i.idleSince(lod);
      if (this.clock - at < GRACE_S) continue;
      idle.push({ i, lod, at, size: this.size(i, lod) });
    }
    idle.sort((a, b) => a.at - b.at);
    let freed = 0;
    for (const c of idle) {
      if (freed >= bytes) break;
      this.free(c.i, c.lod, c.size);
      freed += c.size;
    }
    this.report();
    return freed;
  }
  stats() {
    const u = this.usage(), mb = (b: number) => +(b / MB).toFixed(1);
    return { geometryMB: mb(u.geometry), textureMB: mb(u.texture), creditMB: mb(u.credit), limitMB: mb(this.limit), detailScale: this.detailScale, ...this.counters, freedMB: mb(this.freedBytes) };
  }
  dispose() { this.lease?.leave(); this.lease = null; }
}
