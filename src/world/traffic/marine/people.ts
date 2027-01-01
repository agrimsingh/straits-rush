/** Seated passengers and crew. */
import * as THREE from 'three';
import type { Rng } from '../../../core/rng';
import { UV } from './atlas';
import { Builder, Role, type V3 } from './mesh';

const CLOTH = [0x9a4a40, 0x3f5c80, 0xd8d4ca, 0xc0a050, 0x557a62, 0x34383f, 0xb88a90, 0x8aa0b0, 0x6e5a48, 0xb0703c, 0x5a4a70, 0xe0e0dc, 0x2f4a44, 0x7a2e34, 0xc8b89a, 0x4a6a8a];
const SKIN = [0xc49a7c, 0xa87a5a, 0xd6b49a, 0x7d5640, 0xb88a68];
const LEGS = [0x343c4c, 0x7d7464, 0x2e2e30, 0x5a6470, 0x8a7c66];
/** Hair and hat colours; material.ts reads the same table. */
export const HAIR = [0x1c1714, 0x2a201a, 0x3d2c20, 0x5a4a3a, 0x77726c, 0x34445a, 0xcfc6b0, 0x8a3a30];

const V = (p: V3) => new THREE.Vector3(p[0], p[1], p[2]);
const arr = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Smooth limb through a chain of points. `paint(i)` may change the surface before the span that starts at point i.
 * `flat` squashes the section across `side`.
 */
function limb(b: Builder, pts: V3[], rad: number[], seg: number, side: V3, paint?: (i: number) => void, flat = 1) {
  const P = pts.map(V), S = V(side), D = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3(), N = new THREE.Vector3();
  const ring = (i: number) => {
    D.subVectors(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
    U.crossVectors(D, S).normalize(); W.crossVectors(D, U);
    const i0 = b.count;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      N.copy(U).multiplyScalar(c).addScaledVector(W, s);
      const o = P[i].clone().addScaledVector(U, c * rad[i]).addScaledVector(W, s * rad[i] * flat);
      b.v(arr(o), arr(N), k / seg, i / (P.length - 1));
    }
    return i0;
  };
  paint?.(0);
  let prev = ring(0);
  for (let i = 1; i < P.length; i++) {
    const cur = ring(i);
    for (let k = 0; k < seg; k++) b.idx.push(prev + k, prev + k + 1, cur + k + 1, prev + k, cur + k + 1, cur + k);
    prev = cur;
    if (paint && i < P.length - 1) { const c = b.s.c.getHex(); paint(i); if (b.s.c.getHex() !== c) prev = ring(i); }
  }
}

/**
 * A seated figure. (x, y, z) is the floor point under the hips; `yaw` 0 faces -Z.
 * `detail` 0 full, 1 simple, 2 cabin figure without legs, 3 simple with legs.
 */
export function person(b: Builder, x: number, y: number, z: number, yaw: number, r: Rng, detail: number, crew = false, seat = 0.45) {
  const from = b.idx.length, occ = b.occ;
  // Crew of traffic boats take a slot every load fills, so that raising a boat's least occupancy clears them too.
  if (crew && !occ) b.occ = 0.02;
  figure(b, x, y, z, yaw, r, detail, crew, seat);
  b.occ = occ;
  b.aboard.push({ x, y, z, yaw, seat, occ, crew, from, to: b.idx.length });
}
function figure(b: Builder, x: number, y: number, z: number, yaw: number, r: Rng, detail: number, crew: boolean, seat: number) {
  const cl = crew ? 0xffffff : r.pick(CLOTH), sk = r.pick(SKIN), legs = crew ? 0x2a2e38 : r.pick(LEGS);
  const role = crew ? Role.Crew : Role.Cloth;
  const simple = detail === 1 || detail === 3;
  // 0 hands in lap, 1 phone, 2 arm on the rail, 3 helm, 4 pointing, 5 photo, 6 turned to a neighbour, 7 arms folded.
  const pose = crew ? 3 : r.pick([0, 1, 2, 4, 5, 6, 0, 6, 7, 2, 0, 1, 6]);
  const out = x < 0 ? -1 : 1;
  if (pose === 6) yaw += r.chance(0.5) ? 0.4 : -0.4;
  else if (pose === 4 || pose === 5 || pose === 2) yaw -= out * r.range(0.15, 0.5);
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;
  const lean = crew ? 0.07 : pose === 1 ? 0.14 : pose === 4 || pose === 5 ? 0.1 : r.range(-0.12, 0.08), tilt = crew ? 0 : r.range(-0.05, 0.05);
  const size = crew ? 1 : r.range(0.93, 1.05), build = crew ? 1.05 : r.range(0.88, 1.14);
  const P = (s: number, h: number, f: number): V3 => {
    const up = Math.max(0, h - seat) * size, ss = s + tilt * up * 2, ff = f + lean * up * 2;
    return [x + rx * ss + fx * ff, y + Math.min(h, seat) + up, z + rz * ss + fz * ff];
  };
  const side: V3 = [rx, 0, rz];
  /** Loft through elliptical rings [height, half width, half depth, forward]. */
  const loft = (rings: number[][], seg: number, cx = 0) => {
    const rows = rings.map(([h, w, d, f]) => Array.from({ length: seg + 1 }, (_, k) => {
      const a = ((k + 0.5) / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      // Slightly squared section reads as a torso.
      return P(cx + Math.sign(s) * Math.abs(s) ** 0.85 * w * build, seat + h, f - c * d);
    }));
    b.grid(rows, undefined, true);
  };
  const turn = crew ? 0.1 : pose === 6 ? r.range(-0.8, 0.8) : pose === 1 ? r.range(-0.2, 0.2) : -out * r.range(-0.3, 0.9);
  const nod = pose === 1 ? 0.3 : crew ? 0.05 : r.range(-0.1, 0.12);
  const hy = yaw + turn, hc = P(0, seat + 0.7, pose === 1 ? 0.05 : 0.015);
  const hat = !crew && r.chance(0.2), long = !crew && !hat && r.chance(0.4);
  const hair = hat ? r.int(5, 8) : crew ? r.pick([0, 4]) : r.pick([0, 0, 1, 1, 1, 2, 2, 3, 4]);
  const style = (hat ? 2 : long ? 1 : 0) * 8 + hair;
  const id = crew ? 0 : r.range(0.1, 1);
  const cloth = (c = cl, ro: number = role) => b.m(c, 0.9, { role: ro, uv: UV.cloth, glow: ro === Role.Cloth ? id : 0 });
  const skin = () => b.m(sk, 0.6);

  const arm = (s: number): [V3, V3, V3] => {
    const sh = P(s * 0.17 * build, seat + 0.5, -0.03);
    let el = P(s * 0.21, seat + 0.26, 0.0), hand = P(s * 0.12, seat + 0.17, 0.24);
    if (pose === 3) { el = P(s * 0.23, seat + 0.28, 0.1); hand = P(s * 0.15, seat + 0.38, 0.34); }
    else if (pose === 1) { el = P(s * 0.2, seat + 0.27, 0.05); hand = P(s * 0.05, seat + 0.38, 0.27); }
    else if (pose === 5) { el = P(s * 0.2, seat + 0.36, 0.2); hand = P(s * 0.07, seat + 0.56, 0.34); }
    else if (pose === 2 && s === out) { el = P(s * 0.36, seat + 0.38, -0.02); hand = P(s * 0.33, seat + 0.4, 0.24); }
    else if (pose === 4 && s === out) { el = P(s * 0.26, seat + 0.44, 0.24); hand = P(s * 0.3, seat + 0.56, 0.48); }
    else if (pose === 7) { el = P(s * 0.19, seat + 0.28, 0.06); hand = P(-s * 0.1, seat + 0.33 + s * 0.02, 0.14); }
    return [sh, el, hand];
  };

  if (simple) {
    if (detail === 3) { b.m(legs, 0.9); limb(b, [P(0, seat + 0.06, 0), P(0, seat + 0.07, 0.4), P(0, 0.02, 0.45)], [0.07, 0.065, 0.05], 4, side, undefined, 2.3); }
    cloth();
    loft([[0.05, 0.15, 0.11, -0.02], [0.46, 0.2, 0.115, -0.02], [0.58, 0.08, 0.07, -0.02]], 4);
    head(b, hc, hy, nod, sk, style, 5, 4);
    if (detail === 3) for (const s of [-1, 1]) { const [sh, el, hand] = arm(s); limb(b, [sh, el, hand], [0.055, 0.045, 0.035], 3, [fx, 0.3, fz], (i) => (i ? skin() : cloth())); }
    else if (pose === 4 || pose === 5) { const [sh, , hand] = arm(out); skin(); limb(b, [sh, hand], [0.045, 0.035], 3, side); }
    return;
  }
  const full = detail === 0, seg = full ? 6 : 4;
  b.sway = 0;
  if (full) {
    for (const s of [-1, 1]) {
      const sp = s * r.range(0.1, 0.15), f = r.range(0.38, 0.46), shorts = !crew && r.chance(0.3);
      const hip = P(s * 0.09, seat + 0.07, -0.02), knee = P(sp, seat + 0.08, 0.4), ankle = P(sp, 0.06, f + 0.04);
      limb(b, [hip, knee, mix(knee, ankle, 0.25), ankle], [0.085, 0.064, 0.06, 0.045], 5, side, (i) => (shorts && i >= 2 ? skin() : b.m(legs, 0.9, { uv: UV.cloth })));
      b.m(r.pick([0x2a2a2a, 0xcfcac0, 0x5a4030]), 0.7); const t = P(sp, 0.04, f + 0.1); b.blob(t, 0.06 + Math.abs(fx) * 0.06, 0.045, 0.06 + Math.abs(fz) * 0.06, 5, 3);
    }
  }
  b.sway = 0.3;
  cloth();
  loft(full
    ? [[0, 0.16, 0.12, -0.03], [0.18, 0.15, 0.11, -0.03], [0.36, 0.175, 0.125, -0.02], [0.49, 0.195, 0.11, -0.03], [0.55, 0.16, 0.09, -0.03], [0.585, 0.065, 0.06, -0.025]]
    : [[0.08, 0.155, 0.115, -0.03], [0.47, 0.195, 0.115, -0.03], [0.55, 0.16, 0.09, -0.03], [0.585, 0.065, 0.06, -0.025]], full ? 9 : 7);
  const sleeve = crew ? 1 : r.pick([0, 1, 1, 2]);
  for (const s of [-1, 1]) {
    const [sh, el, hand] = arm(s), cuff = mix(sh, el, 0.55), wrist = mix(el, hand, 0.85), tip = mix(el, hand, 1.12);
    const top: V3 = [sh[0], sh[1] + 0.03, sh[2]];
    if (full) limb(b, [top, cuff, el, wrist, tip], [0.062, 0.054, 0.044, 0.034, 0.022], seg, [fx, 0.3, fz], (i) => ((i === 0 && sleeve > 0) || (i < 3 && sleeve === 2) ? cloth() : skin()));
    else limb(b, [top, el, mix(el, hand, 1.1)], [0.06, 0.045, 0.03], seg, [fx, 0.3, fz], (i) => ((i === 0 && sleeve > 0) || sleeve === 2 ? cloth() : skin()));
  }
  if (pose === 1 || pose === 5) { const c = pose === 1 ? P(0, seat + 0.42, 0.3) : P(0, seat + 0.6, 0.37); b.m(0x18181a, 0.4); b.beam([c[0] - rx * 0.07, c[1], c[2] - rz * 0.07], [c[0] + rx * 0.07, c[1], c[2] + rz * 0.07], 0.015, 0.075, 0); }
  if (!crew && r.chance(0.25)) { b.m(r.pick([0x2a2a2a, 0x6a4a30, 0x40506a]), 0.8); limb(b, [P(-0.12, seat + 0.55, 0.07), P(0.15, seat + 0.16, 0.1)], [0.018, 0.018], 3, [fx, 0, fz]); }
  if (!crew && r.chance(0.18)) { cloth(r.pick([0x2e3034, 0x7a3a2a, 0x3a5a6a, 0x8a7a50]), Role.Plain); loft([[0.14, 0.1, 0.05, -0.17], [0.22, 0.14, 0.08, -0.19], [0.42, 0.13, 0.08, -0.19], [0.5, 0.06, 0.04, -0.17]], 6); }
  b.sway = 0.7; skin();
  limb(b, [P(0, seat + 0.55, -0.025), [hc[0], hc[1] - 0.06, hc[2]]], [0.05, 0.048], full ? 6 : 4, side);
  b.sway = 1;
  head(b, hc, hy, nod, sk, style, full ? 12 : 8, full ? 7 : 6);
  const hx = -Math.sin(hy), hz = -Math.cos(hy);
  const H = (s: number, u: number, f: number): V3 => [hc[0] - hz * s + hx * f, hc[1] + u, hc[2] + hx * s + hz * f];
  if (full) { skin(); limb(b, [H(0, 0.0, 0.09), H(0, -0.025, 0.115)], [0.014, 0.008], 4, [-hz, 0, hx]); }
  if (long) {
    b.m(HAIR[hair], 0.7, { uv: UV.hair });
    if (r.chance(0.6)) limb(b, [H(0, 0.03, -0.05), H(0, -0.08, -0.08), H(0, -0.22, -0.11)], [0.06, 0.05, 0.025], 6, [-hz, 0, hx], undefined, 1.7);
    else b.blob(H(0, 0.03, -0.12), 0.045, 0.045, 0.045, 6, 4);
  }
  if (hat) { b.m(HAIR[hair], 0.9); b.blob(H(0, 0.045, 0.11), 0.075, 0.012, 0.075, 8, 2); }
  b.sway = 0;
}

/** Rounded head. The shader paints face, hair and cap from the angles carried in `metal` and `glow`. */
function head(b: Builder, c: V3, yaw: number, nod: number, skin: number, style: number, seg: number, rings: number) {
  b.m(skin, 0.6, { role: Role.Head });
  const i0 = b.count, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx, cn = Math.cos(nod), sn = Math.sin(nod);
  const W = (s: number, u: number, f: number): V3 => { const uu = u * cn - f * sn, ff = f * cn + u * sn; return [rx * s + fx * ff, uu, rz * s + fz * ff]; };
  for (let j = 0; j <= rings; j++) {
    const p = (j / rings) * Math.PI, ny = -Math.cos(p), rr = Math.sin(p);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg - 0.5) * Math.PI * 2, ns = Math.sin(a) * rr, nf = Math.cos(a) * rr;
      const jaw = ny < 0 ? 1 + ny * 0.18 : 1, crown = ny > 0.2 || nf < -0.3 ? 1.08 : 1;
      const o = W(ns * 0.088 * jaw * crown, ny * 0.118, nf * 0.102 * (ny < 0 && nf < 0 ? 1 + ny * 0.3 : 1) * crown);
      b.s.metal = k / seg; b.s.glow = style * 2 + j / rings;
      b.v([c[0] + o[0], c[1] + o[1], c[2] + o[2]], W(ns, ny, nf));
      if (j < rings && k < seg) { const q = i0 + j * (seg + 1) + k, w = q + seg + 1; b.idx.push(q, q + 1, w + 1, q, w + 1, w); }
    }
  }
}
