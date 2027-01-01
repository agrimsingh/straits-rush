// Rigged bodies drawn instanced, with their skeletal animation baked into a table of bone matrices.
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import * as THREE from 'three';
import { loadSet, type LoadedSet } from '../../../../characters/runtime/loader';
import { loadAnimBank } from '../../../../characters/runtime/single';
import { type CharacterDef } from '../../../../characters/shared/format';
import { AW, type AnimBank, type ClipInfo } from '../../../crowds/people/clips';
import { NB } from '../../../crowds/people/rig';
import type { BodyItem, BodyProto, FigureShader } from './api';

export interface Piece {
  /** position, normal, uv, aJoint, aWeight. */
  geometry: THREE.BufferGeometry;
  /** Key of the texture this piece uses, and the slots it covers. */
  key: string; slots: string[]; main: boolean;
  own: () => Promise<THREE.Texture | null>;
  cutoff?: number; double?: boolean;
}
export interface Clip { first: number; frames: number; dur: number }
export interface Rig {
  near: Piece[]; far: Piece[] | null;
  /** Cheaper rig with its own skeleton. */
  lod?: Rig;
  bones: number; table: THREE.DataTexture; clips: Map<string, Clip>;
  height: number;
}

const FPS = 20;

/** Collects bone matrices, three texels per bone. */
class Baker {
  data: number[] = []; frames = 0; clips = new Map<string, Clip>();
  constructor(readonly bones: number) {}
  clip(name: string, frames: number, dur: number, at: (f: number, out: (m: THREE.Matrix4) => void) => void) {
    this.clips.set(name, { first: this.frames, frames, dur });
    const put = (m: THREE.Matrix4) => { const e = m.elements; this.data.push(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]); };
    for (let f = 0; f < frames; f++) { at(f, put); this.frames++; }
  }
  texture() {
    const W = 1024, H = Math.max(1, Math.ceil(this.data.length / 4 / W)), d = new Float32Array(W * H * 4); d.set(this.data);
    const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
    return t;
  }
}

// ---------------------------------------------------------------- stock bodies

let live: Promise<LoadedSet | null> | null = null;
const stockSet = () => (live ??= loadSet('live'));
const usable = (c: CharacterDef) => c.age !== 'child' && !c.tags?.some((t) => t === 'avatar' || t === 'head-only');
const ALIAS: Record<string, string> = { idle: 'stand', cheerBig: 'cheer2', wave: 'cheer3' };
const DEFAULT_CLIPS = ['watch', 'watch2', 'cheer', 'clap', 'cheer2', 'watch3', 'film', 'clap2'];

function stockClip(bank: AnimBank, name: string): ClipInfo {
  const c = bank.clips[name] ?? bank.clips[ALIAS[name] ?? ''];
  if (!c) throw new Error(`unknown stock clip '${name}'`);
  return c;
}

async function stockRig(id: string, clips: string[]): Promise<Rig> {
  const [set, bank] = await Promise.all([stockSet(), loadAnimBank()]);
  const c = set?.find(id);
  if (!set || !c || !usable(c)) throw new Error(`unknown stock body '${id}'`);
  const B = new Baker(NB), m = new THREE.Matrix4(), q = new THREE.Quaternion(), t = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  for (const name of new Set(clips)) {
    const k = stockClip(bank, name), lv = k.levels > 1 ? Math.floor(k.levels / 2) : 0;
    B.clip(name, k.frames, k.dur, (f, put) => {
      for (let b = 0; b < NB; b++) {
        const o = ((k.start + b * k.levels + lv) * AW + f) * 4;
        put(m.compose(t.fromArray(bank.trans, o), q.fromArray(bank.quats, o), one));
      }
    });
  }
  return { near: [], far: null, bones: NB, table: B.texture(), clips: B.clips, height: 1.7 };
}

/** The game's skeleton and clips for a `stock:<id>` body. The builder supplies the `near` and `far` pieces. */
export async function loadRig(p: BodyProto, items: BodyItem[], _glb?: unknown, _decode?: unknown): Promise<Rig> {
  if (!p.mesh.startsWith('stock:')) throw new Error(`body '${p.mesh}' is not a stock rig`);
  return stockRig(p.mesh.slice(6), [...(p.clips?.length ? p.clips : DEFAULT_CLIPS), ...items.flatMap((i) => (i.clip ? [i.clip] : []))]);
}

/** A coarser copy of a piece for distant bodies. */
async function coarse(p: Piece): Promise<Piece | null> {
  const g = p.geometry, I = g.index!.array as Uint32Array;
  if (p.cutoff || I.length < 900) return p.cutoff && p.slots.includes('hair') ? null : p;
  await MeshoptSimplifier.ready;
  const [idx] = MeshoptSimplifier.simplify(I, g.attributes.position.array as Float32Array, 3, Math.floor(I.length / 12) * 3, 0.05, ['Permissive']);
  const o = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) o.setAttribute(k, a);
  o.setIndex(new THREE.BufferAttribute(idx, 1));
  return { ...p, geometry: o };
}

// ---------------------------------------------------------------- drawing

const hash = (i: number) => { const x = Math.sin(i * 91.7 + 17.3) * 43758.5453; return x - Math.floor(x); };

export interface Batch {
  meshes: THREE.Mesh[];
  update(time: number, cam: THREE.Vector3): void;
  dispose(): void;
}

export function bodyShader(rig: Rig): FigureShader {
  return {
    uniforms: { photoBones: { value: rig.table }, photoClock: { value: 0 } },
    vertex: /* glsl */ `
attribute vec4 aPos; attribute vec4 aYaw; attribute vec4 aClip; attribute vec4 aJoint; attribute vec4 aWeight;
uniform highp sampler2D photoBones; uniform float photoClock;
vec4 photoBone(int i) { return texelFetch(photoBones, ivec2(i % 1024, i / 1024), 0); }
vec3 photoFigure(vec3 position, vec2 uv, out vec2 outUv, out vec3 outN) {
  outUv = uv;
  // A slow wander in rate keeps loops off a fixed beat.
  float t = photoClock * aYaw.z + 0.35 * sin(photoClock * 0.23 + aYaw.y * 40.0);
  float f = fract(t / aClip.z + aYaw.y) * aClip.y;
  float f0 = floor(f), w = f - f0, f1 = mod(f0 + 1.0, aClip.y);
  int a = int(aClip.x + f0 + 0.5) * ${rig.bones * 3}, b = int(aClip.x + f1 + 0.5) * ${rig.bones * 3};
  vec4 r0 = vec4(0.0), r1 = vec4(0.0), r2 = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    float wt = aWeight[k]; if (wt <= 0.0) continue;
    int j = int(aJoint[k] + 0.5) * 3;
    r0 += mix(photoBone(a + j), photoBone(b + j), w) * wt;
    r1 += mix(photoBone(a + j + 1), photoBone(b + j + 1), w) * wt;
    r2 += mix(photoBone(a + j + 2), photoBone(b + j + 2), w) * wt;
  }
  vec4 p = vec4(position, 1.0);
  vec3 q = vec3(dot(r0, p), dot(r1, p), dot(r2, p)) * aPos.w, n = vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal));
  float c = cos(aYaw.x), s = sin(aYaw.x);
  mat2 R = mat2(c, -s, s, c);
  q.xz = R * q.xz; n.xz = R * n.xz;
  outN = normalize(n);
  return aPos.xyz + q;
}
`,
  };
}

interface Level { geos: THREE.InstancedBufferGeometry[]; meshes: THREE.Mesh[]; A: THREE.InstancedBufferAttribute[]; shader: FigureShader; src: Float32Array }

/** `dress` makes the mesh for one piece. Bodies beyond `split` metres use the cheaper level. */
export async function batch(rig: Rig, proto: BodyProto, items: BodyItem[], dress: (p: Piece, g: THREE.InstancedBufferGeometry, near: boolean, skin: FigureShader) => Promise<THREE.Mesh>, split = 18, limit = 210): Promise<Batch> {
  const n = items.length, names = [...rig.clips.keys()], pool = proto.clips?.length ? proto.clips : names, box = new THREE.Box3();
  for (const it of items) box.expandByPoint(new THREE.Vector3(...it.p));
  box.expandByScalar(rig.height * 1.5);
  const level = async (r: Rig, pieces: Piece[], near: boolean, shader: FigureShader): Promise<Level> => {
    const src = new Float32Array(n * 12);
    items.forEach((it, i) => {
      const c = r.clips.get(it.clip ?? pool[Math.floor(hash(i + 7) * pool.length)])!;
      src.set([it.p[0], it.p[1], it.p[2], it.scale ?? 1, it.yaw ?? 0, it.phase ?? hash(i + 1), it.rate ?? 0.9 + 0.2 * hash(i + 3), 1, c.first, c.frames, c.dur, 0], i * 12);
    });
    const A = [0, 1, 2].map(() => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const L: Level = { geos: [], meshes: [], A, shader, src };
    for (const p of pieces) {
      const g = new THREE.InstancedBufferGeometry();
      for (const [k, a] of Object.entries(p.geometry.attributes)) g.setAttribute(k, a);
      g.setIndex(p.geometry.index);
      ['aPos', 'aYaw', 'aClip'].forEach((k, i) => g.setAttribute(k, A[i]));
      g.instanceCount = 0; g.boundingBox = box.clone(); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      L.geos.push(g); L.meshes.push(await dress(p, g, near, shader));
    }
    return L;
  };
  const shader = bodyShader(rig), levels = [await level(rig, rig.near, true, shader)];
  if (rig.far) levels.push(await level(rig, rig.far, false, shader));
  else if (rig.lod) levels.push(await level(rig.lod, rig.lod.near, false, bodyShader(rig.lod)));
  const cuts = [split];
  if (rig.far) {
    const low = (await Promise.all(rig.far.map(coarse))).filter((p): p is Piece => !!p);
    if (low.length) { levels.push(await level(rig, low, false, shader)); cuts.push(55); }
  }
  const last = new THREE.Vector3(1e9, 0, 0), src = levels[0].src;
  return {
    meshes: levels.flatMap((l) => l.meshes),
    update(time, cam) {
      for (const L of levels) L.shader.uniforms.photoClock.value = time % 3600;
      if (cam.distanceToSquared(last) < 1) return;
      last.copy(cam);
      const cnt = levels.map(() => 0);
      for (let i = 0; i < n; i++) {
        const o = i * 12, d = Math.hypot(src[o] - cam.x, src[o + 1] - cam.y, src[o + 2] - cam.z);
        if (d > limit) continue;
        let l = 0; while (l < cuts.length && l + 1 < levels.length && d > cuts[l]) l++;
        const at = cnt[l]++ * 4, L = levels[l];
        for (let k = 0; k < 3; k++) (L.A[k].array as Float32Array).set(L.src.subarray(o + k * 4, o + k * 4 + 4), at);
      }
      levels.forEach((L, l) => {
        for (const a of L.A) a.needsUpdate = true;
        for (const g of L.geos) g.instanceCount = cnt[l];
        for (const m of L.meshes) m.visible = cnt[l] > 0;
      });
    },
    dispose() { for (const L of levels) for (const g of L.geos) g.dispose(); rig.table.dispose(); rig.lod?.table.dispose(); },
  };
}
