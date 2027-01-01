/** Every fitted body and piece of rain gear in one draw. */
import { fixed } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { B_BAG, BIND } from '../../../world/crowds/people/rig';
import { tote } from '../pedfit/bag';
import type { Geometry, Manifest } from '../pedfit/format';
import { props as carried } from '../pedfit/props';
import { fitOf, gear, MODE, uncovered, type Fit, type GearName, type Wear } from './gear';
import { BONE0, BONES, FLIGHT, FMAIN, FNORMAL, FPARS, FPOST, FROUGH, ROW, VERT } from './shader';

export interface Piece { index: Uint32Array }
export type PieceName = GearName | 'handset' | 'takeaway' | 'kraft' | 'bag';

const KEPT = new Set(['handset', 'takeaway', 'kraft']);

function material(U: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
  m.name = 'characters-rain';
  Object.assign(m.userData, { srAdopted: true, pbr: 'own' });
  return extendMaterial(m, {
    id: 'characters-rain-v1', uniforms: U,
    apply(s) {
      let v = inject(s.vertexShader, 'common', '#undef FLAT_SHADED\n' + VERT);
      v = inject(v, 'beginnormal_vertex', 'pfSkin(); objectNormal = gN;');
      s.vertexShader = inject(v, 'begin_vertex', 'transformed = gP;');
      let f = '#undef FLAT_SHADED\n#define SR_NO_SURFACE\n' + inject(s.fragmentShader, 'common', FPARS);
      f = inject(f, 'map_fragment', FMAIN);
      f = inject(f, 'roughnessmap_fragment', FROUGH);
      f = inject(f, 'normal_fragment_maps', FNORMAL);
      f = inject(f, 'lights_fragment_begin', FLIGHT, 'before');
      s.fragmentShader = inject(f, 'aomap_fragment', FPOST);
    },
  });
}

const u16 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535);
const bytes = (a: number, b: number, c: number, d: number) => ((a & 255) | ((b & 255) << 8) | ((c & 255) << 16) | ((d & 255) << 24)) >>> 0;

export class Batch {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly bodies: Piece[][];
  readonly fits: Fit[];
  readonly pieces = new Map<PieceName, Piece>();
  readonly inst: Float32Array;
  readonly bytes: number;
  readonly look = { value: new THREE.Vector4(1, 1, 1, 1) };
  readonly look2 = { value: new THREE.Vector4(1, 1, 1, 1.2) };
  readonly time = { value: 0 };
  n = 0; tris = 0;
  proven = false; broken = false;
  private store: THREE.DataTexture; private instTex: THREE.DataTexture; private geo = new THREE.BufferGeometry();
  private idx: Uint32Array; private attr: THREE.BufferAttribute;
  private list: Piece[] = []; private rows: number[] = []; private count = 0; private dirty = false;
  private bare = new Map<string, Piece>();
  private checked = new WeakMap<object, boolean>();

  constructor(m: Manifest, private g: Geometry, map: THREE.Texture, mask: THREE.Texture, readonly cap: number, maxTris: number) {
    const more = gear(), old = carried().filter(([k]) => KEPT.has(k)), bag = tote();
    const total = m.vertices + bag.ao.length + more.reduce((a, [, p]) => a + p.ao.length, 0) + old.reduce((a, [, p]) => a + p.ao.length, 0);
    if (total >= 262144) throw new Error('too many vertices');
    const rows = Math.ceil((total * 2) / 2048), W = new Uint32Array(rows * 2048 * 4), F = new Float32Array(W.buffer);
    let at = 0;
    const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, ao: number, u: number, v: number, a: number, b: number, w: number, mode: number, c: number) => {
      const o = at++ * 8;
      F[o] = x; F[o + 1] = y; F[o + 2] = z;
      W[o + 3] = bytes(nx, ny, nz, ao); W[o + 4] = (u16(u) | (u16(v) << 16)) >>> 0; W[o + 5] = bytes(a, b, w, mode); W[o + 6] = bytes(c >> 16, c >> 8, c, 255);
    };
    for (let i = 0; i < m.vertices; i++) put(g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!, g.nrm[i * 4]!, g.nrm[i * 4 + 1]!, g.nrm[i * 4 + 2]!, g.nrm[i * 4 + 3]!, g.uv[i * 2]!, g.uv[i * 2 + 1]!, g.skin[i * 3]!, g.skin[i * 3 + 1]!, g.skin[i * 3 + 2]!, 0, 0);
    this.bodies = m.people.map((p) => p.lods.map(([f, c]) => ({ index: Uint32Array.from(g.index.subarray(f, f + c), (k) => k + p.v[0]) })));
    this.fits = m.people.map((p) => fitOf(p, g));
    const s8 = (v: number) => Math.round(v * 127);
    const add = (name: PieceName, p: { pos: number[]; nrm: number[]; ao: number[]; index: number[] }, f: (i: number) => [number, number, number, number, number, number, number]) => {
      const base = at;
      for (let i = 0; i < p.ao.length; i++) {
        const [a, b, w, mode, c, u, v] = f(i), o = i * 3;
        put(p.pos[o]!, p.pos[o + 1]!, p.pos[o + 2]!, s8(p.nrm[o]!), s8(p.nrm[o + 1]!), s8(p.nrm[o + 2]!), s8(p.ao[i]!), u, v, a, b, Math.round(w * 255), mode, c);
      }
      this.pieces.set(name, { index: Uint32Array.from(p.index, (q) => q + base) });
    };
    add('bag', bag, () => [B_BAG, B_BAG, 0, MODE.left, 0, 0, 0]);
    for (const [k, p] of old) add(k as PieceName, p, (i) => [p.bone[i]!, p.bone[i]!, 0, p.mode[i]!, p.col[i]!, 0, 0]);
    for (const [k, p] of more) add(k, p, (i) => [p.bone[i]!, p.bone2[i]!, p.w[i]!, p.mode[i]!, p.col[i]!, p.uv[i * 2]!, p.uv[i * 2 + 1]!]);

    this.store = new THREE.DataTexture(W, 2048, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
    this.store.internalFormat = 'RGBA32UI'; this.store.needsUpdate = true; fixed(this.store, 'rain');
    this.inst = new Float32Array(ROW * 4 * cap);
    this.instTex = new THREE.DataTexture(this.inst, ROW, cap, THREE.RGBAFormat, THREE.FloatType); this.instTex.needsUpdate = true;
    this.material = material({ pfVerts: { value: this.store }, pfInst: { value: this.instTex }, pfMap: { value: map }, pfMask: { value: mask }, rnLook: this.look, rnLook2: this.look2, rnTime: this.time });
    this.idx = new Uint32Array(maxTris * 3);
    this.attr = new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setIndex(this.attr); this.geo.setDrawRange(0, 0);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.bytes = W.byteLength + this.inst.byteLength + maxTris * 12;
    const mesh = (this.mesh = new THREE.Mesh(this.geo, this.material));
    mesh.name = 'characters-rain'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.visible = false;
    mesh.userData.perfLayer = 'crowds'; mesh.userData.bake = { exclude: true };
    mesh.onAfterRender = (r, _s, _c, _g, mat) => {
      if (mat !== this.material) return;
      const pr = (r.properties.get(mat) as { currentProgram?: { program?: WebGLProgram; diagnostics?: { runnable: boolean } } }).currentProgram;
      if (!pr?.program) return;
      let ok = this.checked.get(pr);
      if (ok === undefined) {
        const gl = r.getContext();
        ok = pr.diagnostics?.runnable !== false && gl.getProgramParameter(pr.program, gl.LINK_STATUS) === true;
        this.checked.set(pr, ok);
      }
      if (ok) this.proven = true; else this.broken = true;
    };
  }

  /** What shows of body `i` under rainwear. */
  body(i: number, lvl: number, wear: Wear | null): Piece {
    const whole = this.bodies[i]![lvl]!;
    if (!wear) return whole;
    const key = `${i}${wear}${lvl}`;
    let p = this.bare.get(key);
    if (!p) this.bare.set(key, (p = { index: uncovered(this.g, whole.index, wear, this.fits[i]!) }));
    return p;
  }

  begin() { this.n = 0; this.tris = 0; this.count = 0; }
  room(p: Piece) { return this.n < this.cap && this.tris * 3 + p.index.length + 6000 <= this.idx.length; }

  open(P: Float32Array, tuckL: number, tuckR: number, canopy = 1) {
    const o = this.n++ * ROW * 4, D = this.inst;
    for (let b = 0; b < BONES; b++) {
      const i = b * 8, d = o + (BONE0 + b * 2) * 4;
      D[d] = P[i]!; D[d + 1] = P[i + 1]!; D[d + 2] = P[i + 2]!; D[d + 3] = P[i + 3]!;
      let tx = P[i + 4]!, ty = P[i + 5]!, tz = P[i + 6]!, k = b === 19 ? canopy : 1;
      const t = b === 7 ? tuckL : b === 10 ? tuckR : 0;
      if (t > 0.3) {
        k = 1 - 0.75 * Math.min(1, (t - 0.3) / 0.6);
        const x = P[i]!, y = P[i + 1]!, z = P[i + 2]!, w = P[i + 3]!, [vx, vy, vz] = BIND[b]!;
        const cx = 2 * (y * vz - z * vy), cy = 2 * (z * vx - x * vz), cz = 2 * (x * vy - y * vx);
        tx += (1 - k) * (vx + w * cx + y * cz - z * cy); ty += (1 - k) * (vy + w * cy + z * cx - x * cz); tz += (1 - k) * (vz + w * cz + x * cy - y * cx);
      }
      D[d + 4] = tx; D[d + 5] = ty; D[d + 6] = tz; D[d + 7] = k;
    }
    return o;
  }

  add(p: Piece | PieceName) {
    const q = typeof p === 'string' ? this.pieces.get(p) : p;
    if (!q || this.tris * 3 + q.index.length > this.idx.length) return;
    const c = this.count++, r = this.n - 1;
    if (this.list[c] !== q || this.rows[c] !== r) { this.list[c] = q; this.rows[c] = r; this.dirty = true; }
    this.tris += q.index.length / 3;
  }

  end() {
    if (this.list.length !== this.count) { this.list.length = this.rows.length = this.count; this.dirty = true; }
    if (!this.count) {
      // One empty triangle proves the program before anyone depends on it.
      const proof = !this.proven && !this.broken;
      if (proof) { this.idx.fill(0, 0, 3); this.dirty = true; this.flush(3); } else this.geo.setDrawRange(0, 0);
      this.mesh.visible = proof;
      return 0;
    }
    if (this.dirty) {
      let o = 0;
      for (let c = 0; c < this.count; c++) { const I = this.list[c]!.index, base = this.rows[c]! << 18; for (let i = 0; i < I.length; i++) this.idx[o++] = base + I[i]!; }
      this.flush(o); this.dirty = false;
    }
    this.mesh.visible = true; this.instTex.needsUpdate = true;
    return 1;
  }
  hide() { this.begin(); this.geo.setDrawRange(0, 0); this.mesh.visible = false; this.dirty = true; }
  private flush(n: number) { this.attr.clearUpdateRanges(); this.attr.addUpdateRange(0, n); this.attr.needsUpdate = true; this.geo.setDrawRange(0, n); }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.material.dispose(); this.store.dispose(); this.instTex.dispose(); }
}
