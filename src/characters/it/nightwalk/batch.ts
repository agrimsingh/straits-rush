/** Every body's geometry in textures, so all bodies of one level share a draw. */
import { crowdSave, disposer, fixed, freeArray, freeMesh } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import type { Decoded, Manifest } from './data';
import type { Arm, Idle } from './posture';

const ROW = 2048;
/** Texels of each body's rig. */
const RIG = 12;
/** Floats per person: x y z scale | yaw seed first triangles | body gait walk gain | head fade build lamp | shade x z amount, phone glow. */
export const IA = 20;
export interface Range { first: number; tris: number }

const h2 = (a: number, b: number) => (THREE.DataUtils.toHalfFloat(a) | (THREE.DataUtils.toHalfFloat(b) << 16)) >>> 0;
const u16 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535);
const b4 = (s: Int8Array, i: number) => ((s[i]! & 255) | ((s[i + 1]! & 255) << 8) | ((s[i + 2]! & 255) << 16) | ((s[i + 3]! & 255) << 24)) >>> 0;

function table(data: Uint32Array | Uint16Array, per: number) {
  const rows = Math.max(1, Math.ceil(data.length / (ROW * per))), short = data instanceof Uint16Array, full = short ? new Uint16Array(rows * ROW * per) : new Uint32Array(rows * ROW * per);
  full.set(data);
  const t = new THREE.DataTexture(full, ROW, rows, per === 4 ? THREE.RGBAIntegerFormat : THREE.RedIntegerFormat, short ? THREE.UnsignedShortType : THREE.UnsignedIntType);
  t.internalFormat = per === 4 ? 'RGBA32UI' : short ? 'R16UI' : 'R32UI';
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return fixed(t, 'nightwalk');
}

export function store(M: Manifest, D: Decoded, idle: (Idle | null)[] = []) {
  const V = new Uint32Array(D.vertices * 4);
  // Bodies cut from one figure share its triangles. Indices count from the body's first vertex, kept in rig slot 3.
  const shared = new Map<string, Range>();
  let total = 0;
  for (const b of M.bodies) for (const [f, c] of b.lods) {
    const key = `${f}:${c}`;
    if (!shared.has(key)) { shared.set(key, { first: total, tris: c / 3 }); total += c; }
  }
  const I = new Uint16Array(total), rig = new Float32Array(M.bodies.length * RIG * 4);
  for (const b of M.bodies) for (const [f, c] of b.lods) I.set(D.idx.subarray(f, f + c), shared.get(`${f}:${c}`)!.first);
  const ranges = M.bodies.map((b, k) => {
    const [o, n] = b.v;
    for (let i = 0; i < n; i++) {
      const v = o + i, p = v * 3, q = v * 4, t = (b.t + i) * 2;
      // One motion weight per vertex: its channel rides in the spare half float.
      let c = 0;
      for (let j = 1; j < 4; j++) if (Math.abs(D.w[v * 4 + j]!) > Math.abs(D.w[v * 4 + c]!)) c = j;
      V[q] = h2(D.pos[p]!, D.pos[p + 1]!); V[q + 1] = h2(D.pos[p + 2]!, c * 4 + D.w[v * 4 + c]! / 127);
      V[q + 2] = (u16(D.uv[t]!) | (u16(D.uv[t + 1]!) << 16)) >>> 0;
      V[q + 3] = b4(D.nrm, v * 4);
    }
    const I = idle[k], rest = (s: number): Arm => ({ el: b.sh[s]!, hand: b.sh[s]!, style: 0, up: [1, 0, 0, 0], fore: [1, 0, 0, 0] });
    const [r, l] = I?.arms ?? [rest(0), rest(1)];
    rig.set([...b.neck, b.look, ...b.sh[0], b.sway, ...b.sh[1], I?.body ?? 0, ...b.hip, o, ...r.el, r.style, ...l.el, l.style,
      ...r.fore, ...l.fore, ...r.up, ...l.up, ...r.hand, I?.sips ?? 0, ...l.hand, 0], k * RIG * 4);
    return b.lods.map(([f, c]) => shared.get(`${f}:${c}`)!);
  });
  const verts = table(V, 4), index = table(I, 1);
  const R = new THREE.DataTexture(rig, RIG, M.bodies.length, THREE.RGBAFormat, THREE.FloatType);
  R.minFilter = R.magFilter = THREE.NearestFilter; R.needsUpdate = true;
  if (crowdSave()) {
    const bytes = V.byteLength + I.byteLength;
    freeArray(V, 'nightwalk'); freeArray(I, 'nightwalk'); freeMesh(D, 'nightwalk');
    return { ranges, uniforms: { prVerts: { value: verts }, prIndex: { value: index }, prRig: { value: R } }, bytes, dispose: disposer(verts, index, R) };
  }
  return { ranges, uniforms: { prVerts: { value: verts }, prIndex: { value: index }, prRig: { value: R } }, bytes: V.byteLength + I.byteLength, dispose() { verts.dispose(); index.dispose(); R.dispose(); } };
}

export const PULL = /* glsl */ `
uniform highp usampler2D prVerts, prIndex;
uniform highp sampler2D prRig;
attribute vec4 aPos; attribute vec4 aYaw; attribute vec4 aWho; attribute vec4 aAux; attribute vec4 aShade;
ivec2 prAt(int i) { return ivec2(i & ${ROW - 1}, i >> 11); }
vec4 prS8(uint w) { return vec4(ivec4(int(w << 24) >> 24, int(w << 16) >> 24, int(w << 8) >> 24, int(w) >> 24)) / 127.0; }
`;

export class Batch {
  readonly geo = new THREE.InstancedBufferGeometry();
  readonly mesh: THREE.Mesh;
  readonly data: Float32Array;
  private buf: THREE.InstancedInterleavedBuffer;
  n = 0;
  constructor(readonly tris: number, readonly cap: number, mat: THREE.Material, name: string) {
    const pos = new Float32Array(tris * 9);
    for (let i = 0; i < tris * 3; i++) pos[i * 3] = i;
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(tris * 9), 3));
    this.data = new Float32Array(cap * IA);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, IA, 1).setUsage(THREE.DynamicDrawUsage);
    ['aPos', 'aYaw', 'aWho', 'aAux', 'aShade'].forEach((a, i) => this.geo.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    this.geo.instanceCount = 0;
    const m = (this.mesh = new THREE.Mesh(this.geo, mat));
    m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false;
    m.userData.bake = { exclude: true }; m.userData.perfLayer = 'crowds';
  }
  flush() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) {
      // Draw no more triangles than the largest body here has.
      let most = 0;
      for (let i = 7, end = this.n * IA; i < end; i += IA) if (this.data[i]! > most) most = this.data[i]!;
      this.geo.setDrawRange(0, Math.min(this.tris, most) * 3);
      this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * IA); this.buf.needsUpdate = true;
    }
  }
  dispose() { this.geo.dispose(); }
}

/** Soft darkening on the ground under each body, drawn out along the lamps' throw. */
export class Shadows {
  readonly mesh: THREE.Mesh;
  private data: Float32Array; private attr: THREE.InstancedInterleavedBuffer; private geo = new THREE.InstancedBufferGeometry();
  n = 0;
  constructor(readonly cap: number, m: THREE.Material) {
    const g = this.geo;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.data = new Float32Array(cap * 8);
    this.attr = new THREE.InstancedInterleavedBuffer(this.data, 8, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('fA', new THREE.InterleavedBufferAttribute(this.attr, 4, 0));
    g.setAttribute('fB', new THREE.InterleavedBufferAttribute(this.attr, 4, 4));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'nightwalk-contact'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -1; this.mesh.visible = false;
    this.mesh.userData.perfLayer = 'crowds'; this.mesh.userData.bake = { exclude: true };
  }
  add(x: number, y: number, z: number, h: number, rx: number, rz: number, a: number, cast = 0) {
    if (this.n >= this.cap) return;
    const o = this.n++ * 8, D = this.data;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = h; D[o + 4] = rx; D[o + 5] = rz; D[o + 6] = a; D[o + 7] = cast;
  }
  flush() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) this.attr.needsUpdate = true; }
  dispose() { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
