/** Seated bodies and their things as skinned meshes for the batch of the fitted pedestrians. Node-safe. */
import { norm, qaxis, qmul, qrot, qx, qy, sub, type Q4, type V3 } from '../../../world/crowds/people/rig';
import type { Geometry, Manifest as RigManifest, Person } from '../pedfit/format';
import type { Decoded } from '../promenade/data';
import { ACT, type Body, type Manifest } from './data';

/** Vertex mode of a body resting on the ground; matches the shader of the fitted pedestrians. */
export const GROUND = 8;
const STILL = 0, TRUNK = 1, HEAD = 2, UPPER = 3, FORE = 5;
export const GROUND_BONES = 7;

const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ease = (x: number) => { x = sat(x); return x * x * (3 - 2 * x); };
const ss = (a: number, b: number, x: number) => ease((x - a) / (b - a));
const seg = (u: number, a: number, b: number) => ease((u - a) / (b - a));
const beat = (t: number) => ease(Math.sin(t) * 1.3 + 0.5);
const fract = (x: number) => x - Math.floor(x);

/** The same bodies as people of one batch, with how far each vertex wins over the grass it rests on. */
export function groundGeometry(M: Manifest, D: Decoded) {
  const n = D.vertices, uv = new Float32Array(n * 2), skin = new Uint8Array(n * 3), mode = new Uint8Array(n);
  const people = M.bodies.map((b) => {
    const prop = b.act === ACT.prop;
    for (let i = 0; i < b.v[1]; i++) {
      const v = b.v[0] + i, ch = D.w[v * 4]!, w = D.w[v * 4 + 1]! / 127, h = D.pos[v * 3 + 1]!;
      uv[v * 2] = D.uv[(b.t + i) * 2]!; uv[v * 2 + 1] = D.uv[(b.t + i) * 2 + 1]!;
      let a = STILL, c = STILL, k = 0;
      if (b.act < 5) {
        const top = b.act === ACT.lie ? STILL : TRUNK;
        if (ch === 0) { a = top; c = HEAD; k = w; }
        else if (ch === 1 || ch === 2) {
          const s = ch - 1, m = b.move[s]!;
          if (m > 0) {
            const fore = ss(0.42, 0.58, w) * m, up = ss(0, 0.2, w) * m;
            if (fore > 0) { a = UPPER + s; c = FORE + s; k = fore; } else { a = top; c = UPPER + s; k = up; }
          } else a = c = top;
        } else if (ch === 4) { a = STILL; c = top; k = w; }
      }
      skin[v * 3] = a; skin[v * 3 + 1] = c; skin[v * 3 + 2] = Math.round(sat(k) * 255);
      mode[v] = GROUND + Math.round(sat(prop ? w : b.h < 1.2 ? 1 - ss(0.1, 0.4, h) : 0) * 7);
    }
    return { id: b.person, v: b.v, lods: b.lods } as unknown as Person;
  });
  const G: Geometry = { pos: D.pos, uv, nrm: D.nrm, skin, index: D.idx, mode };
  const R: RigManifest = { v: 1, size: M.size, vertices: n, indices: D.idx.length, tris: [], people };
  return { M: R, G };
}

interface X { q: Q4; t: V3 }
const ID: X = { q: [0, 0, 0, 1], t: [0, 0, 0] };
/** Rotation q about the point c. */
const about = (c: V3, q: Q4): X => ({ q, t: sub(c, qrot(q, c)) });
const then = (o: X, i: X): X => { const t = qrot(o.q, i.t); return { q: qmul(o.q, i.q), t: [t[0] + o.t[0], t[1] + o.t[1], t[2] + o.t[2]] }; };
const put = (P: Float32Array, b: number, x: X) => { const o = b * 8; P[o] = x.q[0]; P[o + 1] = x.q[1]; P[o + 2] = x.q[2]; P[o + 3] = x.q[3]; P[o + 4] = x.t[0]; P[o + 5] = x.t[1]; P[o + 6] = x.t[2]; };

/** Writes the bones of body `b` at `time`: glances, nods, gestures and bites. */
export function groundPose(b: Body, time: number, seed: number, amp: number, turn: number, P: Float32Array) {
  put(P, STILL, ID);
  if (b.act >= 5) return;
  const t = time * (0.85 + 0.3 * fract(seed * 7.13)) + seed * 90;
  const glance = beat(t * 0.41) - beat(t * 0.27 + 2);
  let look = 0.5 * glance, nod = 0.04 * Math.sin(t * 0.9), lift = 0, sweep = 0, swing = 0, lean = 0, twist = 0;
  if (b.act === ACT.chat) {
    const g = beat(t * 0.7);
    lift = (0.28 * Math.sin(t * 4.2) + 0.1) * g - 0.12 * (1 - g); sweep = 0.3 * Math.sin(t * 2.7) * g;
    nod = 0.08 * Math.sin(t * 3.2) * (1 - g); lean = 0.08 * Math.sin(t * 0.6); twist = 0.12 * glance;
  } else if (b.act === ACT.phone) {
    const e = ease((Math.sin(t * 0.5) - 0.5) * 2.5);
    nod = 0.05 - 0.35 * e; look = 0.6 * glance * e; lean = 0.03 - 0.06 * e;
  } else if (b.act === ACT.eat) {
    const u = fract(t / (5 + 2.5 * fract(seed * 3.7)));
    const up = seg(u, 0.1, 0.32) - seg(u, 0.5, 0.72);
    lift = 0.85 * up; sweep = -0.45 * up; swing = -0.3 * up;
    nod = 0.12 * up + 0.025 * Math.sin(t * 9) * seg(u, 0.5, 0.6) * (1 - seg(u, 0.85, 1));
    look *= 1 - up; lean = 0.06 * up;
  } else if (b.act === ACT.lie) nod = 0;
  else { nod += 0.07 * Math.sin(t * 2.8) * beat(t * 0.45); lean = 0.04 * Math.sin(t * 0.5); twist = 0.08 * glance; }
  look = look * b.look * amp + turn; nod *= amp;
  const lie = b.act === ACT.lie;
  const trunk = lie ? ID : about(b.hip, qmul(qy(twist * amp), qx((lean * b.sway + 0.012 * Math.sin(t * 1.7)) * amp)));
  put(P, TRUNK, trunk);
  put(P, HEAD, then(trunk, about(b.neck, lie ? qaxis(norm(sub(b.neck, b.hip)), look) : qmul(qy(look), qx(nod)))));
  for (let s = 0; s < 2; s++) {
    const m = b.move[s]! * amp;
    if (m <= 0) { put(P, UPPER + s, trunk); put(P, FORE + s, trunk); continue; }
    const upper = then(trunk, about(b.sh[s]!, qx(swing * m)));
    const sw = b.act === ACT.eat ? sweep * (s ? 1 : -1) : sweep;
    put(P, UPPER + s, upper);
    put(P, FORE + s, then(upper, about(b.el[s]!, qmul(qy(sw * m), qx(-lift * m)))));
  }
}
