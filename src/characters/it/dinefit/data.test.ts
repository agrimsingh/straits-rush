import { describe, expect, it } from 'vitest';
import { CLIP, CrowdBuffer, styleIndex } from '../../../world/crowds/shared/contract';
import { served } from '../../../world/crowds/shared/served';
import { choose, decode, dining, occupancy, placeAt, Places, retint, VF, type Body, type Manifest } from './data';

const body = (id: string, act: Body['act'], senior = false): Body => ({ id, sex: 'm', senior, act, h: 1.3, neck: [0, 1, 0], hip: [0, 0.5, 0], el: [[0, 0, 0], [0, 0, 0]], reach: 0.5, v: [0, 3], lods: [[0, 3]] });

function planar(rows: number[][]) {
  const n = rows.length, c = rows[0]!.length, out = new Uint8Array(n * c * 2);
  for (let j = 0; j < c; j++) for (let i = 0; i < n; i++) {
    const d = (rows[i]![j]! - (i ? rows[i - 1]![j]! : 0)) & 0xffff;
    out[j * n + i] = d & 255; out[n * c + j * n + i] = d >> 8;
  }
  return [...out];
}

describe('dinefit', () => {
  it('decodes packed bodies', () => {
    const M: Manifest = { v: 3, size: [100, 50], seat: 0.45, bodies: [body('a', 'bite')] };
    const bytes = Uint8Array.from([...planar([[100, 200, -300], [150, 0, 400], [-50, 1000, 0]]), ...planar([[80, 40], [0, 0], [800, 400]]), ...new Array(24).fill(127), 0, 3, 7, ...new Array(9).fill(127), ...planar([[0], [2], [1]])]);
    const D = decode(M, bytes);
    expect(D.verts[2]).toBeCloseTo(-0.3); expect(D.verts[2 * VF + 1]).toBeCloseTo(1);
    expect(D.verts[3]).toBeCloseTo(0.1); expect(D.verts[12]).toBeCloseTo(0.1);
    expect(D.verts[VF + 13]).toBe(3); expect(D.verts[14]).toBe(1); expect(D.verts[15]).toBe(1);
    expect([...D.index]).toEqual([0, 2, 1]);
  });

  it('takes diners and leaves other seated people', () => {
    const b = new CrowdBuffer(4), i = b.add(1, 1);
    b.x[i] = 500; b.clip[i] = CLIP.eat;
    expect(dining(b, i, () => false)).toBe(true);
    b.clip[i] = CLIP.sit;
    expect(dining(b, i, () => false)).toBe(false);
    expect(dining(b, i, () => true)).toBe(true);
    b.style[i] = styleIndex('spectator'); b.clip[i] = CLIP.drink;
    expect(dining(b, i, () => true)).toBe(false);
  });

  it('keeps repeated bodies apart', () => {
    const B = [body('a', 'scoop'), body('b', 'scoop')];
    for (let u = 0; u < 20; u++) expect(choose(B, u, CLIP.eat, false, [1, 99])).toBe(1);
    expect(occupancy(12.5)).toBeGreaterThan(occupancy(4));
  });
});

describe('dinefit meals', () => {
  it('finds the meal laid at a seat', () => {
    const P = new Places([{ id: 'h', menu: 'hawker', x: -900, z: 300, r: 20, places: [-900.1, 300.1, -900.1, 300.6, 0.76, -900.1, 300.9, 3] }]);
    expect(P.find(-899.95, 299.95)?.top).toBe(0.76);
    expect(P.find(-905, 300)).toBeNull();
    expect(retint([0.5, 0.5, 0.5], 7).every((v) => v > 0)).toBe(true);
  });

  it('lays a meal on an offered table beside a diner', () => {
    served.tables.clear();
    served.table(10, 4.75, 20, 0.4, 'cafe'); served.table(10, 4.75, 20, 0.4, 'cafe');
    expect(served.tables.size).toBe(1);
    const P = placeAt(served.tables.values(), 10.7, 4, 20, 0.45)!;
    expect(P.menu).toBe('cafe'); expect(P.top).toBeCloseTo(0.75, 1);
    expect(P.x).toBeGreaterThan(10); expect(P.x).toBeLessThan(10.3);
    expect(placeAt(served.tables.values(), 12, 4, 20, 0.45)).toBeNull();
    expect(placeAt(served.tables.values(), 10.7, 0, 20, 0.45)).toBeNull();
    served.tables.clear();
  });
});
