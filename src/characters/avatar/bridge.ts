/** Adapts controller state to the avatar. */
import type { Vec3 } from '../../core/math';
import type { Carrier, ExploreService, PlayerState } from '../../explore/api';
import type { DriveState } from './avatar';

export const newDrive = (): DriveState => ({ pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, view: 0, pitch: 0, grounded: true, indoor: 0, carrier: null, flowX: 0, flowZ: 0, intentX: 0, intentZ: 0 });

/** Reads the public explore state. */
export class ExploreFeed {
  readonly d = newDrive();
  private held: Carrier | null = null;
  constructor(private ex: ExploreService) {}

  read(p: PlayerState): DriveState {
    const d = this.d, v: Vec3 = p.localVel ?? p.vel, i = this.ex.input();
    d.pos = p.pos; d.vel = v; d.view = p.heading; d.pitch = p.pitch; d.grounded = p.grounded; d.indoor = p.indoor;
    d.flowX = d.flowZ = 0;
    if (p.grounded) {
      const carried = Math.abs(p.vel.x - v.x) + Math.abs(p.vel.z - v.z) > 1e-4;
      if (p.carrier || carried) {
        const f = this.ex.floorAt(p.pos, 0.3);
        if (p.carrier && f?.carrier?.id === p.carrier) this.held = f.carrier;
        if (f?.flow) { d.flowX = f.flow.x; d.flowZ = f.flow.z; }
        else if (!p.carrier) { d.flowX = p.vel.x - v.x; d.flowZ = p.vel.z - v.z; }
      }
    }
    if (!p.carrier) this.held = null;
    d.carrier = this.held && this.held.id === p.carrier ? this.held : null;
    const c = Math.cos(p.heading), s = Math.sin(p.heading);
    d.intentX = -s * i.forward - c * i.left; d.intentZ = -c * i.forward + s * i.left;
    return d;
  }
}
