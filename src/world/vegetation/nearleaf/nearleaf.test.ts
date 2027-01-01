import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { NearGate } from './gate';
import { depthAlong, FAR, gatherCrown, NEAR, readCrown, rng, skeleton, STRIDE, template, trimWood, woodRange, type Geo } from './clusters';
import { coverage, crownExtent, frontToBack, pickTrees, type Candidate } from './pick';

/** Straight tubes from `a` to `b`, with the ring layout of a grown tree's wood. */
function woodwork() {
  const pos: number[] = [], index: number[] = [];
  const tube = (a: number[], b: number[], r: number, rings: number, sides: number) => {
    const v0 = pos.length / 3;
    for (let i = 0; i < rings; i++) for (let s = 0; s < sides; s++) {
      const t = i / (rings - 1), q = (s / (sides - 1)) * 6.2832;
      pos.push(a[0] + (b[0] - a[0]) * t + Math.cos(q) * r, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + Math.sin(q) * r);
      if (i < rings - 1 && s < sides - 1) { const v = v0 + i * sides + s; index.push(v, v + 1, v + sides, v + sides, v + 1, v + sides + 1); }
    }
  };
  tube([0, 0, 0], [0, 6, 0], 0.5, 12, 13);
  for (let l = 0; l < 3; l++) {
    const t = l * 2.1, end = [Math.cos(t) * 3, 11, Math.sin(t) * 3];
    tube([0, 6, 0], end, 0.25, 10, 9);
    for (let b = 0; b < 3; b++) tube([end[0] * 0.6, 9, end[2] * 0.6], [Math.cos(t + b - 1) * 4, 10 + b * 1.5, Math.sin(t + b - 1) * 4], 0.1, 5, 6);
  }
  tube([0, 10, 0], [0.5, 12.5, 0.5], 0.05, 3, 4);
  tube([0, 3, 0], [8, 3, 0], 0.05, 3, 4);
  return { pos, index };
}

/** A trunk quad, or given wood, and a ball of upright 3×3 cards, laid out like a grown tree. */
function tree(cards = 200, wood = { pos: new Array<number>(12).fill(0), index: [0, 1, 2, 1, 3, 2] }): Geo {
  const w = wood.pos.length / 3, R = rng(7), count = w + cards * 9;
  const position = new Float32Array(count * 3), normal = new Int8Array(count * 4), uv = new Float32Array(count * 2), tint = new Uint8Array(count * 4).fill(128), part = new Uint8Array(count * 4);
  position.set(wood.pos);
  const index = [...wood.index];
  for (let k = 0; k < cards; k++) {
    const a = w + k * 9, t = R() * 6.283, e = R() * 2 - 1, r = 2 + R() * 3, h = R() * 6.283;
    const c = [Math.cos(t) * Math.sqrt(1 - e * e) * r, 10 + e * r, Math.sin(t) * Math.sqrt(1 - e * e) * r];
    const side = [Math.cos(h), 0, -Math.sin(h)], face = [Math.sin(h), 0, Math.cos(h)];
    for (let j = 0; j < 9; j++) {
      const v = a + j, x = (j % 3) - 1, y = Math.floor(j / 3) - 1, bend = 0.24 - 0.2 * (x * x + y * y);
      for (let i = 0; i < 3; i++) { position[v * 3 + i] = c[i] + side[i] * x + (i === 1 ? y : 0) + face[i] * bend; normal[v * 4 + i] = Math.round(((c[i] - (i === 1 ? 10 : 0)) / r) * 127); }
      uv[v * 2] = (x + 1) / 8; uv[v * 2 + 1] = 0.5 + (y + 1) / 8;
      part.set([128, 170, 2, 32], v * 4);
    }
    for (const q of [0, 1, 3, 4]) index.push(a + q, a + q + 1, a + q + 3, a + q + 1, a + q + 4, a + q + 3);
  }
  return { count, tris: index.length / 3, position, normal, uv, tint, part, index: new Uint16Array(index) };
}

describe('near foliage gate', () => {
  it('shows only in races on river-run, also when the race starts first', () => {
    const seen: boolean[] = [], host = { showNear: (on: boolean) => { seen.push(on); return undefined; } };
    const early = new NearGate();
    early.start('river-run'); early.attach(host); early.stop();
    expect(seen).toEqual([true, false]);
    seen.length = 0;
    const menu = new NearGate();
    menu.attach(host);
    expect(seen).toEqual([]);
    menu.start('skyline-glide'); menu.stop(); menu.start('river-run'); menu.stop();
    expect(seen).toEqual([false, false, true, false]);
  });
});

describe('near foliage choice', () => {
  const cam = new PerspectiveCamera(60, 16 / 9, 0.4, 1000);
  cam.updateMatrixWorld();
  const view = { view: cam.matrixWorldInverse.elements, fx: cam.projectionMatrix.elements[0], fy: cam.projectionMatrix.elements[5], margin: 0 };
  const cand = (id: number, cover: number, o: Partial<Candidate> = {}): Candidate => ({ id, cover, far: false, fine: 100, coarse: 40, held: false, heldFine: false, ...o });
  const lim = { trees: 4, fine: 2, budget: 1000, least: 0.01 };

  it('measure how much of the frame a crown covers', () => {
    const at = (x: number, z: number) => coverage(view, x, 0, z, 5, 4);
    expect(at(0, -20)).toBeGreaterThan(at(0, -40) * 3);
    expect(at(0, -20)).toBeLessThan(at(0, -40) * 5);
    expect(at(0, 20)).toBe(0);
    expect(at(60, -20)).toBe(0);
    // A crown beside the camera still reaches into view.
    expect(at(8, -1)).toBeGreaterThan(0.01);
    expect(at(21, -20)).toBeGreaterThan(0);
    expect(at(21, -20)).toBeLessThan(at(0, -20));
    expect(at(0, -2)).toBeGreaterThan(0.7);
  });

  it('take the largest crowns, the largest of them in full', () => {
    const got = pickTrees([cand(1, 0.02), cand(2, 0.2), cand(3, 0.005), cand(4, 0.1), cand(5, 0.05), cand(6, 0.03)], lim);
    expect([...got]).toEqual([[2, false], [4, false], [5, true], [6, true]]);
  });

  it('keep inside the budget and hold on to trees already chosen', () => {
    const list = [cand(1, 0.4), cand(2, 0.3), cand(3, 0.2), cand(4, 0.1)];
    expect([...pickTrees(list, { ...lim, fine: 4, budget: 250 })]).toEqual([[1, false], [2, false], [3, true]]);
    expect(pickTrees([cand(1, 0.1), cand(2, 0.09, { held: true })], { ...lim, trees: 1 }).has(2)).toBe(true);
  });

  it('draw cards from the camera outward', () => {
    const c = readCrown(tree())!, [r, h] = crownExtent(c);
    expect(r).toBeGreaterThan(3); expect(h).toBeGreaterThan(3);
    const order = Array.from(frontToBack(c, c.far, 0, 10, 30, new Int32Array(c.far)));
    expect(new Set(order).size).toBe(c.far);
    const mean = (ks: number[]) => ks.reduce((s, k) => s + c.data[k * STRIDE + 2], 0) / ks.length;
    expect(mean(order.slice(0, 20))).toBeGreaterThan(mean(order.slice(-20)) + 4);
  });
});

describe('near foliage clusters', () => {
  it('read the cards of a grown crown', () => {
    const g = tree(), c = readCrown(g)!;
    expect(c.family).toBe(1);
    expect(c.layer).toBe(128);
    expect(c.wood).toBe(6);
    expect(c.size).toBeCloseTo(2, 3);
    expect(c.n).toBeGreaterThan(100);
    expect(c.far).toBeLessThan(c.n);
    // The recovered centre lies between the card's corners and its domed middle.
    const f = [Math.sin(c.data[12]), 0, Math.cos(c.data[12])];
    let best = 1e9;
    for (let m = 24; m < g.position.length; m += 27) best = Math.min(best, Math.hypot(...[0, 1, 2].map((i) => c.data[i] - (g.position[m + i] - f[i] * 0.24))));
    expect(best).toBeLessThan(1e-3);
    expect(Array.from(c.data).every(Number.isFinite)).toBe(true);
  });

  it('refuse other layouts', () => {
    const g = tree();
    expect(readCrown({ ...g, count: g.count - 1 })).toBeNull();
    expect(woodRange(g.part, g.count, [...g.index, 0, 1, 2])).toBe(-1);
  });

  it('trace more shade under the crown than above it', () => {
    const c = readCrown(tree())!;
    expect(depthAlong(c, 0, 6, 0, 0, 1, 0, 0)).toBeGreaterThan(depthAlong(c, 0, 14, 0, 0, 1, 0, 0) + 0.5);
  });

  it('rank every card once for openings', () => {
    const c = readCrown(tree())!, order = Array.from({ length: c.n }, (_, k) => c.data[k * STRIDE + 25]);
    expect(new Set(order).size).toBe(c.n);
    expect(order.filter((o) => o >= 0.5).length).toBe(c.n / 2);
  });

  it('follow the limbs and branches of the wood', () => {
    const g = tree(300, woodwork()), c = readCrown(g)!, sk = skeleton(g, c.wood);
    expect(sk.limbs.length).toBe(3);
    expect(sk.branches.map((b) => b.limb)).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]);
    expect(sk.limbs[0][27]).toBeCloseTo(3, 3);
    expect(Array.from(c.data).every(Number.isFinite)).toBe(true);
    for (let k = 0; k < c.n; k++) expect(Math.hypot(c.data[k * STRIDE + 29], c.data[k * STRIDE + 30], c.data[k * STRIDE + 31])).toBeCloseTo(1, 3);
    const w = trimWood(c, g.position, g.index, c.wood, 0.8, 0.45);
    // The trunk slims and the twig left without foliage goes.
    expect(w.position[0]).toBeCloseTo(0.4, 4);
    expect(c.wood - w.index.length).toBe(36);
    expect(Math.max(...w.index)).toBeLessThan(w.position.length / 3);
  });

  it('offer given-up cards a place under a raised top lobe', () => {
    const g = tree(400);
    // Lift the upper cards clear of the rest.
    for (let m = 4 + 4; m < g.count; m += 9) if (g.position[m * 3 + 1] > 11) for (let v = m - 4; v < m + 5; v++) g.position[v * 3 + 1] += 6;
    const c = readCrown(g)!, D = c.data;
    let moved = 0;
    for (let k = 0; k < c.n; k++) {
      const o = k * STRIDE;
      if (!D[o + 36]) continue;
      moved++;
      expect(D[o + 25]).toBeLessThan(0.4);
      expect(D[o + 34]).toBeGreaterThan(c.base);
      expect(D[o + 34]).toBeLessThan(c.top);
    }
    expect(moved).toBeGreaterThan(20);
    expect(Array.from(D).every(Number.isFinite)).toBe(true);
  });

  it('gather a crown of many small sprays into larger cards', () => {
    const R = rng(3), n = 1500, w = 10, count = w + n * 4;
    const position = new Float32Array(count * 3), normal = new Int8Array(count * 4), uv = new Float32Array(count * 2), tint = new Uint8Array(count * 4).fill(150), part = new Uint8Array(count * 4);
    // A trunk strip and one bare spike.
    position.set([0, 0, 0, 1, 0, 0, 0, 3, 0, 1, 3, 0, 0, 6, 0, 1, 6, 0, 0, 9, 0, 0.1, 9, 0, 0, 9, 0.1, 2, 10, 0]);
    const index = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 6, 7, 9, 7, 8, 9];
    for (let k = 0; k < n; k++) {
      const a = w + k * 4, t = R() * 6.283, e = R() * 2 - 1, r = 2 + R() * 3, d = [Math.cos(t) * Math.sqrt(1 - e * e), e, Math.sin(t) * Math.sqrt(1 - e * e)];
      for (let j = 0; j < 4; j++) {
        position.set([d[0] * r + (j % 2) * 0.8, 10 + d[1] * r + (j >> 1) * 0.8, d[2] * r], (a + j) * 3);
        normal.set(d.map((x) => Math.round(x * 127)), (a + j) * 4);
        part.set([135, 160, 2, 32], (a + j) * 4);
      }
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g: Geo = { count, tris: index.length / 3, position, normal, uv, tint, part, index: new Uint16Array(index) };
    const c = readCrown(gatherCrown(g, 0, 130)!)!;
    expect(c.family).toBe(0);
    expect(c.layer).toBe(130);
    expect(c.wood).toBe(18);
    expect(c.n).toBeGreaterThan(100);
    expect(c.n).toBeLessThan(600);
    expect(Array.from(c.data).every(Number.isFinite)).toBe(true);
    c.gathered = true;
    expect(trimWood(c, g.position, g.index, c.wood, 1, 0.4).index.length).toBe(12);
  });

  it('spread clusters through depth inside budget', () => {
    const n = template(NEAR), f = template(FAR);
    expect(n.index.length / 3).toBeLessThanOrEqual(24);
    expect(f.index.length).toBeLessThan(n.index.length);
    const z = Array.from(n.pivot).filter((_, i) => i % 3 === 2);
    expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(0.2);
    expect(Math.max(...n.index)).toBe(n.count - 1);
  });
});
