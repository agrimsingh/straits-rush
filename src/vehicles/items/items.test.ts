import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { trailOffset } from '../../sim/items/geometry';
import { BasicItemFeed, ITEM_KIND, type ItemEnt } from '../core/items';
import { ITEMS } from '../core/catalog';
import { createVehicle } from '../core/vehicle';
import { QUALITY_PRESETS } from '../../core/quality';
import { createEnv } from '../../core/env';
import { Assets } from '../../world/engine/assets';
import { createItemModel, ITEM_MODEL_IDS, itemGeometry, modelKey } from './index';
import live from './live.entity';
import pickups from './pickups.entity';
import { HOVER, ItemWorld, pickupHeight } from './world';

describe('item models', () => {
  it('covers every roster item within budget', () => {
    for (const i of ITEMS) expect(ITEM_MODEL_IDS).toContain(i.id);
    for (const id of ITEM_MODEL_IDS) {
      const hi = itemGeometry(id, 0), lo = itemGeometry(id, 1);
      expect(Math.max(...hi.size.toArray())).toBeCloseTo(id === 'guli' ? 0.6 : id === 'tingkat' ? 1.2 : ITEMS.find((i) => i.id === id)!.sizeM, 2);
      expect(hi.tris).toBeLessThanOrEqual(id === 'sky_toll' ? 3400 : 3000);
      expect(lo.tris).toBeLessThanOrEqual(id === 'sky_toll' ? 900 : 800);
      expect(lo.film).toBeNull();
      expect(Array.from(hi.solid.attributes.position.array).every(Number.isFinite)).toBe(true);
      expect(Array.from(hi.solid.attributes.normal.array).every(Number.isFinite)).toBe(true);
    }
  });
  it('maps aliases and variants', () => {
    expect(modelKey('coin')).toBe('guli');
    expect(modelKey('kopi_x3')).toBe('kopi_boost#3');
    expect(modelKey('itemBox', { double: true })).toBe('tingkat3');
    expect(createItemModel('nope').known).toBe(false);
    const m = createItemModel('sky_toll');
    m.update(0.1, 1, { phase: 'windup' });
    expect(m.object.userData.perfLayer).toBe('vehicles');
    m.dispose();
  });
  it('claims pickup and item entity types', () => {
    expect(pickups.types).toEqual(['coin', 'guli', 'itemBox', 'tingkat']);
    for (const k of Object.keys(ITEM_KIND)) expect(live.types).toContain(k);
  });
});

describe('item world', () => {
  it('stands pickups on the road and leaves airborne ones hovering', () => {
    expect(pickupHeight('tingkat', 4, 4, 0.6).centre).toBeCloseTo(4.6);
    expect(pickupHeight('tingkat', 5, 4, 0.6).centre).toBeCloseTo(4.6);
    expect(pickupHeight('tingkat', 5, 4).centre).toBeCloseTo(4 + HOVER.tingkat);
    expect(pickupHeight('guli', 9, 4, 0.3)).toMatchObject({ solid: false });
    const w = new ItemWorld({ env: {}, feed: new BasicItemFeed(1), view: () => undefined, ground: () => 0, site: (p) => ({ normal: { x: 0, y: 1, z: 0 }, heading: 0, air: p.x > 0 }) });
    const cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500); cam.position.set(0, 3, 8); cam.lookAt(0, 0, 0);
    const a = w.addPickup(1, 'guli', { x: -2, y: 1, z: 0 }), b = w.addPickup(2, 'guli', { x: 2, y: 1, z: 0 });
    w.update(0.016, 1, cam);
    expect(a.pos.y).toBeCloseTo(0.3, 1);
    expect(b.pos.y).toBeGreaterThan(0.7);
    expect(w.root.getObjectByName('item-ground')!.visible).toBe(true);
    w.dispose();
  });
  it('keeps the denser pickup models within a raised budget', () => {
    for (const k of ['guli', 'tingkat', 'tingkat3']) {
      expect(itemGeometry(k, 0).tris).toBeLessThanOrEqual(3000);
      expect(itemGeometry(k, 1).tris).toBeLessThanOrEqual(800);
      expect(itemGeometry(k, 0, true).tris).toBeLessThanOrEqual(8000);
    }
  });
  it('animates pickups, entities and kart effects', async () => {
    const feed = new BasicItemFeed(2), bursts: string[] = [];
    const v = await createVehicle({ renderer: null, assets: new Assets(), quality: QUALITY_PRESETS.medium, env: createEnv(), studio: true }, { kartId: 'proxy', racerId: 'proxy' });
    v.step(0.016);
    const w = new ItemWorld({ env: {}, feed, view: (i) => (i === 0 ? v : undefined), ground: () => 0, burst: (n) => bursts.push(n) });
    const cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500); cam.position.set(0, 3, 8); cam.lookAt(0, 0, 0);
    w.addPickup(1, 'guli', { x: -2, y: 0, z: 0 }); w.addPickup(2, 'tingkat', { x: 2, y: 1, z: 0 });
    w.update(0.016, 0, cam);
    expect(w.stats().instances).toBe(2);
    w.setPickup(1, false, 0); w.setPickup(2, false, 0);
    w.setPickup(2, true);
    w.update(0.016, 0.1, cam);
    expect(bursts).toEqual(['guli_collect', 'tingkat_collect', 'tingkat_respawn']);
    let id = 10;
    for (const [item, kind] of Object.entries(ITEM_KIND)) {
      const e: ItemEnt = { id: id++, item, kind, phase: kind === 'trap' || kind === 'blast' ? 'lob' : 'fly', owner: 0, target: -1, pos: { x: 0, y: 1, z: -3 }, vel: { x: 0, y: 0, z: -5 }, heading: 0, radius: 1, age: 1, life: 5, phaseT: 0.8, landing: { x: 0, y: 0, z: -20 }, anchor: { x: 0, y: 1, z: 0 }, bounces: 0 };
      feed.entities.push(e);
    }
    Object.assign(feed.karts[0], { held: 'takraw_ball', heldCount: 3, effects: [{ kind: 'invincible', time: 5, total: 7, count: 0 }, { kind: 'guard', time: 3, total: 4, count: 3 }] });
    w.update(0.016, 0.2, cam);
    expect(w.entity(12)!.pos.z).toBe(-20);
    // The followed kart keeps its charges beside the bumper, in frame.
    expect(w.held(0, 2)!.z).toBeLessThan(2.5);
    expect(Math.abs(w.held(0, 1)!.x)).toBeGreaterThan(0.5);
    w.focus = 1;
    w.update(0.016, 0.25, cam);
    const o = trailOffset('takraw_ball', 2, 3);
    expect(w.held(0, 2)!.z).toBeCloseTo(-o.forward, 1);
    expect(w.held(0, 2)!.x).toBeCloseTo(0, 1);
    w.focus = 0;
    for (const e of feed.entities) e.phase = e.kind === 'trap' ? 'rest' : 'windup';
    w.update(0.016, 0.3, cam);
    feed.entities.length = 0;
    w.update(0.016, 0.4, cam);
    expect(w.entity(12)).toBeDefined();
    for (let i = 0; i < 20; i++) w.update(0.1, 0.5 + i / 10, cam);
    expect(w.entity(12)).toBeUndefined();
    w.dispose();
  });
});

describe('live items on the road', () => {
  it('rests traps and trailed charges on the road over a ground shadow', async () => {
    const feed = new BasicItemFeed(1);
    const v = await createVehicle({ renderer: null, assets: new Assets(), quality: QUALITY_PRESETS.medium, env: createEnv(), studio: true }, { kartId: 'proxy', racerId: 'proxy' });
    v.step(0.016);
    const w = new ItemWorld({ env: {}, feed, view: (i) => (i === 0 ? v : undefined), ground: () => 0 });
    const cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500); cam.position.set(0, 3, 8); cam.lookAt(0, 0, 0);
    feed.entities.push({ id: 1, item: 'durian_trap', kind: 'trap', phase: 'rest', owner: 0, target: -1, pos: { x: 2, y: 0.45, z: -4 }, vel: { x: 0, y: 0, z: 0 }, heading: 0, radius: 0.8, age: 3, life: 30, phaseT: 0, landing: null, anchor: null, bounces: 0 });
    Object.assign(feed.karts[0], { held: 'takraw_ball', heldCount: 1 });
    for (let i = 0; i < 20; i++) w.update(0.016, i / 60, cam);
    const low = (k: string) => -itemGeometry(k, 0).solid.boundingBox!.min.y;
    expect(Math.abs(w.entity(1)!.pos.y - low('durian_trap'))).toBeLessThan(0.05);
    expect(w.held(0, 0)!.y).toBeCloseTo(low('takraw_ball') * (0.56 / 0.8), 2);
    const ground = w.root.getObjectByName('item-ground') as THREE.InstancedMesh;
    expect(ground.count).toBe(2);
    expect((w.root.getObjectByName('takraw_ball') as THREE.Mesh).castShadow).toBe(false);
    w.dispose();
  });
  it('keeps the denser live models within a raised budget', () => {
    for (const k of ['takraw_ball', 'durian_trap']) expect(itemGeometry(k, 0, true).tris).toBeLessThanOrEqual(8000);
  });
});
