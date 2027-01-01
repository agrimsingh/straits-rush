import * as THREE from 'three';
import { expect, it } from 'vitest';
import { HeroPrepass } from '../../world/buildings/hero/prepass';
import { drawOrderWanted } from '../draworder.system';
import { DepthPrepass } from '../prepass/prepass';
import { DrawOrder, regroup, type OrderItem } from './order';

const item = (id: number, renderOrder = 0, m: THREE.Material = new THREE.MeshBasicMaterial()): OrderItem => ({ id, groupOrder: 0, renderOrder, material: m, object: new THREE.Object3D() });

it('regroups within a run and leaves fixed items in place', () => {
  const k: Record<number, number> = { 0: 9, 1: 5, 2: 3, 3: 7, 4: 5, 5: 1, 6: 0 };
  const l = [item(0, -1), item(1), item(2), item(3), item(4), item(5), item(6, 1)];
  regroup(l, (i) => k[i.id], false, (i) => i.id !== 2);
  expect(l.map((i) => i.id)).toEqual([0, 5, 2, 1, 4, 3, 6]);
  regroup(l, (i) => k[i.id], true, (i) => i.id !== 2);
  expect(l.map((i) => i.id)).toEqual([0, 3, 2, 1, 4, 5, 6]);
});

it('alternates only above the limit and only in the main pass', () => {
  const scene = new THREE.Scene(), ids = new Map<THREE.Material, number>();
  const src = [0, 1, 2, 3].map((i) => { const x = item(i); ids.set(x.material, i); return x; });
  const list = { opaque: [] as OrderItem[], sort() { list.opaque = [...src]; } };
  const lists = { get: (_s: THREE.Object3D, _d: number) => list };
  let target = 'post.scene';
  const r = { renderLists: lists, getRenderTarget: () => ({ texture: { name: target } }), properties: { get: (m: THREE.Material) => ({ currentProgram: { id: ids.get(m) } }) } };
  const d = new DrawOrder(r as unknown as THREE.WebGLRenderer, scene, () => true, { on: 4, off: 3 });
  const draw = () => { lists.get(scene, 0).sort(); return list.opaque.map((i) => i.id).join(''); };
  expect([draw(), draw(), draw()]).toEqual(['3210', '0123', '3210']);
  target = 'other'; expect(draw()).toBe('0123');
  target = 'post.scene'; src.length = 2; expect(draw()).toBe('01'); expect(d.stats.active).toBe(false);
  d.dispose();
});

it('stays off on other GPUs and in captures', () => {
  const q = (s = '') => new URLSearchParams(s), vm = 'Apple Paravirtual device';
  expect(drawOrderWanted(q(), false, vm)).toBe(true);
  expect(drawOrderWanted(q(), false, 'Apple M4')).toBe(false);
  expect(drawOrderWanted(q('draworder=1'), false, 'Apple M4')).toBe(true);
  expect(drawOrderWanted(q('draworder=0'), false, vm)).toBe(false);
  expect(drawOrderWanted(q(), true, vm)).toBe(false);
});

it('keeps both depth prepasses ahead of every other draw', () => {
  const hero = new HeroPrepass(), scene = new DepthPrepass(), ids = new Map<THREE.Material, number>();
  const pre = [hero.carrier, scene.carrier].map((c, i) => ({ id: 100 + i, groupOrder: 0, renderOrder: c.renderOrder, material: c.material as THREE.Material, object: c }));
  const list = [...pre, item(0), item(1), item(2)];
  list.forEach((x, i) => ids.set(x.material, i));
  const r = { renderLists: { get() {} }, properties: { get: (m: THREE.Material) => ({ currentProgram: { id: ids.get(m) } }) } };
  const d = new DrawOrder(r as unknown as THREE.WebGLRenderer, new THREE.Scene(), () => true, { on: 1, off: 1 });
  d.apply(list); expect(list.map((i) => i.id)).toEqual([100, 101, 2, 1, 0]);
  d.apply(list); expect(list.map((i) => i.id)).toEqual([100, 101, 0, 1, 2]);
});
