/**
 * Locomotion cycles. Timing and ranges follow measurements from video of pedestrians (see the motion r6 notes)
 * and published adult gait norms (Perry & Burnfield, Winter): 60% stance, heel strike near 18 degrees toe up,
 * peak swing flexion near 60 degrees at 72% of the cycle, 3-4 cm vertical travel, and pelvis and thorax turning
 * against each other by about 6-10 degrees peak to peak.
 */
import { GAITS, rollAnkle, stancePitch, type GaitDef, type GaitName } from '../gait';
import { B, BIND, SHIN, THIGH, add, eul, qrot, sub, type Pose, type V3 } from '../rig';
import { build, C, curve, footPose, hermite, mix1, S, sm, wave, wrap, type A3, type ArmSpec, type FootSpec, type Spec } from './core';

/** Half of a peak-to-peak range given in degrees, in radians. */
const pp = (deg: number) => (deg * Math.PI) / 360;
interface Style {
  width: number; toeOut: number;
  /** Amplitudes. `yaw` and `roll` move the pelvis, `chest` and `tilt` the thorax; each is set on its own. */
  yaw: number; chest: number; roll: number; tilt: number; sway: number;
  lean: number; round: number; bob: number; flex: number;
  swing: number; elbow: number; bend: number; ab: number; tw: number; asym: number;
  lift: number; look: number;
  /** Sideways bias of the trunk: + leans left. */ bias?: number;
  /** Per-arm swing scale. */ arms?: [number, number];
}
const BASE: Style = { width: 0.062, toeOut: 0.11, yaw: pp(8), chest: pp(8), roll: pp(6), tilt: pp(3.5), sway: 0.018, lean: 0.065, round: 0.035, bob: 1.0, flex: 1, swing: 0.34, elbow: 0.22, bend: 0.32, ab: 0.09, tw: -0.15, asym: 0.1, lift: 1, look: 0.03 };
const st = (o: Partial<Style>): Style => ({ ...BASE, ...o });
const STYLES: Record<GaitName, Style> = {
  walk: st({}),
  walk2: st({ width: 0.058, yaw: pp(9), chest: pp(7.5), roll: pp(6.5), sway: 0.018, lean: 0.055, round: 0.03, swing: 0.3, elbow: 0.22, bend: 0.3, tw: -0.12, asym: -0.1 }),
  walk3: st({ width: 0.068, yaw: pp(8.5), chest: pp(9), roll: pp(5.5), sway: 0.017, lean: 0.08, round: 0.025, swing: 0.35, elbow: 0.22, bend: 0.35, ab: 0.09, bob: 1.05 }),
  heavy: st({ width: 0.085, toeOut: 0.15, yaw: pp(7), chest: pp(7.5), roll: pp(5.5), tilt: pp(4), sway: 0.022, lean: 0.06, round: 0.045, bob: 0.9, swing: 0.25, bend: 0.24, ab: 0.13, tw: -0.15, lift: 0.9 }),
  child: st({ width: 0.068, toeOut: 0.07, yaw: pp(9), chest: pp(9), roll: pp(6.5), tilt: pp(3.5), sway: 0.02, lean: 0.065, bob: 1.1, swing: 0.32, elbow: 0.26, bend: 0.28, ab: 0.095, asym: 0.14, lift: 1.1, look: 0.02 }),
  // A load in the left hand: trunk leans away, that arm swings little, the free arm a little more.
  bag: st({ width: 0.066, yaw: pp(7.5), chest: pp(6.5), lean: 0.07, bias: -0.035, arms: [0.4, 1.08] }),
  // Shoulder bag on the right: that shoulder rides higher and the hand steadies the strap.
  tote: st({ width: 0.06, yaw: pp(8), chest: pp(6.5), tilt: pp(2.5), bias: 0.025, arms: [1.05, 0.3] }),
  pack: st({ yaw: pp(7.5), chest: pp(6.5), roll: pp(5.5), tilt: pp(3.5), lean: 0.1, bob: 0.95, swing: 0.26, bend: 0.28 }),
  hurry: st({ yaw: pp(8), chest: pp(6.5), lean: 0.14, round: 0.15, look: 0.26, flex: 1.0 }),
  stiff: st({ width: 0.058, toeOut: 0.12, yaw: pp(6), chest: pp(6), roll: pp(4), tilt: pp(2), sway: 0.013, lean: 0.07, round: 0.05, bob: 0.85, flex: 1.05, swing: 0.29, elbow: 0.22, bend: 0.28, ab: 0.08, lift: 0.85, look: 0.06 }),
  stiff2: st({ width: 0.058, toeOut: 0.12, yaw: pp(6), chest: pp(6), roll: pp(4), tilt: pp(2), sway: 0.013, lean: 0.07, round: 0.04, bob: 0.85, flex: 1.05, lift: 0.8, look: 0.04 }),
  run: st({ width: 0.045, toeOut: 0.05, yaw: pp(10), chest: pp(18), roll: pp(7), tilt: pp(4), sway: 0.008, lean: 0.15, round: 0.03, look: 0.08, asym: 0.06 }),
  stairsUp: st({ width: 0.08, yaw: pp(8), chest: pp(7), roll: pp(7), tilt: pp(3.5), sway: 0.022, lean: 0.14, swing: 0.2, elbow: 0.27, bend: 0.22, look: 0.22 }),
  stairsDown: st({ width: 0.08, yaw: pp(8), chest: pp(7), roll: pp(7), tilt: pp(3.5), sway: 0.022, lean: 0.02, swing: 0.18, elbow: 0.3, bend: 0.2, ab: 0.12, look: 0.25 }),
};

/**
 * Stairs are baked on level ground and the renderer shears them onto the slope. Station treads sit up to one
 * riser above that line and outdoor treads straddle it, so soles ride a little high. Heights here are above the
 * shear line; `STAIR_SLOPE` is the slope the swing path is planned for.
 */
const STAIR_SLOPE = 0.55, STAIR_LIFT = 0.04;
function stairFoot(up: boolean, g: GaitDef, y: Style, L: number, ph: number, sx: number, yaw: number): FootSpec {
  const x = sx * y.width;
  if (ph <= g.duty) return { x, f: L * (g.mid - ph), lift: STAIR_LIFT, pitch: stancePitch(g, ph / g.duty), yaw };
  const sw = 1 - g.duty, u = (ph - g.duty) / sw, sl = up ? STAIR_SLOPE : -STAIR_SLOPE;
  // In the world the foot travels one cycle length and two risers. Climbing it rises before it advances;
  // descending it advances before it drops, so it clears the nosing.
  const adv = up ? sm(0.1, 0.95, u) : sm(0, 0.9, u), vert = up ? sm(0, 0.65, u) : sm(0.2, 1, u);
  const f0 = L * (g.mid - g.duty), f = f0 + L * adv - L * sw * u;
  const lift = STAIR_LIFT + sl * L * (vert - adv) + (up ? 0.06 : 0.04) * S(Math.PI * u);
  const pitch = -g.push + (g.strike + g.push) * sm(0, 0.7, u);
  return { x, f, yaw, lift, pitch, toe: pitch < 0 ? pitch * sm(0, 0.25, u) : pitch };
}

function gaitFoot(kind: GaitName, g: GaitDef, y: Style, L: number, ph: number, side: number): FootSpec {
  ph = wrap(ph);
  const sx = side ? 1 : -1;
  const yaw = -sx * y.toeOut * (side ? 1.08 : 0.94);
  const fAt = (t: number) => L * (g.mid - t);
  if (kind === 'stairsUp' || kind === 'stairsDown') return stairFoot(kind === 'stairsUp', g, y, L, ph, sx, yaw);
  // Knees track nearly straight ahead.
  const pole: V3 = [sx * 0.07, 0.05, -1];
  if (ph <= g.duty) return { x: sx * y.width, f: fAt(ph), pitch: stancePitch(g, ph / g.duty), yaw, pole };
  const sw = 1 - g.duty, u = (ph - g.duty) / sw;
  const f0 = fAt(g.duty), f1 = fAt(0);
  const k = Math.min(1, L / 1.3);
  const m = -L * sw * 0.5;
  const p0 = -g.push, p1 = g.strike;
  if (kind === 'run') {
    const pitch = p0 + (p1 - p0 + 0.08 * k) * sm(0.0, 0.8, u) - 0.08 * k * sm(0.85, 1, u);
    const lift = 0.24 * (0.6 + 0.2 * L) * S(Math.PI * Math.pow(u, 0.65)) ** 1.1 * (1 - 0.4 * sm(0.4, 0.85, u)), f = hermite(f0, f1, m * 0.8, m * 0.8, u);
    return { x: sx * y.width, f, yaw, pole, lift: lift + 0.025 * S(Math.PI * u) ** 2, pitch, toe: pitch < 0 ? pitch * sm(0, 0.25, u) : pitch };
  }
  // The foot trails while the knee folds, passes low under the body, then reaches and draws back onto the heel.
  const f = hermite(f0, f1, m * 1.2, m * 1.6, u);
  // The foot levels out through mid swing and lifts its toes only for the heel strike.
  const pitch = p0 * (1 - sm(0.0, 0.5, u)) + (p1 + 0.03 * k) * sm(0.5, 0.9, u) - 0.03 * k * sm(0.9, 1, u);
  const amp = (0.45 + 0.55 * k) * y.lift;
  const lift = amp * (0.09 * S(Math.PI * Math.min(1, u / 0.7)) ** 0.9 + 0.02 * S(Math.PI * u));
  // Slight outward arc around the stance leg.
  const x = sx * (y.width + 0.008 * S(Math.PI * u) * amp);
  return { x, f, yaw, pole, lift, pitch, toe: pitch < 0 ? pitch * sm(0.04, 0.25, u) : pitch };
}

/** Stance knee flexion in degrees over the cycle, 20 samples. */
const KNEE = [3, 8, 13, 14, 12, 9, 6, 4, 4, 4, 7, 16, 32, 46, 57, 61, 56, 42, 22, 8];
/** Running stance knee flexion from landing to toe off. */
const RUN_KNEE = [18, 30, 34, 30, 22, 12, 8];
const reachOf = (deg: number) => { const c = C((deg * Math.PI) / 180); return Math.sqrt(THIGH * THIGH + SHIN * SHIN + 2 * THIGH * SHIN * c) / (THIGH + SHIN); };

function walkArm(kind: GaitName, y: Style, side: number, t: number, k: number): ArmSpec {
  // Right arm forward at left heel strike.
  const ph = t + (side ? 0 : 0.5);
  const scale = (y.arms ? y.arms[side]! : 1) * (1 + (side ? -y.asym : y.asym));
  const amp = y.swing * (0.45 + 0.55 * k) * scale;
  // Pendulum, reaching further back than forward; elbow and wrist trail the shoulder.
  const sw = wave(ph, 0.04);
  const fore = wave(ph, 0.11), hand = wave(ph, 0.19);
  const fwd = 0.5 + 0.5 * fore;
  const sh: V3 = [0, 0.003 * fwd * k, -0.008 * sw * k * Math.min(1, scale)];
  // Walking shoulders sit low, travel with the arm and give a little just after each footfall.
  const give = wave(t, 0.16, 2), loose: V3 = [0.002 * give * k, -0.008 + 0.005 * fwd * k - 0.006 * give * k, -0.006 - 0.016 * sw * k * Math.min(1, scale)];
  if (kind === 'run') {
    const a = wave(ph, 0.02), b = wave(ph, 0.08);
    return { sw: -0.25 + 0.42 * a * scale, ab: 0.12, el: 1.5 + 0.2 * b, tw: 0.3, inward: 0.25, wr: 0.04 * wave(ph, 0.14), curl: 0.7, hang: 1, line: true, sh };
  }
  if (kind === 'hurry') return side ? { at: [0.08, 1.7, -0.14], chest: true, pole: [0.8, -0.3, -0.5], aim: [[-0.6, 0.3, -0.7], [0, -1, 0.2], 1], curl: 0.5, soft: 0.4 } : { sw: 0.0 + 0.2 * sw, ab: 0.095, el: 0.9 + 0.1 * fore, tw: 0.3, inward: 0.15, curl: 0.6, hang: 1, line: true };
  if (kind === 'tote' && side) return { at: [0.15, 1.2 + 0.006 * fore, -0.16], chest: true, pole: [0.3, -1, 0.25], aim: [[-0.35, 1, 0.1], [-0.4, 0, 1], 1], curl: 0.9, sh: [0, 0.01, 0] };
  if (kind === 'stiff2') {
    // Hands loosely joined behind the back.
    const sx = side ? 1 : -1;
    return { at: [sx * 0.07, 0.93 + (side ? 0.015 : 0), 0.16 + (side ? 0.02 : 0)], bone: B.spine, pole: [-0.1, -1, 0.6], aim: [[-1, -0.3, 0], [0, 0, -1], 0.8], curl: 0.7, soft: 0.5 };
  }
  if (kind === 'bag' && !side) return { sw: amp * wave(ph, 0.08), ab: 0.16, el: 0.1 + 0.04 * fwd, tw: 0.05, wr: 0.03 * hand, wf: 0, hang: 1, line: true, sh: [0, -0.01, 0], curl: 1 };
  return {
    // The arm lingers a moment at the back of its swing and drifts slightly outward as it passes the hip.
    sw: -0.14 + amp * (sw - 0.08 * (1 - sw * sw)), ab: y.ab - 0.005 + 0.015 * (0.5 + 0.5 * wave(ph, 0.33)) * k,
    el: y.elbow + y.bend * (0.45 + 0.55 * k) * (0.3 * fwd + 0.7 * fwd * fwd) * Math.min(1.1, scale),
    // The wrist trails the forearm loosely.
    tw: y.tw + 0.08 * hand * k, inward: 0.03 + 0.03 * fwd, wr: 0.0 + 0.5 * (hand - fore) * k + 0.03 * hand, wf: -0.08 + 0.04 * hand,
    curl: 0.12, line: true, sh: loose,
  };
}

/** Gaits with a second upper-body take on identical legs; walkers drift between the two from stride to stride. */
function altStyle(y: Style): Style {
  return { ...y, chest: y.chest * 0.9, lean: y.lean + 0.025, round: y.round + 0.03, swing: y.swing * 0.8, elbow: y.elbow + 0.06, bend: y.bend * 0.8, ab: y.ab + 0.01, asym: -y.asym * 1.5, look: y.look + 0.07, bias: (y.bias ?? 0) + 0.012 };
}

function gaitSpec(kind: GaitName, L: number, t: number, alt = false): Spec {
  const g = GAITS[kind], y = alt ? altStyle(STYLES[kind]) : STYLES[kind];
  const run = kind === 'run', stairs = kind === 'stairsUp' || kind === 'stairsDown';
  const k = run ? 1 : stairs ? 0.7 : Math.min(1.1, L / 1.35);
  const kk = 0.35 + 0.65 * Math.min(1, k);
  const feet: [FootSpec, FootSpec] = [gaitFoot(kind, g, y, L, t, 0), gaitFoot(kind, g, y, L, t + 0.5, 1)];

  // Left heel strike at 0 puts the left hip forward: negative yaw.
  const yaw = -y.yaw * kk * wave(t, 0.0);
  // The swing-side hip drops early in single support.
  const obl = -y.roll * kk * wave(t, 0.15);
  const sway = -y.sway * (run ? 1 : 1.15 - 0.15 * Math.min(1, k)) * wave(t, g.duty * 0.5);
  const twice = wave(t, 0.1, 2); // loading
  const lean = y.lean * (0.6 + 0.4 * k);
  const bias = y.bias ?? 0;
  const cyaw = y.chest * kk * wave(t, 0.03);
  const tilt = y.tilt * kk * wave(t, 0.17);
  const pel: A3 = [lean * 0.3 + 0.012 * twice * k, yaw, obl + bias * 0.3];
  // A slight counter-lean keeps the head travelling a little less than the hips.
  const steady = -(y.sway / 0.6) * (run ? 0.35 : 0.6) * wave(t, g.duty * 0.5);
  // Each footfall sends a small nod up the trunk, later at every joint; the head follows part of the shoulders' tilt.
  const soft = run ? 1 : 1.7;
  const spine: A3 = [lean + 0.008 * soft * twice * k, mix1(yaw, cyaw, 0.6), steady + bias * 0.7 + (run ? 0 : 0.5 * y.tilt * kk * wave(t, 0.13))];
  const chest: A3 = [lean + y.round + 0.01 * soft * wave(t, 0.14, 2) * k, cyaw, tilt + steady + bias];
  const look: A3 = [y.look + 0.008 * soft * wave(t, 0.2, 2) * k, cyaw * 0.15, run ? chest[2] * 0.25 : bias * 0.25 + 0.4 * y.tilt * kk * wave(t, 0.22)];
  let h = 0.95;
  // Climbing, the body rises as the lead leg straightens; descending, it lowers onto the next step.
  if (stairs) h = STAIR_LIFT + (kind === 'stairsUp' ? 0.915 - 0.02 * wave(t, 0.06, 2) : 0.915 - 0.018 * wave(t, 0.0, 2));
  return { abs: true, root: [sway - bias * 0.2, h, run ? -0.04 : 0], pelvis: pel, spine, chest, look, neck: 0.03 + y.round * 0.8, arms: [walkArm(kind, y, 0, t, k), walkArm(kind, y, 1, t, k)], feet };
}

function heightFor(s: Spec, qp: ReturnType<typeof eul>, side: number, reach: number) {
  const hip = add(s.root, qrot(qp, sub(BIND[side ? B.thighR : B.thighL]!, BIND[0]!)));
  const a = footPose(s.feet[side]!).ankle, R = (THIGH + SHIN) * reach;
  const h2 = (a[0] - hip[0]) ** 2 + (a[2] - hip[2]) ** 2;
  return a[1] + Math.sqrt(Math.max(0.01, R * R - h2)) - (hip[1] - s.root[1]);
}

function blur(v: number[], r: number) {
  const n = v.length;
  return v.map((_, i) => { let s = 0, w = 0; for (let j = -r; j <= r; j++) { const q = r + 1 - Math.abs(j); s += v[(i + j + n) % n]! * q; w += q; } return s / w; });
}

export function bakeGait(kind: GaitName, L: number): Pose[] {
  const g = GAITS[kind], y = STYLES[kind], n = g.frames;
  const specs = Array.from({ length: n }, (_, i) => gaitSpec(kind, L, i / n));
  const walk = kind !== 'run' && kind !== 'stairsUp' && kind !== 'stairsDown';
  const k = Math.min(1, L / 1.35);
  const limit: number[] = [];
  let hs = specs.map((s, i) => {
    const qp = eul(...s.pelvis!);
    let lim = 9, want = 9;
    for (let side = 0; side < 2; side++) {
      const ph = wrap(i / n + side * 0.5);
      if (ph <= g.duty + 0.001 || ph > 0.99) lim = Math.min(lim, heightFor(s, qp, side, 0.9994));
      if (walk && ph <= g.duty) {
        // Map this gait's stance onto the reference 60%.
        const deg = Math.max(3, curve(KNEE, (ph / g.duty) * 0.6) * y.flex * (0.5 + 0.5 * k));
        want = Math.min(want, heightFor(s, qp, side, reachOf(deg)));
      }
    }
    limit.push(lim);
    return walk ? want : Math.min(s.root[1], lim);
  });
  if (walk) {
    // Follow the straight leg, capped just above mid-stance height, then smooth under that envelope.
    const i0 = Math.round((g.mid + 0.02) * n) % n;
    const cap = heightFor(specs[i0]!, eul(...specs[i0]!.pelvis!), 0, reachOf(3.5 * y.flex)) + 0.012 * k - 0.08 * Math.max(0, L - 1.4);
    const raw = hs.map((h, i) => Math.min(h, limit[i]!, cap));
    let cur = raw;
    for (let it = 0; it < 4; it++) cur = blur(cur, 2).map((h, i) => Math.min(h, limit[i]!, raw[i]! + 0.01));
    const top = Math.max(...cur), span = top - Math.min(...cur);
    // Any missing travel goes into the dip around contact, leaving mid stance tall.
    const extra = Math.max(0, Math.min(0.004, 0.036 * y.bob * k * k - span));
    hs = cur.map((h, i) => h - extra * (0.5 + 0.5 * wave(i / n, 0.1, 2)) ** 2);
  }
  if (kind === 'run') {
    // Follow the stance knee from landing to a long push-off, then arc through the flight.
    const sc = Math.min(1, L / 2), on = specs.map((s, i) => {
      const ph = (i / n) % 0.5;
      if (ph > g.duty) return NaN;
      return heightFor(s, eul(...s.pelvis!), i / n < 0.5 ? 0 : 1, reachOf(along(RUN_KNEE, ph / g.duty) * (0.6 + 0.4 * sc)));
    });
    let cur = on.map((h, i) => {
      if (!Number.isNaN(h)) return h;
      let a = 1, b = 1;
      while (Number.isNaN(on[(i - a + n) % n]!)) a++;
      while (Number.isNaN(on[(i + b) % n]!)) b++;
      const u = a / (a + b);
      return mix1(on[(i - a + n) % n]!, on[(i + b) % n]!, u) + 0.03 * sc * S(Math.PI * u);
    });
    for (let it = 0; it < 3; it++) cur = blur(cur, 2).map((h, i) => Math.min(h, limit[i]!));
    hs = cur;
  } else if (!walk) {
    // Lower the whole curve where a foot would fall short, keeping its shape.
    const want = specs.map((s) => s.root[1]);
    const short = Math.max(0, ...want.map((h, i) => h - limit[i]!));
    hs = want.map((h, i) => Math.min(h - Math.min(short, 0.05), limit[i]!));
  }
  // Keep every planted foot in reach without kinks.
  let drop = hs.map((h, i) => Math.max(0, h - limit[i]!));
  for (let pass = 0; pass < (walk ? 1 : 2); pass++) {
    const cur = drop, dil = cur.map((_, i) => Math.max(cur[(i + n - 1) % n]!, cur[i]!, cur[(i + 1) % n]!));
    drop = blur(dil, walk ? 1 : 2).map((d, i) => Math.max(d, cur[i]!));
  }
  specs.forEach((s, i) => { s.root = [s.root[0], hs[i]! - drop[i]!, s.root[2]]; });
  const sk = walk ? k : Math.max(0.3, Math.min(1.15, (L - 0.4) / 1.7));
  if (walk || kind === 'run') for (let side = 0; side < 2; side++) swingLeg(specs, g, y, side, sk, walk ? WALK_SWING : RUN_SWING);
  return specs.map(build);
}

/** The same cycle below the waist with a looser trunk and arms. */
export function bakeGaitAlt(kind: GaitName, L: number, base: Pose[]): Pose[] {
  const n = base.length;
  return base.map((p, i) => {
    const s = gaitSpec(kind, L, i / n, true);
    s.root = p.p[0]!;
    s.pelvis = gaitSpec(kind, L, i / n).pelvis;
    const r = build(s);
    for (let b = 0; b < r.q.length; b++) if (b === 0 || b >= B.thighL) { r.q[b] = p.q[b]!; r.p[b] = p.p[b]!; }
    r.air = p.air;
    return r;
  });
}

/** Swing knee flexion (degrees) and hip-to-ankle angle (degrees forward) from toe off to contact. */
interface Swing { knee: number[]; leg: number[]; peak: (k: number, lift: number) => number }
const WALK_SWING: Swing = { knee: [30, 44, 55, 59, 52, 36, 16, 4, 4], leg: [-30, -29, -25, -16, -5, 7, 17, 22, 21], peak: (k, lift) => (0.55 + 0.45 * k) * (0.6 + 0.4 * lift) };
const RUN_SWING: Swing = { knee: [12, 35, 62, 84, 92, 82, 58, 32, 18], leg: [-26, -32, -31, -23, -11, 2, 11, 14, 13], peak: (k) => 0.45 + 0.55 * k };
const along = (v: number[], u: number) => { const x = u * (v.length - 1), i = Math.min(v.length - 2, Math.floor(x)), f = x - i, a = v[Math.max(0, i - 1)]!, b = v[i]!, c = v[i + 1]!, d = v[Math.min(v.length - 1, i + 2)]!; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };

/** Reshape the swing so the knee folds and unfolds smoothly, keeping both ends on their contacts. */
function swingLeg(specs: Spec[], g: GaitDef, y: Style, side: number, k: number, sw: Swing) {
  const SW_KNEE = sw.knee, SW_LEG = sw.leg;
  const n = specs.length, bi = side ? B.thighR : B.thighL, full = THIGH + SHIN;
  const rel = (s: Spec, f: FootSpec): [number, number] => {
    const hip = add(s.root, qrot(eul(...s.pelvis!), sub(BIND[bi]!, BIND[0]!))), a = footPose(f).ankle;
    const fw = hip[2] - a[2], dn = hip[1] - a[1], lat = a[0] - hip[0];
    const r2 = fw * fw + dn * dn + lat * lat;
    return [(Math.atan2(fw, dn) * 180) / Math.PI, (Math.acos(Math.max(-1, Math.min(1, (r2 - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN)))) * 180) / Math.PI];
  };
  const ph = (i: number) => wrap(i / n + side * 0.5);
  let i0 = 0, i1 = 0;
  for (let i = 0; i < n; i++) { if (ph(i) <= g.duty && ph((i + 1) % n) > g.duty) i0 = i; if (ph(i) < 0.5 / n) i1 = i; }
  const A = rel(specs[i0]!, specs[i0]!.feet[side]!), Z = rel(specs[i1]!, specs[i1]!.feet[side]!);
  const peak = sw.peak(k, y.lift);
  for (let i = 0; i < n; i++) {
    const p = ph(i);
    if (p <= g.duty) continue;
    const u = (p - g.duty) / (1 - g.duty), s = specs[i]!, f = s.feet[side]!;
    const ang = along(SW_LEG, u) + (A[0] - SW_LEG[0]!) * (1 - u) ** 2 + (Z[0] - SW_LEG[8]!) * u * u;
    const base = mix1(A[1], Z[1], u), ref = mix1(SW_KNEE[0]!, SW_KNEE[8]!, u);
    let knee = Math.max(5, base + (along(SW_KNEE, u) - ref) * peak);
    if (sw !== WALK_SWING) knee = Math.max(8, along(SW_KNEE, u) - (along(SW_KNEE, u) - ref) * (1 - peak) + (A[1] - SW_KNEE[0]!) * (1 - u) ** 3 + (Z[1] - SW_KNEE[8]!) * u ** 3);
    else if (u < 0.3) knee = Math.max(knee, A[1] + (Math.max(A[1] + 10, 58 * peak) - A[1]) * S((Math.PI / 2) * (u / 0.3)));
    const hip = add(s.root, qrot(eul(...s.pelvis!), sub(BIND[bi]!, BIND[0]!)));
    const a0 = footPose(f).ankle, lat = a0[0] - hip[0], R = reachOf(knee) * full, r = Math.sqrt(Math.max(0.01, R * R - lat * lat));
    const th = (ang * Math.PI) / 180;
    const dy = rollAnkle(f.pitch!)[1];
    const wantF = -(hip[2] - r * S(th)), wantY = hip[1] - r * C(th);
    const w = 1 - sm(0.88, 1, u);
    // Express the ankle target back in foot-spec terms.
    const offF = -a0[2] - f.f;
    if (sw === WALK_SWING) {
      // Keep the heel clear of the ground until it is over its landing spot, so it never skates into contact.
      const reach = 1 - sm(0.7, 0.98, u), lift = 0.5 + 0.5 * k;
      const floor = lift * (0.022 * sm(0, 0.2, u) * (1 - sm(0.7, 1, u)) + 0.012 * sm(0, 0.12, u) * (1 - sm(0.2, 0.4, u)));
      f.f = mix1(f.f, wantF - offF, reach);
      f.lift = Math.max(floor, mix1(f.lift!, wantY - dy, w));
      continue;
    }
    f.f = mix1(f.f, wantF - offF, w);
    f.lift = Math.max(0.012 * S(Math.PI * u), mix1(f.lift!, wantY - dy, w));
  }
}
