/** Bakes a calm, a halfway and a lively loop for one body. Node-safe. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { flight, crouch } from '../../../trial/motion/body';
import { clamp, smooth, type Arm, type Body } from './skeleton';

/** Seconds and frames of one loop. */
export const LOOP = 4, FRAMES = 64;
/** Channels per frame: torso turn, torso shift + knee push, head turn, then upper arm and forearm of each side. */
export const CHANNELS = 7;
/** Loops per body, from calm through halfway to lively. */
export const LEVELS = 3;

const TAU = Math.PI * 2;
const fract = (x: number) => x - Math.floor(x);
const hash = (n: number) => fract(Math.sin(n * 12.9898) * 43758.5453);
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion();
const t1 = new Vector3(), t2 = new Vector3(), t3 = new Vector3();
const el2 = new Vector3(), wr2 = new Vector3(), goal = new Vector3(), pole = new Vector3(), rest = new Vector3(), restPole = new Vector3();
const m1 = new Matrix4(), m2 = new Matrix4();

function euler(q: Quaternion, pitch: number, yaw: number, roll: number) {
  return q.setFromAxisAngle(Y, yaw).multiply(q3.setFromAxisAngle(X, pitch)).multiply(q3.setFromAxisAngle(Z, roll));
}
const drive = (u: number) => { u = fract(u); return u < 0.35 ? smooth(0, 0.35, u) : 1 - smooth(0.35, 1, u); };
const clapOpen = (u: number) => { u = fract(u); return u < 0.12 ? 0 : u < 0.68 ? smooth(0.12, 0.68, u) : 1 - ((u - 0.68) * (u - 0.68)) / 0.1024; };
/** Beats per loop; even, so two-beat sways close. */
const BEATS = { cheer: 6, fist: 8, wave: 6, clap: 10, film: 6, bob: 6, snap: 2, stick: 6 };
function spell(u: number, n: number, seed: number) {
  const x = u * n, i = Math.floor(x), a = hash((i % n) + seed * 91), b = hash(((i + 1) % n) + seed * 91);
  return (a + (b - a) * smooth(0.55, 1, x - i)) * 2 - 1;
}

function reach(A: Arm, S: Body) {
  const d = t1.subVectors(goal, A.sh), r = A.sh.distanceTo(A.wr), full = (A.up + A.fore) * 0.96;
  const len = clamp(d.length(), S.rigged ? 0.18 : Math.min(r, 0.2), S.rigged ? full : Math.max(r, full));
  d.normalize();
  const a = (A.up * A.up - A.fore * A.fore + len * len) / (2 * len), h = Math.sqrt(Math.max(0, A.up * A.up - a * a));
  t2.subVectors(pole, A.sh); t2.addScaledVector(d, -t2.dot(d));
  if (t2.lengthSq() < 1e-6) t2.set(A.sg, 0, -0.2).addScaledVector(d, -(A.sg * d.x - 0.2 * d.z));
  t2.normalize();
  el2.copy(A.sh).addScaledVector(d, a).addScaledVector(t2, h);
  wr2.copy(A.sh).addScaledVector(d, len);
}

const ax = new Vector3(), ay = new Vector3(), az = new Vector3();
function frame(m: Matrix4, dir: Vector3, hinge: Vector3) {
  ay.copy(dir).normalize(); ax.copy(hinge).addScaledVector(ay, -hinge.dot(ay)).normalize(); az.crossVectors(ax, ay);
  return m.makeBasis(ax, ay, az);
}
const d0 = new Vector3(), d1 = new Vector3(), f0 = new Vector3(), f1 = new Vector3(), h0 = new Vector3(), h1 = new Vector3();

/** Sets q1 (upper arm in torso space) and q2 (forearm in upper arm space). `hinged` keeps the elbow's hinge through large turns. */
function solve(S: Body, A: Arm, hinged: boolean) {
  reach(A, S);
  aim(A, hinged);
}

/** Ways of cheering: both fists pumped, swaying overhead, alternating, one arm leading, clapping overhead,
 * arms held high, a double pump then a hold, reaching toward the track. */
export const CHEERS = 8;
/** 0 at the top of a pump, 1 at the bottom. */
function pump(style: number, b: number, lag: number) {
  if (style === 5) return 0.25 + 0.15 * Math.sin(TAU * b);
  if (style === 6) { const x = fract((b + lag) / 4) * 4; return x < 2 ? 1 - drive(x) : 0.1; }
  if (style === 7) return 1 - drive(b / 2 + lag);
  return 1 - drive(b + lag);
}

/** Where a free arm goes to do `S.act`. */
function target(S: Body, A: Arm, g: Vector3, p: Vector3, style: number, v: number) {
  const sg = A.sg, L = A.up + A.fore, cx = S.chest.x, front = S.front ?? S.chest.z + 0.13;
  const set = (x: number, y: number, z: number, px: number, py: number, pz: number) => {
    g.set(A.sh.x + sg * x * L, A.sh.y + y * L, A.sh.z + z * L); p.set(A.sh.x + sg * px, A.sh.y + py, A.sh.z + pz);
  };
  switch (S.act) {
    case 'cheer':
      if (style === 4) { set(0, 0, 0, 0.5, 0.2, 0.1); g.set(cx + sg * 0.1, A.sh.y + 0.86 * L, A.sh.z + 0.16); }
      else if (style === 1) set(0.32, 0.82, 0.12, 0.5, 0.1, -0.05);
      else if (style === 5) set(0.12 + 0.1 * v, 0.9, 0.08, 0.5, 0.1, 0);
      else if (style === 7) set(0.2, 0.7, 0.45, 0.5, -0.2, 0.1);
      else set(0.24 + 0.16 * v, 0.8, 0.16, 0.5, 0.05, 0);
      break;
    case 'fist':
      if (style % 3 === 1) set(0.15, 0.88, 0.15, 0.5, 0.05, 0.1);
      else if (style % 3 === 2) set(0.2, 0.6, 0.45, 0.35, -0.2, 0.15);
      else set(0.3, 0.7, 0.32, 0.4, -0.05, 0.25);
      break;
    case 'wave':
      if (style % 3 === 1) set(0.25, 0.85, 0.15, 0.5, 0, 0);
      else if (style % 3 === 2) set(0.25, 0.55, 0.35, 0.4, -0.3, 0.1);
      else set(0.4, 0.62, 0.22, 0.5, -0.1, 0.05);
      break;
    // Hands point forward and up from the wrists, elbows low.
    case 'clap': set(0, 0, 0, 0.12, -0.5, -0.05); g.set(cx + sg * 0.08, A.sh.y - 0.3 * L, front + 0.26 * L); break;
    case 'film': set(0, 0, 0, 0.15, -0.5, 0.1); g.set(cx + sg * 0.08, A.sh.y + 0.02, front + 0.4 * L); break;
    // One hand holds a phone up, or a glow stick.
    case 'snap': set(-0.05, 0.25 + 0.35 * v, 0.5, 0.25, -0.5, 0.15); break;
    case 'stick': set(0.2, 0.7 + 0.15 * v, 0.25, 0.5, -0.1, 0.05); break;
    default: g.copy(A.wr); p.copy(A.el);
  }
}

/** Relaxed holds for a free hanging arm: loose, hand on hip, hands together in front, hand at a pocket, hand forward. */
function hold(S: Body, A: Arm, kind: number, g: Vector3, p: Vector3) {
  const sg = A.sg, L = A.up + A.fore, front = S.front ?? S.chest.z + 0.13;
  if (S.seated && kind === 2) { g.set(S.chest.x + sg * 0.06, S.pelvis.y + 0.1, A.sh.z + 0.28); p.set(A.sh.x + sg * 0.2, A.sh.y - 0.4, A.sh.z - 0.1); }
  else if (kind === 1) { g.set(A.sh.x + sg * 0.03, A.sh.y - 0.72 * L, A.sh.z + 0.03); p.set(A.sh.x + sg * 0.3, A.sh.y - 0.25, A.sh.z - 0.25); }
  else if (kind === 2) { g.set(S.chest.x + sg * 0.11, A.sh.y - 0.74 * L, front + 0.06); p.set(A.sh.x + sg * 0.2, A.sh.y - 0.4, A.sh.z - 0.2); }
  else if (kind === 4) { g.set(S.chest.x + sg * 0.12, A.sh.y - 0.42 * L, front + 0.1); p.set(A.sh.x + sg * 0.12, A.sh.y - 0.5, A.sh.z - 0.05); }
  else if (kind === 6) { g.set(A.sh.x - sg * 0.03, A.sh.y - 0.8 * L, front + 0.02); p.set(A.sh.x + sg * 0.25, A.sh.y - 0.3, A.sh.z - 0.2); }
  else if (kind === 7) { g.set(S.chest.x + sg * 0.06, A.sh.y - 0.55 * L, front + 0.14); p.set(A.sh.x + sg * 0.1, A.sh.y - 0.5, A.sh.z - 0.1); }
  else if (kind === 3) { g.set(A.sh.x - sg * 0.02, A.sh.y - 0.55 * L, front + 0.16); p.set(A.sh.x + sg * 0.1, A.sh.y - 0.5, A.sh.z - 0.2); }
}

const hangs = (A: Arm) => A.free >= 0.99 && !A.raised && !A.bent && Math.min(A.up, A.fore) > 0.15;
/** Whether both arms hang free and may travel anywhere. */
export const roams = (S: Body) => S.rigged || (S.pinned && !S.joined && S.act !== 'bob' && !['cheer', 'fist', 'wave', 'clap', 'film', 'leanCheer', 'leanFilm', 'flag'].includes(S.pose) && S.arms.every((a) => a.free >= 0.99));

/** Arms a body can rest on a barrier. */
export function leanArms(S: Body): [boolean, boolean] {
  if (S.seated || S.rail || S.joined || S.act === 'bob') return [false, false];
  if (S.rigged) return [true, true];
  if (!S.pinned) return [false, false];
  if (roams(S)) return S.arms.every(hangs) ? [true, true] : [false, false];
  if (S.pose === 'fist' || S.pose === 'wave') return [hangs(S.arms[0]) && S.arms[1].raised, hangs(S.arms[1]) && S.arms[0].raised];
  return [false, false];
}

/** How a body stands at a barrier, in body space. */
export interface Lean {
  /** 0 both arms along the ledge, 1 both hands on its edge, 2 one arm, 3 both hands gripping a rail. */
  kind: number;
  /** Height of the ledge top and distance of its near edge ahead of the origin. */
  h: number; d: number;
  act: Body['act'];
  pitch: number; roll: number; yaw: number; shift: Vector3;
  /** Per arm: elbow and wrist, and whether the arm leaves the ledge to cheer. */
  arms: ({ el: Vector3; wr: Vector3; lifts: boolean } | null)[];
  /** How far the fingertips reach past the near edge. */
  over: number;
}

/** Two-bone solve from shoulder `s` toward `w`, bending toward direction `pole`. Writes into `el` and `wr`. */
function ik(A: Arm, s: Vector3, w: Vector3, pole: Vector3, el: Vector3, wr: Vector3) {
  const d = w.clone().sub(s), len = clamp(d.length(), 0.16, (A.up + A.fore) * 0.97);
  d.normalize();
  const k = (A.up * A.up - A.fore * A.fore + len * len) / (2 * len), r = Math.sqrt(Math.max(0, A.up * A.up - k * k));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  el.copy(s).addScaledVector(d, k).addScaledVector(p, r);
  wr.copy(s).addScaledVector(d, len);
}

/** Fits a body to a ledge `gap` metres below its shoulders. */
export function lean(S: Body, kind: number, gap: number, seed: number, act: Body['act']): Lean {
  const can = leanArms(S);
  if (!(can[0] && can[1])) kind = 2;
  const one = !can[0] ? 1 : !can[1] ? 0 : hash(seed * 71 + 5) < 0.5 ? 0 : 1;
  const A0 = S.arms[one], h = S.chest.y - gap, cx = S.chest.x, sg0 = A0.sg;
  // How much lower the ledge is than a hanging elbow.
  const low = clamp(gap - A0.up - 0.02, 0, 0.32);
  const hands = kind === 1 || kind === 3;
  const pitch = Math.min(0.36, (kind === 0 ? 0.14 : kind === 3 ? 0.06 : 0.1) + low * (kind === 0 ? 1.0 : 0.9));
  const roll = kind === 2 ? -sg0 * (0.04 + low * 0.3) : 0, yaw = kind === 2 ? -sg0 * 0.22 : 0;
  const shift = new Vector3(0, -0.01 - low * 0.22, -0.18 * pitch);
  const q = euler(new Quaternion(), pitch, yaw, roll);
  const sh = S.arms.map((A) => A.sh.clone().sub(S.pelvis).applyQuaternion(q).add(S.pelvis).add(shift));
  const belly = Math.max(S.front ?? 0, S.chest.z + 0.13);
  const sz = kind === 2 ? sh[one]!.z : (sh[0]!.z + sh[1]!.z) / 2, sy = kind === 2 ? sh[one]!.y : (sh[0]!.y + sh[1]!.y) / 2;
  // Stand close enough for the hands to land with bent elbows.
  const drop = sy - h, reachZ = Math.sqrt(Math.max(0.01, ((A0.up + A0.fore) * (kind === 3 ? 0.8 : kind === 1 ? 0.88 : 0.78 + low * 0.4)) ** 2 - drop * drop));
  const d = clamp(sz + reachZ - 0.02, belly + 0.07, belly + 0.3);
  const arms = S.arms.map((A, a) => {
    if (!can[a] || (kind === 2 && a !== one)) return null;
    const sg = A.sg, s = sh[a]!, el = new Vector3(), wr = new Vector3();
    // The palm, a little past the wrist, is what touches. The hand runs on from the forearm.
    const palm = kind === 3 ? new Vector3(cx + sg * (a === one ? 0.1 : 0.17), h + 0.04, d + 0.03) : kind === 1 ? new Vector3(cx + sg * 0.16, h + 0.04, d + 0.04)
      : new Vector3(cx + sg * (kind === 2 ? 0.0 : 0.08), h + 0.04 + (kind === 0 && a !== one ? 0.03 : 0), d + (kind === 0 && a !== one ? 0.01 : 0.05));
    const pole = kind === 3 ? new Vector3(sg * 0.6, -1, -0.2) : hands ? new Vector3(sg * 0.5, -1, -0.6) : new Vector3(sg * 0.5, -1, 0.2);
    const w = palm.clone();
    for (let i = 0; i < 5; i++) {
      ik(A, s, w, pole, el, wr);
      const f = wr.clone().sub(el).normalize();
      // On a steep forearm the fingertips are what touch.
      w.copy(palm).addScaledVector(f, -(0.07 + 0.08 * smooth(0.15, 0.6, -f.y)));
    }
    ik(A, s, w, pole, el, wr);
    return { el, wr, lifts: kind !== 2 && (act === 'cheer' || a !== one) };
  });
  let over = 0;
  for (const R of arms) if (R) over = Math.max(over, R.wr.z + ((R.wr.z - R.el.z) / R.wr.distanceTo(R.el)) * 0.15 - d);
  return { kind, h, d, act, pitch, roll, yaw, shift, arms, over };
}

/** Sets q1 and q2 so the arm passes through el2 and wr2. */
function aim(A: Arm, hinged: boolean) {
  d0.subVectors(A.el, A.sh).normalize(); d1.subVectors(el2, A.sh).normalize();
  f0.subVectors(A.wr, A.el).normalize(); f1.subVectors(wr2, el2).normalize();
  if (hinged) {
    h0.set(-1, 0, 0);
    if (A.bent) { h0.crossVectors(d0, f0); if (h0.lengthSq() < 0.04) h0.set(-1, 0, 0); }
    h1.crossVectors(d1, f1).normalize();
    frame(m1, d0, h0).transpose(); frame(m2, d1, h1).multiply(m1);
    q1.setFromRotationMatrix(m2);
  } else q1.setFromUnitVectors(d0, d1);
  q3.copy(q1).invert();
  q2.setFromUnitVectors(f0, t3.copy(f1).applyQuaternion(q3));
}

/** Output of one baked body: [level][channel][frame][4]. `variant` picks among ways of standing and cheering. */
export function bake(S: Body, seed = 0.37, variant = -1, nth = 0, as?: Body['act'], L0?: Lean): Float32Array {
  const out = new Float32Array(LEVELS * CHANNELS * FRAMES * 4);
  const r1 = hash(seed * 17 + 1), r2 = hash(seed * 31 + 2), r3 = hash(seed * 47 + 3), r4 = hash(seed * 59 + 4);
  if (L0) as = L0.act;
  if (as) S = { ...S, act: as };
  const act = S.act, up = act === 'cheer' || act === 'fist' || act === 'wave';
  const fittedUp = !S.rigged && S.arms.some((a) => a.raised) && up;
  const fittedPose = !S.rigged && (fittedUp || S.pose === 'clap' || S.pose === 'film' || S.pose === 'leanFilm');
  // Arms that hang free and may travel anywhere.
  const roaming = S.rigged || (!fittedPose && act !== 'bob' && S.pinned && S.arms.every((a) => a.free >= 0.99));
  const pick = variant >= 0 ? variant : Math.floor(r4 * CHEERS);
  let style = pick % CHEERS;
  if (fittedUp && style === 4) style = 2;
  if (S.senior && (style === 4 || style === 6)) style = 5;
  if (act !== 'cheer' && style > 4) style = fittedUp ? style % 4 : style;
  const carry = act === 'snap' || act === 'stick';
  const holds = carry ? [0, [0, 1, 6, 0][pick % 4]!] : roaming && !L0 && variant >= 0 ? (S.seated ? [[2, 2], [0, 3], [4, 4], [0, 0]] : [[1, 0], [2, 2], [0, 6], [4, 4], [0, 0], [2, 2], [6, 6], [0, 7], [6, 0], [4, 4]])[(pick + nth * 3) % (S.seated ? 4 : 10)]! : [0, 0];
  const beats = S.senior ? 2 * Math.round(BEATS[act] * 0.4) : act === 'cheer' && style === 6 ? 8 : BEATS[act];
  let lead = carry || r1 < 0.6 ? 0 : 1;
  const back = new Quaternion(), onLedge: ({ el: Vector3; wr: Vector3 } | null)[] = [];
  if (L0) {
    back.copy(euler(q1, L0.pitch, L0.yaw, L0.roll)).invert();
    const inner = (v: Vector3) => v.clone().sub(S.pelvis).sub(L0.shift).applyQuaternion(back).add(S.pelvis);
    L0.arms.forEach((R, a) => { onLedge.push(R && { el: inner(R.el), wr: inner(R.wr) }); if (!R || R.lifts) lead = a; });
    if (style === 3 || style === 4 || style === 7 || style === 1) style = 0;
    if (act !== 'cheer') style = 0;
  }
  const loose = (S.rail ? 0.35 : S.seated ? 0.5 : 1) * (S.senior ? 0.7 : 1);
  const gap = S.arms[1].wr.x - S.arms[0].wr.x;
  const put = (c: number, ch: number, i: number, x: number, y: number, z: number, w: number) => {
    const o = ((c * CHANNELS + ch) * FRAMES + i) * 4;
    out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = w;
  };
  const putQ = (c: number, ch: number, i: number, q: Quaternion) => {
    // Keep neighbouring frames and levels in one hemisphere so they blend the short way.
    const o = ((c * CHANNELS + ch) * FRAMES + i) * 4;
    const ref = i > 0 ? o - 4 : c > 0 ? o - CHANNELS * FRAMES * 4 : -1;
    const s = (ref < 0 ? q.w : q.x * out[ref]! + q.y * out[ref + 1]! + q.z * out[ref + 2]! + q.w * out[ref + 3]!) < 0 ? -1 : 1;
    put(c, ch, i, q.x * s, q.y * s, q.z * s, q.w * s);
  };

  for (let c = 0; c < LEVELS; c++) for (let i = 0; i < FRAMES; i++) {
    const e = c / (LEVELS - 1);
    const u = i / FRAMES, b = u * beats + 0.06 * Math.sin(TAU * u + r2 * 6), bt = drive(b), open = clapOpen(b);
    const shift = spell(u, 2, r1), glance = spell(fract(u + 0.3), 3, r2), fidget = spell(fract(u + 0.6), 3, r3);
    const full = (0.8 + 0.2 * Math.sin(TAU * u + r3 * 6)) * (S.senior ? 0.7 : 1), amp = e * full;
    let hipX = 0.03 * shift * loose, drop = 0.006 + 0.01 * Math.abs(shift) + 0.004 * Math.sin(TAU * 2 * u);
    let roll = (0.03 * shift + 0.015 * fidget) * loose, pitch = 0.02 * fidget + 0.03 * e, yaw = 0.06 * fidget * loose, hop = 0;
    let look = glance * (0.3 - 0.15 * e), nod = 0.08 * Math.max(0, fidget), tilt = 0.05 * glance;
    if (S.pose === 'talk') look += (r4 < 0.5 ? -1 : 1) * 0.35 * (1 - e);
    const sway = Math.sin(Math.PI * b);
    if (c) {
      if (act === 'cheer') {
        if (style === 1) { roll += 0.07 * sway * amp; hipX += 0.035 * sway * amp; }
        if (style === 2) yaw += 0.1 * Math.sin(TAU * b) * amp;
        if (style === 5) { pitch -= 0.05 * amp; nod -= 0.08 * amp; }
        if (style === 7) pitch += 0.1 * amp;
        if (style === 3) { pitch -= 0.05 * amp; roll += (lead ? -0.05 : 0.05) * amp; }
        if (!S.senior && !S.seated && (style === 0 || style === 3) && (variant >= 0 ? r2 > 0.3 : r4 > 0.55)) { hop = 0.07 * flight(b) * amp * e; drop += 0.06 * crouch(b) * amp; }
        else drop += 0.045 * (1 - bt) * amp;
        pitch -= 0.06 * bt * amp; nod -= 0.1 * bt * amp;
      } else if (act === 'fist') {
        drop += 0.05 * (1 - bt) * amp; pitch += 0.07 * (1 - bt) * amp; roll += 0.04 * bt * amp; nod += 0.1 * (1 - bt) * amp;
        const side = fittedUp ? (S.arms[0].raised ? 1 : -1) : lead ? -1 : 1;
        yaw += side * 0.1 * (bt - 0.5) * amp;
      } else if (act === 'wave') { roll += 0.045 * Math.sin(TAU * b) * amp; drop += 0.02 * (1 - bt) * amp; }
      else if (act === 'clap') { drop += 0.025 * (1 - open) * amp; nod += 0.1 * (1 - open) * amp; roll += 0.03 * sway * amp; pitch += 0.03 * (1 - open) * amp; }
      else if (act === 'stick') { roll += 0.04 * Math.sin(TAU * b) * amp; drop += 0.02 * (1 - bt) * amp; }
      else if (act === 'bob') { drop += 0.03 * (1 - bt) * amp; roll += 0.035 * sway * amp; nod += 0.12 * bt * amp; }
      else { drop += 0.01 * (1 - bt) * amp; pitch += 0.03 * e; }
    }
    if (L0) {
      // The trunk holds still so the arms stay on the ledge.
      hipX = L0.shift.x; drop = -L0.shift.y; hop = 0; pitch = L0.pitch * (act === 'cheer' ? 1 - 0.7 * e : 1); if (act === 'cheer') drop *= 1 - 0.7 * e; roll = L0.roll; yaw = L0.yaw;
      nod -= 0.7 * pitch; look *= 0.8;
    }
    if (S.rail) { drop *= 0.3; hop = 0; pitch *= 0.3; yaw *= 0.4; }
    if (S.seated) { drop = 0; hop = 0; hipX = 0; pitch += 0.07 * e; }
    if (act === 'film' && (c || fittedPose)) { look *= 0.25; nod *= 0.3; tilt *= 0.3; }
    putQ(c, 0, i, euler(q1, clamp(pitch, -0.12, L0 ? 0.5 : 0.16), yaw, clamp(roll, -0.1, 0.1)));
    put(c, 1, i, hipX, hop - drop, L0 ? L0.shift.z : 0, drop * 1.6);
    putQ(c, 2, i, euler(q1, clamp(nod, L0 ? -0.38 : -0.2, 0.2), clamp(look, -0.5, 0.5), tilt));

    for (let a = 0; a < 2; a++) {
      const A = S.arms[a]!, sg = A.sg, k = A.free, L = A.up + A.fore;
      const f = spell(fract(u + a * 0.37), 2, fract(r3 + a * 0.41));
      q1.identity(); q2.identity();
      const fused = S.joined && S.pose !== 'film' && S.pose !== 'leanFilm';
      if (fused || k <= 0) {
        // Hands modelled touching beat together as one piece.
        if (fused && act === 'clap') q1.setFromAxisAngle(X, 0.22 * (0.6 * (1 - e) + (0.5 - open) * amp));
      } else {
        rest.copy(A.wr); restPole.copy(A.el); restPole.x += sg * 0.01;
        const held = holds[a]!;
        if (S.rigged && S.seated) {
          // Hands on the thighs.
          rest.set(A.sh.x - sg * 0.05, S.pelvis.y + 0.08, A.sh.z + 0.26);
          restPole.set(A.sh.x + sg * 0.15, A.sh.y - 0.3, A.sh.z - 0.2);
        } else if (S.rigged) {
          rest.set(A.sh.x + sg * (0.035 + 0.025 * r2), A.sh.y - L * 0.93, A.sh.z + 0.05);
          restPole.set(A.sh.x + sg * 0.1, A.sh.y - 0.25, A.sh.z - 0.3);
        } else if (roaming) {
          rest.y += 0.01; restPole.set(A.el.x + sg * 0.05, A.el.y, A.el.z - 0.3);
        } else if (fittedUp && A.raised) {
          // Between cheers a raised arm sinks outward, clear of the face.
          const d = Math.min(0.16, Math.max(0.08, A.wr.y - A.sh.y - 0.15)) * k;
          rest.y -= d; rest.x += sg * 0.02 * k; rest.z += 0.1 * k;
          restPole.x += sg * 0.06 * k; restPole.y -= 0.2 * k; restPole.z += 0.08 * k;
        } else if (fittedPose && act === 'clap') {
          rest.y -= 0.08 * k; rest.x += sg * 0.03 * k; rest.z -= 0.03 * k;
        }
        if (held) hold(S, A, held, rest, restPole);
        if (carry && a === 0) {
          // The held light stays up between passes.
          target(S, A, rest, restPole, style, r3);
          rest.y -= (act === 'stick' ? 0.35 : 0.15) * L; rest.z -= 0.04;
        }
        const R = onLedge[a];
        if (R) {
          if (!c || !L0!.arms[a]!.lifts) {
            el2.copy(R.el); wr2.copy(R.wr); aim(A, true);
            putQ(c, 3 + a * 2, i, q1); putQ(c, 4 + a * 2, i, q2);
            continue;
          }
          rest.copy(R.wr); restPole.subVectors(R.el, A.sh).multiplyScalar(2).add(A.sh);
        }
        const active = act !== 'bob' && (fittedUp ? A.raised : carry || act === 'fist' || act === 'wave' ? a === lead : true);
        goal.copy(rest); pole.copy(restPole);
        const m0 = R ? 0 : k * (S.rail ? 0.3 : 1) * (held ? 0.3 : 1);
        if (S.pose === 'talk' || S.pose === 'drink') {
          const w = !A.bent ? 0 : S.pose === 'talk' ? drive(u * 6) * smooth(-0.3, 0.4, glance) : smooth(0.1, 0.8, f);
          goal.y += 0.08 * w * m0; goal.z += 0.03 * w * m0;
        }
        goal.z += 0.03 * f * m0 + 0.05 * (bt - 0.3) * amp * m0; goal.y += (0.012 * Math.max(0, f) + 0.04 * bt * amp) * m0;
        goal.x += sg * 0.012 * m0;
        rest.copy(goal);
        if (c && active) {
          if (fittedPose) { goal.copy(A.wr); pole.copy(A.el); pole.x += sg * 0.01; }
          else {
            target(S, A, goal, pole, style, r3);
            if (act === 'cheer' && style === 3 && a !== lead) { goal.set(A.sh.x + sg * 0.12 * L, A.sh.y + 0.4 * L, A.sh.z + 0.4 * L); pole.set(A.sh.x + sg * 0.3, A.sh.y - 0.4, A.sh.z); }
            const go = S.rigged || R ? 1 : roaming ? (up ? 1 : 0.92) : k * (up ? 0.6 : 0.9);
            goal.lerpVectors(A.wr, goal, go); pole.lerpVectors(A.el, pole, go);
          }
          const m = full * k * (a ? 0.85 + 0.3 * r2 : 1.15 - 0.3 * r2);
          if (act === 'stick') {
            const w = Math.sin(TAU * b);
            goal.x += sg * 0.16 * w * m; goal.y -= 0.05 * Math.abs(w) * m; goal.z += 0.05 * Math.cos(TAU * b) * m;
          } else if (act === 'snap') {
            goal.x += 0.05 * glance; goal.y += 0.03 * fidget;
          } else if (act === 'wave') {
            const w = Math.sin(TAU * (b + a * 0.25));
            goal.x += sg * (0.12 * w + 0.03) * m; goal.y -= 0.04 * Math.abs(w) * m; goal.z += 0.04 * Math.cos(TAU * b) * m;
            pole.x += sg * 0.04 * w * m;
          } else if (act === 'cheer' && style === 1) {
            goal.x += (0.11 * sway + sg * 0.05) * m; goal.y -= (0.05 + 0.03 * Math.cos(TAU * b)) * m; goal.z += 0.05 * Math.cos(Math.PI * b) * m;
            pole.x += 0.04 * sway * m;
          } else if (act === 'cheer' && style === 4) {
            goal.x += sg * 0.1 * open * m; pole.x += sg * 0.05 * open;
          } else if (up) {
            const lag = style === 2 ? a * 0.5 : a * (0.06 + 0.1 * r3);
            const d = pump(style, b, lag) * m, deep = act === 'fist' ? 1.1 : style === 2 ? 1.15 : 0.9;
            if (fittedUp) {
              const second = a !== (S.arms[lead]!.raised ? lead : 1 - lead);
              if (style === 3 && second) { goal.y -= 0.16 * k; goal.z += 0.08 * k; }
              if (style === 7) { goal.y -= 0.12 * k; goal.z += 0.16 * k; goal.x -= sg * 0.05 * k; }
              if (style === 5) { goal.x -= sg * 0.06 * k; goal.y += 0.04 * k; }
              if (style === 2) goal.x += sg * 0.06 * k;
            }
            if (style === 7) goal.y += 0.1 * d; else goal.y -= 0.13 * deep * d; goal.x += sg * (0.02 + 0.04 * r3) * d; goal.z += (0.04 + 0.08 * r1) * d;
            pole.x += sg * 0.12 * d; pole.y -= 0.1 * d;
          } else if (act === 'clap') {
            const close = fittedPose ? clamp((gap - 0.08) / 2, 0, 0.1) : 0.015, mm = (0.7 + 0.3 * full) * (0.6 + 0.4 * k);
            goal.x += sg * (-close * (1 - open) + 0.08 * open * mm);
            goal.y += (0.03 * (1 - open) - 0.015 * open) * mm; goal.z += 0.02 * (1 - open) * mm;
            pole.x += sg * 0.05 * open * mm;
          } else {
            goal.x += 0.035 * glance * k; goal.y += (0.03 + 0.02 * fidget) * k * (S.rail ? 0.5 : 1);
          }
          // In a grandstand elbows stay in.
          if (S.seated && up && roaming) goal.x = A.sh.x + (goal.x - A.sh.x) * 0.6;
          // Raised arms stay upright over a leaning trunk.
          if (L0 && up) goal.z -= Math.sin(pitch) * (goal.y - A.sh.y + 0.1);
          if (e < 1) {
            goal.lerpVectors(rest, goal, e); pole.lerpVectors(restPole, pole, e);
            // Halfway up, the forearm folds in front of the chest.
            if (R) { goal.set(A.sh.x + sg * 0.1, A.sh.y + 0.05 * L, A.sh.z + 0.35 * L); pole.set(A.sh.x + sg * 0.25, A.sh.y - 0.5, A.sh.z); }
            else if (roaming && up && !carry) { goal.set(A.sh.x + sg * 0.08, A.sh.y + 0.1 * L, A.sh.z + 0.4 * L); pole.set(A.sh.x + sg * 0.2, A.sh.y - 0.5, A.sh.z); }
          }
        }
        solve(S, A, roaming);
      }
      putQ(c, 3 + a * 2, i, q1); putQ(c, 4 + a * 2, i, q2);
    }
  }
  return out;
}
