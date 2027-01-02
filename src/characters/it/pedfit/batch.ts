/** Every fitted body and prop in one draw. Vertices live in a texture; each figure owns a row of pose data. */
import { fixed } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import { env, extendMaterial, inject } from '../../../render/lighting/shared';
import { B_BAG, BIND } from '../../../world/crowds/people/rig';
import { builtinProp, PROP_COLORS, type PropKind } from '../../runtime/props';
import { TINT } from '../../shared/format';
import type { Thrift } from '../dinegroup2';
import { Lamps } from '../dinegroup2/lamps';
import { Indices } from '../trim2/indices';
import { ByRow, Rows } from '../trim2/rows';
import { packVertex, readVertex } from '../trim2/vertex';
import { tote } from './bag';
import { props as carried, type PropMesh, type PropName } from './props';
import type { Geometry, Manifest } from './format';
import { BONE0, BONES, FLIGHT, FMAIN, FNORMAL, FPARS, FPOST, FROUGH, ROW, VERT, VLIFT, VSHADOW } from './shader';

export interface Piece { index: Uint32Array }

export const LOOK = { value: new THREE.Vector4(1, 0.92, 1.2, 0.8) };
export const LOOK2 = { value: new THREE.Vector4(1, 1, 1, 1) };
const TO_SUN = { value: new THREE.Vector3(0, 1, 0) };

const PROPS: PropKind[] = ['phone', 'cup', 'chopsticks', 'spoon', 'cleaver', 'ladle', 'cloth', 'lapBag'];
export type Prop = PropKind | PropName | (string & {});

function material(U: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
  m.name = 'characters-pedfit';
  Object.assign(m.userData, { srAdopted: true, pbr: 'own' });
  return extendMaterial(m, {
    id: 'characters-pedfit-v7', uniforms: U,
    apply(s) {
      // three.js shades flat when the geometry carries no normals; ours come from a texture.
      let v = inject(s.vertexShader, 'common', '#undef FLAT_SHADED\n' + VERT);
      v = inject(v, 'beginnormal_vertex', 'pfSkin(); objectNormal = gN;');
      v = inject(v, 'begin_vertex', 'transformed = gP;');
      v = inject(v, 'project_vertex', VLIFT);
      s.vertexShader = inject(v, 'shadowmap_vertex', VSHADOW);
      let f = '#undef FLAT_SHADED\n#define SR_NO_SURFACE\n' + inject(s.fragmentShader, 'common', FPARS);
      f = inject(f, 'map_fragment', FMAIN);
      f = inject(f, 'roughnessmap_fragment', FROUGH);
      f = inject(f, 'normal_fragment_maps', FNORMAL);
      const begin = THREE.ShaderChunk.lights_fragment_begin
        .replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getSunShadow\([^;]*\)) : 1\.0;/, 'pfSun = ( directLight.visible && receiveShadow ) ? $1 : 1.0;\ndirectLight.color *= pfSun;')
        .replace('directLight.color *= srSunVis;', 'pfSun *= srSunVis;\ndirectLight.color *= srSunVis;');
      f = f.replace('#include <lights_fragment_begin>', () => `${FLIGHT}\n${begin}`);
      s.fragmentShader = inject(f, 'aomap_fragment', FPOST);
    },
  });
}

/** Indices of one pass, rebuilt only when what it draws changes. */
class Pass {
  readonly geo = new THREE.BufferGeometry();
  readonly idx: Indices;
  /** Triangles the full bodies would have taken. */
  full = 0;
  private list: ByRow<Piece>;
  constructor(maxTris: number, cap: number) {
    this.list = new ByRow<Piece>(cap);
    this.idx = new Indices(this.geo, maxTris * 3, 48000 * 3); this.geo.setDrawRange(0, 0);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  }
  get tris() { return this.list.tris; }
  begin() { this.list.begin(); this.full = 0; }
  fits(p: Piece) { return this.list.tris * 3 + p.index.length <= this.idx.max; }
  add(p: Piece, r: number, full = p) { if (this.fits(p)) { this.full += full.index.length / 3; this.list.add(p, r); } }
  end(keep = false) {
    const changed = this.list.changed();
    if (!this.list.tris) {
      if (keep) { this.idx.data.fill(0, 0, 3); this.list.spoil(); this.idx.flush(3); } else this.geo.setDrawRange(0, 0);
      return 0;
    }
    if (changed) this.idx.flush(this.list.write(this.idx.room(this.list.tris * 3)));
    return 1;
  }
}

const u16 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535);
const bytes = (a: number, b: number, c: number, d: number) => ((a & 255) | ((b & 255) << 8) | ((c & 255) << 16) | ((d & 255) << 24)) >>> 0;

export class Batch {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  /** Pieces per person and level. */
  readonly bodies: Piece[][];
  readonly props = new Map<Prop, Piece>();
  /** Coarse copies that cast sun shadows. */
  readonly caster: THREE.Mesh;
  readonly inst: Float32Array;
  private fixed: number;
  get bytes() { return this.fixed + this.main.idx.bytes + this.shade.idx.bytes; }
  n = 0;
  /** Triangles counted against the budget. */
  get tris() { return this.main.full; }
  get drawn() { return this.main.tris; }
  /** Set once a draw with a linked program was seen. */
  proven = false; broken = false;
  private store: THREE.DataTexture; private instTex: THREE.DataTexture;
  private main: Pass; private shade: Pass;
  private checked = new WeakMap<object, boolean>();
  private U: Record<string, THREE.IUniform>;
  private save: Thrift | null = null; private lamps: Lamps | null = null; private lit: THREE.Material | null = null;

  constructor(m: Manifest, g: Geometry, map: THREE.Texture, mask: THREE.Texture, readonly cap: number, maxTris: number, cascades = false, extra: [string, PropMesh][] = [], spare = 0, look: [{ value: THREE.Vector4 }, { value: THREE.Vector4 }] = [LOOK, LOOK2]) {
    const props = PROPS.map((k) => [k, builtinProp(k).mesh] as const);
    const bag = tote();
    const more: [string, PropMesh][] = [...carried(), ...extra];
    const total = m.vertices + bag.ao.length + more.reduce((a, [, p]) => a + p.ao.length, 0) + props.reduce((a, [, p]) => a + p.count, 0);
    if (total >= 262144) throw new Error('too many vertices');
    const rows = Math.ceil(total / 2048), W = new Uint32Array(rows * 2048 * 4);
    const put = (i: number, P: ArrayLike<number>, N: ArrayLike<number>, ao: number, u: number, v: number, a: number, b: number, w: number, mode: number, col: number) => {
      const o = i * 3 - off;
      packVertex(W, i, P[o]!, P[o + 1]!, P[o + 2]!, N[no]!, N[no + 1]!, N[no + 2]!, ao, mode && mode < 8 ? col : (u16(u) | (u16(v) << 16)) >>> 0, a, b, w, mode);
    };
    let off = 0, no = 0;
    for (let i = 0; i < m.vertices; i++) { no = i * 4; put(i, g.pos, g.nrm, g.nrm[no + 3]!, g.uv[i * 2]!, g.uv[i * 2 + 1]!, g.skin[i * 3]!, g.skin[i * 3 + 1]!, g.skin[i * 3 + 2]!, g.mode ? g.mode[i]! : 0, 0); }
    this.bodies = m.people.map((p) => p.lods.map(([f, c]) => ({ index: Uint32Array.from(g.index.subarray(f, f + c), (k) => k + p.v[0]) })));
    let at = m.vertices;
    for (const [k, p] of props) {
      off = at * 3;
      for (let i = 0; i < p.count; i++) {
        no = i * 4;
        const cell = Math.floor(p.uv[i * 2]! * 4) + 4 * Math.floor(p.uv[i * 2 + 1]! * 4), c = parseInt(PROP_COLORS[cell]!.slice(1), 16);
        const mode = p.info[no + 1] === TINT.bag ? (k === 'umbrella' ? 3 : 2) : 1, bone = p.joints[no]!;
        put(at + i, p.position, p.normal, 120, 0, 0, bone, bone, 0, mode, bytes(c >> 16, c >> 8, c, 255));
      }
      const base = at;
      this.props.set(k, { index: Uint32Array.from(p.index, (q) => q + base) });
      at += p.count;
    }
    off = at * 3;
    const bn = bag.nrm.map((q) => Math.round(q * 127));
    for (let i = 0; i < bag.ao.length; i++) { no = i * 3; put(at + i, bag.pos, bn, Math.round(bag.ao[i]! * 127), 0, 0, B_BAG, B_BAG, 0, 2, 0); }
    const b0 = at;
    this.props.set('bag', { index: Uint32Array.from(bag.index, (q) => q + b0) });
    at += bag.ao.length;
    for (const [k, p] of more) {
      off = at * 3;
      const nn = p.nrm.map((q) => Math.round(q * 127));
      for (let i = 0; i < p.ao.length; i++) { no = i * 3; const c = p.col[i]!; put(at + i, p.pos, nn, Math.round(p.ao[i]! * 127), 0, 0, p.bone[i]!, p.bone[i]!, 0, p.mode[i]!, bytes(c >> 16, c >> 8, c, 255)); }
      const base = at;
      this.props.set(k, { index: Uint32Array.from(p.index, (q) => q + base) });
      at += p.ao.length;
    }
    this.props.set('umbrella', this.props.get('parasol')!);
    this.store = new THREE.DataTexture(W, 2048, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
    this.store.internalFormat = 'RGBA32UI'; this.store.needsUpdate = true;
    this.inst = new Float32Array(ROW * 4 * (cap + spare));
    this.instTex = new THREE.DataTexture(this.inst, ROW, cap + spare, THREE.RGBAFormat, THREE.FloatType); this.instTex.needsUpdate = true;
    const U = { pfVerts: { value: this.store }, pfInst: { value: this.instTex }, pfMap: { value: map }, pfMask: { value: mask }, pfLook: look[0], pfLook2: look[1], pfToSun: TO_SUN };
    this.U = U;
    this.material = material(U);
    this.main = new Pass(maxTris, cap); this.shade = new Pass(60000, cap); this.seats = new Rows(cap);
    this.fixed = W.byteLength + this.inst.byteLength;
    const geo = this.main.geo;
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    dm.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = inject(inject(s.vertexShader, 'common', VERT), 'begin_vertex', 'pfSkin(); transformed = gP;'); };
    dm.customProgramCacheKey = () => 'characters-pedfit-depth-v3';
    const caster = (this.caster = new THREE.Mesh(this.shade.geo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })));
    caster.name = 'characters-pedfit-shadow'; caster.matrixAutoUpdate = false; caster.castShadow = true; caster.receiveShadow = false; caster.visible = false;
    caster.customDepthMaterial = dm; caster.userData.shadowCascades = 2; caster.userData.perfLayer = 'crowds'; caster.userData.bake = { exclude: true };
    this.shade.geo.boundingSphere!.radius = 60;
    if (cascades) caster.intersectsFrustum = (f) => (f as { shadowCascade?: boolean }).shadowCascade === true && f.intersectsObject(caster);
    else caster.frustumCulled = false;
    const mesh = (this.mesh = new THREE.Mesh(geo, this.material));
    mesh.name = 'characters-pedfit'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
    mesh.userData.perfLayer = 'crowds'; mesh.userData.bake = { exclude: true };
    mesh.onAfterRender = (r, _s, _c, _g, mat) => {
      if (mat !== this.material && mat !== this.lit) return;
      const pr = (r.properties.get(mat) as { currentProgram?: { program?: WebGLProgram; diagnostics?: { runnable: boolean } } }).currentProgram;
      if (!pr?.program) return;
      let ok = this.checked.get(pr);
      if (ok === undefined) {
        const gl = r.getContext();
        ok = pr.diagnostics?.runnable !== false && gl.getProgramParameter(pr.program, gl.LINK_STATUS) === true;
        this.checked.set(pr, ok);
      }
      if (!ok && mat === this.lit) { this.lamps!.broken = true; mesh.material = this.material; console.warn('[dinegroup2] off: pedfit shader failed'); return; }
      if (ok) this.proven = true; else this.broken = true;
    };
  }

  /** Lights each figure from a table of city light gathered per metre. */
  thrift(t: Thrift | null) {
    const L = t ? Lamps.make() : null;
    if (!L) return;
    this.save = t; this.lamps = L; this.lit = L.adopt(material(this.U), { slot: 'pfI(6).w', indoor: 'vPfZ.w' });
    this.mesh.material = this.lit;
  }

  begin(x = 0, y = 0, z = 0) { TO_SUN.value.copy(env.lightDir); this.n = 0; this.seats.begin(); this.main.begin(); this.shade.begin(); this.shade.geo.boundingSphere!.center.set(x, y, z); }
  fits(p: Piece) { return this.n < this.cap && this.main.fits(p); }

  private seats: Rows; private row = 0;
  /** Whether the bones `who` was drawn with last frame are still held. With no pose, `open` keeps them. */
  holds(who: object) { return this.seats.had(who) >= 0; }
  /** Copies the bones of the row just opened. */
  bones(o: number, P: Float32Array) { P.set(this.inst.subarray(o + BONE0 * 4, o + ROW * 4)); }
  /** Opens a row and writes its bones. `who` keeps the same row from frame to frame. Returns the offset of the header. */
  open(P: Float32Array | null, tuckL: number, tuckR: number, who?: object) {
    if (this.into < 0) { this.row = this.seats.take(who); this.n++; }
    const o = (this.into >= 0 ? this.into : this.row) * ROW * 4, D = this.inst;
    if (!P) return o;
    for (let b = 0; b < BONES; b++) {
      const i = b * 8, d = o + (BONE0 + b * 2) * 4;
      D[d] = P[i]!; D[d + 1] = P[i + 1]!; D[d + 2] = P[i + 2]!; D[d + 3] = P[i + 3]!;
      let tx = P[i + 4]!, ty = P[i + 5]!, tz = P[i + 6]!, k = 1;
      const t = b === 7 ? tuckL : b === 10 ? tuckR : 0;
      if (t > 0.3) {
        // A hand in a pocket shrinks toward the wrist.
        k = 1 - 0.75 * Math.min(1, (t - 0.3) / 0.6);
        const x = P[i]!, y = P[i + 1]!, z = P[i + 2]!, w = P[i + 3]!, [vx, vy, vz] = BIND[b]!;
        const cx = 2 * (y * vz - z * vy), cy = 2 * (z * vx - x * vz), cz = 2 * (x * vy - y * vx);
        tx += (1 - k) * (vx + w * cx + y * cz - z * cy); ty += (1 - k) * (vy + w * cy + z * cx - x * cz); tz += (1 - k) * (vz + w * cz + x * cy - y * cx);
      }
      D[d + 4] = tx; D[d + 5] = ty; D[d + 6] = tz; D[d + 7] = k;
    }
    return o;
  }

  /** Rows past `cap` belong to distant figures. While `into` is set, `open` writes row `into` and `add` feeds `sink`. */
  into = -1; sink: { add(p: Piece): void } | null = null;
  get rows() { return this.instTex; }
  /** Reads a stored vertex back, so the decoded meshes need not be kept. */
  /** Lets the CPU copy of the vertices go once uploaded. Not for batches that hand out a reader. */
  settle() { fixed(this.store, 'pedfit'); }
  reader() { const W = this.store.image.data as Uint32Array; return (i: number, pos: Float32Array, p: number, attr: Float32Array, a: number) => readVertex(W, i, pos, p, attr, a); }
  add(p: Piece, full = p) { if (this.sink) this.sink.add(p); else this.main.add(p, this.row, full); }
  cast(p: Piece) { this.shade.add(p, this.row); }

  end() {
    // One empty triangle proves the program before anyone depends on it.
    const proof = !this.proven && !this.broken, n = this.main.end(proof);
    this.mesh.visible = n > 0 || proof;
    this.caster.visible = this.shade.end() > 0;
    if (this.lit) {
      const lamps = this.save!.on && this.save!.lamps && !this.lamps!.broken ? this.lamps : null, D = this.inst;
      this.mesh.material = lamps ? this.lit : this.material;
      // The spare channel beside the left tint.
      if (lamps) {
        lamps.begin();
        for (let i = 0; i < this.n; i++) { const o = this.seats.taken[i]! * ROW * 4; D[o + 27] = lamps.entry(D[o]!, D[o + 1]! + 1.3, D[o + 2]!, D[o + 19]!); }
        lamps.flush();
      }
    }
    if (n) this.instTex.needsUpdate = true;
    return n;
  }

  dispose() {
    this.mesh.removeFromParent(); this.caster.removeFromParent(); this.main.geo.dispose(); this.shade.geo.dispose();
    this.lit?.dispose(); this.lamps?.dispose();
    this.material.dispose(); this.caster.customDepthMaterial?.dispose(); this.store.dispose(); this.instTex.dispose();
  }
}
