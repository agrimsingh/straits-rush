/**
 * Lays hand-fitted trees and palms beside one stretch of supertree-loop. The plants join the batches of
 * the authored stands and use the models those hold, so they add no draw calls and no textures.
 */
import type { BufferAttribute, Mesh, Object3D } from 'three';
import type { RaceSession, WorldContext } from '../../../core/world-types';
import type { Track } from '../../../sim/track';
import { makeFrame } from '../../../sim/track/surface';
import { Crowd, crowdStamp, type Box } from '../cecil-a/crowd';
import { addGuests, guestHosts, hideStands, hideStandTrees, type GuestPlant, type GuestTree } from '../dense/stands/state';
import { hideDenseTrees } from '../dense/trees';
import type { VegDriver } from '../runtime/driver';
import { IS_TALL } from '../runtime/field';

/** 1 left of travel, -1 right. */
type Side = 1 | -1;

/** [s, side, e, model, height, crown, clearance, uplight, lean toward the path, turn] */
export type GardenTree = [number, Side, number, string, number, number, number, number, number, number];
/** [s, side, e, kind, height, crown, uplight, lean toward the path, fill] */
export type GardenPlant = [number, Side, number, string, number, number, number, number, number];

export interface GardenPlan {
  span: [number, number];
  trees: GardenTree[];
  plants: GardenPlant[];
  /** Metres around each new tree or tall palm kept free of standing trees and tall palms. */
  room: number;
}

const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** Height of a square terrain mesh at a point. */
function terrain(root: Object3D | undefined, name: string) {
  const P = (root?.getObjectByName(name) as Mesh | undefined)?.geometry?.attributes.position as BufferAttribute | undefined;
  if (!P) return null;
  const N = Math.round(Math.sqrt(P.count)), x0 = P.getX(0), z0 = P.getZ(0), c = P.getX(1) - x0;
  if (N * N !== P.count || !(c > 0)) return null;
  return (x: number, z: number) => {
    const fx = (x - x0) / c, fz = (z - z0) / c;
    if (fx < 0 || fz < 0 || fx >= N - 1 || fz >= N - 1) return NaN;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    const a = P.getY(k), b = P.getY(k + 1), d = P.getY(k + N), e = P.getY(k + N + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v;
  };
}

export class GardenFit {
  stats = { trees: 0, plants: 0, skipped: [] as string[], fans: 0, ready: false };
  private fr = makeFrame();
  private box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  private off: (() => void)[] = [];
  private stamp: string | null = null;
  private ground: (x: number, z: number, y: number, s: number) => number;

  constructor(ctx: WorldContext, private d: VegDriver, private t: Track, private plan: GardenPlan, race: RaceSession) {
    const [s0, s1] = plan.span, b = this.box;
    for (let s = s0 - 20; s <= s1 + 20; s += 10) {
      const p = t.pointAt(0, s, 0);
      b[0] = Math.min(b[0], p.x - 50); b[1] = Math.min(b[1], p.z - 50); b[2] = Math.max(b[2], p.x + 50); b[3] = Math.max(b[3], p.z + 50);
    }
    const made = ctx.services.get<{ madeGround?: (x: number, z: number) => number }>('trackside')?.madeGround;
    const grove = terrain(race.root, 'grove-terrain');
    // The grove stretch raises its own ground from s 512.
    this.ground = (x, z, y, s) => {
      const g = s > 512 ? grove?.(x, z) ?? NaN : NaN;
      if (Math.abs(g - y) < 3) return g;
      const m = made?.(x, z) ?? -Infinity;
      return Number.isFinite(m) ? m : ctx.world.groundHeight(x, z);
    };
    this.refresh();
  }

  private at(s: number, side: number, e: number) {
    const f = this.t.frameAt(0, s, this.fr), o = side > 0 ? f.L + e : -(f.R + e);
    return { x: f.x + f.fz * o, y: f.y, z: f.z - f.fx * o, ix: -f.fz * side, iz: f.fx * side };
  }

  refresh() {
    const stamp = crowdStamp();
    // Standing trees give way only once the stands can draw the new ones.
    this.stats.ready = !!guestHosts.trees && !!guestHosts.plants;
    if (!this.stats.ready || stamp === this.stamp) return;
    this.stamp = stamp;
    const p = this.plan, crowd = new Crowd(this.box), skipped: string[] = [];
    // Step outward, then along, to keep clear of spectators.
    const seat = (s: number, side: Side, e: number, r: number) => {
      for (const [a, o] of [[0, 0], [0, 0.7], [0.8, 0], [-0.8, 0], [0, 1.4], [1.6, 0.5], [-1.6, 0.5], [0, 2.2]]) {
        const q = this.at(s + a, side, e + o), y = this.ground(q.x, q.z, q.y, s);
        if (!crowd.near(q.x, y, q.z, r)) return { ...q, y: y - 0.08, e: e + o };
      }
      skipped.push(`${s}/${side}/${e}`);
      return null;
    };
    const trees: GuestTree[] = [], plants: GuestPlant[] = [], trunks: [number, number][] = [];
    for (const [s, side, e, model, h, w, clear, up, lean, turn] of p.trees) {
      const q = seat(s, side, e, 1.3);
      if (!q) continue;
      trees.push({ model, pos: [q.x, q.y, q.z], h, w, s, clear, up, lean, turn });
      trunks.push([q.x, q.z]);
    }
    for (const [s, side, e, kind, h, w, up, lean, fill] of p.plants) {
      const q = seat(s, side, e, 1.1);
      if (!q) continue;
      plants.push({ kind, pos: [q.x, q.y, q.z], h, w, yaw: hash(q.x, q.z) * 6.283, lean: [q.ix * lean, q.iz * lean], up, road: Math.atan2(q.iz, q.ix), out: q.e, fill });
      // Short palms fill in beneath the standing ones.
      if (h > 7) trunks.push([q.x, q.z]);
    }
    const near = (x: number, z: number, r: number) => trunks.some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < r * r);
    const gone = (x: number, _y: number, z: number) => near(x, z, p.room);
    this.clear();
    const f = this.d.field, d = f.d;
    f.sync();
    this.off.push(hideStandTrees(gone), hideDenseTrees(gone), f.hide({ bounds: this.box, plant: (i) => !!IS_TALL[d.sp[i]] && near(d.x[i], d.z[i], p.room) }));
    this.off.push(hideStands((x, _y, z, _h, _w, tall) => near(x, z, tall ? p.room : 1)));
    this.off.push(addGuests({ trees, plants }));
    this.d.view?.snap();
    Object.assign(this.stats, { trees: trees.length, plants: plants.length, skipped, fans: crowd.count });
  }

  private clear() { for (const u of this.off.splice(0)) u(); }

  dispose() { this.clear(); this.d.view?.snap(); }
}
