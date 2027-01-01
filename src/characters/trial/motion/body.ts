/** Skeletal animation for cast's solid spectators. Node-safe. */
import { Quaternion, Vector3 } from 'three';
import { ACT_MOTION, rhythm } from './acts';
import { armsUp, STYLE, styleOf } from './rig';
import { SKELETONS } from './skeletons';

export interface BodyMesh { v: [number, number]; i: [number, number]; sh: number[][]; hand: number[][]; h: number }

/** Bones per body: torso, head, right upper arm, right forearm, left upper arm, left forearm. */
export const BONES = 6;
/** Texels per body: rotation and offset of each bone, then pelvis, then knees. */
export const TEXELS = BONES * 2 + 2;

interface Arm { sh: Vector3; el: Vector3; wr: Vector3; tip: Vector3; up: number; fore: number; sg: number; raised: boolean; bent: boolean; free: number }
export interface Skeleton { pose: string; style: number; rail: boolean; arms: [Arm, Arm]; pelvis: Vector3; knee: number; neck: Vector3; chest: Vector3; fitted: boolean; joined: boolean }

const V = (a: ArrayLike<number>, o = 0, k = 1) => new Vector3(a[o]! * k, a[o + 1]! * k, a[o + 2]! * k);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = (x: number) => x - Math.floor(x);

export function skeleton(id: string, pose: string, M: BodyMesh): Skeleton {
  const J = SKELETONS[`${id}:${pose}`];
  const chest = V(M.sh[0]!).add(V(M.sh[1]!)).multiplyScalar(0.5);
  const pelvis = J ? V(J, 6, 0.01) : new Vector3(chest.x, chest.y * 0.66, chest.z);
  const head = J ? V(J, 12, 0.01) : chest.clone().add(new Vector3(0, 0.2, 0.03));
  const neck = new Vector3(chest.x + (head.x - chest.x) * 0.5, chest.y + 0.06, chest.z + (head.z - chest.z) * 0.5);
  const arm = (a: number): Arm => {
    const sg = a ? 1 : -1, sh = V(M.sh[a]!), wr = V(M.hand[a]!);
    const el = J ? V(J, a * 3, 0.01) : sh.clone().lerp(wr, 0.5).add(new Vector3(sg * 0.06, -0.04, 0));
    const f = wr.clone().sub(el), fore = f.length(), up = sh.distanceTo(el);
    const tip = wr.clone().addScaledVector(f.normalize(), 0.16);
    const raised = wr.y > sh.y + 0.08;
    return { sh, el, wr, tip, up, fore, sg, raised, bent: !raised && wr.y > el.y - 0.12, free: 1 };
  };
  return { pose, style: styleOf(pose), rail: pose.startsWith('lean'), arms: [arm(0), arm(1)], pelvis, knee: J ? J[10]! * 0.01 : pelvis.y * 0.55, neck, chest, fitted: !!J, joined: false };
}

function seg(p: Vector3, a: Vector3, b: Vector3, out: number[]) {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z;
  const t = clamp(((p.x - a.x) * bx + (p.y - a.y) * by + (p.z - a.z) * bz) / Math.max(1e-9, bx * bx + by * by + bz * bz), 0, 1);
  out[0] = Math.hypot(p.x - a.x - bx * t, p.y - a.y - by * t, p.z - a.z - bz * t); out[1] = t;
}

/** Skin weights (side, arm, forearm, head) for each vertex of a mesh whose baked arm weight sits at offset 3. */
export function skin(S: Skeleton, src: Float32Array, stride: number, M: BodyMesh, idx: ArrayLike<number>): Float32Array {
  const [v0, n] = M.v, out = new Float32Array(n * 4), p = new Vector3(), u = [0, 0], f = [0, 0];
  const at = (i: number) => p.fromArray(src, (v0 + i) * stride);
  for (let i = 0; i < n; i++) {
    const w = src[(v0 + i) * stride + 3]!;
    at(i);
    if (w !== 0) {
      const A = S.arms[w < 0 ? 0 : 1];
      seg(p, A.sh, A.el, u); seg(p, A.el, A.tip, f);
      // Signed distance along the chain from the elbow.
      const s = f[0]! < u[0]! ? f[1]! * A.el.distanceTo(A.tip) : (u[1]! - 1) * A.up;
      out[i * 4] = A.sg;
      out[i * 4 + 1] = smooth(-A.up + 0.04, -A.up + 0.16, s);
      out[i * 4 + 2] = smooth(-0.07, 0.06, s);
    } else {
      const r = Math.hypot(p.x - S.neck.x, p.z - S.neck.z);
      out[i * 4 + 3] = smooth(S.neck.y - 0.02, S.neck.y + 0.09, p.y) * (1 - smooth(0.13, 0.2, r));
    }
  }
  // Where a forearm is fused to the trunk or to the other hand, ease the weights off and move less.
  // Texture seams split vertices, so work on one copy of each position.
  const ids = new Map<number, number>(), W = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    at(i);
    const key = (Math.round(p.x * 500) + 2000) * 16e6 + (Math.round(p.y * 500) + 2000) * 4000 + Math.round(p.z * 500) + 2000;
    let j = ids.get(key); if (j === undefined) ids.set(key, (j = i));
    W[i] = j;
  }
  const [i0, ni] = M.i, fused = [0, 0], total = [0, 0];
  for (let i = 0; i < n; i++) if (W[i] === i && out[i * 4 + 2]! > 0.5) total[out[i * 4]! < 0 ? 0 : 1]!++;
  const touch = new Uint8Array(n), E = new Int32Array(ni * 2);
  for (let k = 0, e = 0; k < ni; k++) { E[e++] = W[idx[i0 + k]!]!; E[e++] = W[idx[i0 + k - (k % 3) + ((k + 1) % 3)]!]!; }
  for (let k = 0; k < E.length; k += 2) for (let d = 0; d < 2; d++) {
    const a = E[k + d]!, b = E[k + 1 - d]!;
    if (out[a * 4] !== out[b * 4] && out[a * 4 + 2]! > 0.3 && !touch[a]) { if (out[b * 4] !== 0) S.joined = true; touch[a] = 1; fused[out[a * 4]! < 0 ? 0 : 1]!++; }
  }
  for (let a = 0; a < 2; a++) S.arms[a]!.free = total[a]! < 12 || Math.min(S.arms[a]!.up, S.arms[a]!.fore) < 0.12 ? 0 : 1 - 0.6 * smooth(0.1, 0.4, fused[a]! / total[a]!);
  const acc = new Float32Array(n * 3);
  for (let pass = 0; pass < 2; pass++) {
    acc.fill(0);
    for (let k = 0; k < E.length; k++) {
      const a = E[k]!, b = E[k ^ 1]!, same = out[a * 4] === out[b * 4] || (S.joined && out[b * 4] !== 0);
      if (same) { acc[a * 3] += out[b * 4 + 1]!; acc[a * 3 + 1] += out[b * 4 + 2]!; }
      acc[a * 3 + 2]++;
    }
    for (let i = 0; i < n; i++) if (W[i] === i && out[i * 4] !== 0 && acc[i * 3 + 2]! > 0) {
      out[i * 4 + 1] = 0.5 * out[i * 4 + 1]! + (0.5 * acc[i * 3]!) / acc[i * 3 + 2]!;
      out[i * 4 + 2] = 0.5 * out[i * 4 + 2]! + (0.5 * acc[i * 3 + 1]!) / acc[i * 3 + 2]!;
    }
  }
  for (let i = 0; i < n; i++) if (W[i] !== i) out.copyWithin(i * 4, W[i]! * 4, W[i]! * 4 + 4);
  return out;
}

// ---- rhythms, matching the relief shader
const hash = (n: number) => fract(Math.sin(n * 12.9898) * 43758.5453);
function spell(t: number, len: number, go: number, seed: number) {
  const x = t / len + seed * 10, i = Math.floor(x), u = (x - i) * len, a = hash(i + seed * 91.0), b = hash(i + 1 + seed * 91.0);
  return (a + (b - a) * smooth(len - go, len, u)) * 2 - 1;
}
const drive = (u: number) => { u = fract(u); return u < 0.35 ? smooth(0, 0.35, u) : 1 - smooth(0.35, 1, u); };
const clapOpen = (u: number) => { u = fract(u); return u < 0.1 ? 0 : u < 0.68 ? smooth(0.1, 0.68, u) : 1 - ((u - 0.68) * (u - 0.68)) / 0.1024; };
const RATE = [1.7, 2.0, 1.8, 2.6, 1.6, 1.6, 1.6];
/** Height of a hop 0..1 over one beat: crouch, flight, landing. Starts and ends on the ground. */
export const flight = (u: number) => { const x = (fract(u) - 0.3) / 0.45; return x > 0 && x < 1 ? 4 * x * (1 - x) : 0; };
/** Crouch before take-off and give on landing. */
export const crouch = (u: number) => { u = fract(u); return u < 0.3 ? Math.sin((Math.PI * u) / 0.3) : u > 0.75 ? 0.7 * Math.sin((Math.PI * (u - 0.75)) / 0.25) : 0; };

export interface BodyInput { time: number; phase: number; hot: number; amp: number; code: number; look: number; settle: number; gain: number; dist: number }

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), q4 = new Quaternion();
const t1 = new Vector3(), t2 = new Vector3(), t3 = new Vector3(), t4 = new Vector3(), t5 = new Vector3(), t6 = new Vector3(), t7 = new Vector3();
const el2 = new Vector3(), wr2 = new Vector3(), goal = new Vector3(), pole = new Vector3(), off = new Vector3();
const qt = new Quaternion(), tt = new Vector3();

function put(out: Float32Array, o: number, q: Quaternion, t: Vector3) {
  out[o] = q.x; out[o + 1] = q.y; out[o + 2] = q.z; out[o + 3] = q.w;
  out[o + 4] = t.x; out[o + 5] = t.y; out[o + 6] = t.z; out[o + 7] = 0;
}
/** Writes a child bone that carries rest point `from` to `to` with rotation `q`, under the torso. */
function child(out: Float32Array, o: number, q: Quaternion, from: Vector3, to: Vector3) {
  t6.copy(from).applyQuaternion(q).negate().add(to).applyQuaternion(qt).add(tt);
  put(out, o, q4.multiplyQuaternions(qt, q), t6);
}
function euler(q: Quaternion, pitch: number, yaw: number, roll: number) {
  return q.setFromAxisAngle(Y, yaw).multiply(q3.setFromAxisAngle(X, pitch)).multiply(q3.setFromAxisAngle(Z, roll));
}

/** Two-bone solve: places el2 and wr2 so the wrist reaches `goal`, the elbow bending toward `pole`. */
function reach(A: Arm) {
  const d = t1.subVectors(goal, A.sh), rest = A.sh.distanceTo(A.wr);
  const len = clamp(d.length(), Math.min(rest, Math.abs(A.up - A.fore) + 0.05), Math.max(rest, (A.up + A.fore) * 0.995));
  d.normalize();
  const a = (A.up * A.up - A.fore * A.fore + len * len) / (2 * len), h = Math.sqrt(Math.max(0, A.up * A.up - a * a));
  t2.subVectors(pole, A.sh); t2.addScaledVector(d, -t2.dot(d));
  if (t2.lengthSq() < 1e-6) t2.set(A.sg, 0, 0).addScaledVector(d, -A.sg * d.x);
  t2.normalize();
  el2.copy(A.sh).addScaledVector(d, a).addScaledVector(t2, h);
  wr2.copy(A.sh).addScaledVector(d, len);
}

/** Fills `TEXELS` texels of `out` at float offset `o` for one body. `O` is the same person's other pose. */
export function animate(S: Skeleton, O: Skeleton, hotBody: boolean, senior: boolean, I: BodyInput, out: Float32Array, o: number) {
  const ph = I.phase, r1 = fract(ph * 7.13), r2 = fract(ph * 13.71), r3 = fract(ph * 29.37), r4 = fract(ph * 53.11);
  const act = I.code % 32, A_ = ACT_MOTION[act], rising = (I.code >> 11) & 1, level = (I.code >> 12) / 15;
  const ez = smooth(0, 1, I.hot), away = hotBody ? 1 - ez : ez;
  const H = hotBody ? S : O, sty = rhythm(H.style, A_);
  const t = I.time * (0.8 + 0.4 * r1) * (senior ? 0.8 : 1) + ph * 100;
  const g = I.gain * (1 + 0.25 * smooth(5, 14, I.dist));
  const shift = spell(t, 2.2 + 1.8 * r2, 0.7, r1), glance = spell(t, 1.5 + 1.8 * r3, 0.35, r2), fidget = spell(t, 1.6 + 1.4 * r4, 0.5, r3);
  const loose = (A_?.loose ?? 1) * (S.rail ? 0.35 : 1);
  const b = t * RATE[sty]! + 0.4 * Math.sin(t * 0.7 + r2 * 6), bt = drive(b);
  const burst = 0.75 + 0.25 * smooth(-0.6, 0.2, spell(t, 1.6, 0.4, fract(ph * 71.3)));
  const amp = Math.max(ez, level < 0.5 ? level : 0) * burst * I.amp * g;

  // ---- trunk
  let hipX = (0.045 * shift + 0.008 * Math.sin(t * 1.3)) * loose, drop = 0.006 + 0.012 * Math.abs(shift) + 0.004 * Math.sin(t * 1.7);
  let roll = (0.04 * shift + 0.02 * fidget) * loose, pitch = (A_?.lean ?? 0) + 0.025 * fidget + 0.04 * ez;
  let yaw = 0.07 * fidget * loose, hop = 0;
  let look = clamp(I.look * 0.5, -0.5, 0.5) * (A_?.follow ?? 1) + glance * (0.32 - 0.15 * ez) * (1 - 0.6 * Math.min(1, Math.abs(I.look)));
  if (A_?.aside) look = (r4 < 0.5 ? -1 : 1) * A_.aside * 0.6 * (0.7 + 0.3 * glance);
  else if (S.pose === 'talk') look = (r4 < 0.5 ? -1 : 1) * 0.45 * (0.7 + 0.3 * glance);
  let nod = 0.1 * Math.max(0, spell(t, 1.3, 0.3, r4)), tilt = 0.06 * glance;
  const open = clapOpen(b);
  if (sty === STYLE.cheer) {
    if (r4 < 0.4) { const w = Math.sin(Math.PI * b); roll += 0.06 * w * amp; hipX += 0.03 * w * amp; }
    if (!senior && (r4 > 0.55 || I.amp > 1.4)) {
      // Hops come in short bursts and only once the cheer is up.
      const on = smooth(0.85, 1, I.hot) * smooth(-0.5, 0.1, spell(t, 2.4, 0.6, r2)) * Math.min(1, amp);
      hop = 0.08 * flight(b) * on; drop += 0.07 * crouch(b) * on + 0.04 * (1 - bt) * (amp - on);
    } else drop += 0.05 * (1 - bt) * amp;
    pitch -= 0.07 * bt * amp; nod -= 0.12 * bt * amp;
  } else if (sty === STYLE.pump) {
    drop += 0.055 * (1 - bt) * amp; pitch += 0.08 * (1 - bt) * amp; roll += 0.04 * bt * amp; nod += 0.12 * (1 - bt) * amp;
    yaw += (H.arms[0].raised ? 0.1 : -0.1) * (bt - 0.5) * amp;
  } else if (sty === STYLE.wave) { roll += 0.05 * Math.sin(2 * Math.PI * b) * amp; drop += 0.02 * (1 - bt) * amp; }
  else if (sty === STYLE.clap) { drop += 0.03 * (1 - open) * amp; nod += 0.12 * (1 - open) * amp; roll += 0.035 * Math.sin(Math.PI * b) * amp; pitch += 0.03 * (1 - open) * amp; }
  else { const k = sty === STYLE.film ? 0.4 : 1; drop += 0.025 * (1 - bt) * amp * k; roll += 0.03 * Math.sin(Math.PI * b) * amp; nod += 0.12 * bt * amp; }
  const prep = rising * Math.sin(Math.PI * clamp(I.hot / 0.45, 0, 1));
  drop += 0.06 * prep + 0.03 * Math.sin(Math.PI * I.hot); pitch += 0.08 * prep;
  if (S.rail) { drop *= 0.3; hop = 0; pitch *= 0.3; yaw *= 0.4; }
  if (S.style === STYLE.film) { look *= 0.25; nod *= 0.3; tilt *= 0.3; }
  hipX *= g; drop = Math.min(0.12, drop * g); hop = Math.min(0.12, hop); roll = clamp(roll * g, -0.11, 0.11); pitch = clamp(pitch, -0.12, 0.16);

  euler(qt, pitch, yaw, roll);
  off.set(hipX, hop - drop + I.settle, 0);
  tt.copy(S.pelvis).applyQuaternion(qt).negate().add(S.pelvis).add(off);
  put(out, o, qt, tt);

  euler(q1, clamp(nod * g, -0.2, 0.22), clamp(look * g, -0.5, 0.5), tilt);
  child(out, o + 8, q1, S.neck, S.neck);

  // ---- arms
  const gap = S.arms[1].wr.x - S.arms[0].wr.x;
  const still = S.pose === 'fold' || S.pose === 'hips' || (S.joined && S.style !== STYLE.clap && S.style !== STYLE.film);
  for (let a = 0; a < 2; a++) {
    const A = S.arms[a]!, B = O.arms[a]!, sg = A.sg;
    if (still || (S.joined && S.style === STYLE.clap) || (A.free === 0 && !S.joined)) {
      // Hands modelled touching cannot part, so they beat together as one piece. Folded arms stay put.
      off.set(0, 0, 0);
      if (S.style === STYLE.clap) {
        const m = Math.min(1.3, Math.max(amp, 0.6 * g));
        off.set(0.03 * Math.sin(Math.PI * b) * m, (0.09 * (1 - open) - 0.035) * m, 0.04 * (1 - open) * m);
      }
      q1.identity();
      child(out, o + 16 + a * 16, q1, A.sh, t3.copy(A.sh).addScaledVector(off, 0.3));
      child(out, o + 24 + a * 16, q1, A.el, t3.copy(A.el).add(off));
      continue;
    }
    goal.copy(A.wr); pole.copy(A.el); pole.x += sg * 0.01;
    const k = A.free;
    if (A.raised && armsUp(S.style)) {
      const m = Math.max(amp, 0.5 * g) * k * (a ? 0.8 + 0.4 * r2 : 1.2 - 0.4 * r2), lag = a * (r4 < 0.5 ? 0.5 : 0.08 + 0.15 * r3);
      if (sty === STYLE.wave) {
        const w = Math.sin(2 * Math.PI * (b + a * 0.25));
        goal.x += sg * (0.15 * w + 0.02) * m; goal.y -= 0.04 * Math.abs(w) * m; goal.z += 0.04 * Math.cos(2 * Math.PI * b) * m;
        pole.x += sg * 0.04 * w * m;
      } else if (sty === STYLE.cheer && r4 < 0.4) {
        const w = Math.sin(Math.PI * b);
        goal.x += (0.11 * w + sg * 0.05) * m; goal.y -= (0.05 + 0.03 * Math.cos(2 * Math.PI * b)) * m; goal.z += 0.06 * Math.cos(Math.PI * b) * m;
        pole.x += 0.04 * w * m;
      } else {
        // Pull the fist down and out, then drive it back up.
        const d = (1 - drive(b + lag)) * m, deep = sty === STYLE.pump ? 1.15 : 1;
        goal.y -= 0.22 * deep * d; goal.x += sg * (0.06 + 0.06 * r3) * d; goal.z += (0.04 + 0.1 * r1) * d;
        pole.x += sg * 0.12 * d; pole.y -= 0.1 * d;
      }
    } else if (S.style === STYLE.clap) {
      const m = Math.min(1.3, Math.max(amp, 0.6 * g)) * (0.6 + 0.4 * k);
      const close = clamp((gap - 0.07) / 2, 0, 0.06);
      goal.x += sg * (-close * (1 - open) + 0.1 * open) * m;
      goal.y += (0.035 * (1 - open) - 0.015 * open) * m; goal.z += 0.02 * (1 - open) * m;
      pole.x += sg * 0.05 * open * m;
    } else if (S.style === STYLE.film) {
      const m = g * (S.rail ? 0.5 : 1);
      goal.x += (0.03 * glance + clamp(I.look, -1, 1) * 0.03) * m; goal.y += (0.02 * fidget + 0.006 * Math.sin(t * 2.3)) * m;
    } else if (S.rail) {
      goal.x += 0.01 * fidget * g;
    } else if (A.bent && (S.pose === 'talk' || S.pose === 'drink')) {
      const w = S.pose === 'talk' ? drive(t * 1.4) * smooth(-0.3, 0.4, glance) : smooth(0.2, 0.8, fidget);
      goal.y += (S.pose === 'talk' ? 0.09 : 0.07) * w * g * k; goal.z += 0.03 * w * g * k; goal.x += sg * 0.04 * w * g * k;
    } else {
      const f = spell(t, 1.8 + a * 0.5, 0.5, fract(r3 + a * 0.37));
      const m = g * k;
      goal.z += (0.035 * f + 0.06 * (bt - 0.3) * amp) * m; goal.y += (0.012 * Math.max(0, f) + 0.04 * bt * amp) * m; goal.x += sg * 0.015 * m;
      pole.z -= 0.05;
    }

    // A raised arm comes up from below and sinks before the bodies swap. Lowered arms stay, as they may touch the trunk.
    if (away > 0.01 && A.raised && !B.raised) {
      const s = Math.min(1, away * 2), d = 0.26 * s * k;
      goal.lerp(A.wr, s);
      goal.y -= d; goal.x += sg * 0.3 * d; goal.z += 0.35 * d;
      pole.lerp(A.el, s); pole.x += sg * 0.5 * d; pole.y -= 0.4 * d;
    }
    reach(A);
    q1.setFromUnitVectors(t4.subVectors(A.el, A.sh).normalize(), t5.subVectors(el2, A.sh).normalize());
    child(out, o + 16 + a * 16, q1, A.sh, A.sh);
    t4.subVectors(A.wr, A.el).normalize().applyQuaternion(q1);
    q2.setFromUnitVectors(t4, t7.subVectors(wr2, el2).normalize()).multiply(q1);
    child(out, o + 24 + a * 16, q2, A.el, el2);
  }
  const e = o + BONES * 8;
  out[e] = S.pelvis.x; out[e + 1] = S.pelvis.y; out[e + 2] = S.pelvis.z; out[e + 3] = S.knee;
  // Knees come forward as the hips sink; the unloaded knee gives a little.
  out[e + 4] = drop * 1.6; out[e + 5] = hop; out[e + 6] = -hipX; out[e + 7] = 0;
}
