/** Room pedestrians leave around the on-foot player and in front of the third-person camera. */
import { clamp } from './geom';

interface V3 { x: number; y: number; z: number }

/** Above this pace the player is running and people step out of the way early. */
export const RUNNING = 3.6;

/** The stretch from the player back toward the follow camera. */
export class Berth {
  /** True while the camera follows the player from behind. */
  follow = false;
  cam: V3 = { x: 0, y: 0, z: 0 };
  scan = 0;
  /** Unit direction from the player to the camera, and the length kept clear. */
  ux = 0; uz = 1; len = 3;
  on = false;

  /** Refresh the sight line for this frame. */
  aim(w: V3, dirX: number, dirZ: number) {
    this.on = false;
    if (!this.follow) return;
    let ux = this.cam.x - w.x, uz = this.cam.z - w.z, l = Math.sqrt(ux * ux + uz * uz);
    if (l > 12 || Math.abs(this.cam.y - w.y) > 8) return;
    if (l < 0.4) { ux = -dirX; uz = -dirZ; l = 3; } else { ux /= l; uz /= l; }
    this.ux = ux; this.uz = uz; this.len = clamp(l, 1.5, 4.5); this.on = true;
  }
  /** Whether (rx, rz), relative to the player, lies in that stretch. */
  covers(rx: number, rz: number, pad: number) {
    if (!this.on) return false;
    const al = rx * this.ux + rz * this.uz;
    return al > -0.3 && al < this.len + 0.5 && Math.abs(rx * this.uz - rz * this.ux) < 0.9 + pad;
  }
  /**
   * Sideways push for someone walking along (fx, fz) near that stretch. (rx, rz) is relative to the player.
   * Returns the push, positive to the walker's left; `hold` is set when they should wait short of it.
   */
  hold = false;
  steer(rx: number, rz: number, fx: number, fz: number, roomL: number, roomR: number, patient: boolean) {
    this.hold = false;
    const lx = fz, lz = -fx, qx = this.ux * this.len * 0.5 - rx, qz = this.uz * this.len * 0.5 - rz;
    const al = qx * fx + qz * fz, off = qx * lx + qz * lz, cross = Math.abs(this.ux * lx + this.uz * lz);
    const R = 1.3 + this.len * 0.5 * cross;
    if (al < -1 || al > 5 || Math.abs(off) >= R) return 0;
    let sg = off > 0 ? -1 : 1;
    if (sg > 0 ? roomL < 0.3 && roomR > 0.6 : roomR < 0.3 && roomL > 0.6) sg = -sg;
    this.hold = patient && cross > 0.7 && al > 1.1 && al < 2.6 && Math.abs(off) < this.len * 0.5 + 0.3;
    return sg * (1.2 - Math.abs(off) / R) * 1.4;
  }
}
