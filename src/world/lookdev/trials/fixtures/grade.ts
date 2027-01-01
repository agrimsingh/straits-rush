// Eases the shared night look and exposure over to the circuit's fixed exposure.
import { fieldGrade } from '../../../../render/lighting/step/night-field/api';
import { LOOKS, type Look } from '../../../../render/post/look';

const GRADE: Partial<Look> = { strength: 0, fit: 0, hold: 0, floor: 0.2, lift: 0, pivot: -3.2, toe: 0.2, shoulder: 0.3, saturation: 1, warm: 1.0, cool: 1.0 };
const KEYS = Object.keys(GRADE) as (keyof Look)[];
type Opt = 'exposureBias' | 'contrast' | 'bloomIntensity';
const OPTS: Opt[] = ['exposureBias', 'contrast', 'bloomIntensity'];
export interface PostLike {
  getOptions?(): Record<Opt, number> & { autoExposure: boolean; grading?: boolean; enabled?: boolean; exposureRange?: [number, number] };
  setOptions?(o: Partial<Record<Opt, number>>): void;
}
export interface Target { ev: number; contrast: number; bloom: number }

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class Grade {
  private base: Look | null = null;
  private under: Record<Opt, number> | null = null;
  /** The shared night field's grade weight before and after this frame's change. */
  private field: [number, number] | null = null;

  constructor(private post: PostLike | null | undefined) {}

  /** Hand the look and post options back, so other stretches see and adjust their own values. */
  yield() {
    if (this.base) { Object.assign(LOOKS.night, this.base); this.base = null; }
    if (this.under) { this.post!.setOptions!(this.under); this.under = null; }
    if (this.field && fieldGrade.weight === this.field[1]) fieldGrade.weight = this.field[0];
    this.field = null;
  }

  /** `w` 0 leaves the game's look alone; 1 holds exposure at `to.ev`. */
  apply(w: number, to: Target) {
    this.yield();
    if (w <= 0.001) { this.release(); return; }
    const o = this.post?.getOptions?.();
    // The night field's own grade would shift the fixed exposure.
    if (fieldGrade.weight > 0) { this.field = [fieldGrade.weight, fieldGrade.weight * (1 - w)]; fieldGrade.weight = this.field[1]; }
    const base = (this.base = { ...LOOKS.night }), L = LOOKS.night;
    for (const k of KEYS) L[k] = mix(base[k], GRADE[k]!, w);
    // Adaptation stays on and its window closes onto the fixed exposure, so nothing jumps.
    const r = o?.exposureRange ?? [-1, 1];
    const adapts = !!o?.autoExposure && o.grading !== false && o.enabled !== false && r[0] === -1 && r[1] === 1;
    L.lo = adapts ? mix(base.lo, to.ev, w) : base.lo;
    L.hi = adapts ? mix(base.hi, to.ev, w) : base.hi;
    if (!o || !this.post?.setOptions) return;
    const u = (this.under = Object.fromEntries(OPTS.map((k) => [k, o[k]])) as Record<Opt, number>);
    this.post.setOptions({ exposureBias: mix(u.exposureBias, adapts ? 0 : to.ev, w), contrast: mix(u.contrast, to.contrast, w), bloomIntensity: mix(u.bloomIntensity, to.bloom, w) });
  }

  release() { this.yield(); }
}
