/** Loads a station's baked halls and swaps each in for the procedural geometry it replaces. */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WorldContext } from '../../../../core/world-types';
import { addIndoorFixtures, addIndoorSpace } from '../../../../render/lighting/indoor';
import { addWearZone } from '../../../../render/materials/wear';
import type { Frame } from '../../walk';
import type { Shared } from '../material';
import { MeshBuf, type V3 } from '../mesh';
import { proveMaterials, watchMaterial } from './guard';
import { BAKED_ROOT, besideManifest, fits, type BakedManifest } from './manifest';
import { bakedGlass, bakedMaterial, bakedUniforms, stepMaterial, type BakedUniforms } from './material';
import type { Marks, Split } from './marks';
import { BakedProbes } from './probes';

export interface BakedHost {
  ctx: WorldContext; parent: THREE.Group; chunk(name: string): THREE.Object3D; frame: Frame; shared: Shared;
  /** Whether a chunk shows from a standing point, for probe capture; null leaves it as it is. */ visible(chunk: string, x: number, y: number, z: number): boolean | null;
  /** Called when a hall is installed or removed. */ changed?(): void;
}

/** GPU bytes of a texture with its mipmaps. */
export function textureMemory(t: THREE.Texture) {
  const mips = t.mipmaps as { data?: ArrayBufferView }[] | undefined;
  if ((t as THREE.CompressedTexture).isCompressedTexture && mips?.length) return mips.reduce((s, m) => s + (m.data?.byteLength ?? 0), 0);
  const im = t.image as { width?: number; height?: number; depth?: number } | undefined;
  return im?.width && im.height ? im.width * im.height * (im.depth ?? 1) * 4 * (t.generateMipmaps || (mips?.length ?? 0) > 1 ? 4 / 3 : 1) : 0;
}
export function geometryMemory(g: THREE.BufferGeometry) {
  const seen = new Set<ArrayBufferView>();
  for (const a of [...Object.values(g.attributes), ...(g.index ? [g.index] : [])]) seen.add(((a as THREE.InterleavedBufferAttribute).data ?? a).array as ArrayBufferView);
  let n = 0; for (const a of seen) n += a.byteLength;
  return n;
}

function adopt(src: THREE.BufferGeometry) {
  const g = new THREE.BufferGeometry();
  for (const [a, b] of [['position', 'position'], ['normal', 'normal'], ['uv', 'uv'], ['_col', 'aCol'], ['_surf', 'aSurf'], ['_light', 'aBk']]) {
    const at = src.getAttribute(a);
    if (!at) throw new Error(`missing attribute ${a}`);
    g.setAttribute(b, at);
  }
  const idx = src.index;
  g.setIndex(idx && idx.array instanceof Uint32Array && src.getAttribute('position').count < 65536 ? new THREE.BufferAttribute(Uint16Array.from(idx.array), 1) : idx);
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** Cleated escalator step with yellow demarcation, in the frame of the kit's step. */
function stepGeometry() {
  const b = new MeshBuf(), w = 0.5, tread = { c: 0x55585c, p: 7, r: 0.45, m: 0.6 }, y = { c: 0xc8a020, p: 8, r: 0.5 }, riser = { c: 0x2c2e31, p: 7, r: 0.5, m: 0.5 };
  b.quad(tread, [-w, 0, 0.4], [w, 0, 0.4], [w, 0, 0], [-w, 0, 0]);
  b.floor(y, -w, 0, w, 0.03, 0.003);
  for (const s of [-1, 1]) b.floor(y, s * 0.48 - 0.012, 0.03, s * 0.48 + 0.012, 0.4, 0.003);
  // curved riser
  const prof = [[0, 0], [-0.08, -0.012], [-0.17, -0.035], [-0.26, -0.07]];
  for (let i = 0; i < 3; i++) {
    const [y0, z0] = prof[i], [y1, z1] = prof[i + 1];
    b.quad(riser, [w, y1, z1], [-w, y1, z1], [-w, y0, z0], [w, y0, z0]);
  }
  const a = b.build(), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(a.nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2));
  g.setAttribute('aCol', new THREE.BufferAttribute(a.col, 4, true)); g.setAttribute('aSurf', new THREE.BufferAttribute(a.surf, 4, true));
  g.setIndex(new THREE.BufferAttribute(a.idx, 1));
  return g;
}

/** Hides any combination of the halls' ranges in one chunk mesh. */
class Trim {
  private full: Uint32Array | Uint16Array | null = null;
  private hidden = new Set<Split>();
  constructor(private g: THREE.BufferGeometry, private all: Split[]) {}
  set(s: Split, hide: boolean) {
    if (hide) this.hidden.add(s); else this.hidden.delete(s);
    const idx = this.g.index!, a = idx.array as Uint32Array | Uint16Array, kept = s.kept;
    if (!this.full && this.hidden.size <= 1 && (!this.hidden.size || [...this.hidden][0].to === s.total)) {
      this.g.setDrawRange(0, this.hidden.size ? [...this.hidden][0].from : Infinity);
      return;
    }
    this.full ??= a.slice();
    let k = kept;
    for (const r of this.all) if (!this.hidden.has(r)) { a.set(this.full.subarray(r.from, r.to), k); k += r.to - r.from; }
    idx.needsUpdate = true;
    this.g.setDrawRange(0, this.hidden.size ? k : Infinity);
  }
}

type Debug = Record<string, { uniforms: BakedUniforms; look: object | null; group: THREE.Group; manifest: BakedManifest }>;
const debug = () => ((globalThis as { __transitBaked?: Debug }).__transitBaked ??= {});

/** `?bakedhall=0` keeps every procedural hall; `?bakedhall=-id` keeps one. */
export function bakedWanted(q: string | null | undefined, id: string) { return q !== '0' && !q?.split(',').includes('-' + id); }

export function attachBaked(h: BakedHost, halls: Marks[]) {
  const { ctx, parent, frame, shared } = h, A = ctx.assets;
  let dead = false;
  const trims = new Map<THREE.BufferGeometry, Trim>();
  const live: { probes: BakedProbes | null; u: BakedUniforms; chunk: THREE.Object3D; geo: number; tex: THREE.Texture[] }[] = [];
  const releases: (() => void)[] = [];
  let stepsTaken = false;

  const meshOf = (k: string) => {
    const [chunk, tag] = k.split('/');
    return h.chunk(chunk).children.find((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh && !(c as THREE.InstancedMesh).isInstancedMesh
      && ((c as THREE.Mesh).material as THREE.Material).name === (tag === 'g' ? 'transit-glass' : 'transit-uber'));
  };
  // Resolve every mesh now, before other content joins the chunks.
  const meshes = new Map<string, THREE.Mesh | undefined>();
  for (const m of halls) for (const k of m.splits.keys()) meshes.set(k, meshOf(k));
  const steps = parent.children.find((c): c is THREE.InstancedMesh => !!(c as THREE.InstancedMesh).isInstancedMesh);

  const load = (marks: Marks) => {
    const undo: (() => void)[] = [], name = marks.opt.manifest;
    const own = marks.opt.signs ? h.chunk(marks.opt.signs) : null, signs = own && own.name === marks.opt.signs ? own.children : [];
    for (const c of signs) c.visible = false;
    const release = () => { while (undo.length) undo.pop()!(); };
    releases.push(release);

    const get = async <T>(file: string, kind: 'gltf' | 'texture', repeat = false): Promise<T> => {
      const path = besideManifest(name, file);
      if (A.acquire) {
        const ref = await A.acquire<T>(path, { kind, srgb: false, repeat, maxSize: 4096, priority: 10 });
        if (dead) ref.release(); else undo.push(() => ref.release());
        return ref.value;
      }
      undo.push(() => A.release(path));
      return (kind === 'gltf' ? A.gltf(path) : A.texture(path, { srgb: false, repeat })) as Promise<T>;
    };

    const install = async (man: BakedManifest, gltf: GLTF, light: THREE.Texture, surf: THREE.Texture) => {
      // Find every mesh to trim before changing anything.
      const cuts: [Trim, Split][] = [];
      for (const [k, s] of marks.splits) {
        const g = meshes.get(k)?.geometry;
        if (!g || g.index?.count !== s.total) throw new Error(`chunk ${k} does not match`);
        let t = trims.get(g);
        if (!t) trims.set(g, (t = new Trim(g, halls.flatMap((o) => o.splits.get(k) ?? []).sort((a, b) => a.from - b.from))));
        cuts.push([t, s]);
      }
      light.minFilter = light.magFilter = THREE.LinearFilter; light.generateMipmaps = false; light.needsUpdate = true;
      surf.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()); surf.needsUpdate = true;
      const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
      const u = bakedUniforms(light, surf, blank, man.tune);
      const solid = bakedMaterial(shared, man, u, frame.y), glass = bakedGlass(shared, man, u, frame.y);
      undo.push(() => { solid.dispose(); glass.dispose(); blank.dispose(); });
      const group = new THREE.Group(); group.name = `baked-${marks.id}`;
      let geo = 0;
      gltf.scene.traverse((o) => {
        const src = o as THREE.Mesh;
        if (!src.isMesh) return;
        const m = new THREE.Mesh(adopt(src.geometry), src.name === 'glass' ? glass : solid);
        m.name = src.name; m.matrixAutoUpdate = false;
        group.add(m); geo += geometryMemory(m.geometry);
        undo.push(() => m.geometry.dispose());
      });
      if (!group.children.length) throw new Error('empty model');

      const parts = group.children as THREE.Mesh[], proofs: THREE.Mesh[] = [];
      for (const mat of [solid, glass]) { const q = parts.find((o) => o.material === mat); if (q) proofs.push(new THREE.Mesh(q.geometry, mat)); }
      let swapSteps = () => {};
      const entry: (typeof live)[number] = { probes: null, u, chunk: h.chunk(man.chunk), geo, tex: [light, surf] };
      const fail = (what: string) => { if (dead || !live.includes(entry)) return; console.warn(`[transit] ${what} failed to compile; using the procedural hall`); release(); };
      // One hall dresses the station's shared escalator steps.
      if (steps && man.steps?.length && !stepsTaken) {
        stepsTaken = true; undo.push(() => { stepsTaken = false; });
        const g = stepGeometry(), m = stepMaterial(shared, man, u), was = [steps.geometry, steps.material] as const;
        const proof = new THREE.InstancedMesh(g, m, 1); proofs.push(proof);
        undo.push(() => { proof.dispose(); g.dispose(); m.dispose(); });
        swapSteps = () => {
          steps.geometry = g; steps.material = m;
          const after = steps.onAfterRender; watchMaterial(steps, fail);
          undo.push(() => { steps.geometry = was[0]; steps.material = was[1]; steps.onAfterRender = after; });
        };
      }
      await proveMaterials(ctx.renderer, ctx.scene, ctx.camera, proofs);
      if (dead) { release(); return; }
      for (const q of parts) watchMaterial(q, fail);
      swapSteps();
      for (const c of signs) c.visible = true;
      undo.push(() => { for (const c of signs) c.visible = false; });
      for (const [t, s] of cuts) { t.set(s, true); undo.push(() => t.set(s, false)); }
      entry.chunk.add(group); group.updateMatrixWorld(true);
      undo.push(() => group.removeFromParent());

      if (ctx.quality.level >= 1) {
        const p = (entry.probes = new BakedProbes(shared, frame, man.probes, u.uBkBusy));
        undo.push(() => p.dispose());
      }
      const W = (v: readonly [number, number, number] | undefined): V3 | undefined => { if (!v) return undefined; const p = frame.w(v[0], v[1], v[2]); return [p.x, p.y, p.z]; };
      let look: object | null = null;
      if (man.space) {
        const b = man.space.box;
        const space = addIndoorSpace({ kind: 'station', polygon: frame.ring(b[0], b[2], b[3], b[5]), minY: frame.y + b[1], maxY: frame.y + b[4], feather: 2, priority: 0.5, look: man.space.look });
        look = space.look; undo.push(() => space.release());
      }
      if (man.fixtures?.length) undo.push(addIndoorFixtures(man.fixtures.map(([x, y, z, s]) => ({ position: frame.w(x, y, z), strength: s * 0.6, range: 5, focus: 0.7 }))));
      for (const z of man.wear ?? []) undo.push(addWearZone({ ...z, from: W(z.from), to: W(z.to), at: W(z.at) }));
      live.push(entry); debug()[marks.id] = { uniforms: u, look, group, manifest: man };
      undo.push(() => { live.splice(live.indexOf(entry), 1); delete debug()[marks.id]; if (!dead) h.changed?.(); });
      h.changed?.();
    };

    return (async () => {
      if (!A || !bakedWanted(ctx.params?.raw?.get('bakedhall'), marks.id)) return;
      try {
        const path = BAKED_ROOT + name;
        if (A.has && !(await A.has(path))) return;
        const man = await A.tryLoad(A.json<BakedManifest>(path));
        if (!man || dead) return;
        if (!fits(man, marks.splits)) { console.warn(`[transit] baked hall ${name} is out of date; using the procedural hall`); return; }
        const [gltf, light, surf] = await Promise.all([get<GLTF>(man.model, 'gltf'), get<THREE.Texture>(man.lightmap, 'texture'), get<THREE.Texture>(man.surfaces, 'texture', true)]);
        if (dead) { release(); return; }
        await install(man, gltf, light, surf);
      } catch (e) {
        console.warn(`[transit] baked hall ${name} unavailable; using the procedural hall`, e);
        release();
      }
    })();
  };

  const ready = Promise.all(halls.map(load)).then(() => {});
  void ctx.track?.(ready);

  const show = (at: V3) => {
    const was = parent.children.map((c) => [c, c.visible] as const);
    for (const [c, v] of was) c.visible = h.visible(c.name, at[0], at[1] - 1.6, at[2]) ?? v;
    return () => { for (const [c, v] of was) c.visible = v; };
  };
  return {
    ready,
    update() {
      for (const e of live) {
        if (!e.probes?.pending || !e.chunk.visible) continue;
        const n = ctx.params?.manual ? e.probes.sites.length : 1;
        for (let i = 0; i < n && e.probes.pending; i++) e.probes.capture(ctx.renderer, parent.parent ?? parent, show);
        if (e.probes.ready) { e.u.uBkEnv.value = e.probes.target.texture; (e.u.uBkTune.value as THREE.Vector4).w = 1; }
        if (!ctx.params?.manual) break;
      }
    },
    /** GPU memory of the installed halls. Textures shared between halls count once. */
    memory() {
      const seen = new Set<THREE.Texture>();
      let tex = 0, geo = 0;
      for (const e of live) {
        geo += e.geo; tex += e.probes?.bytes ?? 0;
        for (const t of e.tex) if (!seen.has(t)) { seen.add(t); tex += textureMemory(t); }
      }
      return { bytes: geo + tex, texBytes: tex };
    },
    dispose() { dead = true; for (const r of releases) r(); },
  };
}
