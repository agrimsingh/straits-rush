// Turns the visible wheel to the ride's clock. The landmark animates its wheel purely from `env.t`,
// so after the landmark has ticked the same animation is applied again at the shifted time.
import type * as THREE from 'three';
import type { LandmarkEnv } from '../../../landmarks/_kit/runtime';
import type { Lod } from '../../../landmarks/_kit/pure';
import { wheelAngle } from '../../../landmarks/singapore-flyer/wheel';

/** The public parts of a live landmark instance used here. */
export interface WheelInstance {
  current: number;
  levels: ({ root: THREE.Object3D } | undefined)[];
  hidden: ReadonlySet<string>;
  def: { update?(root: THREE.Object3D, lod: Lod, env: LandmarkEnv): void };
}

const usable = (i: WheelInstance | undefined | null): i is WheelInstance =>
  !!i && typeof i.def?.update === 'function' && Array.isArray(i.levels) && i.current >= 0 && !!i.levels[i.current]?.root;

export class WheelDrive {
  private env: LandmarkEnv = { t: 0, night: 0, wet: 0, quality: 'high' };
  private held: WheelInstance | null = null;
  private checked: { inst: WheelInstance; ok: boolean } | null = null;

  constructor(private find: () => WheelInstance | undefined | null, quality: LandmarkEnv['quality'] = 'high') { this.env.quality = quality; }

  /** Whether the wheel can follow another clock. With no landmark loaded there is nothing to keep in step. */
  available(now: number): boolean {
    const i = this.find();
    if (!i) return true;
    if (!usable(i)) return false;
    if (this.checked?.inst === i) return this.checked.ok;
    const rim = i.levels[i.current]!.root.getObjectByName('rim');
    // The far LOD merges the rim into one mesh; check again once a nearer one is shown.
    if (!rim) return i.current === 2;
    let ok = false;
    try {
      const was = rim.rotation.z, probe = now + 100;
      this.apply(i, probe);
      ok = Math.abs(rim.rotation.z - wheelAngle(probe)) < 1e-6;
      this.apply(i, now);
      if (!ok) rim.rotation.z = was;
    } catch (e) { console.warn('[flyer-ride] wheel drive', e); }
    this.checked = { inst: i, ok };
    return ok;
  }

  private apply(i: WheelInstance, t: number) {
    this.env.t = t; this.env.hidden = i.hidden;
    i.def.update!(i.levels[i.current]!.root, i.current as Lod, this.env);
  }

  /** Call after the landmark has ticked. */
  drive(t: number, night: number, wet: number) {
    const i = this.find();
    if (!usable(i) || !this.available(t)) return;
    this.env.night = night; this.env.wet = wet;
    this.apply(i, t);
    this.held = i;
  }

  /** Hand the wheel back to the world clock. */
  release(now: number) {
    const i = this.held;
    this.held = null;
    if (usable(i) && i === this.find()) this.apply(i, now);
  }
}
