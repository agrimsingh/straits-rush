import { describe, expect, it } from 'vitest';
import { gaitRows, sampleBone } from '../../world/crowds/people/anim';
import { bakeAnim } from '../../world/crowds/people/clips';
import { makeLook } from '../../world/crowds/people/looks';
import { P as PART } from '../../world/crowds/people/parts';
import { add, BIND, Pose, qrot, qy, type Q4, type V3 } from '../../world/crowds/people/rig';
import { decodeAnyMesh, encodePacked, isPacked } from '../shared/codec';
import { encodeMesh, HELPER, MAT, TINT, type CharacterDef, type CharacterPart, type CharMesh } from '../shared/format';
import { INST, type SeamHost } from '../shared/seam';
import { assigner } from './assign';
import { buildLevel, F_PHOTO, VW } from './build';
import { createNearLayer } from './index';
import { loadSet, parseSet } from './loader';
import { matchLook, tintInto } from './match';
import { carryPoint, NBONES, newDrive, POSE_SIZE, PoseSolver } from './pose';
import { builtinProp, GRIP, PROP_KINDS, propOf } from './props';
import { Secondary } from './secondary';
import { measureCut, standInLook } from './standin';
import { stitch } from './stitch';
import { TextureBank } from './textures';

const tri = (bone = 0): CharMesh => ({
  count: 3, position: new Float32Array([0, 1, 0, 0.1, 1, 0, 0, 1.1, 0]), normal: new Int8Array([0, 0, -127, 0, 0, 0, -127, 0, 60, 0, -110, 0]),
  uv: new Float32Array([0, 1, 1, 1, 0, 0]), joints: new Uint8Array([bone, 0, 0, 0, bone, 0, 0, 0, bone, 0, 0, 0]),
  weights: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]), info: new Uint8Array([MAT.skin, TINT.skin, 0, 9, MAT.skin, 1, 0, 0, MAT.skin, 1, 128, 0]), index: new Uint32Array([0, 2, 1]),
});
const at = (P: Float32Array, b: number, p: readonly number[]) => { const o = [0, 0, 0]; carryPoint(P, b, p[0]!, p[1]!, p[2]!, o); return o; };
const near = (a: readonly number[], b: readonly number[], e = 1e-3) => a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(e));
const def = (o: Partial<CharacterDef> = {}): CharacterDef => ({ id: 'a', parts: [], sex: 'm', age: 'adult', group: 'cn', outfits: ['office'], ...o });

describe('character runtime', () => {
  it('round-trips the compressed mesh', async () => {
    const m = builtinProp('umbrella').mesh, z = await encodePacked(m);
    expect(isPacked(z)).toBe(true);
    const r = await decodeAnyMesh(z);
    expect(r.count).toBe(m.count);
    expect([...r.index]).toEqual([...m.index]);
    expect([...r.info]).toEqual([...m.info]);
    expect([...r.joints]).toEqual([...m.joints]);
    near([...r.position], [...m.position], 1e-4);
    near([...r.normal], [...m.normal], 4);
    expect((await decodeAnyMesh(encodeMesh(tri()))).count).toBe(3);
    await expect(decodeAnyMesh(new ArrayBuffer(32))).rejects.toThrow();
  });

  it('merges parts into one stream', () => {
    const part: CharacterPart = { id: 'p', slot: 'body', lods: {} }, place = { layer: 2, u0: 0.5, v0: 0, su: 0.5, sv: 0.5 };
    const b = buildLevel([{ mesh: tri(), part, tex: { albedo: '' }, at: place }, { mesh: tri(HELPER.hair), part, tex: { albedo: '', alphaTest: 0.5 }, at: place }]);
    expect(b.count).toBe(6); expect(b.tris).toBe(2);
    expect([...b.index]).toEqual([0, 2, 1, 3, 5, 4]);
    expect(b.helpers).toBe(1 << (HELPER.hair - 22));
    expect(b.sway).toBe(true);
    expect(b.verts[8]! >>> 16).toBe(2);
    expect(b.verts[4]! & 0xffff).toBe(32768);
    expect(b.verts[VW * 3 + 9]! & 255).toBe(128);
    for (const k of PROP_KINDS) { const p = builtinProp(k); expect(buildLevel([{ ...p, tex: { albedo: '' }, at: place }]).tris).toBeGreaterThan(4); }
  });

  it('matches looks and leaves the rest alone', () => {
    const L = { ...makeLook(7, 0, 0), female: false, group: 'cn', outfit: 'office', gait: 0, mask: 0 } as ReturnType<typeof makeLook>;
    expect(matchLook([def({ sex: 'f' }), def({ outfits: ['smart'] }), def()], L)).toBe(2);
    expect(matchLook([def({ age: 'senior' }), def({ outfits: ['worker'] }), def({ tags: ['avatar'] })], L)).toBe(-1);
    expect(matchLook([def({ outfits: ['worker'] })], L, true)).toBe(0);
    const F = { ...L, female: true, outfit: 'modest' as const, mask: 1 << PART.scarf };
    expect(matchLook([def({ sex: 'f', outfits: ['*'] })], F)).toBe(-1);
    expect(matchLook([def({ sex: 'f', outfits: ['modest'] })], F)).toBe(0);
    const t = new Float32Array(24);
    tintInto(t, { skin: 0x808080, top: 0x404040 }, { skin: '#ffffff' }, true);
    expect(t[TINT.skin * 3]).toBe(1.5); expect(t[TINT.top * 3]).toBe(1);
  });

  it('assigns streamed characters from the manifest alone', () => {
    const part: CharacterPart = { id: 'p', slot: 'full', lods: {}, tintBase: { top: '#808080' } };
    const characters = [def({ id: 'x', group: 'in', recolor: true, parts: ['p'] }), def({ id: 'y', outfits: ['smart'], recolor: true, parts: ['p'], colors: { top: '#808080' } })];
    const L = { ...makeLook(7, 0, 0), female: false, group: 'cn', outfit: 'office', gait: 0, mask: 0, fan: 0, top: 0x404040 } as unknown as ReturnType<typeof makeLook>;
    const a = assigner({ characters, parts: [part] }).assign(L)!;
    expect(a.id).toBe('y');
    expect(assigner({ characters, parts: [part] }).assign({ ...L })).toEqual(a);
    const z = assigner({ characters, parts: [part] }), w = z.dress(L)!;
    expect(w.top).toBe(a.colors.top);
    expect(z.assign(w)).toEqual(a);
    expect(assigner({ characters, parts: [part] }).assign({ ...L, outfit: 'worker' })).toBeNull();
  });

  it('reuses released texture space and maps utensil props', () => {
    const bank = new TextureBank(64, 1, 32), img = { w: 64, h: 64, data: new Uint8Array(64 * 64 * 4) };
    const d = { albedo: img, normal: null, orm: null }, s = bank.add({ albedo: '' }, d)!;
    expect(bank.add({ albedo: '' }, d)).toBeNull();
    bank.release(s);
    expect(bank.fill).toBe(0);
    expect(bank.add({ albedo: '' }, d)).not.toBeNull();
    expect([0, 1, 2, 3, 4, 5, 6, 7, 99].map(propOf)).toEqual([null, 'phone', 'cup', 'chopsticks', 'spoon', 'cleaver', 'ladle', 'cloth', null]);
    expect(GRIP.cleaver).toBe(1);
    const b = buildLevel([{ mesh: tri(), part: { id: 'p', slot: 'full', lods: {} }, tex: { albedo: '', photo: true }, at: { layer: 0, u0: 0, v0: 0, su: 1, sv: 1 } }]);
    expect((b.verts[8]! >> 8) & F_PHOTO).toBe(F_PHOTO);
  });

  it('solves poses like the crowd renderer', () => {
    const bank = bakeAnim(), s = new PoseSolver(bank), A = new Float32Array(INST), P = new Float32Array(POSE_SIZE);
    gaitRows(bank, 'walk', 0.3, 1.3, A, 8); A[11] = 1; A[26] = 1;
    s.solve(A, 0, P);
    for (const b of [0, 4, 7, 13, 17]) {
      const q = sampleBone(bank, A.subarray(8), b, bank.quats) as Q4, t = sampleBone(bank, A.subarray(8), b) as V3;
      near(at(P, b, BIND[b]!), add(qrot(q, BIND[b]!), t), 3e-3);
    }
    const foot = at(P, 13, BIND[13]!);
    A[30] = 0.05; s.solve(A, 0, P);
    near(at(P, 13, BIND[13]!), [foot[0]! + 0.05, foot[1]!, foot[2]!]);
    s.helpers(P, 0x3fff, { ...newDrive(), curlR: 1, blink: 1 });
    expect(P.every(Number.isFinite)).toBe(true);
  });

  it('takes authored poses and rigs', () => {
    const s = new PoseSolver(null), P = new Float32Array(POSE_SIZE), pose = new Pose();
    s.fromPose(pose, P); near(at(P, 10, BIND[10]!), BIND[10]!);
    const piv = Array.from({ length: NBONES }, (_, i) => BIND[i] ?? [0, 1.6, 0]);
    const q = piv.map(() => qy(Math.PI / 2)), p = piv.map((v) => [v[0]! + 1, v[1]!, v[2]!]);
    expect(s.fromRig(q, p, piv, P)).toBe(NBONES);
    near(at(P, 35, [0, 1.6, -1]), [0, 1.6, 0]);
  });

  it('keeps secondary motion bounded', () => {
    const s = new PoseSolver(null), P = new Float32Array(POSE_SIZE), sec = new Secondary(0.2);
    s.fromPose(new Pose(), P);
    for (let i = 0; i < 200; i++) sec.update(P, Math.sin(i * 0.3) * 0.2, 0, i * 0.05, 0, 1, i / 30, 1 / 30, 3, 1);
    for (const v of sec.sway) expect(Math.abs(v)).toBeLessThanOrEqual(0.0401);
  });

  it('dresses the crowd figure like its character', () => {
    const L = makeLook(7, 0, 0), c = def({ colors: { top: '#c3ccd6', bottom: '#2f3440' } });
    const w = standInLook(c, { ...L, mask: L.mask | (1 << PART.pack) }, { sleeve: 1, legs: 1, hair: 1.3 })!;
    expect([w.top, w.bottom, w.sleeve, w.legs, w.scale]).toEqual([0xc3ccd6, 0x2f3440, 1, 1, L.scale]);
    expect(w.mask & (1 << PART.pack)).toBe(0);
    expect(w.hairLen).toBeGreaterThan(0.5);
    expect(standInLook(def(), L, null)).toBeNull();
    expect(measureCut([tri()]).sleeve).toBe(0);
    expect(matchLook([c], L, true, () => true)).toBe(-1);
  });

  it('bridges cracks between cloth borders', () => {
    const m: CharMesh = { count: 6, position: new Float32Array([0, 1, 0, 0.1, 1, 0, 0.05, 0.9, 0, 0.01, 1.004, 0, 0.11, 1.004, 0, 0.06, 1.1, 0]),
      normal: new Int8Array(24), uv: new Float32Array(12), joints: new Uint8Array(24), weights: new Uint8Array(24), info: new Uint8Array(24), index: new Uint32Array([0, 1, 2, 4, 3, 5]) };
    for (let i = 0; i < 6; i++) { m.info[i * 4] = MAT.cloth; m.normal[i * 4 + 2] = -127; m.weights[i * 4] = 255; }
    const s = stitch(m);
    expect(s.index.length).toBeGreaterThan(6);
    expect(s.index.every((i) => i < s.count)).toBe(true);
  });

  it('falls back quietly', async () => {
    expect(parseSet({ format: 'x' })).toBeNull();
    expect(await loadSet('../x')).toBeNull();
    const host = (q: string) => ({ ctx: { params: { raw: new URLSearchParams(q), manual: true } } }) as unknown as SeamHost;
    expect(await createNearLayer(host('charset=0'))).toBeNull();
  });
});
