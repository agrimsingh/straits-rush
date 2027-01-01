import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SwapGate } from './swapGate';

const flush = () => new Promise((r) => setTimeout(r, 0));
function setup() {
  const root = new THREE.Group(), a = new THREE.Group(), b = new THREE.Group(), c = new THREE.Group();
  root.add(a);
  const jobs: (() => void)[] = [];
  const gate = new SwapGate(root, () => new Promise<void>((r) => jobs.push(r)));
  const show = (x: THREE.Object3D) => { for (const k of root.children) k.visible = k === x; };
  const finish = async () => { await flush(); jobs.splice(0).forEach((f) => f()); await flush(); };
  return { root, a, b, c, gate, show, finish };
}

describe('SwapGate', () => {
  it('keeps the old level until the new one is warm', async () => {
    const { root, a, b, gate, show, finish } = setup();
    root.add(b); show(b); gate.check();
    expect([a.visible, b.visible]).toEqual([true, false]);
    show(b); gate.check();
    await finish();
    expect([a.visible, b.visible]).toEqual([false, true]);
    expect(Object.getOwnPropertyDescriptor(b, 'visible')!.writable).toBe(true);
  });
  it('respects a change of mind', async () => {
    const { root, a, b, gate, show, finish } = setup();
    root.add(b); show(b); gate.check();
    show(a); gate.check();
    await finish();
    expect([a.visible, b.visible]).toEqual([true, false]);
  });
  it('ignores render passes that hide and restore', async () => {
    const { root, a, b, gate, show, finish } = setup();
    root.add(b); show(b); gate.check();
    a.visible = false; a.visible = true;
    await flush();
    expect(gate.holding).toBe(true);
    await finish();
    expect([a.visible, b.visible]).toEqual([false, true]);
  });
  it('does not hold additions or warm levels', async () => {
    const { root, a, b, c, gate, show, finish } = setup();
    root.add(b); gate.check();
    expect([a.visible, b.visible]).toEqual([true, true]);
    c.visible = false; root.add(c);
    await finish();
    show(c); gate.check();
    expect(gate.holding).toBe(false);
    expect(c.visible).toBe(true);
  });
  it('applies the swap when disposed', () => {
    const { root, a, b, gate, show } = setup();
    root.add(b); show(b); gate.check();
    gate.dispose();
    expect([a.visible, b.visible]).toEqual([false, true]);
  });
});
