/** Every body's geometry in two textures, so all bodies of one level share a draw. */
import { crowdSave, disposer, fixed, freeMesh } from '../../../../perf/mem/crowds/free';
import * as THREE from 'three';
import type { HostBody } from './bodies';

export const ROW = 2048;
/** Floats per person: x y z scale | yaw seed first-index triangles | motion gain held 0 | key rgb, held light | key direction | second rgb | second direction. */
export const IA = 28;
const ATTRS = ['aPos', 'aYaw', 'aWho', 'aKey', 'aDir', 'aKey2', 'aDir2'];

export interface Range { first: number; tris: number }

const h2 = (a: number, b: number) => (THREE.DataUtils.toHalfFloat(a) | (THREE.DataUtils.toHalfFloat(b) << 16)) >>> 0;
const u16 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535);
const s8 = (v: number) => (Math.round(Math.min(1, Math.max(-1, v)) * 127) & 255);

function table(data: Uint32Array, per: number) {
  const rows = Math.max(1, Math.ceil(data.length / (ROW * per))), full = new Uint32Array(rows * ROW * per);
  full.set(data);
  const t = new THREE.DataTexture(full, ROW, rows, per === 4 ? THREE.RGBAIntegerFormat : THREE.RedIntegerFormat, THREE.UnsignedIntType);
  t.internalFormat = per === 4 ? 'RGBA32UI' : 'R32UI';
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return fixed(t, 'tracknight');
}

export function store(bodies: HostBody[]) {
  const V: number[] = [], I: number[] = [], seen = new Map<Float32Array, Map<number, number>>();
  let nv = 0;
  const ranges = bodies.map((b) => b.levels.map((L): Range => {
    let map = seen.get(L.pos);
    if (!map) seen.set(L.pos, (map = new Map()));
    const first = I.length;
    for (const i of L.index) {
      let k = map.get(i);
      if (k === undefined) {
        map.set(i, (k = nv++));
        const p = i * 3, s = i * 4;
        V.push(h2(L.pos[p]!, L.pos[p + 1]!), h2(L.pos[p + 2]!, 0), (u16(L.uv[i * 2]!) | (u16(L.uv[i * 2 + 1]!) << 16)) >>> 0,
          (s8(L.nrm[p]!) | (s8(L.nrm[p + 1]!) << 8) | (s8(L.nrm[p + 2]!) << 16) | (Math.round(Math.min(1, Math.max(0, L.ao[i]!)) * 255) << 24)) >>> 0,
          h2(L.skin[s]!, L.skin[s + 1]!), h2(L.skin[s + 2]!, L.skin[s + 3]!), 0, 0);
      }
      I.push(k);
    }
    return { first, tris: L.index.length / 3 };
  }));
  const verts = table(Uint32Array.from(V), 4), index = table(Uint32Array.from(I), 1);
  if (crowdSave()) {
    for (const b of bodies) { for (const L of b.levels) freeMesh(L, 'tracknight'); b.levels = []; }
    return { ranges, uniforms: { lapVerts: { value: verts }, lapIndex: { value: index } }, bytes: nv * 32 + I.length * 4, dispose: disposer(verts, index) };
  }
  return { ranges, uniforms: { lapVerts: { value: verts }, lapIndex: { value: index } }, bytes: nv * 32 + I.length * 4, dispose() { verts.dispose(); index.dispose(); } };
}

export const PULL = /* glsl */ `
uniform highp usampler2D lapVerts, lapIndex;
${ATTRS.map((a) => `attribute vec4 ${a};`).join(' ')}
ivec2 lapAt(int i) { return ivec2(i & ${ROW - 1}, i >> 11); }
vec3 lapS8(uint w) { return vec3(ivec3(int(w << 24) >> 24, int(w << 16) >> 24, int(w << 8) >> 24)) / 127.0; }
`;

/** One instanced draw for every body at a level. Shorter bodies collapse their spare triangles. */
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
    ATTRS.forEach((a, i) => this.geo.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    this.geo.instanceCount = 0;
    const m = (this.mesh = new THREE.Mesh(this.geo, mat));
    m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.receiveShadow = false;
    m.userData.bake = { exclude: true }; m.userData.perfLayer = 'crowds';
  }
  flush() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * IA); this.buf.needsUpdate = true; }
  }
  dispose() { this.geo.dispose(); }
}
