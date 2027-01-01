// Wraps the test bot with Stage B traversal: gliding, and optionally rails and rideable walls.
// Everything is found through KartWorld queries and steered from observed motion, so retuned
// traversal models keep working.
import { createBot, type Bot, type BotOptions } from './bot';
import { clamp, damp } from './kart';
import {
  SIM_DT, headingOf, makeGroundHit, makeWallHits, neutralInput, wrapAngle,
  type KartInput, type KartState, type KartWorld, type Pose, type TrackProbe,
} from './types';

export interface MoveBotOptions extends BotOptions {
  /** Fly the glider toward safe ground and down onto it. Default true. */
  glide?: boolean;
  /** Steer onto rails that start near the road ahead. Default false. */
  rails?: boolean;
  /** Take ramps that launch at rideable walls. Default false. */
  walls?: boolean;
}

interface RailGoal {
  kind: 'rail';
  id: number;
  /** Direction and start of the rail; `at` is the main-line s of its start. */
  x: number; z: number; heading: number; at: number; off: number;
}
interface WallGoal {
  kind: 'wall';
  /** Entry point on the ramp and the offset to drive along. */
  at: number; off: number;
  /** Side the wall is on, + left. */
  side: number;
}
type Goal = RailGoal | WallGoal;

const c1 = (v: number) => clamp(v, -1, 1);

/** createBot plus traversal moves. */
export function createMoveBot(opts: MoveBotOptions = {}): Bot {
  return withMoves(createBot(opts), opts);
}

/** Layer traversal behaviour over any bot. */
export function withMoves(base: Bot, opts: MoveBotOptions = {}): Bot & { readonly opts: MoveBotOptions } {
  const o = { ...base.opts, glide: true, rails: false, walls: false, ...opts };
  const g = makeGroundHit();
  const wh = makeWallHits(12);
  let tick = 0;
  let goal: Goal | null = null;
  let rest = 0; // seconds before looking for another goal
  let press = 0;
  let hold = 0;
  let slope = 0.1; // observed descent per metre while gliding
  let pitch = 0;
  let edgeD = 0, edgeY = 0, limitD = 300, limitY = 0;
  let mode = '';
  let modeT = 0;
  let high = 0;
  let chained = 0, leaveSteer = 0, leaving = false;

  const pose = (w: KartWorld, p: TrackProbe, ds: number, off: number): Pose => w.poseAt!((((p.s + ds) % p.length) + p.length) % p.length, off);
  const ahead = (p: TrackProbe, s: number) => {
    const d = (((s - p.s) % p.length) + p.length) % p.length;
    return d > p.length / 2 ? d - p.length : d;
  };
  const pursue = (k: KartState, x: number, z: number, gain = 3) => c1(wrapAngle(headingOf(x - k.pos.x, z - k.pos.z) - k.heading) * gain);
  const solid = (w: KartWorld, q: Pose, from = q.y) => w.ground(q.x, Math.max(from, q.y), q.z, 4, g);

  /** Offset of a rideable wall crossing the line at `ds`, searching out from the centre. */
  function rideWall(w: KartWorld, p: TrackProbe, ds: number, side: number, reach: number): number | null {
    for (let d = 2; d <= reach; d += 2.5) {
      const q = pose(w, p, ds, side * d);
      const n = w.walls(q.x, q.y + 1.5, q.z, 1.6, wh);
      for (let i = 0; i < n; i++) if (wh[i].rideable) return side * d;
    }
    return null;
  }

  function findRail(w: KartWorld, p: TrackProbe): RailGoal | null {
    if (!w.nearestRail || !w.railAt) return null;
    let best: RailGoal | null = null, bd = Infinity;
    for (let ds = 35; ds <= 95; ds += 15) {
      for (const lat of [-12, 0, 12]) {
        const q = pose(w, p, ds, lat);
        const near = w.nearestRail(q.x, q.y, q.z, 10);
        if (!near) continue;
        const h = w.railAt(near.id, 0)!;
        const end = w.railAt(near.id, h.length)!;
        const a = w.probe!(h.pos.x, h.pos.y, h.pos.z)!, b = w.probe!(end.pos.x, end.pos.y, end.pos.z)!;
        const fwd = ahead(a, b.s) > 0;
        const st = fwd ? h : end, at = fwd ? a : b;
        const d = ahead(p, at.s);
        if (d < 30) continue;
        // Only drive-on entries.
        const under = w.ground(st.pos.x, st.pos.y, st.pos.z, 0.5, g);
        if (!under || st.pos.y - under.y > 0.65) continue;
        const score = Math.abs(at.offset - p.offset);
        if (score < bd) {
          bd = score;
          const sg = fwd ? 1 : -1;
          best = { kind: 'rail', id: h.id, x: st.pos.x, z: st.pos.z, heading: headingOf(st.dir.x * sg, st.dir.z * sg), at: at.s, off: at.offset };
        }
      }
      if (best) return best;
    }
    return null;
  }

  function findWall(w: KartWorld, p: TrackProbe): WallGoal | null {
    for (const side of [1, -1]) {
      if (rideWall(w, p, 100, side, p.halfWidth + 20) === null) continue;
      // Find the launch ramp in front of it.
      for (let ds = 40; ds <= 100; ds += 3) {
        let lo = Infinity, hi = -Infinity;
        for (let d = -4; d <= p.halfWidth + 20; d += 1) {
          const q = pose(w, p, ds, side * d);
          const hit = w.ground(q.x, q.y, q.z, 5, g);
          if (hit && hit.ramp && hit.surface !== 'glidePad') { lo = Math.min(lo, d); hi = Math.max(hi, d); }
        }
        if (hi - lo >= 2 && hi - lo < 12) {
          const q = pose(w, p, ds + 4, side * (lo + hi) * 0.5);
          return { kind: 'wall', at: w.probe!(q.x, q.y, q.z)!.s, off: side * (lo + hi) * 0.5, side };
        }
      }
      // Without a launch ramp the bot leaves the wall alone.
    }
    return null;
  }

  /** Find the far edge of the gap below and how far the road ahead runs straight. */
  function scan(k: KartState, w: KartWorld, p: TrackProbe) {
    edgeD = 0;
    if (!solid(w, pose(w, p, 0, 0), k.pos.y) || !solid(w, pose(w, p, 10, 0), k.pos.y)) {
      edgeD = 400; edgeY = k.pos.y - 100;
      for (let d = 8; d < 400; d += 8) {
        const h = solid(w, pose(w, p, d, 0), k.pos.y);
        if (h) { edgeY = h.y; edgeD = d; break; }
      }
    }
    limitD = 300;
    const h0 = pose(w, p, 0, 0).heading;
    for (let d = edgeD; d < 300; d += 10) {
      if (Math.abs(wrapAngle(pose(w, p, d, 0).heading - h0)) > 0.4) { limitD = d; break; }
    }
    const q = pose(w, p, limitD, 0);
    limitY = solid(w, q, k.pos.y)?.y ?? q.y;
  }

  function fly(k: KartState, w: KartWorld, p: TrackProbe, inp: KartInput) {
    const v = Math.max(5, k.speed);
    const look = clamp(v * 1.1, 18, 50);
    const q = pose(w, p, look, clamp((o.lane ?? 0) * 0.5, -0.3, 0.3) * p.halfWidth);
    inp.steer = c1(pursue(k, q.x, q.z, 3) - k.yawRate * 0.8);
    inp.throttle = 1;
    inp.drift = hold > 0;

    // Observed descent per metre, only updated once the launch arc is over.
    const now = -k.vel.y / v;
    slope = modeT < 0.05 ? 0.12 : damp(slope, clamp(now, 0.02, 0.5), 3, SIM_DT);
    if (tick % 6 === 0 || modeT < 0.02) scan(k, w, p);

    // Steer the pitch on the ratio of the slope needed to the slope flown.
    let cmd = 0;
    const ratio = (d: number, y: number) => (k.pos.y - y) / Math.max(10, d) / slope;
    if (edgeD > 0) {
      // Over a gap: climb when the path would fall short of the far side.
      const m = ratio(edgeD + 20, edgeY);
      if (m < 1.5) cmd = -clamp((1.5 - m) * 2, 0, 1) * (now > 0 ? 1 : 0.5);
    } else if (now > 0) {
      // Over ground: dive when the path would carry past where the road turns away.
      const m = ratio(limitD, limitY);
      if (m > 1) cmd = clamp((m - 1) * 2.5, 0, 1);
    }
    pitch = damp(pitch, cmd, 4, SIM_DT);
    inp.pitch = pitch;
  }

  function rideWallStep(k: KartState, w: KartWorld, inp: KartInput) {
    const side = k.ext.wallSide ?? 0;
    const h = k.groundDist < 100 ? k.groundDist : 3;
    high = Math.max(high, h);
    // Hold a few metres up.
    inp.steer = side * c1((3 - h) * 0.6 - k.vel.y * 0.25);
    const reach = 4;
    const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
    const n = w.walls(k.pos.x + fx * reach, k.pos.y, k.pos.z + fz * reach, 2.2, wh);
    let more = false, other = false;
    for (let i = 0; i < n; i++) if (wh[i].rideable) more = true;
    // Is there a facing wall worth jumping to?
    const lx = -Math.cos(k.heading) * -side, lz = Math.sin(k.heading) * -side;
    for (let d = 5; d <= 10 && !other; d += 2) {
      const m = w.walls(k.pos.x + lx * d + fx * 15, k.pos.y, k.pos.z + lz * d + fz * 15, 1.5, wh);
      for (let i = 0; i < m; i++) if (wh[i].rideable) other = true;
    }
    const full = (k.ext.moveCharge ?? 0) >= 0.99;
    const sinking = modeT > 0.8 && k.vel.y < -2.5 && h < high - 0.8;
    const chain = other && chained === 0 && modeT > 0.7;
    if (modeT > 0.4 && (!more || full || sinking || chain || modeT > 1.9)) {
      if (chain) chained++;
      leaveSteer = chain ? 0 : -side * 0.2;
      press = 3;
    }
    inp.throttle = 1;
    inp.drift = false;
  }

  return {
    opts: o,
    drive(k, w) {
      tick++;
      if (k.mode !== mode) {
        if (k.mode === 'glide') { pitch = 0; edgeD = 0; limitD = 300; limitY = k.pos.y - 300; }
        if (mode === 'wall') leaving = false;
        mode = k.mode;
        modeT = 0;
        high = 0;
      }
      modeT += SIM_DT;
      if (rest > 0) rest -= SIM_DT;
      if (hold > 0) hold--;
      if ((o.tricks ?? true) && (k.mode === 'air' || k.mode === 'glide') && k.trickWindow > 0 && k.airTime > 0.04 && !k.trickActive) hold = 4;

      const inp = base.drive(k, w);
      const p = w.poseAt ? w.probe?.(k.pos.x, k.pos.y, k.pos.z) : null;
      if (!p) return inp;

      if (press > 0) {
        press--;
        leaving = true;
        return { ...neutralInput(), throttle: 1, steer: leaveSteer, drift: press < 2 };
      }
      switch (k.mode) {
        case 'countdown':
        case 'recover':
        case 'knocked':
          goal = null;
          return inp;
        case 'glide':
          goal = null;
          if (o.glide) fly(k, w, p, inp);
          return inp;
        case 'rail': {
          if (goal) { goal = null; rest = 3; }
          // Lean into bends on the rail.
          return { ...neutralInput(), throttle: 1, steer: Math.abs(k.yawRate) > 0.1 ? Math.sign(k.yawRate) * 0.6 : 0 };
        }
        case 'wall': {
          goal = null;
          rest = 3;
          const out = { ...inp, useItem: false };
          if (!leaving) rideWallStep(k, w, out);
          else out.drift = false;
          return out;
        }
        default:
          break;
      }
      leaving = false;

      const v = Math.max(8, k.speed);
      if (!goal && rest <= 0 && k.mode === 'ground' && tick % 15 === 0 && (o.rails || o.walls)) {
        goal = (o.rails ? findRail(w, p) : null) ?? (o.walls ? findWall(w, p) : null);
        if (goal) chained = 0;
      }
      if (!goal) return inp;
      const d = ahead(p, goal.at);

      if (goal.kind === 'rail') {
        if (d < -6 || (k.mode === 'air' && d < 10)) { rest = 3; goal = null; return inp; }
        const back = Math.max(-4, d - clamp(v * 0.45, 8, 16));
        // Far out, follow the road toward the rail's offset; close in, track the rail axis.
        let tx: number, tz: number;
        if (back > 25) {
          const q = pose(w, p, d - back, goal.off);
          tx = q.x; tz = q.z;
        } else {
          tx = goal.x + Math.sin(goal.heading) * back;
          tz = goal.z + Math.cos(goal.heading) * back;
        }
        return { ...neutralInput(), throttle: 1, steer: pursue(k, tx, tz) };
      }

      if (d < -25) { rest = 3; goal = null; return inp; }
      if (k.mode === 'air') {
        if (d > 5) return inp;
        return { ...neutralInput(), throttle: 1, steer: goal.side * (hold > 0 ? 0.3 : 0.8), drift: hold > 0 };
      }
      if (d < -8) { rest = 3; goal = null; return inp; }
      // Join the entry line where the deck is open, then run straight in.
      const look = clamp(v * 0.5, 9, 18);
      let off = d > 45 ? Math.min(Math.abs(goal.off), p.halfWidth - 4) * goal.side : goal.off;
      let q = pose(w, p, look, off);
      if (d > 12 && d <= 45) {
        q = pose(w, p, Math.max(d, 10), off);
        while (Math.abs(off) > 2 && !(solid(w, pose(w, p, look, off + goal.side * 2.5)) && solid(w, pose(w, p, look * 0.5, (off + p.offset) / 2 + goal.side * 2)))) {
          off -= goal.side;
          q = pose(w, p, look, off);
        }
      }
      return { ...neutralInput(), throttle: 1, steer: pursue(k, q.x, q.z, 3.5) };
    },
  };
}
