// Eases the shared night look and exposure over to this stretch's fixed exposure.
import { gradeField } from '../../../../render/lighting/step/night-field/api';
import { LOOKS, type Look } from '../../../../render/post/look';

const GRADE: Partial<Look> = { strength: 0, fit: 0, hold: 0, floor: 0.25, lift: 0, pivot: -3.2, toe: 0.3, shoulder: 0.5, saturation: 1, warm: 0.98, cool: 1.03 };
const KEYS = Object.keys(GRADE) as (keyof Look)[];
interface Opts { exposureBias: number; contrast: number; autoExposure: boolean; grading?: boolean; enabled?: boolean; exposureRange?: [number, number] }
export interface PostLike { getOptions?(): Opts; setOptions?(o: Partial<Opts>): void }
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class Grade {
  private base: Look | null = null;
  private under: Pick<Opts, 'exposureBias' | 'contrast'> | null = null;
  private probe = { ...LOOKS.night };
  constructor(private post: PostLike | null | undefined) {}

  /** Hand the look and post options back before other stretches adjust them. */
  yield() {
    if (this.base) { Object.assign(LOOKS.night, this.base); this.base = null; }
    if (this.under) { this.post!.setOptions!(this.under); this.under = null; }
  }

  /** `w` 0 leaves the game's look alone; 1 holds exposure at `ev`. */
  apply(w: number, ev: number, contrast: number) {
    this.yield();
    if (w <= 0.001) { this.release(); return; }
    const o = this.post?.getOptions?.(), base = (this.base ??= { ...LOOKS.night }), L = LOOKS.night;
    for (const k of KEYS) L[k] = mix(base[k], GRADE[k]!, w);
    // Adaptation stays on and its window closes onto the fixed exposure.
    const r = o?.exposureRange ?? [-1, 1];
    const adapts = !!o?.autoExposure && o.grading !== false && o.enabled !== false && r[0] === -1 && r[1] === 1;
    // The route light field shifts that window afterwards.
    const f = Object.assign(this.probe, base); gradeField(f, 1);
    L.lo = adapts ? mix(base.lo, ev - (f.lo - base.lo), w) : base.lo;
    L.hi = adapts ? mix(base.hi, ev - (f.hi - base.hi), w) : base.hi;
    if (!o || !this.post?.setOptions) return;
    const u = (this.under = { exposureBias: o.exposureBias, contrast: o.contrast });
    this.post.setOptions({ exposureBias: mix(u.exposureBias, adapts ? 0 : ev, w), contrast: mix(u.contrast, contrast, w) });
  }

  release() { this.yield(); }
}
