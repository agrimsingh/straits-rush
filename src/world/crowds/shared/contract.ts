/**
 * Internal seam between the crowd simulation (sim/) and the character renderer (people/).
 * Pure data, Node-safe. Simulation writes; the renderer only reads.
 */
import type { Object3D, PerspectiveCamera } from 'three';
import type { QualitySettings } from '../../../core/quality';
import type { WorldContext } from '../../../core/world-types';

/** Animation clips. Order is internal ABI: append only. */
export const CLIPS = [
  'stand', 'walk', 'run', 'stairsUp', 'stairsDown', 'ride',
  'queue', 'wait', 'phone', 'photo', 'selfie', 'look', 'lean', 'talk', 'work', 'cheer', 'clap', 'pray', 'browse', 'hold',
  'sit', 'eat', 'drink', 'drinkStand', 'sitphone', 'kneel',
  'sidestep',
  'sitCheer', 'watch',
] as const;
export type ClipName = (typeof CLIPS)[number];
export const CLIP = Object.fromEntries(CLIPS.map((c, i) => [c, i])) as { readonly [K in ClipName]: number };
/** Clips whose phase follows distance travelled. */
export const isLocomotion = (c: number) => c >= CLIP.walk && c <= CLIP.stairsDown;

export const STYLES = [
  'mixed', 'commuter', 'office', 'tourist', 'hawker', 'shopper', 'worship', 'spectator', 'nightlife',
  'family', 'seniors', 'jogger', 'staff', 'visitor',
] as const;
export type StyleName = (typeof STYLES)[number];
export const styleIndex = (s?: string) => Math.max(0, STYLES.indexOf(s as StyleName));

/**
 * Body class chosen by the simulation so pace, clearance and grouping match the figure drawn.
 * kit = athletic wear. The renderer picks everything else from (seed, style, body).
 */
export const BODY = { adult: 0, senior: 1, child: 2, kit: 3 } as const;
/** Preferred walking pace range m/s and clearance radius per body class. Joggers in kit run at 2.4–3.4. */
export const BODY_PACE: readonly (readonly [number, number])[] = [[1.1, 1.5], [0.8, 1.15], [0.9, 1.3], [1.3, 1.6]];
export const BODY_RADIUS: readonly number[] = [0.3, 0.3, 0.22, 0.3];

export const FLAG = {
  umbrella: 1,      // open umbrella overhead
  sheltered: 2,     // dry (indoors or under cover)
  close: 4,         // favour the close-range LOD (interiors, trains)
  phoneWalk: 8,     // looking at a phone while walking
  noShadow: 16,
  frontRow: 32,     // spectator in the rows seen best from the track; spend detail here first
} as const;

/**
 * Explicit spectator action in `CrowdBuffer.act`. `auto` leaves the choice to the renderer.
 * The sim also writes the nearest ordinary clip to `clip`, so a renderer that lacks an action still looks right.
 * Append only.
 */
export const ACT = {
  auto: 0, watch: 1, cheer: 2, cheerBig: 3, clap: 4, film: 5, selfie: 6, wave: 7, point: 8, fistPump: 9,
  leanRail: 10, leanRailFilm: 11, armsFolded: 12, handsHips: 13, talk: 14, crouch: 15, sitGround: 16, flag: 17, drink: 18,
} as const;

/** Cross-fade duration in seconds when switching clips. */
export const BLEND_TIME = 0.35;

/** Per-lighting-zone values. Zone 0 is always outdoors. */
export interface LightZone { indoor: number; skyVis: number; r: number; g: number; b: number }
export const MAX_ZONES = 16;

/**
 * Live people in slots [0, count). Slots may be recycled; `uid` identifies a person while alive.
 * All transforms are world space. There is no hidden renderer state required to draw a frame.
 */
export class CrowdBuffer {
  count = 0;
  readonly uid: Uint32Array;
  readonly seed: Uint32Array;
  readonly style: Uint8Array;
  readonly body: Uint8Array;
  readonly flags: Uint8Array;
  readonly zone: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly heading: Float32Array;
  /** Current ground speed m/s (0 when standing or riding). */
  readonly speed: Float32Array;
  /** Metres walked since spawn; drives gait phase. Negative progress (stepping back) subtracts. */
  readonly travel: Float32Array;
  /** Smoothed turn rate rad/s, positive left. */
  readonly turn: Float32Array;
  /** Ground rise over run along the facing direction. */
  readonly slope: Float32Array;
  readonly clip: Uint8Array;
  /** Seconds since the current clip began. */
  readonly clipTime: Float32Array;
  readonly prevClip: Uint8Array;
  readonly prevTime: Float32Array;
  /** 0 = prevClip .. 1 = clip. */
  readonly blend: Float32Array;
  /** Seat height above y for seated clips. */
  readonly seat: Float32Array;
  /** Head yaw offset relative to heading, radians, positive left. */
  readonly lookYaw: Float32Array;
  /** 0 invisible .. 1 opaque. */
  readonly fade: Float32Array;
  /** ACT value. */
  readonly act: Uint8Array;
  /** 0..1 excitement of this spectator right now. */
  readonly energy: Float32Array;
  /** Nonzero id shared by companions, so the renderer can vary looks inside a party or match a fan group. */
  readonly party: Uint32Array;
  zones: LightZone[] = [{ indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 }];

  constructor(readonly capacity = 2048) {
    const f = () => new Float32Array(capacity), u = () => new Uint8Array(capacity);
    this.uid = new Uint32Array(capacity); this.seed = new Uint32Array(capacity);
    this.style = u(); this.body = u(); this.flags = u(); this.zone = u();
    this.x = f(); this.y = f(); this.z = f(); this.heading = f(); this.speed = f(); this.travel = f();
    this.turn = f(); this.slope = f(); this.clip = u(); this.clipTime = f(); this.prevClip = u();
    this.prevTime = f(); this.blend = f().fill(1); this.seat = f().fill(0.45); this.lookYaw = f(); this.fade = f().fill(1);
    this.act = u(); this.energy = f(); this.party = new Uint32Array(capacity);
  }
  private cache?: (Float32Array | Uint32Array | Uint8Array)[];
  private arrays() {
    return (this.cache ??= [this.uid, this.seed, this.style, this.body, this.flags, this.zone, this.x, this.y, this.z, this.heading, this.speed,
      this.travel, this.turn, this.slope, this.clip, this.clipTime, this.prevClip, this.prevTime, this.blend, this.seat, this.lookYaw, this.fade, this.act, this.energy, this.party]);
  }
  /** Append a reset slot, or -1 when full. */
  add(uid: number, seed: number): number {
    if (this.count >= this.capacity) return -1;
    const i = this.count++;
    for (const a of this.arrays()) a[i] = 0;
    this.uid[i] = uid; this.seed[i] = seed; this.blend[i] = 1; this.seat[i] = 0.45; this.fade[i] = 1;
    return i;
  }
  copy(from: number, to: number) { for (const a of this.arrays()) a[to] = a[from]; }
  /** Start a cross-fade to another clip. */
  setClip(i: number, c: number, instant = false) {
    if (c === this.clip[i] && !instant) return;
    this.prevClip[i] = instant ? c : this.clip[i]; this.prevTime[i] = this.clipTime[i];
    this.clip[i] = c; this.clipTime[i] = 0; this.blend[i] = instant ? 1 : 0;
  }
  advanceClips(i: number, dt: number) {
    this.clipTime[i] += dt;
    if (this.blend[i] < 1) { this.prevTime[i] += dt; this.blend[i] = Math.min(1, this.blend[i] + dt / BLEND_TIME); }
  }
}

/** Map a public pose to a clip. Unknown poses stand. */
export function poseClip(pose: string | undefined, seated: boolean): number {
  if (!pose) return seated ? CLIP.sit : CLIP.stand;
  if (pose === 'drink') return seated ? CLIP.drink : CLIP.drinkStand;
  if (pose === 'phone' && seated) return CLIP.sitphone;
  const c = (CLIP as Record<string, number>)[pose];
  return c === undefined || isLocomotion(c) ? (seated ? CLIP.sit : CLIP.stand) : c;
}

export interface CrowdRenderFrame {
  time: number;
  dt: number;
  /** Main camera. The renderer culls and picks LODs from every view in ctx.views when available. */
  camera: PerspectiveCamera;
  /** 0..1 global share of the triangle budget this frame (races reduce it). */
  budget: number;
  rain: number;
  /** 0..1 enclosure of the camera. When high, more of the budget may go to close-ups. */
  indoor: number;
  /** True during a race. */
  race?: boolean;
}

export interface CrowdRenderStats { visible: number; draws: number; triangles: number; perLod: number[] }

export interface CrowdRenderer {
  /** Attach to cityRoot or the scene. userData.perfLayer must be 'crowds'. */
  readonly object: Object3D;
  update(buf: CrowdBuffer, f: CrowdRenderFrame): void;
  setQuality(q: QualitySettings): void;
  stats(): CrowdRenderStats;
  dispose(): void;
  /** ACT values this renderer animates distinctly. */
  acts?(): readonly number[];
  /** Identity of the figure drawn for these inputs; the sim keeps equal looks apart. */
  lookKey?(seed: number, style: number, body: number): number;
}

/** Exported from people/index.ts as `createCrowdRenderer`. */
export type CrowdRendererFactory = (
  ctx: WorldContext,
  opts?: { capacity?: number },
) => CrowdRenderer | Promise<CrowdRenderer>;
