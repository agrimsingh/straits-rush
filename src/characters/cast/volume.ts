/**
 * Closed 3D bodies for the nearest relief spectators. The r2 crowd renderer owns who stands where and what they do;
 * this layer draws the closest of them as solid meshes baked by tools/characters/cast/bake_volume.py.
 */
import { PackedVolume } from '../../perf/mem/crowds/compact';
import { crowdSave, freeArray } from '../../perf/mem/crowds/free';
import * as THREE from 'three';
import { assetIO } from '../../core/assets-io';
import type { WorldContext } from '../../core/world-types';
import { extendMaterial, inject } from '../../render/lighting/shared';
import { SolidMotion, type SolidInput } from '../trial/motion/solid';
import { loadBodyCache, type BodyCache } from '../trial/perf/bodycache';
import type { FigureInfo } from '../trial/r2/hooks';
import { FLIGHT_STD, FNORMAL, FPOST } from '../trial/r2/shader';
import { lightBodies, type BodyLights } from '../trial/night/body';
import { loadAtlas } from '../trial/r2/textures';
import { VSHADOW } from '../trial/shader';
import { decodeVolumes, STRIDE } from './volume-data';
import { SLOTS, VMAIN, VPARS, VVERT } from './volume-glsl';

export const VOLUME_DIR = 'characters/cast-volume/';

interface MeshInfo { v: [number, number]; i: [number, number]; sh: number[][]; hand: number[][]; h: number }
interface Manifest { version: number; size: [number, number]; vertices: number; indices: number; people: { id: string; calm: string; hot: string; m: number }[]; meshes: MeshInfo[] }

/** What the host renderer knows about one spectator this frame. */
export interface VolumeFigure {
  uid: number; fig: number; d: number; fresh: boolean;
  x: number; y: number; z: number; face: number; scale: number; fade: number;
  phase: number; energy: number; occ: number; zone: number;
  /** Eased pose weight, image mix, upper body drop, gaze. */
  e: number; mix: number; settle: number; look: number;
  gain: number[]; bright: number;
  /** Inputs for skeletal motion, when the host has it. */
  motion?: SolidInput;
}

const CODE: Record<string, number> = { cheer: 0, fist: 1, wave: 2, leanCheer: 2, clap: 3, film: 4, lean: 6, leanFilm: 6 };

type Shared = Record<'tTime' | 'tEye' | 'tZoneA' | 'tZoneB' | 'tTune', THREE.IUniform>;

export async function loadVolumes(ctx: WorldContext, roster: string, figs: FigureInfo[], shared: Shared, hero: boolean, gain = -1) {
  const q = ctx.params?.raw;
  if (q?.get('volume') === '0' || typeof DecompressionStream === 'undefined') return null;
  const dir = VOLUME_DIR + roster;
  const man = await assetIO.tryJson<Manifest>(dir + 'volume.json');
  if (!man || man.version !== 2) return null;
  const byId = new Map(man.people.map((p) => [p.id, p]));
  const first = figs.map((f) => { const p = byId.get(f.id); return p && p.calm === f.calm && p.hot === f.hot ? p.m : -1; });
  if (first.every((m) => m < 0)) return null;
  const [bin, ab, db] = await Promise.all(['volume.bin', 'volume.webp', 'detail.webp'].map((n) => assetIO.tryRead(dir + n)));
  if (!bin || !ab || !db) return null;
  const G = await decodeVolumes(bin, man.vertices, man.indices, man.size);
  // Only the bodies in use keep their textures on the GPU. `?volumeCache=0` loads the whole atlas.
  const cache = hero || q?.get('volumeCache') === '0' || Number(q?.get('volumeReach') ?? 0) > 30 ? null : await loadBodyCache(ctx.renderer, ab, db, G.src, G.idx, STRIDE, 8, man.size, man.meshes, 8, first);
  const [A, D] = cache ? [cache.color, cache.detail] : await Promise.all([loadAtlas(ctx.renderer, ab, true, hero), loadAtlas(ctx.renderer, db, false, hero)]);
  return new Volumes(man, G, first, figs, shared, A, D, bin.byteLength + ab.byteLength + db.byteLength, hero, Number(q?.get('volumeReach') ?? 0), gain, cache, q?.get('trialLean') !== '0');
}

interface Held { slot: number; w: number; seen: number; d: number; drop: boolean }

export class Volumes {
  readonly mesh: THREE.Mesh;
  readonly info: { on: boolean; figures: number; draws: number; triangles: number; reach: number; most: number; textureMB: number; downloadKB: number };
  private geo = new THREE.BufferGeometry();
  private mat: THREE.MeshStandardMaterial;
  private src: Float32Array;
  private packed: PackedVolume | null = null;
  private idx: Uint16Array;
  private vb: THREE.InterleavedBuffer;
  private ib: THREE.BufferAttribute;
  private maxV: number; private maxI: number;
  private U: Record<string, THREE.Vector4[]> = {};
  /** Pairs of slots: calm and hot body of one person. */
  private pairs: { uid: number; fig: number }[];
  private held = new Map<number, Held>();
  private frame = 0; private dt = 0; private time = 0;
  private spare = 0;
  private shown = new Uint8Array(SLOTS);
  private drawn = '';
  private lights: BodyLights | null = null;
  private zones: THREE.Vector4[];
  private anim: SolidMotion | null = null;

  constructor(private man: Manifest, G: { src: Float32Array; idx: Uint16Array }, private first: number[], private figs: FigureInfo[], shared: Shared,
    private A: { tex: THREE.Texture; bytes: number }, private D: { tex: THREE.Texture; bytes: number }, bytes: number, hero: boolean, reach: number, gain = -1, private cache: BodyCache | null = null, leanOn = true) {
    this.src = G.src; this.idx = G.idx;
    this.maxV = Math.max(...man.meshes.map((m) => m.v[1])); this.maxI = Math.max(...man.meshes.map((m) => m.i[1]));
    const most = hero ? SLOTS / 2 : 8, n = most * 2;
    this.pairs = Array.from({ length: most }, () => ({ uid: -1, fig: -1 }));
    const data = new Float32Array(n * this.maxV * STRIDE);
    this.vb = new THREE.InterleavedBuffer(data, STRIDE).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('cPos', new THREE.InterleavedBufferAttribute(this.vb, 4, 0));
    this.geo.setAttribute('position', new THREE.InterleavedBufferAttribute(this.vb, 3, 0));
    this.geo.setAttribute('cNrm', new THREE.InterleavedBufferAttribute(this.vb, 4, 4));
    this.geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(this.vb, 3, 4));
    this.geo.setAttribute('cUv', new THREE.InterleavedBufferAttribute(this.vb, 3, 8));
    this.ib = new THREE.BufferAttribute(new Uint32Array(n * this.maxI), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setIndex(this.ib);
    const uniforms: Record<string, THREE.IUniform> = { ...shared, cTex: { value: A.tex }, cDetail: { value: D.tex } };
    if (gain >= 0) try { this.anim = new SolidMotion(VVERT, man.people, man.meshes, G.src, G.idx, STRIDE, this.geo, this.maxV, n, gain); uniforms.cBones = { value: this.anim.tex }; } catch (err) { console.warn('[characters] solid motion unavailable', err); }
    const vert = this.anim?.vert ?? VVERT;
    for (const k of 'ABCDEFG') uniforms['c' + k] = { value: (this.U[k] = Array.from({ length: SLOTS }, () => new THREE.Vector4())) };
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
    this.mat.name = 'cast-volume';
    extendMaterial(this.mat, {
      id: this.anim ? 'cast-volume-v1m' : 'cast-volume-v1', uniforms,
      apply(s) {
        let v = inject(s.vertexShader, 'common', vert);
        v = inject(v, 'beginnormal_vertex', 'volumePose(); objectNormal = gN;');
        v = inject(v, 'begin_vertex', 'transformed = gP;');
        s.vertexShader = inject(v, 'shadowmap_vertex', VSHADOW);
        let f = inject(s.fragmentShader, 'common', VPARS);
        f = inject(f, 'map_fragment', VMAIN);
        f = inject(f, 'roughnessmap_fragment', 'roughnessFactor = mix(0.85, 0.55, tSkin);');
        f = inject(f, 'normal_fragment_maps', FNORMAL);
        f = inject(f, 'lights_fragment_begin', FLIGHT_STD, 'before');
        s.fragmentShader = inject(f, 'aomap_fragment', FPOST);
      },
    });
    if (crowdSave() && (this.packed = PackedVolume.of(G.src, man.size))) {
      const P = this.packed;
      this.anim?.source((v0, n) => { const out = new Float32Array(n * STRIDE); P.copy(out, 0, v0, n); return out; });
      freeArray(G.src, 'volume'); this.src = G.src = new Float32Array(0);
    }
    this.zones = shared.tZoneA.value as THREE.Vector4[];
    if (!hero && leanOn) this.lights = lightBodies(this.mat, most);
    const m = (this.mesh = new THREE.Mesh(this.geo, this.mat));
    m.name = 'cast-volume'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.receiveShadow = true;
    m.userData.perfLayer = 'crowds'; m.userData.bake = { exclude: true };
    this.info = { on: true, figures: 0, draws: 0, triangles: 0, reach: reach || (hero ? 30 : 14), most, textureMB: +((A.bytes + D.bytes) / 1048576).toFixed(1), downloadKB: Math.round(bytes / 1024) };
    (globalThis as any).__volume = this.info;
  }

  begin(time: number, dt: number) {
    this.frame++; this.time = time; this.dt = dt;
    this.shown.fill(0); this.info.figures = 0;
    let far: Held | undefined;
    for (const [uid, h] of this.held) {
      if (this.frame - h.seen > 2) { this.pairs[h.slot]!.uid = -1; this.held.delete(uid); }
      else if (!far || h.d > far.d) far = h;
    }
    // Make room when someone much nearer had to go without.
    if (far && this.spare && far.d > this.spare * 1.4) far.drop = true;
    this.spare = 0;
  }

  private load(pair: number, fig: number) {
    const P = this.pairs[pair]!;
    if (P.fig === fig) return;
    P.fig = fig;
    this.cache?.put(pair, this.first[fig]!);
    const data = this.vb.array as Float32Array;
    for (let k = 0; k < 2; k++) {
      const M = this.man.meshes[this.first[fig]! + k]!, slot = pair * 2 + k, o = slot * this.maxV * STRIDE;
      if (this.packed) this.packed.copy(data, o, M.v[0], M.v[1]);
      else data.set(this.src.subarray(M.v[0] * STRIDE, (M.v[0] + M.v[1]) * STRIDE), o);
      for (let i = 0; i < M.v[1]; i++) data[o + i * STRIDE + 10] = slot;
      this.cache?.map(pair, M.v[0], M.v[1], data, o, STRIDE, 8);
      this.vb.addUpdateRange(o, M.v[1] * STRIDE);
      this.anim?.load(slot, this.first[fig]! + k);
    }
    this.vb.needsUpdate = true;
    this.drawn = '';
  }

  /** Draw this spectator if near enough. Returns the share 0..1 of the pixels taken; the host draws the rest. */
  draw(f: VolumeFigure): number {
    const I = this.info;
    if (!I.on || this.first[f.fig]! < 0) return 0;
    let h = this.held.get(f.uid);
    if (h && this.pairs[h.slot]!.fig !== f.fig) { this.pairs[h.slot]!.uid = -1; this.held.delete(f.uid); h = undefined; }
    if (!h) {
      if (f.d > I.reach) return 0;
      if (this.held.size >= I.most) { this.spare ||= f.d; return 0; }
      // Prefer a pair that already holds this body.
      let s = this.pairs.findIndex((p) => p.uid < 0 && p.fig === f.fig);
      if (s < 0) s = this.pairs.findIndex((p) => p.uid < 0);
      if (s < 0) return 0;
      this.pairs[s]!.uid = f.uid; this.load(s, f.fig);
      h = { slot: s, w: f.fresh ? 1 : 0, seen: this.frame, d: f.d, drop: false };
      this.held.set(f.uid, h);
    }
    const want = f.d < I.reach * 1.15 && !h.drop ? 1 : 0;
    h.d = f.d;
    h.w = f.fresh ? want : Math.max(0, Math.min(1, h.w + (want ? 1 : -1) * this.dt / 0.3));
    h.seen = this.frame;
    if (h.w <= 0 && !want) { this.pairs[h.slot]!.uid = -1; this.held.delete(f.uid); return 0; }
    const hi = Math.round(h.w * f.fade * 255) / 255;
    if (hi <= 0) return 0;
    this.lights?.gather(h.slot, f.x, f.y, f.z, f.scale, this.zones[f.zone]?.w ?? 0);
    I.figures++;
    const G = this.figs[f.fig]!, m0 = this.first[f.fig]!, top = G.top ?? [0, 0, 0];
    const beat = this.time * (0.85 + 0.3 * ((f.phase * 7.13) % 1)) + f.phase * 40;
    const anim = f.motion ? this.anim : null;
    // With limbs travelling, the two bodies overlap only briefly.
    const mix = anim ? Math.max(0, Math.min(1, (f.mix - 0.3) / 0.4)) : f.mix;
    const both = mix > 0.01 && mix < 0.99;
    for (let k = 0; k < 2; k++) {
      if (!both && (k === 1) !== (mix >= 0.99)) continue;
      const M = this.man.meshes[m0 + k]!, O = this.man.meshes[m0 + 1 - k]!, i = h.slot * 2 + k, U = this.U;
      const pose = k ? G.hot : G.calm, away = k ? 1 - f.e : f.e;
      const amp = pose === 'wave' ? 0.16 : 0.07 + 0.06 * f.energy, hz = pose === 'wave' ? 9 : 7.5;
      const swing = (a: number) => (M.hand[a]![1]! > M.sh[a]![1]! + 0.1 ? away * 0.22 + amp * (0.5 + 0.5 * Math.sin(beat * hz + a * 1.3)) : 0);
      const drop = Math.max(-0.3, Math.min(0.3, O.h - M.h)) * away + f.settle;
      this.shown[i] = 1;
      U.A![i]!.set(f.x, f.y, f.z, f.face);
      U.B![i]!.set(f.scale, f.phase, f.energy, CODE[pose] ?? 8);
      U.C![i]!.set(f.occ, f.zone, 0, hi >= 0.999 ? 1.5 : hi);
      U.D![i]!.set((M.sh[1]![0]! - M.sh[0]![0]!) / 2, (M.sh[0]![1]! + M.sh[1]![1]!) / 2, M.sh[0]![2]!, M.h);
      U.E![i]!.set(swing(0), swing(1), drop, both ? (k ? mix : -mix) : 0);
      anim?.pose(i, m0 + k, m0 + 1 - k, k === 1, G.senior, this.time, f, f.motion!);
      U.F![i]!.set(f.gain[0]!, f.gain[1]!, f.gain[2]!, f.bright);
      U.G![i]!.set(top[0]!, top[1]!, top[2]!, Math.max(-0.5, Math.min(0.5, f.look * 0.5)));
    }
    return hi;
  }

  end() {
    const key = this.shown.join('');
    if (key !== this.drawn) {
      this.drawn = key;
      const out = this.ib.array as Uint32Array;
      let n = 0;
      this.pairs.forEach((p, s) => {
        for (let k = 0; k < 2; k++) {
          const slot = s * 2 + k;
          if (!this.shown[slot]) continue;
          const M = this.man.meshes[this.first[p.fig]! + k]!, base = slot * this.maxV;
          for (let i = 0; i < M.i[1]; i++) out[n++] = this.idx[M.i[0] + i]! + base;
        }
      });
      this.geo.setDrawRange(0, n);
      if (n) { this.ib.clearUpdateRanges(); this.ib.addUpdateRange(0, n); this.ib.needsUpdate = true; }
      this.info.triangles = n / 3;
    }
    this.mesh.visible = this.info.triangles > 0;
    this.info.draws = this.mesh.visible ? 1 : 0;
  }

  dispose() { this.geo.dispose(); this.mat.dispose(); this.A.tex.dispose(); this.D.tex.dispose(); this.anim?.dispose(); this.mesh.removeFromParent(); }
}
