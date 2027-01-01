import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { createEnv } from '../../core/env';
import type { Ui } from '../../ui/core/types';
import { hasModel, makeTurntable } from '../../ui/brand/vehicleArt';
import { KARTS, RACERS } from '../../vehicles/core/catalog';
import { BasicItemFeed } from '../../vehicles/core/items';
import { RescueDirector, type Carry } from '../../vehicles/recovery/director';
import { scriptCarry } from '../../vehicles/recovery/script';
import { setPhone } from '../mode';
import { DB, KB, POSES, STRIDE, type DriverMeta, type ItemMeta, type KartMeta, type MeshHead, type Pack, type SkipMeta } from './format';
import { Fx } from './fx';
import { PhoneItems, clearOfLead, heldLayout } from './items';
import { LightRig, makeRig } from './light';
import { makeShared } from './material';
import { Library, models, readPack, type Model } from './models';
import { KART_IDS, NEAR_RIVALS, RACER_IDS, liveryOf, pickIds, resolveKart, resolveRacer, rivalEmphasis, rivalLod } from './roster';
import { PhoneSkip, skipGeometry } from './skip';
import { standInKart } from './standin';
import { PhoneVehicle, PoseMix } from './vehicle';

afterEach(() => setPhone(false));

/** A pack holding one triangle per part. */
function fakePack(meta: any, lods = 2): Pack {
  const chunks: number[] = [];
  const lane = (b: Uint8Array, n: number, s: number) => { const o = chunks.length; for (let l = 0; l < s; l++) { let p = 0; for (let i = 0; i < n; i++) { chunks.push((b[i * s + l] - p) & 255); p = b[i * s + l]; } } while (chunks.length % 4) chunks.push(0); return o; };
  const poses = new Float32Array(POSES.length * DB.count * 7);
  for (let i = 0; i < poses.length; i += 7) { poses[i + 3] = 1; poses[i + 5] = Math.floor(i / (DB.count * 7)) * 0.01; }
  if (meta.kind === 'driver') { meta.poses = 0; chunks.push(...new Uint8Array(poses.buffer)); }
  const heads: MeshHead[] = [];
  for (let l = 0; l < lods; l++) {
    const v = lane(new Uint8Array(3 * STRIDE), 3, STRIDE), i = chunks.length;
    chunks.push(0, 1, 1, 0, 0, 0, 0, 0);
    heads.push({ verts: 3, indices: 3, stowed: 3, origin: [0, 0, 0], scale: 1, v, i });
  }
  return { head: { models: [{ meta, lods: heads }] }, buf: Uint8Array.from(chunks).buffer, base: 0 };
}
const kartMeta: KartMeta = { kind: 'kart', id: 'quayside', anchors: { exhausts: [[0, 0.3, 1]], wheels: [[-0.6, 0, -0.6], [0.6, 0, -0.6], [-0.6, 0, 0.6], [0.6, 0, 0.6]], wheelRadius: 0.24, liftPoints: [], headlights: [], taillights: [] }, wheels: [[-0.6, 0.24, -0.6], [0.6, 0.24, -0.6], [-0.6, 0.24, 0.6], [0.6, 0.24, 0.6]], maxSteer: 0.36, gain: 1, top: [0.36, 1.8, 0.3], mount: [0.28, 0.5, 0.7] };
const shared = () => makeShared(makeRig());
const vehicle = () => new PhoneVehicle(0, 'mika', 'quayside', liveryOf('quayside', 'mika'), models(fakePack(kartMeta))[0] as Model<KartMeta>,
  models(fakePack({ kind: 'driver', id: 'mika', pivots: Array.from({ length: DB.count }, () => [0, 0.5, 0]), poses: 0, energy: 1, kindOf: 'biped' }))[0] as Model<DriverMeta>, shared(), [1, 2]);
const bone = (v: PhoneVehicle, b: number) => Array.from(v.mat.uniforms.uBones.value.subarray(b * 12, b * 12 + 12));

describe('phone karts', () => {
  it('offers every racer and kart', () => {
    expect(RACER_IDS.length).toBe(RACERS.length);
    expect(KART_IDS.length).toBe(KARTS.length);
    expect(KART_IDS).toContain(resolveKart('nope', 3));
    expect(resolveRacer('kilo')).toBe('kilo');
    expect(pickIds({ id: 11, racerId: 'mika', kartId: 'x' }, false).racerId).toBe(RACERS[11].id);
    expect(liveryOf('breezeblock', 'mika').secondary).toBe('#E4E0D6');
  });

  it('limits rivals at middle detail', () => {
    expect(rivalLod(0, 10, 2)).toBe(1);
    expect(rivalLod(NEAR_RIVALS, 5, 1)).toBe(2);
    expect(rivalLod(0, 60, 1)).toBe(2);
  });

  it('fades pickups over or in front of the followed kart', () => {
      expect(clearOfLead(6, 6, 0, 6)).toBeLessThan(0.2);
      expect(clearOfLead(4, 4, 0.2, 6)).toBeLessThan(0.2);
      expect(clearOfLead(6.5, 6, 2.5, 6)).toBe(1);
      expect(clearOfLead(9, 9, 0, 6)).toBe(1);
      expect(clearOfLead(6, 6, 0, 6, 1, true)).toBeCloseTo(0.3);
  });

  it('lifts rivals after dark', () => {
    expect(rivalEmphasis(0, 40)).toBe(0);
    expect(rivalEmphasis(1, 40)).toBeGreaterThan(rivalEmphasis(1, 8));
    const v = vehicle(); v.emphasis = 0.8; v.pose(0);
    expect(v.mat.uniforms.uInst.value.w).toBeCloseTo(-0.8);
  });

  it('spins and steers wheels, leans and opens the glider', () => {
    const v = vehicle(), rest = bone(v, KB.wheel + 2);
    Object.assign(v.drive.input, { speed: 10, steer: 1, yawRate: 1 });
    for (let i = 0; i < 30; i++) v.step(1 / 60);
    expect(bone(v, KB.wheel + 2)).not.toEqual(rest);
    expect(Math.abs(bone(v, KB.hub)[2])).toBeGreaterThan(0.1);
    expect(Math.abs(bone(v, KB.chassis)[1])).toBeGreaterThan(0.001);
    const stowed = bone(v, KB.wing)[0];
    Object.assign(v.drive.input, { mode: 'glide', airborne: true });
    for (let i = 0; i < 60; i++) v.step(1 / 60);
    expect(Math.abs(bone(v, KB.wing)[0])).toBeGreaterThan(Math.abs(stowed) + 0.5);
    v.dispose();
  });

  it('blends poses', () => {
    const t = new Float32Array(POSES.length * DB.count * 7);
    for (let i = 0; i < t.length; i += 7) { t[i + 3] = 1; t[i + 4] = i >= DB.count * 7 ? 1 : 0; }
    const m = new PoseMix(t); m.mix('left', 0.5);
    expect(m.out[4]).toBeCloseTo(0.5);
  });

  it('draws pickups and live items in batches', () => {
    const feed = new BasicItemFeed(1), sh = shared(), fx = new Fx(sh), v = vehicle();
    const ms = ['guli', 'tingkat', 'takraw_ball'].map((id) => models(fakePack({ kind: 'item', id, size: [1, 1, 1], drop: 0.5, radius: 0.4, half: 0.5, morph: 0 }, 1))[0] as Model<ItemMeta>);
    const it = new PhoneItems({ feed, views: [v], focus: 0, ground: () => ({ y: 0 }), site: () => ({ heading: 0, air: false }), shared: () => false }, ms, sh, fx);
    const cam = new THREE.PerspectiveCamera(60, 2, 0.1, 500); cam.position.set(0, 2, 6); cam.lookAt(0, 0, -10);
    const e = { id: 1, type: 'itemBox', pos: { x: 2, y: 0, z: -10 }, active: true, alive: true, data: {} } as any;
    it.track(e); it.track({ ...e, id: 2, type: 'coin' });
    feed.entities.push({ id: 9, item: 'takraw_ball', kind: 'shot', phase: 'fly', owner: 0, target: -1, pos: { x: 0, y: 0.4, z: -8 }, vel: { x: 0, y: 0, z: -30 }, heading: 0, radius: 0.5, age: 1, life: 5, phaseT: 0, landing: null, anchor: null, bounces: 0 });
    it.update(1 / 60, 0, cam, 1, 0, 0);
    expect(it.stats().draws).toBe(3);
    expect(fx.count).toBeGreaterThan(0);
    expect(it.entity(9)?.visible).toBe(true);
    feed.entities.length = 0; e.active = false;
    for (let i = 0; i < 40; i++) { fx.begin(); it.update(1 / 60, i / 60, cam, 1, 0, 0); fx.step(1 / 60); }
    expect(it.stats().draws).toBe(1);
    expect(heldLayout(false, 0, 1, 0.8, { forward: 0, left: 0, height: 0 })).toBeCloseTo(0.7);
    it.dispose(); fx.dispose();
  });

  it('stages a rescue with the light tug', () => {
    setPhone(true);
    const sh = shared(), fx = new Fx(sh), v = vehicle();
    const meta: SkipMeta = { kind: 'skip', id: 'skip', rest: Array.from({ length: 13 }, (_, i) => [i % 2 ? 0.1 : -0.1, -0.4, 0.1]), rotors: [[0.7, 0.2, 0.4]], rotorR: 0.2, beacon: [0, 0.5, 0], hullZ: 0, swivelY: -0.4 };
    const d = new RescueDirector({ max: 1, range: 50, ground: () => 0, burst() {}, model: () => { const t = new PhoneSkip(meta, skipGeometry(models(fakePack(meta, 1))[0] as Model<SkipMeta>), sh, fx); expect((t as any).mat.uniforms.uInst.value.w).toBe(0); return t; } });
    const cam = new THREE.Vector3(0, 2, 5);
    let carried = false;
    for (let k = 0; k < 400; k++) {
      const t = k / 60, live = t < 2;
      v.basePos.y = live ? scriptCarry(t, {} as Carry) : 0; v.step(1 / 60);
      fx.begin();
      d.update(1 / 60, cam, [v], 0, (_i, o) => { if (!live) return null; scriptCarry(t, o); return o; });
      carried ||= v.carry.active;
    }
    expect(carried).toBe(true);
    expect(d.live).toBe(0);
    d.dispose();
  });

  it('follows scene lights', () => {
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(10, 10, 0); scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x444444, 1));
    const rig = new LightRig();
    rig.update({ scene, env: createEnv(12), services: { get: () => undefined, provide() {} }, renderer: { toneMapping: 0 } as any }, 0);
    expect(rig.u.uSunDir.value.x).toBeGreaterThan(0.6);
    expect(rig.u.uSun.value.r).toBeCloseTo(2);
  });

  it('keeps the live menu preview off', () => {
    setPhone(true);
    const ui = { ctx: { params: { raw: new URLSearchParams('live=1') } }, svc: () => ({ available: () => ({ racers: ['mika'], karts: ['quayside'] }) }) } as unknown as Ui;
    expect(hasModel(ui, 'mika', 'quayside')).toBe(false);
    expect(makeTurntable(ui, {} as HTMLCanvasElement)).toBeNull();
  });

  it('survives a missing model', async () => {
    const lib = new Library({ assets: { binary: () => Promise.reject(new Error('gone')), release() {} } as any, renderer: null as any });
    expect(await lib.model('k-none')).toBeNull();
    const v = new PhoneVehicle(0, '', 'quayside', liveryOf('quayside', null), standInKart('quayside'), null, shared(), [0]);
    expect(v.triangles).toBeGreaterThan(50);
    v.dispose();
    await expect(readPack(new ArrayBuffer(16))).rejects.toThrow();
  });

  const dir = 'public/__cursor/assets/phone/karts';
  it.skipIf(!existsSync(dir))('ships a full grid within budget', async () => {
    const load = async (n: string) => { const b = readFileSync(join(dir, n)); return models(await readPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer))[0]; };
    const size = (n: string) => statSync(join(dir, n)).size;
    let hi = 0, mid = 0, lo = 0, bytes = size('items.bin') + size('skip.bin') + size('atlas.ktx2');
    for (const [pre, ids] of [['k', KART_IDS], ['d', RACER_IDS]] as const) {
      let h = 0, m = 0, l = 0, hb = 0;
      for (const id of ids) {
        const a = await load(`${pre}-${id}.bin`), b = await load(`${pre}-${id}-hi.bin`);
        h = Math.max(h, b.lods[0].indices / 3); m = Math.max(m, a.lods[0].indices / 3); l = Math.max(l, a.lods[1].indices / 3);
        bytes += size(`${pre}-${id}.bin`);
        hb = Math.max(hb, size(`${pre}-${id}-hi.bin`) + (b.lods[0].own ? size(`own/${pre}-${id}-col.ktx2`) + size(`own/${pre}-${id}-srf.ktx2`) : 0));
      }
      hi += h; mid += m; lo += l; bytes += hb;
    }
    expect(hi + mid * NEAR_RIVALS + lo * (11 - NEAR_RIVALS)).toBeLessThan(90000);
    expect(bytes).toBeLessThan(5e6);
    const all = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(bin|ktx2)$/.test(f));
    expect(all.reduce((s, f) => s + size(f), 0)).toBeLessThan(20e6);
  });
});
