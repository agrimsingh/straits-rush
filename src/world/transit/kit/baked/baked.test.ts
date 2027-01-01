import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Atlas } from '../atlas';
import { makeGlass, makeMaterial, makeShared } from '../material';
import type { SurfaceSet } from '../surfaces';
import { awaitReady } from '../../runtime/dress';
import { P } from '../mesh';
import { Network } from '../../network';
import { buildBayfront } from '../../stations/bayfront';
import { BAKED_VERSION, besideManifest, fits, type BakedManifest } from './manifest';
import { bakedGlass, bakedMaterial, bakedUniforms, stepMaterial } from './material';
import { finishMarks, hashGeometry, Marks, marksOf } from './marks';
import { attachBaked, bakedWanted, geometryMemory, textureMemory } from './runtime';

const atlas = { add: () => [0, 0, 1, 1], slot: () => ({ uv: [0, 0, 1, 1], paint() {} }) } as unknown as Atlas;
const g = buildBayfront(atlas, new Network(), 4, () => 0);
let r = g.next(); while (!r.done) r = g.next();
const B = r.value.build, X = marksOf(B)[0], ONLY_BAKED = X.opt.signs!;
const manifest = (m: Marks): BakedManifest => ({
  version: BAKED_VERSION, model: 'a.glb', lightmap: 'l.ktx2', surfaces: 's.ktx2', range: 8, triangles: 1, chunk: 'core',
  splits: Object.fromEntries([...m.splits].map(([k, s]) => [k, s.hash])), boxes: [[-8, -15, -50, 8, -11, 50]],
  probes: [{ at: [0, -13, 0], zone: [-8, -15, -50, 8, -11, 50] }], floors: [-14.5],
  traffic: [{ along: 'z', at: -4.4, core: 0.5, reach: 1.9, wander: -0.25 }, { along: 'x', at: 0, core: 1, reach: 3, span: [2, 1, 4] }],
  steps: [{ x: 1, y: -14.5, z: 0, z1: 10, light: [1, 2, 3] }],
});

describe('baked halls', () => {
  it('keeps every sign in the procedural mesh', () => {
    expect(X.splits.size).toBeGreaterThan(0);
    for (const [k, s] of marksOf(B).flatMap((m) => [...m.splits])) {
      const [c, t] = k.split('/'), b = B.chunks.get(c)![t as 'o' | 'g'];
      expect(b.idx.n).toBe(s.total);
      for (let i = s.from; i < s.to; i += 3) if (b.surf.data[b.idx.data[i] * 4] === P.sign) throw new Error(`sign dropped in ${k}`);
    }
  });
  it('rejects a manifest baked for another layout', () => {
    const man = manifest(X);
    expect(fits(man, X.splits)).toBe(true);
    expect(fits({ ...man, splits: {} }, X.splits)).toBe(false);
    expect(fits({ ...man, probes: [] }, X.splits)).toBe(false);
    expect(fits({ ...man, model: '../../x.glb' }, X.splits)).toBe(false);
    expect(fits(null, X.splits)).toBe(false);
    expect(besideManifest('a/b/hall.json', '../s.ktx2')).toBe('/__cursor/assets/transit/a/s.ktx2');
    expect([bakedWanted(null, 'b3'), bakedWanted('0', 'b3'), bakedWanted('-b3', 'b3'), bakedWanted('-b3', 'b2')]).toEqual([true, false, false, true]);
  });
  it('notices geometry that moved without changing size', () => {
    const a = [0, 0, 0, 1, 0, 0, 0, 1, 0], b = a.map((v, i) => (i % 3 ? v : v + 0.5));
    expect(hashGeometry(a, [0, 1, 2], 0, 3)).toBe(hashGeometry([...a], [0, 1, 2], 0, 3));
    expect(hashGeometry(b, [0, 1, 2], 0, 3)).not.toBe(hashGeometry(a, [0, 1, 2], 0, 3));
  });
  it('stops waiting for optional content', async () => {
    await awaitReady(new Promise(() => {}), 5);
    await awaitReady(Promise.reject(new Error('no')));
  });
  it('declares every finish output the kit reads in baked materials', () => {
    const sh = makeShared({ albedo: null, normal: null } as unknown as SurfaceSet);
    const hook = { id: 't', surface: '//HOOK_S', light: '//HOOK_L', reflect: '//HOOK_R', glass: '//HOOK_G' };
    for (const m of [makeMaterial(sh, undefined, hook), makeGlass(sh, undefined, hook)]) {
      const s = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
      m.onBeforeCompile(s as never, {} as never);
      const f = s.fragmentShader;
      for (const k of ['//HOOK_S', '//HOOK_L', '//HOOK_R']) expect(f).toContain(k);
      expect(f.includes('//HOOK_G')).toBe(m.transparent);
      const used = new Set([...f.slice(f.indexOf('//HOOK_S')).matchAll(/\b(tr[A-Z]\w*)\b(?!\s*\()/g)].map((q) => q[1]));
      expect(used.size).toBeGreaterThan(0);
      for (const v of used) expect(f).toMatch(new RegExp(`(?:float|vec[234]|int)[^;]*\\b${v}\\b`));
    }
  });
  it('leaves the concourse to the procedural builder', () => {
    expect([...X.splits.keys()].some((k) => k.startsWith('concourse/'))).toBe(false);
  });
  it('leaves the procedural hall alone when assets are absent', async () => {
    let asked = 0;
    const own = new THREE.Group(), sign = new THREE.Object3D();
    own.name = ONLY_BAKED; own.add(sign);
    const geo = new THREE.PlaneGeometry(), rest = new THREE.Group(); rest.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ name: 'transit-uber' })));
    const host = { ctx: { assets: { has: async () => { asked++; return false; } }, track: (p: unknown) => p }, parent: new THREE.Group(), chunk: (n: string) => (n === ONLY_BAKED ? own : rest) };
    const h = attachBaked(host as never, [X]);
    await h.ready;
    h.update(); expect(h.memory().bytes).toBe(0); h.dispose();
    expect(asked).toBe(1);
    expect(sign.visible).toBe(false);
    expect(geo.drawRange.count).toBe(Infinity);
  });
  it('gives several halls their own ranges in one mesh', () => {
    const g2 = buildBayfront(atlas, new Network(), 4, () => 0);
    let q = g2.next(); while (!q.done) q = g2.next();
    const b = q.value.build, c = b.chunks.get('concourse')!;
    const halls = marksOf(b); halls.length = 0;
    const one = new Marks(b, { id: 'one', manifest: 'one.json' }), two = new Marks(b, { id: 'two', manifest: 'two.json' });
    one.ranges.push({ buf: c.o, i0: 0, i1: 30, glass: false }); two.ranges.push({ buf: c.o, i0: 30, i1: 90, glass: false });
    const first = c.o.idx.data[0];
    finishMarks(b);
    const s1 = one.splits.get('concourse/o')!, s2 = two.splits.get('concourse/o')!;
    expect([s2.from, s2.to, s1.to]).toEqual([s1.kept, s1.from, s1.total]);
    expect(c.o.idx.data[s1.from]).toBe(first);
  });
  it('builds its materials from the manifest alone', () => {
    const sh = makeShared({ albedo: null, normal: null } as unknown as SurfaceSet), t = new THREE.Texture();
    const man = manifest(X), u = bakedUniforms(t, t, t, { gloss: 1.5 });
    expect(u.uBkTune2.value.x).toBe(1.5);
    for (const m of [bakedMaterial(sh, man, u, 0), bakedGlass(sh, man, u, 0), stepMaterial(sh, man, u)]) {
      const s = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
      m.onBeforeCompile(s as never, {} as never);
      expect(s.fragmentShader).toContain('vec3(-8.000, -15.000, -50.000)');
      expect(s.fragmentShader).not.toMatch(/NaN|undefined|tBump\.|vWear/);
      expect(s.vertexShader).not.toMatch(/aLight|aWear|vWear/);
    }
    const other = { ...man, boxes: [[-9, -15, -50, 8, -11, 50]] as BakedManifest['boxes'] };
    expect(bakedMaterial(sh, other, u, 0).customProgramCacheKey()).not.toBe(bakedMaterial(sh, man, u, 0).customProgramCacheKey());
  });
  it('measures the memory it holds', () => {
    const t = new THREE.DataTexture(new Uint8Array(64), 4, 4);
    expect(textureMemory(t)).toBe(64);
    expect(geometryMemory(new THREE.PlaneGeometry(1, 1))).toBe(4 * 32 + 12);
  });
});
