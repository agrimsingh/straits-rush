/** Extra parties that fill out the gathering places, standing in spots the simulation prepared but left empty. */
import { BODY, CrowdBuffer } from '../../../world/crowds/shared/contract';
import type { City, Slot } from '../../../world/crowds/sim/city';
import { inBay, rnd } from './cast';

const BASE = 0x70000000;

export class Extras {
  readonly buf = new CrowdBuffer(900);
  /** Slots of `buf` that belong to each party. */
  parties: number[][] = [];
  private at: [number, number] = [Infinity, Infinity];
  private slots: { s: Slot; m: number[]; on: number }[] = [];
  private tiles = -1;

  reset() { this.at = [Infinity, Infinity]; }

  /** Rebuilds when the eye has moved on. Returns true when it did. */
  follow(city: City | null, x: number, z: number, share: number, blocked: (x: number, y: number, z: number) => boolean) {
    if (!city) return false;
    if (Math.hypot(x - this.at[0], z - this.at[1]) < 30 && city.tiles.size === this.tiles) return false;
    this.at = [x, z]; this.tiles = city.tiles.size;
    const b = this.buf; b.count = 0; this.parties = []; this.slots = [];
    if (share <= 0) return true;
    for (const t of city.tiles.values()) for (const h of t.haunts) {
      if (h.stop || h.showOnly || !h.look || !inBay(h.x, h.z) || h.n < 8) continue;
      if (x < h.box.minX - 120 || x > h.box.maxX + 120 || z < h.box.minZ - 120 || z > h.box.maxZ + 120) continue;
      for (const s of h.slots) {
        const key = (Math.round(s.x * 4) * 73856093) ^ (Math.round(s.z * 4) * 19349663);
        if (rnd(key, 1) > share || Math.hypot(s.x - x, s.z - z) > 140 || s.party.some((q) => q.seat) || blocked(s.x, s.y, s.z)) continue;
        if (b.count + s.party.length > b.capacity) return true;
        const m: number[] = [];
        s.party.forEach((q, k) => {
          const uid = BASE + ((key + k * 7919) & 0xffffff), i = b.add(uid, uid);
          b.x[i] = q.x; b.y[i] = s.y; b.z[i] = q.z; b.heading[i] = q.h; b.clip[i] = q.clip;
          b.body[i] = rnd(uid, 2) < 0.12 ? BODY.senior : BODY.adult;
          m.push(i);
        });
        this.parties.push(m); this.slots.push({ s, m, on: -1 });
      }
    }
    return true;
  }

  /** Gives way when the simulation fills the same spot. */
  update(dt: number) {
    for (const q of this.slots) {
      const want = q.s.taken ? 0 : 1;
      q.on = q.on < 0 ? want : q.on + Math.max(-dt, Math.min(dt, want - q.on));
      for (const i of q.m) this.buf.fade[i] = q.on;
    }
  }
}
