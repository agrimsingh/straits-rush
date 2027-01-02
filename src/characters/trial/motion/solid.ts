/** Connects skeletal animation to cast's solid spectator layer. */
import * as THREE from 'three';
import { animate, BONES, skeleton, skin, TEXELS, type BodyInput, type BodyMesh, type Skeleton } from './body';

const PARS = /* glsl */ `
attribute vec4 cSkin; // side, arm, forearm, head
uniform highp sampler2D cBones;
vec3 cQ(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void cBone(int b, int i, vec3 p, vec3 n, out vec3 P, out vec3 N) {
  vec4 q = texelFetch(cBones, ivec2(b * 2, i), 0);
  P = cQ(q, p) + texelFetch(cBones, ivec2(b * 2 + 1, i), 0).xyz;
  N = cQ(q, n);
}
`;

const POSE = /* glsl */ `
  vec3 p0 = p, n0 = n, P, N;
  cBone(0, i, p0, n0, p, n);
  vec4 hip = texelFetch(cBones, ivec2(${BONES * 2}, i), 0), leg = texelFetch(cBones, ivec2(${BONES * 2 + 1}, i), 0);
  if (cSkin.w > 0.0) { cBone(1, i, p0, n0, P, N); p = mix(p, P, cSkin.w); n = mix(n, N, cSkin.w); }
  // Legs run from planted feet to the hips, bending at the knee.
  float low = 0.5 * (clamp((h - 0.08) / (hip.y - 0.08), 0.0, 1.0) + smoothstep(0.06, hip.y + 0.08, h));
  low = max(low, cSkin.y);
  p = mix(p0 + vec3(0.0, leg.y, 0.0), p, low);
  n = mix(n0, n, low);
  float kn = h < hip.w ? clamp((h - 0.08) / (hip.w - 0.08), 0.0, 1.0) : clamp((hip.y - h) / (hip.y - hip.w), 0.0, 1.0);
  float side = clamp((p0.x - hip.x) * 10.0, -1.0, 1.0);
  p.z += kn * (1.0 - cSkin.y) * (leg.x + max(0.0, side * leg.z) * 0.8);
  if (cSkin.x != 0.0) {
    int b = cSkin.x < 0.0 ? 2 : 4;
    vec3 P2, N2;
    cBone(b, i, p0, n0, P, N); cBone(b + 1, i, p0, n0, P2, N2);
    p = mix(p, mix(P, P2, cSkin.z), cSkin.y);
    n = mix(n, mix(N, N2, cSkin.z), cSkin.y);
  }
`;

/** What the host passes along with each solid figure. */
export interface SolidInput { hot: number; amp: number; code: number }

export class SolidMotion {
  readonly vert: string;
  readonly tex: THREE.DataTexture;
  private data: Float32Array;
  private attr: THREE.BufferAttribute;
  private skel: Skeleton[];
  private skins: (Float32Array | undefined)[];
  private input: BodyInput = { time: 0, phase: 0, hot: 0, amp: 1, code: 0, look: 0, settle: 0, gain: 1, dist: 0 };

  constructor(vert: string, people: { id: string; calm: string; hot: string; m: number }[], private meshes: BodyMesh[], private src: Float32Array, private idx: Uint16Array, private stride: number, geo: THREE.BufferGeometry, private maxV: number, slots: number, gain: number) {
    const r = vert.replace('void volumePose() {', PARS + 'void volumePose() {').replace(/float t = tTime\.x[\s\S]*?(?=p \*= B\.x;)/, POSE);
    if (!r.includes('cBone(0')) throw new Error('solid motion hook missing');
    this.vert = r;
    this.input.gain = gain;
    this.skel = new Array(meshes.length);
    for (const q of people) { this.skel[q.m] = skeleton(q.id, q.calm, meshes[q.m]!); this.skel[q.m + 1] = skeleton(q.id, q.hot, meshes[q.m + 1]!); }
    this.skins = new Array(meshes.length);
    this.data = new Float32Array(TEXELS * 4 * slots);
    this.tex = new THREE.DataTexture(this.data, TEXELS, slots, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    this.attr = new THREE.BufferAttribute(new Float32Array(slots * maxV * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('cSkin', this.attr);
  }

  private from: ((v0: number, n: number) => Float32Array) | null = null;
  /** Reads each mesh's vertices from `from` in place of the whole array. */
  source(from: (v0: number, n: number) => Float32Array) { this.from = from; this.src = new Float32Array(0); }
  private weigh(m: number) {
    const M = this.meshes[m]!;
    return this.from ? skin(this.skel[m]!, this.from(M.v[0], M.v[1]), this.stride, { ...M, v: [0, M.v[1]] }, this.idx) : skin(this.skel[m]!, this.src, this.stride, M, this.idx);
  }

  load(slot: number, m: number) {
    const w = (this.skins[m] ??= this.weigh(m));
    (this.attr.array as Float32Array).set(w, slot * this.maxV * 4);
    this.attr.addUpdateRange(slot * this.maxV * 4, w.length);
    this.attr.needsUpdate = true;
  }

  pose(slot: number, m: number, other: number, hot: boolean, senior: boolean, time: number, f: { phase: number; look: number; settle: number; d: number }, s: SolidInput) {
    const I = this.input;
    I.time = time; I.phase = f.phase; I.hot = s.hot; I.amp = s.amp; I.code = s.code; I.look = f.look; I.settle = f.settle; I.dist = f.d;
    animate(this.skel[m]!, this.skel[other]!, hot, senior, I, this.data, slot * TEXELS * 4);
    this.tex.needsUpdate = true;
  }

  dispose() { this.tex.dispose(); }
}
