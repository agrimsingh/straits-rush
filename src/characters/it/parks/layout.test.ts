import { describe, expect, it } from 'vitest';
import { Edge, type Adapter } from '../../../world/crowds/sim/network';
import { sample } from '../pedfit/acts';
import { ACT, Cast, riggedBody, type Body } from './data';
import { GROUND, groundGeometry, groundPose } from './ground';
import { form, FORMS, stride, type FormName } from './forms';
import { Joggers } from './joggers';
import { Layout, Parks, pastime, type Ground } from './layout';

const POSES = ['cross:chat', 'knees:eat', 'side:chat', 'cross:rest', 'cross:phone', 'recline', 'lie'];
const body = (person: string, pose: string, o: Partial<Body> = {}) => ({ person, pose, senior: false, act: ACT.idle, h: 0.9, ...o }) as Body;
const bodies = [
  ...Array.from({ length: 12 }, (_, i) => POSES.map((p) => body(`p${i}`, p))).flat(),
  ...['picnic', 'mat', 'bag', 'seat'].map((p) => body(p, p, { act: ACT.prop, h: 0.3 })),
  ...Array.from({ length: 20 }, (_, i) => riggedBody({ id: `r${i}`, sex: 'f', kind: i < 10 ? 'kit' : 'senior', h: 1.7 }, i)),
];
const square = (a: number, b: number) => [a, a, b, a, b, b, a, b];
const parks = new Parks([{ kind: 'park', name: 'Fort Canning Park', ring: square(0, 256) }, { kind: 'wood', name: null, ring: square(0, 64) }]);
const ground: Ground = { floor: (x) => x * 0.02, grass: () => true, shade: () => 0, path: () => 8, verges: (x, z) => [{ x: x + 8, y: (x + 8) * 0.02, z: z + 8, face: 0 }] };

describe('people in parks', () => {
  it('come out by day, with tai chi in the morning', () => {
    expect(pastime(22).rest).toBe(0);
    expect(pastime(3).jog).toBe(0);
    expect(pastime(9).chi).toBe(1);
    expect(pastime(13).chi).toBe(0);
    expect(pastime(13).rest).toBeGreaterThan(0.3);
  });

  it('stay on open lawn and repeat the same layout', () => {
    const all = () => { const L = new Layout(new Cast(bodies), parks, 0.075, ground), out = []; for (let i = -2; i < 18; i++) for (let j = 0; j < 16; j++) out.push(...L.cell(i, j)); return out; };
    const A = all();
    expect(A.length).toBeGreaterThan(50);
    expect(new Set(A.map((g) => g.kind))).toEqual(new Set(['picnic', 'rest', 'stretch', 'chat', 'bench']));
    for (const g of A) {
      expect(parks.lawn(g.x, g.z)).toBe(true);
      const who = [...g.figs.map((f) => bodies[f.k]!).filter((b) => b.act !== ACT.prop).map((b) => b.person), ...(g.guests ?? []).map((q) => String(q.key))];
      expect(who.length).toBeGreaterThan(0);
      expect(new Set(who).size).toBe(who.length);
    }
    expect(all()).toEqual(A);
  });

  it('keeps a tai chi class in step', () => {
    const g = new Layout(new Cast(bodies), parks, 0.075, ground).chi(1, 1)!;
    expect(g.figs.length).toBeGreaterThan(5);
    expect(new Set(g.figs.map((f) => f.form)).size).toBe(1);
    const ph = g.figs.map((f) => f.phase);
    expect(Math.max(...ph) - Math.min(...ph)).toBeLessThan(0.7);
  });

  it('seats people on the bench it places', () => {
    const L = new Layout(new Cast(bodies), parks, 0.075, ground);
    let g;
    for (let i = 5; i < 16 && !g; i++) g = L.cell(i, 8).find((q) => q.kind === 'bench');
    const seat = g!.figs.find((f) => bodies[f.k]!.pose === 'seat')!;
    expect(g!.guests!.length).toBeGreaterThan(0);
    for (const f of g!.guests!) { expect(f.y - seat.y).toBeCloseTo(0.03); expect(Math.hypot(f.x - seat.x, f.z - seat.z)).toBeLessThan(0.6); }
  });

  it('plays sound tai chi forms, stretches and strides', () => {
    const P = new Float32Array(176), tuck = [0, 0];
    for (const b of [...(Object.keys(FORMS) as FormName[]).map((n) => form(n)), stride(3, 1).baked]) {
      expect(b.data.every(Number.isFinite)).toBe(true);
      sample(b, b.act.dur * 0.3, P, tuck);
      expect(Math.hypot(P[0]!, P[1]!, P[2]!, P[3]!)).toBeCloseTo(1, 3);
    }
  });

  it('moves seated bodies about their joints', () => {
    const b = body('a', 'cross:chat', { act: ACT.chat, v: [0, 3], t: 0, lods: [[0, 3]], neck: [0, 0.6, 0], hip: [0, 0.1, 0], sh: [[-0.2, 0.5, 0], [0.2, 0.5, 0]], el: [[-0.25, 0.3, 0.1], [0.25, 0.3, 0.1]], move: [1, 0], look: 1, sway: 1 });
    const D = { vertices: 3, pos: new Float32Array([0, 0.7, 0, -0.2, 0.3, 0.3, 0, 0, 0.3]), nrm: new Int8Array(12), w: new Int8Array([0, 127, 0, 0, 1, 127, 0, 0, 3, 60, 0, 0]), uv: new Float32Array(6), idx: new Uint16Array([0, 1, 2]) };
    const { G } = groundGeometry({ bodies: [b], size: [1, 1] } as never, D);
    expect(G.mode![0]).toBe(GROUND); expect(G.mode![2]).toBe(GROUND + 7);
    expect(G.skin[2]).toBe(255); expect(G.skin[1]).not.toBe(G.skin[4]);
    const P = new Float32Array(56), Q = new Float32Array(56);
    groundPose(b, 1, 0.3, 1, 0, P); groundPose(b, 2.5, 0.3, 1, 0, Q);
    expect(P.every(Number.isFinite)).toBe(true);
    expect(Array.from(P)).not.toEqual(Array.from(Q));
  });

  it('runs joggers on from one path to the next', () => {
    const a = new Edge([0, 0, 0, 40, 0, 0], 1.5), b = new Edge([80, 0, 0, 40, 0, 0], 1.5);
    Object.assign(a, { a: 0, b: 1, src: 0 }); Object.assign(b, { a: 2, b: 1, src: 1 });
    const graph = { edges: [], byTile: new Map(), nodes: [{ x: 0, z: 0, sig: false, adj: [0] }, { x: 40, z: 0, sig: false, adj: [0, 1] }, { x: 80, z: 0, sig: false, adj: [1] }] } as Adapter;
    const J = new Joggers(new Cast(bodies), graph, (i) => [a, b][i], () => true);
    expect(J.spawn([a], 20, 0, 0, 100, () => true, 1)).toBe(true);
    const r = J.list[0]!;
    Object.assign(r, { s: 38, dir: 1 });
    for (let i = 0; i < 60; i++) J.step(1 / 30, 40, 0, 100, [], 0);
    expect(r.e).toBe(b);
    expect(r.x).toBeGreaterThan(41);
  });
});
