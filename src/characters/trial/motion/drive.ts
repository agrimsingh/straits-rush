/** Who cheers and how hard. The movement itself runs in the vertex shader. Node-safe. */
import { CLIP, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import { ACT_COUNT, ACT_MOTION, actLevel, rhythm, ROLE_ACT, type ActMotion } from './acts';
import { STYLE, styleOf, type RigFigure } from './rig';

/** The part of the behaviour layer's FanState that motion reads. */
export interface Driven { energy: number; acting: boolean; role: number; party: number }
/** The integrator sets `driven` to its `fanAt` so the behaviour layer owns reactions. */
export const motionHooks = { driven: null as ((b: CrowdBuffer, slot: number) => Driven | null) | null };

/** The state the renderer keeps for each person. */
export interface Fan { keen: number; ph: number; delay: number; hot: number; goal: number; wait: number; vx?: number }

export const MAX_KARTS = 3;
const ACTS: (ActMotion | undefined)[] = Array.from({ length: ACT_COUNT }, (_, i) => ACT_MOTION[i]);

export class FanMotion {
  /** Forces everyone to cheer (1) or watch (0) for inspection. */
  force = -1;
  /** Outputs of the last `step`: amplitude and the packed act and rhythm. */
  amp = 0; code = 0;
  count = 0;
  /** Per kart: x, y, z, forward x, forward z, 1/speed (0 when slow), reach ahead in s, weight. */
  readonly k = new Float64Array(MAX_KARTS * 8);
  /** The same outputs as an object, for the solid bodies. */
  readonly now = { hot: 0, amp: 0, code: 0 };
  /** Seconds a forced weight has held at either end. */
  private held = 0; private lastHold = -1; private falling = false; private turn = 0;
  /** Near people changing pose in the last frame and in this one. */
  private busy = 0; private moving = 0;
  private t = 0; private dt = 0;
  private own: Uint8Array; private films: Uint8Array; private bits: Uint16Array; private beat: Uint8Array;

  constructor(people: RigFigure[]) {
    this.own = Uint8Array.from(people, (f) => styleOf(f.hot));
    this.films = Uint8Array.from(people, (f) => (f.calm === 'film' ? 1 : 0));
    this.bits = Uint16Array.from(people, (f) => (f.senior ? 256 : 0) + (f.calm.startsWith('lean') ? 512 : 0) + (f.hot.startsWith('lean') ? 1024 : 0));
    this.beat = new Uint8Array(people.length * ACT_COUNT);
    people.forEach((_, f) => { for (let a = 0; a < ACT_COUNT; a++) this.beat[f * ACT_COUNT + a] = rhythm(this.own[f]!, ACTS[a]); });
  }

  begin(time: number, dt: number) { this.t = time; this.dt = dt; this.count = 0; this.busy = this.moving; this.moving = this.turn = 0; if (this.lastHold === 0 || this.lastHold === 1) this.held += dt; }

  /** Spreads a forced ramp over neighbours: each crosses quickly at its own point, and the last follow shortly after. */
  stagger(hold: number) {
    if (hold !== this.lastHold) { this.falling = hold < this.lastHold; this.held = 0; this.lastHold = hold; }
    // People are drawn nearest first; the nearest leads and the rest are spread evenly.
    const u = (this.turn++ * 0.382) % 1;
    // Rising may run on past the end of the ramp; settling, in the same order, finishes with it.
    const span = this.falling ? 1 : 1.8, each = this.falling ? 0.35 : 0.5;
    const x = hold >= 1 ? 1 + this.held / 0.6 : hold;
    const lag = (span - each) * (this.falling ? 1 - u : u);
    return Math.min(1, Math.max(0, (x - lag) / each));
  }

  /** The first kart added is the one the camera follows. */
  addKart(x: number, y: number, z: number, vx: number, vz: number, focus: boolean) {
    if (this.count >= MAX_KARTS) return;
    const K = this.k, o = this.count++ * 8, sp = Math.sqrt(vx * vx + vz * vz);
    K[o] = x; K[o + 1] = y; K[o + 2] = z;
    K[o + 3] = sp > 3 ? vx / sp : 0; K[o + 4] = sp > 3 ? vz / sp : 0;
    // Capped so that very fast karts don't wake the whole straight.
    K[o + 5] = sp > 3 ? 1 / Math.min(sp, 26) : 0;
    K[o + 6] = focus ? 5 : 2.5; K[o + 7] = focus ? 1 : 0.45;
  }

  /** 0..1 how strongly passing karts stir someone at this spot. */
  heat(x: number, y: number, z: number) {
    const K = this.k;
    let best = 0;
    for (let o = 0; o < this.count * 8; o += 8) {
      const w = K[o + 7]!;
      if (w <= best) continue;
      const dx = x - K[o]!, dz = z - K[o + 2]!;
      if (dx > 130 || dx < -130 || dz > 130 || dz < -130 || Math.abs(y - K[o + 1]!) > 25) continue;
      const inv = K[o + 5]!;
      let h: number;
      if (inv > 0) {
        const fx = K[o + 3]!, fz = K[o + 4]!, eta = (dx * fx + dz * fz) * inv, reach = K[o + 6]!;
        if (eta < -2 || eta > reach) continue;
        // The corridor widens ahead to allow for bends.
        const across = Math.abs(dx * fz - dz * fx) - Math.max(0, eta) * 4;
        if (across > 50) continue;
        h = Math.min(1, (eta + 2) / 1.5, (reach - eta) / 1.5, (50 - across) / 25);
      } else {
        const d = Math.sqrt(dx * dx + dz * dz);
        h = 0.5 * Math.max(0, Math.min(1, (45 - d) / 30));
      }
      h *= w;
      if (h > best) best = h;
    }
    return best;
  }

  /** Advances one person's pose. `ask` is the renderer's own choice; `hold` >= 0 pins the weight. */
  step(b: CrowdBuffer, i: number, P: Fan, fig: number, x: number, y: number, z: number, ask: number, fresh: boolean, hold: number, dist = 100, forced = false) {
    let act = b.act ? b.act[i]! : 0, energy = b.energy ? b.energy[i]! : 0;
    let driven = energy > 0 || (b.party ? b.party[i]! !== 0 : false) || b.clip[i]! > CLIP.watch;
    if (motionHooks.driven) {
      const D = motionHooks.driven(b, i);
      if (D) { driven = true; energy = D.energy; if (!act) act = ROLE_ACT[D.acting ? D.role : 0] ?? 0; }
    }
    const A = ACTS[act], own = this.own[fig]!;
    let go: boolean, level = -1;
    if (A) {
      level = actLevel(A, energy);
      go = level >= 0.5 || (own === STYLE.film && A.style === STYLE.film);
    } else {
      act = 0;
      go = ask > 0.5;
      if (driven) level = Math.min(1, energy);
      else if (!go && P.keen > 0.4 && !this.films[fig]) {
        // Loose groups join in for several seconds at a time, with some neighbours holding back.
        const u = (this.t * 0.07 + x * 0.021 + z * 0.017 + P.ph * 0.7 + 1000) % 1;
        if (u < (P.goal > 0.5 ? 0.7 : 0.6)) go = this.heat(x, y, z) > 1.35 - P.keen - (P.goal > 0.5 ? 0.3 : 0);
      }
    }
    if (this.force >= 0) go = this.force > 0.5;
    const goal = go ? 1 : 0, dt = this.dt;
    if (hold >= 0) P.hot = P.goal = forced && !fresh ? this.stagger(hold) : Math.min(1, hold);
    else if (fresh) { P.hot = P.goal = goal; P.wait = 0; }
    else {
      const near = dist < 35;
      if (goal !== P.goal) {
        P.wait += dt;
        // Each person has their own delay, and near neighbours take turns.
        const u = Math.min(1, Math.max(0, (P.delay - 0.05) / 0.35));
        const wait = A || this.force >= 0 ? 0.05 + 0.4 * u : goal ? 0.05 + 1.1 * u : 0.3 + 1.4 * u;
        if (P.wait > wait && (!near || A || this.force >= 0 || this.busy < 2 || P.wait > wait + 1.2)) { P.goal = goal; P.wait = 0; if (near) this.busy++; }
      } else P.wait = 0;
      if (P.hot !== P.goal && near) this.moving++;
      // A change of view finishes first.
      if (P.vx === undefined || P.vx >= 1) {
        if (P.goal > P.hot) P.hot = Math.min(1, P.hot + dt / (0.45 + 0.2 * P.ph));
        else if (P.goal < P.hot) P.hot = Math.max(0, P.hot - dt / (0.7 + 0.35 * P.ph));
      }
    }
    this.amp = level > 0 ? (0.6 + 0.55 * level) * (A ? A.size : 1) : 0.85 + 0.35 * P.keen;
    // High bits carry a calm act's own excitement.
    this.code = act + 32 * this.beat[fig * ACT_COUNT + act]! + this.bits[fig]! + (P.goal > 0.5 ? 2048 : 0) + 4096 * Math.round(Math.max(0, level) * 15);
    this.now.hot = P.hot; this.now.amp = this.amp; this.now.code = this.code;
  }
}
