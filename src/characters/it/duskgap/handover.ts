/** Decides, party by party, who is drawn by the day bodies and who by the night bodies while one crowd gives way to the other. Node-safe. */
import { isLocomotion, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import { clamp01, hash, duskgap } from './clock';

/** Seconds one person takes to dissolve into the other body. */
const FADE = 0.9;
/** Beyond this range people change over at once. */
const FAR = 40;
/** People changing over in view at the same time. */
const AT_ONCE = 4;
/** Seconds someone in view waits for a chance to change unseen. */
const PATIENCE = 6;
/** Seconds after the last turn by which everyone has changed over. */
const GRACE = 30;

interface Turn { rank: number; w: number; want: number; seen: number; wait: number; x: number; z: number; still: boolean }

/** Whether (x, y, z) is in view. */
export type Seen = (x: number, y: number, z: number) => boolean;

export class Handover {
  private turns = new Map<number, Turn>();
  private parties = new Map<number, number>();
  private standing: Turn[] = [];
  private frame = 0;
  private share = -1;
  private version = -1;
  private ex = 0; private ez = 0;
  private dt = 0; private snap = true; private fading = 0; private over = 0;
  private seen: Seen = () => true;
  /** Whether the day bodies can draw this person, so the two can dissolve. */
  soft: (b: CrowdBuffer, i: number) => boolean = () => false;
  /** Weight of the night body for everyone in the middle of a change this frame. */
  readonly mixing = new Map<number, number>();
  /** People who may change over in view at the same time. */
  most = AT_ONCE;

  reset() { this.turns.clear(); this.parties.clear(); this.standing = []; this.share = -1; this.mixing.clear(); }

  /** Starts a frame. `share` is the part of the crowd that belongs to the night bodies. */
  begin(share: number, ex: number, ez: number, dt: number, seen: Seen) {
    this.frame++;
    const jump = this.share < 0 || Math.abs(share - this.share) > 0.2 || Math.hypot(ex - this.ex, ez - this.ez) > 20 || this.version !== duskgap.version || dt > 1;
    if (jump) { this.turns.clear(); this.parties.clear(); this.standing = []; this.fading = 0; }
    this.snap = jump; this.version = duskgap.version;
    this.over = !jump && share >= 1 ? this.over + Math.min(dt, 0.1) : 0;
    this.share = share; this.ex = ex; this.ez = ez; this.dt = Math.min(dt, 0.1); this.seen = seen;
    this.mixing.clear();
    if ((this.frame & 127) === 0) {
      for (const [k, t] of this.turns) if (this.frame - t.seen > 600) this.turns.delete(k);
      if (this.parties.size > 2000) this.parties.clear();
      this.standing = this.standing.filter((t) => this.frame - t.seen < 120 && t.still);
    }
  }

  /** True when nobody belongs to the night bodies yet. */
  get idle() { return this.share <= 0 && this.turns.size === 0; }

  /** True when everyone belongs to the night bodies and nothing is left to settle. */
  get done() { return this.share >= 1 && this.turns.size === 0; }

  private turn(key: number, party: number, x: number, z: number, still: boolean): Turn {
    let rank = party ? this.parties.get(party) : undefined;
    if (rank === undefined && still) {
      // People standing together change over together.
      for (let i = this.standing.length - 1; i >= 0; i--) {
        const o = this.standing[i]!;
        if (Math.abs(o.x - x) < 2.2 && Math.abs(o.z - z) < 2.2 && Math.hypot(o.x - x, o.z - z) < 2.2) { rank = o.rank; break; }
      }
    }
    rank ??= party ? hash(party, 1) : hash(key, 2);
    if (party) this.parties.set(party, rank);
    const want = rank < this.share ? 1 : 0;
    const t: Turn = { rank, w: want, want, seen: this.frame, wait: 0, x, z, still };
    this.turns.set(key, t);
    if (still) { this.standing.push(t); if (this.standing.length > 600) this.standing.splice(0, 200); }
    return t;
  }

  /**
   * How much of this person the night bodies draw: 0 leaves them to the day bodies, 1 takes them.
   * `soft` allows a dissolve when the change has to happen in view.
   */
  weight(key: number, party: number, x: number, y: number, z: number, still: boolean, soft: boolean): number {
    if (this.done) return 1;
    let t = this.turns.get(key);
    if (!t) {
      if (this.share >= 1) return 1;
      t = this.turn(key, party, x, z, still);
    }
    const gap = this.frame - t.seen;
    t.seen = this.frame; t.x = x; t.z = z; t.still = still;
    const want = t.rank < this.share ? 1 : 0;
    if (t.w === want && t.want === want) return want;
    if (this.snap || gap > 3 || this.over > GRACE) { if (t.w > 0 && t.w < 1) this.fading = Math.max(0, this.fading - 1); t.w = t.want = want; t.wait = 0; return want; }
    const moving = t.w !== t.want;
    if (!moving) {
      const d = Math.hypot(x - this.ex, z - this.ez);
      if (d > FAR || !this.seen(x, y, z)) { t.w = t.want = want; t.wait = 0; return want; }
      t.wait += this.dt;
      // Close by, wait a while for the eye to turn away.
      if (t.wait < PATIENCE * clamp01(1.3 - d / 25) || this.fading >= this.most) return t.w;
      if (!soft) { t.w = t.want = want; t.wait = 0; return want; }
      t.want = want; t.wait = 0; this.fading++;
    } else t.want = want;
    const s = this.dt / FADE;
    t.w = t.want > t.w ? Math.min(t.want, t.w + s) : Math.max(t.want, t.w - s);
    if (t.w === t.want) this.fading = Math.max(0, this.fading - 1);
    return t.w;
  }

  /** `weight` for slot `i` of the simulation's people. */
  of(b: CrowdBuffer, i: number): number {
    if (this.done) return 1;
    const uid = b.uid[i]!;
    const w = this.weight(uid, b.party[i]!, b.x[i]!, b.y[i]!, b.z[i]!, !isLocomotion(b.clip[i]!), this.soft(b, i));
    if (w <= 0 || w >= 1) return w;
    this.mixing.set(uid, Math.min(0.98, Math.max(0.02, w)));
    return w;
  }

  /** Ends a frame. Once everyone has passed over, nothing is remembered. */
  end() {
    if ((this.share >= 1 || this.share <= 0) && this.turns.size && (this.frame & 31) === 0) {
      const side = this.share >= 1 ? 1 : 0;
      for (const t of this.turns.values()) if (t.seen === this.frame && t.w !== side) return;
      this.turns.clear(); this.parties.clear(); this.standing = []; this.fading = 0;
    }
  }

  /** Ends the handover at once. */
  finish() { this.turns.clear(); this.parties.clear(); this.standing = []; this.fading = 0; }

  get count() { return this.turns.size; }
}
